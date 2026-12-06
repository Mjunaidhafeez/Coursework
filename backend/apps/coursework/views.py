from decimal import Decimal, InvalidOperation

from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from django.db.models import Q
from django.utils import timezone

from apps.accounts.models import User
from apps.accounts.permissions import IsTeacherOrAdmin
from apps.academics.models import Enrollment
from apps.common.mixins import AuditLogMixin, BulkActionMixin
from apps.common.notify import push_notifications
from apps.common.uploads import (
    apply_file_display_name,
    delete_stored_file,
    file_response_for_instance,
    media_field_url,
    store_upload,
    validate_upload,
)
from apps.common.whatsapp import notify_event
from apps.groups.models import GroupMember, StudentGroup

from .models import Coursework, FeedbackGrade, Submission, SubmissionFile
from .serializers import CourseworkSerializer, FeedbackGradeSerializer, SubmissionSerializer
from .sharing import peer_student_ids, sibling_submission_qs


class CourseworkViewSet(AuditLogMixin, BulkActionMixin, viewsets.ModelViewSet):
    queryset = Coursework.objects.select_related("course", "created_by").prefetch_related("course__teachers")
    serializer_class = CourseworkSerializer
    filterset_fields = ["course", "coursework_type", "submission_type"]
    search_fields = ["title", "description"]
    ordering_fields = ["deadline", "created_at"]
    bulk_update_fields = ("course",)

    def get_permissions(self):
        if self.action in [
            "create",
            "update",
            "partial_update",
            "destroy",
            "bulk_delete",
            "bulk_update",
            "topic_targets",
            "allot_topics",
        ]:
            return [IsTeacherOrAdmin()]
        return [permissions.IsAuthenticated()]

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        deadline_state = str(self.request.query_params.get("deadline_state", "")).lower()
        now = timezone.now()
        if deadline_state in ["opening", "open"]:
            queryset = queryset.filter(deadline__gte=now)
        elif deadline_state in ["closed", "close"]:
            queryset = queryset.filter(deadline__lt=now)
        semester = self.request.query_params.get("semester")
        if semester:
            queryset = queryset.filter(course__semester_id=semester)
        if user.role == User.Role.TEACHER:
            return queryset.filter(course__teachers=user)
        if user.role == User.Role.STUDENT:
            member_groups = StudentGroup.objects.filter(
                members__student=user,
                members__accepted=True,
            )
            group_course_ids = member_groups.exclude(course_id=None).values_list("course_id", flat=True)
            group_coursework_ids = member_groups.exclude(coursework_id=None).values_list("coursework_id", flat=True)
            shared_coursework_ids = Submission.objects.filter(
                Q(student=user)
                | Q(group__members__student=user, group__members__accepted=True)
            ).values_list("coursework_id", flat=True)
            return queryset.filter(
                Q(course__enrollments__student=user)
                | Q(course_id__in=group_course_ids)
                | Q(id__in=group_coursework_ids)
                | Q(id__in=shared_coursework_ids)
            ).distinct()
        return queryset

    def _ensure_auto_approved_roster(self, coursework):
        if coursework.topic_source != Coursework.TopicSource.STUDENT:
            return {"created": 0, "updated": 0}
        if not coursework.auto_approve_all_students:
            return {"created": 0, "updated": 0}
        enrolled_student_ids = list(
            Enrollment.objects.filter(course_id=coursework.course_id).values_list("student_id", flat=True).distinct()
        )
        existing = {
            submission.student_id: submission
            for submission in Submission.objects.filter(coursework=coursework, student_id__in=enrolled_student_ids)
        }
        now = timezone.now()
        to_create = []
        to_approve_ids = []
        for student_id in enrolled_student_ids:
            submission = existing.get(student_id)
            if not submission:
                to_create.append(
                    Submission(
                        coursework=coursework,
                        student_id=student_id,
                        topic=coursework.title or "",
                        submitted_at=now,
                        approval_status=Submission.ApprovalStatus.APPROVED,
                    )
                )
            elif submission.approval_status != Submission.ApprovalStatus.APPROVED:
                to_approve_ids.append(submission.id)
        if to_create:
            Submission.objects.bulk_create(to_create)
        if to_approve_ids:
            Submission.objects.filter(id__in=to_approve_ids).update(approval_status=Submission.ApprovalStatus.APPROVED)
        return {"created": len(to_create), "updated": len(to_approve_ids)}

    def perform_create(self, serializer):
        obj = serializer.save()
        self._ensure_auto_approved_roster(obj)
        self.create_audit_log(self.request, "coursework_created", obj, {"coursework_type": obj.coursework_type})

    def perform_update(self, serializer):
        obj = serializer.save()
        self._ensure_auto_approved_roster(obj)

    @action(detail=True, methods=["post"])
    def sync_auto_approve(self, request, pk=None):
        coursework = self.get_object()
        if request.user.role not in [User.Role.TEACHER, User.Role.SUPER_ADMIN]:
            raise PermissionDenied("Only teacher/admin can sync auto-approve.")
        if request.user.role == User.Role.TEACHER and not coursework.course.teachers.filter(id=request.user.id).exists():
            raise PermissionDenied("You can only sync auto-approve for your courses.")
        result = self._ensure_auto_approved_roster(coursework)
        return Response(result, status=status.HTTP_200_OK)

    def _ensure_coursework_staff(self, request, coursework):
        if request.user.role not in [User.Role.TEACHER, User.Role.SUPER_ADMIN]:
            raise PermissionDenied("Only teacher/admin can allot topics.")
        if request.user.role == User.Role.TEACHER and not coursework.course.teachers.filter(id=request.user.id).exists():
            raise PermissionDenied("You can only allot topics for your courses.")

    def _student_label(self, user, request=None):
        name = (user.get_full_name() or "").strip() or user.username
        roll = getattr(getattr(user, "student_profile", None), "student_id", "") or ""
        return {
            "id": user.id,
            "name": name,
            "roll_no": roll,
            "avatar": media_field_url(getattr(user, "avatar", None), request),
            "role": "student",
        }

    def _course_students(self, coursework):
        student_ids = Enrollment.objects.filter(course_id=coursework.course_id).values_list("student_id", flat=True)
        return (
            User.objects.filter(id__in=student_ids, role=User.Role.STUDENT)
            .select_related("student_profile")
            .order_by("student_profile__student_id", "first_name", "last_name", "username")
        )

    def _course_groups(self, coursework):
        course = coursework.course
        qs = StudentGroup.objects.filter(
            source=StudentGroup.Source.MANUAL,
            status=StudentGroup.Status.APPROVED,
        ).filter(
            Q(coursework_id=coursework.id)
            | Q(course_id=coursework.course_id)
            | Q(scope=StudentGroup.Scope.GLOBAL)
        )
        if getattr(course, "semester_id", None):
            qs = qs.filter(
                Q(coursework_id=coursework.id)
                | Q(course_id=coursework.course_id)
                | Q(semester_id=course.semester_id)
                | Q(semester__isnull=True, course__isnull=True, coursework__isnull=True)
            )
        return qs.prefetch_related("members__student__student_profile").order_by("name")

    def _group_lead(self, group):
        members = [
            member
            for member in group.members.all()
            if member.invitation_status != GroupMember.InvitationStatus.REJECTED
        ]
        return next((member for member in members if member.is_lead), members[0] if members else None)

    @action(detail=True, methods=["get"])
    def topic_targets(self, request, pk=None):
        coursework = self.get_object()
        self._ensure_coursework_staff(request, coursework)
        source = coursework.topic_source
        if source == Coursework.TopicSource.STUDENT:
            return Response({"topic_source": source, "targets": []})

        submissions = list(Submission.objects.filter(coursework=coursework).exclude(topic=""))
        if source == Coursework.TopicSource.TEACHER_GROUP:
            topic_by_group = {}
            for submission in submissions:
                if submission.group_id and submission.topic:
                    topic_by_group.setdefault(submission.group_id, submission.topic)
            targets = []
            for group in self._course_groups(coursework):
                lead = self._group_lead(group)
                targets.append(
                    {
                        "id": group.id,
                        "name": group.name,
                        "lead": self._student_label(lead.student, request) if lead else None,
                        "topic": topic_by_group.get(group.id, ""),
                    }
                )
            return Response({"topic_source": source, "targets": targets})

        topic_by_student = {}
        for submission in submissions:
            if submission.student_id and submission.topic:
                topic_by_student.setdefault(submission.student_id, submission.topic)
        targets = [
            {**self._student_label(student, request), "topic": topic_by_student.get(student.id, "")}
            for student in self._course_students(coursework)
        ]
        return Response({"topic_source": source, "targets": targets})

    @action(detail=True, methods=["post"])
    def allot_topics(self, request, pk=None):
        coursework = self.get_object()
        self._ensure_coursework_staff(request, coursework)
        source = coursework.topic_source
        if source == Coursework.TopicSource.STUDENT:
            raise ValidationError({"topic_source": "This assessment lets students choose their own topic."})

        assignments = request.data.get("assignments") or []
        if not isinstance(assignments, list):
            raise ValidationError({"assignments": "Provide a list of id and topic."})

        cleaned = []
        seen_topics = {}
        seen_ids = set()
        for row in assignments:
            if not isinstance(row, dict):
                raise ValidationError({"assignments": "Each assignment must be an object with id and topic."})
            target_id = row.get("id") or row.get("student_id") or row.get("group_id")
            topic = str(row.get("topic") or "").strip()
            if not topic:
                continue
            try:
                target_id = int(target_id)
            except (TypeError, ValueError):
                raise ValidationError({"assignments": "Each assignment needs a valid id."})
            topic_key = topic.casefold()
            if topic_key in seen_topics:
                raise ValidationError({"topic": f"Topic '{topic}' is already allotted to another target."})
            if target_id in seen_ids:
                raise ValidationError({"assignments": "Each student or group can only have one topic."})
            seen_topics[topic_key] = target_id
            seen_ids.add(target_id)
            cleaned.append((target_id, topic))

        if not cleaned:
            raise ValidationError({"assignments": "Enter at least one topic."})

        overwrite_ids = {target_id for target_id, _ in cleaned}
        existing_qs = Submission.objects.filter(coursework=coursework).exclude(topic="")
        if source == Coursework.TopicSource.TEACHER_GROUP:
            existing_qs = existing_qs.exclude(group_id__in=overwrite_ids)
        else:
            existing_qs = existing_qs.exclude(student_id__in=overwrite_ids)
        existing_topics = {str(topic).strip().casefold() for topic in existing_qs.values_list("topic", flat=True) if topic}
        for _, topic in cleaned:
            if topic.casefold() in existing_topics:
                raise ValidationError({"topic": f"Topic '{topic}' is already allotted."})

        now = timezone.now()
        allotted = 0
        notified_ids = []
        if source == Coursework.TopicSource.TEACHER_GROUP:
            groups = {group.id: group for group in self._course_groups(coursework).filter(id__in=overwrite_ids)}
            for group_id, topic in cleaned:
                group = groups.get(group_id)
                if not group:
                    raise ValidationError({"assignments": f"Group {group_id} is not an approved group for this course."})
                member_ids = list(
                    GroupMember.objects.filter(group_id=group_id)
                    .exclude(invitation_status=GroupMember.InvitationStatus.REJECTED)
                    .values_list("student_id", flat=True)
                )
                if not member_ids:
                    raise ValidationError({"assignments": f"Group '{group.name}' has no members."})
                existing = {
                    submission.student_id: submission
                    for submission in Submission.objects.filter(coursework=coursework, student_id__in=member_ids)
                }
                for student_id in member_ids:
                    submission = existing.get(student_id)
                    if submission:
                        submission.topic = topic
                        submission.group_id = group_id
                        submission.approval_status = Submission.ApprovalStatus.APPROVED
                        if not submission.submitted_at:
                            submission.submitted_at = now
                        submission.save(update_fields=["topic", "group", "approval_status", "submitted_at"])
                    else:
                        Submission.objects.create(
                            coursework=coursework,
                            student_id=student_id,
                            group_id=group_id,
                            topic=topic,
                            submitted_at=now,
                            approval_status=Submission.ApprovalStatus.APPROVED,
                        )
                    allotted += 1
                    notified_ids.append(student_id)
        else:
            allowed_ids = set(self._course_students(coursework).values_list("id", flat=True))
            for student_id, topic in cleaned:
                if student_id not in allowed_ids:
                    raise ValidationError({"assignments": f"Student {student_id} is not in this course."})
                submission = (
                    Submission.objects.filter(coursework=coursework, student_id=student_id)
                    .order_by("-submitted_at", "-id")
                    .first()
                )
                if submission:
                    submission.topic = topic
                    submission.approval_status = Submission.ApprovalStatus.APPROVED
                    if not submission.submitted_at:
                        submission.submitted_at = now
                    submission.save(update_fields=["topic", "approval_status", "submitted_at"])
                else:
                    Submission.objects.create(
                        coursework=coursework,
                        student_id=student_id,
                        topic=topic,
                        submitted_at=now,
                        approval_status=Submission.ApprovalStatus.APPROVED,
                    )
                allotted += 1
                notified_ids.append(student_id)

        students = list(User.objects.filter(id__in=notified_ids, is_active=True))
        if students:
            push_notifications(
                students,
                f"Topic allotted: {coursework.title}",
                "Your teacher allotted a topic. Open Submit Work to upload your file.",
            )
        return Response({"allotted": allotted, "targets": len(cleaned)}, status=status.HTTP_200_OK)

    def destroy(self, request, *args, **kwargs):
        coursework = self.get_object()
        user = request.user
        if user.role == User.Role.TEACHER and FeedbackGrade.objects.filter(submission__coursework=coursework).exists():
            raise PermissionDenied("Coursework cannot be deleted because one or more submissions are already marked.")
        return super().destroy(request, *args, **kwargs)


class SubmissionViewSet(AuditLogMixin, viewsets.ModelViewSet):
    queryset = Submission.objects.select_related("coursework", "student", "group", "feedback_grade").prefetch_related(
        "submission_files"
    )
    serializer_class = SubmissionSerializer
    filterset_fields = ["coursework", "status", "group", "approval_status"]
    search_fields = ["status", "coursework__title", "student__username", "group__name"]
    ordering_fields = ["submitted_at", "created_at", "student__username"]

    def get_permissions(self):
        return [permissions.IsAuthenticated()]

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        if user.role == User.Role.STUDENT:
            member_based_ids = []
            for row in queryset.filter(group__isnull=True).values("id", "student_id", "requested_member_ids"):
                participant_ids = set(row.get("requested_member_ids") or [])
                if row.get("student_id"):
                    participant_ids.add(row["student_id"])
                if user.id in participant_ids:
                    member_based_ids.append(row["id"])
            return queryset.filter(
                Q(student=user)
                | Q(group__members__student=user, group__members__accepted=True)
                | Q(id__in=member_based_ids)
            ).distinct()
        elif user.role == User.Role.TEACHER:
            queryset = queryset.filter(coursework__course__teachers=user)

        workflow_state = str(self.request.query_params.get("workflow_state", "")).lower().strip()
        if workflow_state == "request_pending":
            queryset = queryset.filter(
                approval_status=Submission.ApprovalStatus.PENDING,
                feedback_grade__isnull=True,
            )
        elif workflow_state == "request_rejected":
            queryset = queryset.filter(
                approval_status=Submission.ApprovalStatus.REJECTED,
                feedback_grade__isnull=True,
            )
        elif workflow_state == "ready_for_upload":
            queryset = queryset.filter(
                approval_status=Submission.ApprovalStatus.APPROVED,
                feedback_grade__isnull=True,
            ).filter(Q(file__isnull=True) | Q(file=""), submission_files__isnull=True)
        elif workflow_state == "file_submitted":
            queryset = queryset.filter(
                approval_status=Submission.ApprovalStatus.APPROVED,
                feedback_grade__isnull=True,
            ).filter(Q(submission_files__isnull=False) | (~Q(file__isnull=True) & ~Q(file=""))).distinct()
        elif workflow_state == "marked":
            queryset = queryset.filter(feedback_grade__isnull=False)

        return queryset

    def _notify_submission_peers(self, submission, message):
        peer_ids = peer_student_ids(submission, exclude_id=self.request.user.id)
        if not peer_ids:
            return
        peers = list(User.objects.filter(id__in=peer_ids, is_active=True))
        if peers:
            notify_event(peers, message)

    def perform_create(self, serializer):
        submission = serializer.save()
        self.create_audit_log(self.request, "submission_created", submission, {"status": submission.status})
        actor = self.request.user.get_full_name().strip() or self.request.user.username
        teachers = list(submission.coursework.course.teachers.filter(is_active=True))
        push_notifications(
            teachers,
            f"New submission for {submission.coursework.title}",
            f"{submission.student.get_full_name().strip() if submission.student else 'A student'} submitted a request.",
        )
        self._notify_submission_peers(
            submission,
            f"{actor} sent a request for {submission.coursework.title}. Open Submit Work to view it and upload files.",
        )

    def _request_participant_key(self, coursework_id, student_id, member_ids):
        participant_ids = set()
        for item in list(member_ids or []) + ([student_id] if student_id else []):
            try:
                number = int(item)
            except (TypeError, ValueError):
                continue
            if number:
                participant_ids.add(number)
        if len(participant_ids) <= 1:
            return None
        return (coursework_id, frozenset(participant_ids))

    def _get_scope_submissions(self, submission, scope, action=None):
        action_name = str(action or "").strip().lower()
        collaborative = bool(submission.group_id) or bool(submission.requested_member_ids)
        if action_name in ("approve", "reject") and collaborative:
            scope = "group"
        if scope != "group":
            return Submission.objects.filter(id=submission.id)
        if submission.group_id:
            return self._ensure_group_member_submissions(submission)
        if submission.requested_member_ids:
            return self._ensure_request_member_submissions(submission)
        return Submission.objects.filter(id=submission.id)

    def _ensure_request_member_submissions(self, submission):
        participant_ids = set(submission.requested_member_ids or [])
        if submission.student_id:
            participant_ids.add(submission.student_id)
        if len(participant_ids) <= 1:
            return Submission.objects.filter(id=submission.id)

        request_topic = (submission.topic or "").strip()
        request_member_ids = set(submission.requested_member_ids or [])
        existing = [
            item
            for item in Submission.objects.filter(
                coursework=submission.coursework,
                group__isnull=True,
                student_id__in=participant_ids,
            )
            if (item.topic or "").strip() == request_topic and set(item.requested_member_ids or []) == request_member_ids
        ]
        existing_student_ids = {item.student_id for item in existing}
        to_create = []
        for student_id in participant_ids:
            if student_id in existing_student_ids:
                continue
            to_create.append(
                Submission(
                    coursework=submission.coursework,
                    student_id=student_id,
                    group_id=None,
                    requested_member_ids=submission.requested_member_ids or [],
                    topic=submission.topic or "",
                    submitted_at=submission.submitted_at,
                    file=submission.file.name if submission.file else None,
                    is_late=submission.is_late,
                    status=submission.status,
                    approval_status=submission.approval_status,
                    version=submission.version,
                )
            )
        if to_create:
            Submission.objects.bulk_create(to_create)

        matched_ids = [
            item.id
            for item in Submission.objects.filter(
                coursework=submission.coursework,
                group__isnull=True,
                student_id__in=participant_ids,
            )
            if (item.topic or "").strip() == request_topic and set(item.requested_member_ids or []) == request_member_ids
        ]
        if not matched_ids:
            return Submission.objects.filter(id=submission.id)
        return Submission.objects.filter(id__in=matched_ids)

    def _align_member_approval(self, queryset):
        pending = list(
            queryset.filter(approval_status=Submission.ApprovalStatus.PENDING).values(
                "id", "coursework_id", "group_id", "student_id", "requested_member_ids"
            )
        )
        if not pending:
            return
        coursework_ids = {row["coursework_id"] for row in pending}
        group_ids = {row["group_id"] for row in pending if row["group_id"]}
        approved_groups = set()
        if group_ids:
            approved_groups = set(
                Submission.objects.filter(
                    coursework_id__in=coursework_ids,
                    group_id__in=group_ids,
                    approval_status=Submission.ApprovalStatus.APPROVED,
                ).values_list("coursework_id", "group_id")
            )
        approved_requests = set()
        for row in Submission.objects.filter(
            coursework_id__in=coursework_ids,
            group__isnull=True,
            approval_status=Submission.ApprovalStatus.APPROVED,
        ).values("coursework_id", "student_id", "requested_member_ids"):
            key = self._request_participant_key(row["coursework_id"], row["student_id"], row["requested_member_ids"])
            if key:
                approved_requests.add(key)

        to_approve = []
        for row in pending:
            if row["group_id"] and (row["coursework_id"], row["group_id"]) in approved_groups:
                to_approve.append(row["id"])
                continue
            key = self._request_participant_key(row["coursework_id"], row["student_id"], row["requested_member_ids"])
            if key and key in approved_requests:
                to_approve.append(row["id"])
        if to_approve:
            Submission.objects.filter(
                id__in=to_approve,
                approval_status=Submission.ApprovalStatus.PENDING,
            ).update(approval_status=Submission.ApprovalStatus.APPROVED)

    def list(self, request, *args, **kwargs):
        if request.user.role in [User.Role.TEACHER, User.Role.SUPER_ADMIN]:
            self._align_member_approval(self.filter_queryset(self.get_queryset()))
        return super().list(request, *args, **kwargs)

    def _ensure_moderation_permission(self, user, submission):
        if user.role not in [User.Role.TEACHER, User.Role.SUPER_ADMIN]:
            raise PermissionDenied("Only teacher/admin can manage submissions.")
        if user.role == User.Role.TEACHER and not submission.coursework.course.teachers.filter(id=user.id).exists():
            raise PermissionDenied("You can only manage submissions for your courses.")

    def _ensure_group_member_submissions(self, submission):
        if not submission.group_id:
            return Submission.objects.filter(id=submission.id)

        accepted_member_ids = list(
            GroupMember.objects.filter(group_id=submission.group_id, accepted=True).values_list("student_id", flat=True)
        )
        existing_student_ids = set(
            Submission.objects.filter(coursework=submission.coursework, group_id=submission.group_id)
            .exclude(student_id__isnull=True)
            .values_list("student_id", flat=True)
        )
        to_create = []
        for student_id in accepted_member_ids:
            if student_id in existing_student_ids:
                continue
            clone = Submission(
                coursework=submission.coursework,
                student_id=student_id,
                group_id=submission.group_id,
                requested_member_ids=submission.requested_member_ids or [],
                topic=submission.topic or "",
                submitted_at=submission.submitted_at,
                file=submission.file.name if submission.file else None,
                is_late=submission.is_late,
                status=submission.status,
                approval_status=submission.approval_status,
                version=submission.version,
            )
            to_create.append(clone)
        if to_create:
            Submission.objects.bulk_create(to_create)

        return Submission.objects.filter(coursework=submission.coursework, group_id=submission.group_id)

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        submission = self.get_object()
        user = request.user
        self._ensure_moderation_permission(user, submission)
        scope = str(request.query_params.get("scope") or request.data.get("scope") or "").strip().lower()
        targets = self._get_scope_submissions(submission, scope, "approve")
        updated = targets.update(approval_status=Submission.ApprovalStatus.APPROVED)
        submission.refresh_from_db()
        return Response(
            {
                "submission": self.get_serializer(submission).data,
                "updated_count": updated,
                "scope": "group" if scope == "group" and submission.group_id else "single",
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        submission = self.get_object()
        user = request.user
        self._ensure_moderation_permission(user, submission)
        scope = str(request.query_params.get("scope") or request.data.get("scope") or "").strip().lower()
        targets = self._get_scope_submissions(submission, scope, "reject")
        updated = targets.update(approval_status=Submission.ApprovalStatus.REJECTED)
        submission.refresh_from_db()
        return Response(
            {
                "submission": self.get_serializer(submission).data,
                "updated_count": updated,
                "scope": "group" if scope == "group" and submission.group_id else "single",
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=False, methods=["post"])
    def bulk_approve(self, request):
        items = request.data.get("items") or []
        if not isinstance(items, list) or not items:
            return Response({"detail": "items list is required."}, status=status.HTTP_400_BAD_REQUEST)

        user = request.user
        if user.role not in [User.Role.TEACHER, User.Role.SUPER_ADMIN]:
            raise PermissionDenied("Only teacher/admin can manage submissions.")
        teacher_course_ids = (
            set(user.teaching_courses.values_list("id", flat=True))
            if user.role == User.Role.TEACHER
            else None
        )
        requested_ids = [item.get("id") for item in items if item.get("id")]
        submissions_by_id = {
            submission.id: submission
            for submission in Submission.objects.select_related("coursework__course").filter(id__in=requested_ids)
        }

        updated_count = 0
        errors = []
        for index, item in enumerate(items):
            submission_id = item.get("id")
            scope = str(item.get("scope") or "").strip().lower()
            submission = submissions_by_id.get(submission_id)
            if not submission:
                errors.append({"index": index, "id": submission_id, "detail": "Submission not found."})
                continue
            if teacher_course_ids is not None and submission.coursework.course_id not in teacher_course_ids:
                errors.append({"index": index, "id": submission_id, "detail": "Not allowed for this course."})
                continue
            targets = self._get_scope_submissions(submission, scope, "approve")
            updated_count += targets.update(approval_status=Submission.ApprovalStatus.APPROVED)

        return Response(
            {
                "updated_count": updated_count,
                "error_count": len(errors),
                "errors": errors,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=False, methods=["post"])
    def bulk_delete(self, request):
        if request.user.role != User.Role.SUPER_ADMIN:
            raise PermissionDenied("Only admin can bulk delete submissions.")
        ids = request.data.get("ids") or []
        if not isinstance(ids, list) or not ids:
            return Response({"detail": "ids list is required."}, status=status.HTTP_400_BAD_REQUEST)
        target_qs = Submission.objects.filter(id__in=ids)
        deleted_count = target_qs.count()
        target_qs.delete()
        return Response({"deleted_count": deleted_count}, status=status.HTTP_200_OK)

    def _ensure_moderation_user(self, user):
        if user.role not in [User.Role.TEACHER, User.Role.SUPER_ADMIN]:
            raise PermissionDenied("Only teacher/admin can manage submissions.")

    def _teacher_can_manage_course(self, user, course_id):
        if user.role == User.Role.SUPER_ADMIN:
            return True
        return user.teaching_courses.filter(id=course_id).exists()

    def _get_or_create_student_submission(self, coursework, student_id):
        existing = (
            Submission.objects.filter(coursework=coursework, student_id=student_id)
            .order_by("-submitted_at", "-id")
            .first()
        )
        if existing:
            return existing
        enrolled = Enrollment.objects.filter(course_id=coursework.course_id, student_id=student_id).exists()
        if not enrolled:
            return None
        return Submission.objects.create(
            coursework=coursework,
            student_id=student_id,
            topic=coursework.title or "",
            submitted_at=timezone.now(),
            approval_status=Submission.ApprovalStatus.PENDING,
        )

    def _clamp_marks(self, submission, raw_marks):
        try:
            marks_value = Decimal(str(raw_marks))
        except (InvalidOperation, TypeError):
            return None
        if marks_value < 0:
            marks_value = Decimal("0")
        max_marks = submission.coursework.max_marks
        if max_marks is not None and marks_value > max_marks:
            marks_value = max_marks
        return marks_value

    def _apply_marks(self, submission, raw_marks, feedback, teacher):
        marks_value = self._clamp_marks(submission, raw_marks)
        if marks_value is None:
            return False
        FeedbackGrade.objects.update_or_create(
            submission=submission,
            defaults={
                "teacher": teacher,
                "feedback": feedback or "",
                "marks": marks_value,
            },
        )
        return True

    def _apply_workflow_action(self, submission, action):
        action = str(action or "").strip().lower()
        if action in ["approve", "mark"]:
            submission.approval_status = Submission.ApprovalStatus.APPROVED
            submission.save(update_fields=["approval_status"])
        elif action == "reject":
            FeedbackGrade.objects.filter(submission=submission).delete()
            submission.approval_status = Submission.ApprovalStatus.REJECTED
            submission.save(update_fields=["approval_status"])
        elif action == "waiting":
            FeedbackGrade.objects.filter(submission=submission).delete()
            submission.approval_status = Submission.ApprovalStatus.PENDING
            submission.topic = ""
            submission.save(update_fields=["approval_status", "topic"])
        elif action == "unmark":
            FeedbackGrade.objects.filter(submission=submission).delete()
        else:
            return False
        return True

    @action(detail=False, methods=["post"])
    def set_workflow(self, request):
        items = request.data.get("items") or []
        if not isinstance(items, list) or not items:
            return Response({"detail": "items list is required."}, status=status.HTTP_400_BAD_REQUEST)

        user = request.user
        self._ensure_moderation_user(user)
        updated_count = 0
        errors = []
        submissions = []

        for index, item in enumerate(items):
            action_name = str(item.get("action") or "").strip().lower()
            if action_name not in ["approve", "reject", "waiting", "unmark", "mark"]:
                errors.append({"index": index, "detail": "Invalid action."})
                continue

            submission = None
            submission_id = item.get("id")
            if submission_id and not str(submission_id).startswith("missing-"):
                submission = Submission.objects.select_related("coursework__course").filter(id=submission_id).first()

            if not submission:
                coursework_id = item.get("coursework")
                student_id = item.get("student")
                coursework = Coursework.objects.select_related("course").filter(id=coursework_id).first()
                if not coursework or not student_id:
                    errors.append({"index": index, "detail": "Submission or coursework/student is required."})
                    continue
                if not self._teacher_can_manage_course(user, coursework.course_id):
                    errors.append({"index": index, "detail": "Not allowed for this course."})
                    continue
                submission = self._get_or_create_student_submission(coursework, student_id)
                if not submission:
                    errors.append({"index": index, "detail": "Student is not enrolled in this course."})
                    continue
            else:
                if not self._teacher_can_manage_course(user, submission.coursework.course_id):
                    errors.append({"index": index, "detail": "Not allowed for this course."})
                    continue

            scope = str(item.get("scope") or "single").strip().lower()
            targets = self._get_scope_submissions(submission, scope, action_name)
            if action_name == "waiting":
                target_ids = list(targets.values_list("id", flat=True))
                FeedbackGrade.objects.filter(submission_id__in=target_ids).delete()
                Submission.objects.filter(id__in=target_ids).delete()
                updated_count += len(target_ids)
                continue
            raw_marks = item.get("marks", None)
            feedback_text = item.get("feedback", "") or ""
            for target in targets:
                if self._apply_workflow_action(target, action_name):
                    updated_count += 1
                    if target.student_id:
                        notify_event(
                            [target.student],
                            f"Your request for {target.coursework.title} is now {action_name.replace('_', ' ')}.",
                        )
                if action_name in ["approve", "mark"] and raw_marks not in [None, ""]:
                    self._apply_marks(target, raw_marks, feedback_text, user)
            submission.refresh_from_db()
            submissions.append(self.get_serializer(submission).data)

        return Response(
            {
                "updated_count": updated_count,
                "error_count": len(errors),
                "errors": errors,
                "submissions": submissions,
            },
            status=status.HTTP_200_OK,
        )

    def _can_student_edit_submission(self, user, submission):
        if submission.student_id == user.id:
            return True
        if user.id in (submission.requested_member_ids or []):
            return True
        return submission.group and submission.group.members.filter(student_id=user.id, accepted=True).exists()

    def _ensure_upload_permission(self, user, submission):
        if user.role == User.Role.SUPER_ADMIN:
            return
        if user.role == User.Role.TEACHER:
            if not submission.coursework.course.teachers.filter(id=user.id).exists():
                raise PermissionDenied("You can only manage files for your courses.")
            return
        if user.role == User.Role.STUDENT:
            if not self._can_student_edit_submission(user, submission):
                raise PermissionDenied("You do not have permission to upload/delete files for this submission.")
            if submission.approval_status != Submission.ApprovalStatus.APPROVED:
                raise PermissionDenied("Files can be managed only after request approval.")
            if getattr(submission, "feedback_grade", None):
                raise PermissionDenied("Files cannot be changed after marking.")
            if submission.coursework.lock_at_due_time and timezone.now() > submission.coursework.deadline:
                raise PermissionDenied("Submission is locked because due time has passed.")
            return
        raise PermissionDenied("You do not have permission to manage files.")

    def _ensure_file_access(self, user, submission):
        if user.role == User.Role.SUPER_ADMIN:
            return
        if user.role == User.Role.TEACHER and self._teacher_can_manage_course(user, submission.coursework.course_id):
            return
        if user.role == User.Role.STUDENT and self._can_student_edit_submission(user, submission):
            return
        raise PermissionDenied("You do not have permission to view this file.")

    def _resolve_submission_file(self, submission, file_id):
        if not file_id:
            return None
        target = submission.submission_files.filter(id=file_id).first()
        if target:
            return target
        return (
            SubmissionFile.objects.filter(id=file_id, submission__in=sibling_submission_qs(submission))
            .select_related("submission")
            .first()
        )

    def _serve_submission_file(self, request, file_id, as_attachment):
        submission = self.get_object()
        self._ensure_file_access(request.user, submission)
        target = self._resolve_submission_file(submission, file_id)
        if not target:
            return Response({"detail": "File not found."}, status=status.HTTP_404_NOT_FOUND)
        try:
            response = file_response_for_instance(target, as_attachment=as_attachment)
        except ValidationError as exc:
            detail = exc.detail[0] if isinstance(exc.detail, (list, tuple)) else exc.detail
            return Response({"detail": str(detail)}, status=status.HTTP_400_BAD_REQUEST)
        if not response:
            return Response({"detail": "File not found."}, status=status.HTTP_404_NOT_FOUND)
        return response

    def _sync_primary_file_from_uploaded_files(self, submission):
        latest = submission.submission_files.order_by("-uploaded_at", "-created_at").first()
        if latest:
            if latest.file:
                submission.file = latest.file.name
            submission.submitted_at = latest.uploaded_at
        else:
            submission.file = None
        submission.save()

    @action(detail=True, methods=["post"])
    def upload_files(self, request, pk=None):
        submission = self.get_object()
        self._ensure_upload_permission(request.user, submission)

        files = request.FILES.getlist("files")
        if not files and request.FILES.get("file"):
            files = [request.FILES["file"]]
        if not files:
            return Response({"detail": "No files provided."}, status=status.HTTP_400_BAD_REQUEST)

        created = []
        for file_obj in files:
            try:
                validate_upload(file_obj)
            except ValidationError as exc:
                detail = exc.detail[0] if isinstance(exc.detail, (list, tuple)) else exc.detail
                return Response({"detail": str(detail)}, status=status.HTTP_400_BAD_REQUEST)
            row = SubmissionFile(
                submission=submission,
                uploaded_by=request.user,
                uploaded_at=timezone.now(),
            )
            store_upload(row, file_obj, folder=f"mba-portal/submissions/{submission.id}")
            row.save()
            created.append(row)
        self._sync_primary_file_from_uploaded_files(submission)
        submission.refresh_from_db()
        actor = request.user.get_full_name().strip() or request.user.username
        title = f"{submission.coursework.course.code} — {submission.coursework.title}"
        notify_event(
            list(submission.coursework.course.teachers.filter(is_active=True)),
            f"{actor} submitted {len(created)} file(s) for {title}.",
        )
        self._notify_submission_peers(
            submission,
            f"{actor} submitted {len(created)} file(s) for {submission.coursework.title}.",
        )
        return Response(
            {
                "submission": self.get_serializer(submission).data,
                "uploaded_count": len(created),
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"])
    def delete_file(self, request, pk=None):
        submission = self.get_object()
        self._ensure_upload_permission(request.user, submission)
        file_id = request.data.get("file_id") or request.query_params.get("file_id")
        if not file_id:
            return Response({"detail": "file_id is required."}, status=status.HTTP_400_BAD_REQUEST)

        target = self._resolve_submission_file(submission, file_id)
        if not target:
            return Response({"detail": "File not found."}, status=status.HTTP_404_NOT_FOUND)

        owner = target.submission
        delete_stored_file(target)
        target.delete()
        self._sync_primary_file_from_uploaded_files(owner)
        submission.refresh_from_db()
        return Response(
            {
                "submission": self.get_serializer(submission).data,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["get"], url_path="files/(?P<file_id>[^/.]+)/view")
    def view_uploaded_file(self, request, pk=None, file_id=None):
        return self._serve_submission_file(request, file_id, as_attachment=False)

    @action(detail=True, methods=["get"], url_path="files/(?P<file_id>[^/.]+)/download")
    def download_uploaded_file(self, request, pk=None, file_id=None):
        return self._serve_submission_file(request, file_id, as_attachment=True)

    @action(detail=True, methods=["post"])
    def rename_file(self, request, pk=None):
        submission = self.get_object()
        self._ensure_upload_permission(request.user, submission)
        file_id = request.data.get("file_id")
        title = str(request.data.get("title") or "").strip()
        if not file_id:
            return Response({"detail": "file_id is required."}, status=status.HTTP_400_BAD_REQUEST)
        if not title:
            return Response({"detail": "File name is required."}, status=status.HTTP_400_BAD_REQUEST)
        target = self._resolve_submission_file(submission, file_id)
        if not target:
            return Response({"detail": "File not found."}, status=status.HTTP_404_NOT_FOUND)
        try:
            apply_file_display_name(target, title)
        except ValidationError as exc:
            detail = exc.detail[0] if isinstance(exc.detail, (list, tuple)) else exc.detail
            return Response({"detail": str(detail)}, status=status.HTTP_400_BAD_REQUEST)
        submission.refresh_from_db()
        return Response({"submission": self.get_serializer(submission).data}, status=status.HTTP_200_OK)

    def perform_update(self, serializer):
        submission = self.get_object()
        user = self.request.user
        if user.role in [User.Role.SUPER_ADMIN, User.Role.TEACHER]:
            serializer.save()
            return
        if user.role == User.Role.STUDENT and self._can_student_edit_submission(user, submission):
            saved = serializer.save()
            actor = user.get_full_name().strip() or user.username
            self._notify_submission_peers(
                saved,
                f"{actor} updated the request for {saved.coursework.title}.",
            )
            return
        raise PermissionDenied("You do not have permission to update this submission.")

    def perform_destroy(self, instance):
        user = self.request.user
        if user.role in [User.Role.SUPER_ADMIN, User.Role.TEACHER]:
            instance.delete()
            return
        if user.role == User.Role.STUDENT and self._can_student_edit_submission(user, instance):
            instance.delete()
            return
        raise PermissionDenied("You do not have permission to delete this submission.")


class FeedbackGradeViewSet(AuditLogMixin, viewsets.ModelViewSet):
    queryset = FeedbackGrade.objects.select_related("submission", "teacher", "overridden_by")
    serializer_class = FeedbackGradeSerializer
    filterset_fields = ["teacher", "submission__coursework__course"]
    search_fields = ["feedback", "submission__coursework__title", "submission__student__username"]
    ordering_fields = ["updated_at", "created_at"]

    def get_permissions(self):
        return [IsTeacherOrAdmin()]

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        if user.role == User.Role.TEACHER:
            return queryset.filter(submission__coursework__course__teachers=user)
        return queryset

    def _ensure_group_member_submissions(self, submission):
        if not submission.group_id:
            return [submission]

        accepted_member_ids = list(
            GroupMember.objects.filter(group_id=submission.group_id, accepted=True).values_list("student_id", flat=True)
        )
        existing_by_student = {
            item.student_id: item
            for item in Submission.objects.filter(coursework=submission.coursework, group_id=submission.group_id)
            if item.student_id
        }

        to_create = []
        for student_id in accepted_member_ids:
            if student_id in existing_by_student:
                continue
            clone = Submission(
                coursework=submission.coursework,
                student_id=student_id,
                group_id=submission.group_id,
                requested_member_ids=submission.requested_member_ids or [],
                topic=submission.topic or "",
                submitted_at=submission.submitted_at,
                file=submission.file.name if submission.file else None,
                is_late=submission.is_late,
                status=submission.status,
                approval_status=submission.approval_status,
                version=submission.version,
            )
            to_create.append(clone)

        if to_create:
            Submission.objects.bulk_create(to_create)

        return list(Submission.objects.filter(coursework=submission.coursework, group_id=submission.group_id))

    def _ensure_member_request_submissions(self, submission):
        participant_ids = set(submission.requested_member_ids or [])
        if submission.student_id:
            participant_ids.add(submission.student_id)
        if not participant_ids:
            return [submission]

        request_topic = (submission.topic or "").strip()
        request_member_ids = set(submission.requested_member_ids or [])

        candidates = Submission.objects.filter(coursework=submission.coursework, group__isnull=True)
        matching_rows = []
        for item in candidates:
            item_topic = (item.topic or "").strip()
            item_member_ids = set(item.requested_member_ids or [])
            if item_topic == request_topic and item_member_ids == request_member_ids:
                matching_rows.append(item)

        existing_by_student = {item.student_id: item for item in matching_rows if item.student_id}
        to_create = []
        for student_id in participant_ids:
            if student_id in existing_by_student:
                continue
            to_create.append(
                Submission(
                    coursework=submission.coursework,
                    student_id=student_id,
                    group_id=None,
                    requested_member_ids=submission.requested_member_ids or [],
                    topic=submission.topic or "",
                    submitted_at=submission.submitted_at,
                    file=submission.file.name if submission.file else None,
                    is_late=submission.is_late,
                    status=submission.status,
                    approval_status=submission.approval_status,
                    version=submission.version,
                )
            )
        if to_create:
            Submission.objects.bulk_create(to_create)

        refreshed = Submission.objects.filter(coursework=submission.coursework, group__isnull=True)
        result = []
        for item in refreshed:
            item_topic = (item.topic or "").strip()
            item_member_ids = set(item.requested_member_ids or [])
            if item_topic == request_topic and item_member_ids == request_member_ids and item.student_id in participant_ids:
                result.append(item)
        return result or [submission]

    def _requested_scope(self):
        scope = self.request.query_params.get("scope") or self.request.data.get("scope")
        return "group" if scope == "group" else "single"

    def _requested_target_student_id(self):
        raw_value = self.request.query_params.get("target_student_id") or self.request.data.get("target_student_id")
        if raw_value in (None, ""):
            return None

    def _effective_scope_from_values(self, submission, scope, target_student_id):
        requested_scope = "group" if scope == "group" else "single"
        if requested_scope == "group":
            return "group"
        has_explicit_target = target_student_id is not None
        is_collaborative = bool(submission.group_id) or bool(submission.requested_member_ids)
        if not has_explicit_target and is_collaborative:
            return "group"
        return "single"
        try:
            return int(raw_value)
        except (TypeError, ValueError):
            return None

    def _effective_scope(self, submission):
        return self._effective_scope_from_values(
            submission,
            self._requested_scope(),
            self._requested_target_student_id(),
        )

    def _resolve_target_submission_for_values(self, submission, target_student_id):
        if not target_student_id:
            return submission
        if submission.student_id == target_student_id:
            return submission
        if not submission.group_id:
            same_request_rows = self._ensure_member_request_submissions(submission)
            for item in same_request_rows:
                if item.student_id == target_student_id:
                    return item

            return Submission.objects.create(
                coursework=submission.coursework,
                student_id=target_student_id,
                group_id=None,
                requested_member_ids=submission.requested_member_ids or [],
                topic=submission.topic or "",
                submitted_at=submission.submitted_at,
                file=submission.file.name if submission.file else None,
                is_late=submission.is_late,
                status=submission.status,
                approval_status=submission.approval_status,
                version=submission.version,
            )
        group_submissions = self._ensure_group_member_submissions(submission)
        for item in group_submissions:
            if item.student_id == target_student_id:
                return item
        return submission

    def _resolve_target_submission(self, submission):
        return self._resolve_target_submission_for_values(submission, self._requested_target_student_id())

    def _scope_targets_from_values(self, submission, scope, target_student_id):
        if self._effective_scope_from_values(submission, scope, target_student_id) != "group":
            return [submission]
        if submission.group_id:
            return self._ensure_group_member_submissions(submission)
        return self._ensure_member_request_submissions(submission)

    def _scope_targets(self, submission):
        return self._scope_targets_from_values(
            submission,
            self._requested_scope(),
            self._requested_target_student_id(),
        )

    def create(self, request, *args, **kwargs):
        incoming_submission_id = request.data.get("submission")
        if not incoming_submission_id:
            return super().create(request, *args, **kwargs)

        try:
            base_submission = Submission.objects.get(pk=incoming_submission_id)
        except Submission.DoesNotExist:
            return super().create(request, *args, **kwargs)

        target_submission = self._resolve_target_submission(base_submission)
        payload = request.data.copy()
        payload["submission"] = target_submission.id

        existing_feedback = FeedbackGrade.objects.filter(submission=target_submission).first()
        if existing_feedback:
            serializer = self.get_serializer(existing_feedback, data=payload, partial=True)
            serializer.is_valid(raise_exception=True)
            self.perform_update(serializer)
            self.create_audit_log(
                request,
                "feedback_updated",
                existing_feedback,
                {"marks": str(serializer.validated_data.get("marks", existing_feedback.marks))},
            )
            return Response(serializer.data, status=status.HTTP_200_OK)

        serializer = self.get_serializer(data=payload)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)

    def _propagate_group_feedback(self, feedback):
        submission = feedback.submission
        if self._effective_scope(submission) != "group":
            return

        group_submissions = self._scope_targets(submission)
        for item in group_submissions:
            if item.id == submission.id:
                continue
            FeedbackGrade.objects.update_or_create(
                submission=item,
                defaults={
                    "teacher": feedback.teacher,
                    "feedback": feedback.feedback,
                    "marks": feedback.marks,
                    "overridden_by": feedback.overridden_by,
                    "override_reason": feedback.override_reason,
                },
            )

    def perform_create(self, serializer):
        target_submission = self._resolve_target_submission(serializer.validated_data["submission"])
        feedback, _created = FeedbackGrade.objects.update_or_create(
            submission=target_submission,
            defaults={
                "teacher": self.request.user,
                "feedback": serializer.validated_data.get("feedback", ""),
                "marks": serializer.validated_data["marks"],
                "overridden_by": serializer.validated_data.get("overridden_by"),
                "override_reason": serializer.validated_data.get("override_reason", ""),
            },
        )
        self._propagate_group_feedback(feedback)
        self.create_audit_log(self.request, "feedback_created", feedback, {"marks": str(feedback.marks)})

        targets = self._scope_targets(feedback.submission)
        students = [item.student for item in targets if item.student_id]
        push_notifications(
            students,
            f"Grade published: {feedback.submission.coursework.title}",
            f"You received {feedback.marks}/{feedback.submission.coursework.max_marks}.",
        )

    def perform_update(self, serializer):
        feedback = serializer.save()
        self._propagate_group_feedback(feedback)

    @action(detail=False, methods=["post"])
    def bulk_upsert(self, request):
        items = request.data.get("items") or []
        if not isinstance(items, list) or not items:
            return Response({"detail": "items list is required."}, status=status.HTTP_400_BAD_REQUEST)

        user = request.user
        teacher_course_ids = (
            set(user.teaching_courses.values_list("id", flat=True))
            if user.role == User.Role.TEACHER
            else None
        )
        requested_ids = [item.get("submission") for item in items if item.get("submission")]
        submissions_by_id = {
            submission.id: submission
            for submission in Submission.objects.select_related("coursework__course").filter(id__in=requested_ids)
        }

        updated_count = 0
        errors = []
        for index, item in enumerate(items):
            submission_id = item.get("submission")
            submission = submissions_by_id.get(submission_id)
            if not submission:
                errors.append({"index": index, "submission": submission_id, "detail": "Submission not found."})
                continue
            if teacher_course_ids is not None and submission.coursework.course_id not in teacher_course_ids:
                errors.append({"index": index, "submission": submission_id, "detail": "Not allowed for this course."})
                continue

            raw_marks = item.get("marks")
            try:
                marks_value = Decimal(str(raw_marks))
            except (InvalidOperation, TypeError):
                errors.append({"index": index, "submission": submission_id, "detail": "Invalid marks value."})
                continue
            if marks_value > submission.coursework.max_marks:
                errors.append(
                    {
                        "index": index,
                        "submission": submission_id,
                        "detail": f"Marks cannot exceed {submission.coursework.max_marks}.",
                    }
                )
                continue

            scope = str(item.get("scope") or "single").strip().lower()
            target_student_id = item.get("target_student_id")
            try:
                target_student_id = int(target_student_id) if target_student_id not in [None, ""] else None
            except (TypeError, ValueError):
                target_student_id = None

            target_submission = self._resolve_target_submission_for_values(submission, target_student_id)
            feedback_obj, _ = FeedbackGrade.objects.update_or_create(
                submission=target_submission,
                defaults={
                    "teacher": request.user,
                    "feedback": item.get("feedback", "") or "",
                    "marks": marks_value,
                },
            )

            targets = self._scope_targets_from_values(target_submission, scope, target_student_id)
            if len(targets) > 1:
                for peer in targets:
                    if peer.id == target_submission.id:
                        continue
                    FeedbackGrade.objects.update_or_create(
                        submission=peer,
                        defaults={
                            "teacher": request.user,
                            "feedback": feedback_obj.feedback,
                            "marks": feedback_obj.marks,
                        },
                    )
            students = [item.student for item in targets if item.student_id]
            push_notifications(
                students,
                f"Grade published: {target_submission.coursework.title}",
                f"You received {marks_value}/{target_submission.coursework.max_marks}.",
            )
            updated_count += 1

        return Response(
            {
                "updated_count": updated_count,
                "error_count": len(errors),
                "errors": errors,
            },
            status=status.HTTP_200_OK,
        )
