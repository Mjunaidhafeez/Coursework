import {
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputLabel,
  Menu,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import DownloadRoundedIcon from "@mui/icons-material/DownloadRounded";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";

import api from "../../api/client";
import CompactTabs from "../../components/shared/CompactTabs";
import ListingPage from "../../components/shared/ListingPage";
import MultiFilterSelect from "../../components/shared/MultiFilterSelect";
import { PersonNameCell } from "../../components/shared/PersonAvatar";
import SearchToolbar from "../../components/shared/SearchToolbar";
import { useAuth } from "../../context/AuthContext";
import { useUi } from "../../context/UiContext";
import { ENDPOINTS } from "../../api/endpoints";
import usePaginatedQuery from "../../hooks/usePaginatedQuery";
import { fetchFeedbackBySubmissionMap } from "../../utils/feedback";
import { formatDate, formatDueShort, formatMarks } from "../../utils/format";
import { shallowEqualObjects } from "../../utils/object";
import { downloadSubmissionFile, filesWithOwner, hasSubmissionFile, openSubmissionFilePreview } from "../../utils/submissionFiles";
import { resolveSubmissionMembers } from "../../utils/submissionMembers";
import { STATUS_CHIP, STUDENT_STATUS_OPTIONS, getStudentStatus } from "../../utils/submissionWorkflow";
import { exportTable } from "../../utils/export";
import { confirmDelete } from "../../utils/confirm";
import { leadIdFromGroup, rosterMembers } from "../../utils/groupForm";
import {
  buildCourseworkTypeOptions,
  normalizeCourseworkType,
  SUBMISSION_TYPE_OPTIONS,
  uniqueCourseSemesters,
  uniqueCourseTeachers,
} from "../../utils/courseworkOptions";
import { closedSortKey, isAssessmentOpen, sortAssessmentTitlesByWindow, upcomingSortKey } from "../../utils/assessmentWindow";

const FLAG_FILTER_OPTIONS = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];

const matchesFlagFilter = (selected = [], flag) => {
  if (!selected.length) return true;
  if (selected.includes("yes") && flag) return true;
  if (selected.includes("no") && !flag) return true;
  return false;
};

const compareByRollNo = (a, b) => {
  const rollA = String(a.student_roll_no || a.rollNo || "").trim();
  const rollB = String(b.student_roll_no || b.rollNo || "").trim();
  if (rollA && rollB) {
    return rollA.localeCompare(rollB, undefined, { numeric: true, sensitivity: "base" });
  }
  if (rollA) return -1;
  if (rollB) return 1;
  return String(a.student_name || a.group_name || "").localeCompare(String(b.student_name || b.group_name || ""), undefined, {
    sensitivity: "base",
  });
};

const courseworkForTitle = (title, courseworkGroup, courseworkById) =>
  courseworkById?.[String(courseworkGroup?.[title]?.[0]?.coursework)];

const uniqueMemberCount = (values = []) =>
  new Set(values.map((value) => String(value || "").trim()).filter(Boolean)).size;

const getRowMemberCount = (item, groupsById = {}) => {
  if (!item) return 0;
  if (item.group) {
    const roster = rosterMembers(groupsById[String(item.group)]);
    if (roster.length) return roster.length;
    const fromDetails = uniqueMemberCount((item.group_member_details || []).map((member) => member.id || member.student));
    if (fromDetails) return fromDetails;
    const fromIds = uniqueMemberCount(item.group_member_ids);
    if (fromIds) return fromIds;
    return uniqueMemberCount((item.group_member_rows || []).map((row) => row.student || row.student_id));
  }
  if (item.is_topic_not_submitted) return 0;
  const requested = (item.requested_member_details || []).length
    || (item.requested_member_ids || []).length
    || (item.requested_member_names || []).length;
  const listedMembers = (item.group_member_rows || []).length;
  if (!requested && !listedMembers) return 0;
  const selfIncluded = (item.requested_member_ids || []).map(String).includes(String(item.student || ""));
  return Math.max(listedMembers + 1, requested ? requested + (selfIncluded ? 0 : 1) : 0);
};

const canShowMembersButton = (item, groupsById = {}) => getRowMemberCount(item, groupsById) > 1;

const orderApprovalRows = (rows = []) =>
  [...rows].sort((a, b) => {
    const aGroup = a.group || a.is_request_group ? 0 : 1;
    const bGroup = b.group || b.is_request_group ? 0 : 1;
    if (aGroup !== bGroup) return aGroup - bGroup;
    if (aGroup === 0 && bGroup === 0) {
      return String(a.group_name || a.student_name || "").localeCompare(String(b.group_name || b.student_name || ""), undefined, { sensitivity: "base" });
    }
    return compareByRollNo(a, b);
  });

const withLeadRequestDecision = (lead, row) => {
  const leadStatus = String(lead?.approval_status || "").toLowerCase();
  if ((leadStatus !== "approved" && leadStatus !== "rejected") || row?.is_marked) return row;
  return {
    ...row,
    approval_status: lead.approval_status,
    is_topic_not_submitted: false,
  };
};

const getExpandableMemberRows = (item, groupsById = {}) => {
  if (!item) return [];
  const leadId = String(item.student || "");
  const byStudent = new Map();
  const sharedRequest = {
    approval_status: item.approval_status,
    is_topic_not_submitted: Boolean(item.is_topic_not_submitted),
  };
  (item.group_member_rows || []).forEach((row) => {
    const key = String(row.student || row.student_id || "");
    if (!key || key === leadId) return;
    byStudent.set(key, {
      ...withLeadRequestDecision(item, row),
      force_individual_row: true,
      is_member_expand_row: true,
    });
  });
  if (item.group) {
    const addRosterMember = (member, studentKey) => {
      const key = String(studentKey || "");
      if (!key || key === leadId || byStudent.has(key)) return;
      byStudent.set(key, withLeadRequestDecision(item, {
        id: `member-${item.coursework}-${key}`,
        submission_id: null,
        coursework: item.coursework,
        student: member.student || member.id || key,
        student_name: member.student_name || member.student_display || member.name || `Student #${key}`,
        student_roll_no: member.student_roll_no || member.roll_no || "-",
        group: item.group,
        group_name: item.group_name,
        ...sharedRequest,
        force_individual_row: true,
        synthetic_member_row: true,
        is_member_expand_row: true,
      }));
    };
    rosterMembers(groupsById[String(item.group)]).forEach((member) => addRosterMember(member, member.student));
    (item.group_member_details || []).forEach((member) => addRosterMember(member, member.id || member.student));
  }
  (item.requested_member_details || []).forEach((member) => {
    const key = String(member.student_id || member.student || member.id || "");
    if (!key || key === leadId || byStudent.has(key)) return;
    byStudent.set(key, withLeadRequestDecision(item, {
      id: `req-${item.coursework}-${key}`,
      submission_id: member.submission_id || null,
      coursework: item.coursework,
      student: member.student_id || member.student || member.id,
      student_name: member.name || member.student_name || `Student #${key}`,
      student_roll_no: member.roll_no || member.student_roll_no || "-",
      ...sharedRequest,
      force_individual_row: true,
      synthetic_member_row: true,
      is_member_expand_row: true,
    }));
  });
  return [...byStudent.values()].sort(compareByRollNo);
};

const getDisplayedSubmittedAt = (item) => {
  if (!item || item.is_topic_not_submitted) return null;
  if (hasSubmissionFile(item) || item.last_file_updated_at) return item.last_file_updated_at || item.submitted_at;
  if (String(item.topic || "").trim()) return item.submitted_at;
  return null;
};

const rowMatchesStudentStatuses = (row, statuses = []) => {
  if (!statuses.length) return true;
  return statuses.includes(getStudentStatus(row));
};

const rowMatchesSearch = (row, searchValue) => {
  const query = String(searchValue || "").trim().toLowerCase();
  if (!query) return true;
  return [row.student_name, row.group_name, row.topic, row.student_roll_no, row.coursework_title]
    .some((value) => String(value || "").toLowerCase().includes(query));
};

const toWaitingDisplayRow = (entry) => ({
  id: `missing-${entry.courseworkId}-${entry.rollNo}-${entry.studentName}`,
  submission_id: null,
  coursework: entry.courseworkId,
  coursework_title: entry.courseworkTitle,
  topic: "",
  student: entry.studentId,
  student_name: entry.studentName,
  student_roll_no: entry.rollNo || "-",
  group_name: "",
  approval_status: "pending",
  status: "not_submitted",
  submitted_at: null,
  file: null,
  is_marked: false,
  is_topic_not_submitted: true,
  course: entry.courseId,
  course_title: entry.courseTitle,
});

const pickRequestSender = (rows = []) =>
  [...rows].sort((a, b) => {
    const aFile = a.file ? 1 : 0;
    const bFile = b.file ? 1 : 0;
    if (bFile !== aFile) return bFile - aFile;
    return new Date(b.submitted_at || b.created_at || 0).getTime() - new Date(a.submitted_at || a.created_at || 0).getTime();
  })[0];

const pickGroupLeadRow = (groupRows = [], group = {}) => {
  const leadId = leadIdFromGroup(group);
  if (leadId) {
    const leadRow = groupRows.find((row) => String(row.student) === String(leadId));
    if (leadRow) return leadRow;
  }
  return groupRows.find((row) => row.is_request_sender) || pickRequestSender(groupRows) || groupRows[0];
};

const pickFileSourceRow = (rows = []) =>
  [...rows].sort((a, b) => {
    const aFile = hasSubmissionFile(a) ? 1 : 0;
    const bFile = hasSubmissionFile(b) ? 1 : 0;
    if (bFile !== aFile) return bFile - aFile;
    return new Date(b.last_file_updated_at || b.submitted_at || 0).getTime()
      - new Date(a.last_file_updated_at || a.submitted_at || 0).getTime();
  })[0];

const toDisplayLead = (lead, rows, extra = {}) => {
  const fileRow = pickFileSourceRow(rows);
  const topicRow = rows.find((row) => String(row.topic || "").trim()) || lead;
  return {
    ...lead,
    submission_id: lead.id,
    file_source_id: fileRow?.id || lead.id,
    topic: topicRow?.topic || lead.topic || "",
    file: fileRow?.file ?? lead.file,
    submitted_files: filesWithOwner(fileRow?.submitted_files || lead.submitted_files, fileRow?.id || lead.id),
    last_file_updated_at: fileRow?.last_file_updated_at || lead.last_file_updated_at,
    is_group_lead_row: true,
    is_request_sender: true,
    ...extra,
  };
};

const buildSubmissionDisplayRows = (sourceRows = [], groupsById = {}) => {
  const nonGroupSource = sourceRows.filter((row) => !row.group);
  const requestClusters = [];
  const soloSource = [];
  nonGroupSource.forEach((row) => {
    const ids = new Set((row.requested_member_ids || []).map(String).filter(Boolean));
    if (row.student) ids.add(String(row.student));
    if (!(row.requested_member_ids || []).length || ids.size <= 1) {
      soloSource.push(row);
      return;
    }
    const keys = [...ids].map((id) => `${row.coursework}|${id}`);
    const matches = requestClusters.filter((cluster) => keys.some((key) => cluster.keys.has(key)));
    if (!matches.length) {
      requestClusters.push({ keys: new Set(keys), rows: [row] });
      return;
    }
    const [first, ...rest] = matches;
    keys.forEach((key) => first.keys.add(key));
    first.rows.push(row);
    rest.forEach((cluster) => {
      cluster.keys.forEach((key) => first.keys.add(key));
      first.rows.push(...cluster.rows);
      requestClusters.splice(requestClusters.indexOf(cluster), 1);
    });
  });
  const requestLeadRows = requestClusters.map((cluster) => {
    const rows = cluster.rows;
    const sender = pickRequestSender(
      rows.filter((row) => {
        const requestedIds = (row.requested_member_ids || []).map(String);
        return requestedIds.length > 0 && !requestedIds.includes(String(row.student || ""));
      })
    ) || pickRequestSender(rows) || rows[0];
    const detailById = new Map();
    rows.forEach((row) => {
      (row.requested_member_details || []).forEach((member) => {
        const id = String(member.student_id || member.student || member.id || "");
        if (id && id !== String(sender.student) && !detailById.has(id)) detailById.set(id, member);
      });
    });
    const memberRows = rows
      .filter((row) => String(row.id) !== String(sender.id))
      .map((row) => ({ ...row, submission_id: row.id }))
      .sort(compareByRollNo);
    return toDisplayLead(sender, rows, {
      requested_member_ids: [...detailById.keys(), ...memberRows.map((row) => row.student)].filter((id, index, list) => (
        id && list.findIndex((item) => String(item) === String(id)) === index && String(id) !== String(sender.student)
      )),
      requested_member_details: [...detailById.values()],
      group_member_rows: memberRows,
      is_request_group: true,
    });
  });
  const claimedStudents = new Set();
  requestLeadRows.forEach((lead) => {
    claimedStudents.add(`${lead.coursework}-${lead.student}`);
    (lead.requested_member_ids || []).forEach((memberId) => claimedStudents.add(`${lead.coursework}-${memberId}`));
    (lead.group_member_rows || []).forEach((member) => claimedStudents.add(`${lead.coursework}-${member.student || member.student_id}`));
  });
  const soloRows = soloSource
    .filter((row) => !claimedStudents.has(`${row.coursework}-${row.student}`))
    .map((row) => ({ ...row, submission_id: row.id, is_request_sender: false }));
  const nonGroupRows = [...requestLeadRows, ...soloRows].sort(compareByRollNo);

  const groupedRowsMap = new Map();
  sourceRows
    .filter((row) => !!row.group)
    .forEach((row) => {
      const key = `${row.coursework}-${row.group}`;
      if (!groupedRowsMap.has(key)) groupedRowsMap.set(key, []);
      groupedRowsMap.get(key).push(row);
    });

  const groupLeadRows = [];
  groupedRowsMap.forEach((groupRows) => {
    const group = groupsById[String(groupRows[0].group)] || {};
    const lead = pickGroupLeadRow(groupRows, group);
    const memberRows = groupRows.map((row) => ({ ...row, submission_id: row.id })).sort(compareByRollNo);
    groupLeadRows.push(toDisplayLead(lead, groupRows, {
      group_name: group.name || lead.group_name,
      group_member_rows: memberRows,
    }));
  });
  groupLeadRows.sort((a, b) => String(a.group_name || "").localeCompare(String(b.group_name || ""), undefined, { sensitivity: "base" }));

  return [...groupLeadRows, ...nonGroupRows];
};

const groupRowsByCourseAndCoursework = (rows, courseworksMeta, courses) => {
  const courseworkById = {};
  courseworksMeta.forEach((cw) => {
    courseworkById[cw.id] = cw;
  });
  const courseById = {};
  courses.forEach((course) => {
    courseById[course.id] = course;
  });

  const grouped = {};
  rows.forEach((row) => {
    const cw = courseworkById[row.coursework];
    const courseTitle = cw ? (courseById[cw.course]?.title || `Course ${cw.course}`) : "Unmapped Course";
    const courseworkTitle = row.coursework_title || cw?.title || `Assessment #${row.coursework}`;
    if (!grouped[courseTitle]) grouped[courseTitle] = {};
    if (!grouped[courseTitle][courseworkTitle]) grouped[courseTitle][courseworkTitle] = [];
    grouped[courseTitle][courseworkTitle].push(row);
  });
  Object.keys(grouped).forEach((courseTitle) => {
    Object.keys(grouped[courseTitle]).forEach((courseworkTitle) => {
      grouped[courseTitle][courseworkTitle] = orderApprovalRows(grouped[courseTitle][courseworkTitle]);
    });
  });
  return grouped;
};

const SubmissionsPage = () => {
  const { user } = useAuth();
  const { notify, isGlobalLoading } = useUi();
  const isAdminApprovalsView = user?.role === "super_admin";
  const [statusFilter, setStatusFilter] = useState("");
  const [viewMode, setViewMode] = useState("opening");
  const [selectedCourseIds, setSelectedCourseIds] = useState([]);
  const [selectedAssessmentIds, setSelectedAssessmentIds] = useState([]);
  const [selectedGroupIds, setSelectedGroupIds] = useState([]);
  const [selectedStatusFilters, setSelectedStatusFilters] = useState([]);
  const [selectedSemesterIds, setSelectedSemesterIds] = useState([]);
  const [selectedTeacherNames, setSelectedTeacherNames] = useState([]);
  const [selectedTypeFilters, setSelectedTypeFilters] = useState([]);
  const [selectedModeFilters, setSelectedModeFilters] = useState([]);
  const [selectedFileFilters, setSelectedFileFilters] = useState([]);
  const [selectedLateFilters, setSelectedLateFilters] = useState([]);
  const [selectedTopicFilters, setSelectedTopicFilters] = useState([]);
  const [exportMenu, setExportMenu] = useState(null);
  const [selectedCourseworkByCourse, setSelectedCourseworkByCourse] = useState({});
  const [actionMenu, setActionMenu] = useState({ anchor: null, item: null, idx: 0 });
  const [bulkActionByCourse, setBulkActionByCourse] = useState({});
  const [courseworksMeta, setCourseworksMeta] = useState([]);
  const [courses, setCourses] = useState([]);
  const [enrollments, setEnrollments] = useState([]);
  const [groupsById, setGroupsById] = useState({});
  const [submissionIndexRows, setSubmissionIndexRows] = useState([]);
  const [memberDialogOpen, setMemberDialogOpen] = useState(false);
  const [memberDialogTitle, setMemberDialogTitle] = useState("");
  const [memberDialogItems, setMemberDialogItems] = useState([]);
  const [memberDialogCourseworkId, setMemberDialogCourseworkId] = useState("");
  const [memberDialogSource, setMemberDialogSource] = useState(null);
  const [feedbackBySubmission, setFeedbackBySubmission] = useState({});
  const [feedbackDraftBySubmission, setFeedbackDraftBySubmission] = useState({});
  const [feedbackSavingBySubmission, setFeedbackSavingBySubmission] = useState({});
  const [openCourses, setOpenCourses] = useState({});
  const [openCourseworks, setOpenCourseworks] = useState({});
  const [openGroupRows, setOpenGroupRows] = useState({});
  const [selectedSubmissionIds, setSelectedSubmissionIds] = useState({});
  const [bulkMarks, setBulkMarks] = useState("");
  const [bulkFeedback, setBulkFeedback] = useState("");
  const [bulkSavingMarks, setBulkSavingMarks] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkRejecting, setBulkRejecting] = useState(false);
  const [savingAllMarks, setSavingAllMarks] = useState(false);
  const bulkApproveLockRef = useRef(false);
  const bulkSaveLockRef = useRef(false);
  const bulkDeleteLockRef = useRef(false);
  const bulkRejectLockRef = useRef(false);
  const resultsSectionRef = useRef(null);
  const hasMountedRef = useRef(false);
  const [workflowCounts, setWorkflowCounts] = useState({
    request_pending: 0,
    ready_for_upload: 0,
    file_submitted: 0,
    marked: 0,
    request_rejected: 0,
  });

  const queryFn = async ({ search, page, pageSize }) => {
    const params = new URLSearchParams();
    params.append("ordering", "student__username");
    if (search) params.append("search", search);
    if (statusFilter) params.append("status", statusFilter);
    params.append("page", String(page));
    params.append("page_size", String(pageSize));
    const { data } = await api.get(`${ENDPOINTS.submissions}?${params.toString()}`);
    return data;
  };

  const { rows, search, setSearch, loading, runSearch, resetSearch, setRows, loadData } =
    usePaginatedQuery({ queryFn, dependencies: [statusFilter] });

  const courseworkById = useMemo(() => {
    const map = {};
    courseworksMeta.forEach((item) => {
      map[String(item.id)] = item;
    });
    return map;
  }, [courseworksMeta]);

  const loadFeedbackMap = async () => {
    setFeedbackBySubmission(await fetchFeedbackBySubmissionMap(api, ENDPOINTS, 2000));
  };

  const loadWorkflowCounts = async () => {
    const states = ["request_pending", "ready_for_upload", "file_submitted", "marked", "request_rejected"];
    const results = await Promise.all(
      states.map(async (state) => {
        const params = new URLSearchParams();
        params.append("workflow_state", state);
        if (statusFilter) params.append("status", statusFilter);
        params.append("page", "1");
        params.append("page_size", "1");
        const { data } = await api.get(`${ENDPOINTS.submissions}?${params.toString()}`);
        return { state, count: data.count || 0 };
      })
    );
    const next = {
      request_pending: 0,
      ready_for_upload: 0,
      file_submitted: 0,
      marked: 0,
      request_rejected: 0,
    };
    results.forEach(({ state, count }) => {
      next[state] = count;
    });
    setWorkflowCounts(next);
  };

  const loadSubmissionIndexRows = async () => {
    const params = new URLSearchParams();
    params.append("ordering", "student__username");
    if (statusFilter) params.append("status", statusFilter);
    params.append("page", "1");
    params.append("page_size", "3000");
    const { data } = await api.get(`${ENDPOINTS.submissions}?${params.toString()}`);
    setSubmissionIndexRows(data.results || []);
  };

  useEffect(() => {
    const loadMeta = async () => {
      const [cwRes, courseRes, groupsRes] = await Promise.all([
        api.get(`${ENDPOINTS.courseworks}?page_size=300`),
        api.get(`${ENDPOINTS.courses}?page_size=300`),
        api.get(`${ENDPOINTS.groups}?page_size=2000&ordering=name&include_coursework_groups=true`),
      ]);
      setCourseworksMeta(cwRes.data.results || []);
      setCourses(courseRes.data.results || []);
      const groupMap = {};
      (groupsRes.data.results || []).forEach((group) => {
        groupMap[String(group.id)] = group;
      });
      setGroupsById(groupMap);
      const enrollmentsRes = await api.get(`${ENDPOINTS.enrollments}?page_size=2000`);
      setEnrollments(enrollmentsRes.data.results || []);
      const autoApproveIds = (cwRes.data.results || [])
        .filter((item) => item.auto_approve_all_students)
        .map((item) => item.id);
      if (autoApproveIds.length) {
        await Promise.all(
          autoApproveIds.map((id) => api.post(`${ENDPOINTS.courseworks}${id}/sync_auto_approve/`).catch(() => null))
        );
      }
      await Promise.all([loadFeedbackMap(), loadWorkflowCounts(), loadSubmissionIndexRows()]);
    };
    loadMeta();
  }, [statusFilter]);

  const remove = async (id) => {
    if (isAdminApprovalsView && !confirmDelete("record")) {
      return;
    }
    const prev = rows;
    setRows((curr) => curr.filter((row) => row.id !== id));
    try {
      await api.delete(`${ENDPOINTS.submissions}${id}/`);
      notify("Submission deleted");
      await Promise.all([loadData(), loadWorkflowCounts(), loadSubmissionIndexRows()]);
    } catch {
      setRows(prev);
      notify("Delete failed", "error");
    }
  };

  const getPrimarySubmissionId = (submission) => submission?.submission_id || submission?.id;
  const hasPersistedSubmission = (submission) => {
    if (!submission || submission.is_topic_not_submitted) return false;
    const id = getPrimarySubmissionId(submission);
    if (!id) return false;
    return !String(submission.id || "").startsWith("missing-");
  };
  const getRowSelectKey = (submission, idx = 0) =>
    String(getPrimarySubmissionId(submission) || submission?.id || `row-${submission?.coursework}-${submission?.student || idx}`);

  const resolveActionScope = (submission) => {
    const requestGroup = Boolean(submission?.is_request_group)
      || (
        !submission?.group
        && !submission?.force_individual_row
        && ((submission?.requested_member_ids || []).length > 0 || (submission?.requested_member_details || []).length > 0)
      );
    return (submission?.group || requestGroup) && !submission?.is_topic_not_submitted ? "group" : "single";
  };
  const resolveRowSaveScope = (submission) => {
    const isGroupRow = Boolean(submission?.group) && !submission?.force_individual_row;
    const isCollaborativeRequestRow =
      !submission?.group &&
      !submission?.force_individual_row &&
      (
        (submission?.requested_member_ids || []).length > 0 ||
        (submission?.requested_member_details || []).length > 0 ||
        (submission?.requested_member_names || []).length > 0
      );
    return selectedStatusFilters.length === 1 && selectedStatusFilters[0] === "marked"
      ? "single"
      : (isGroupRow || isCollaborativeRequestRow ? "group" : "single");
  };
  const canApproveSubmission = (submission) => ["waiting", "pending", "rejected"].includes(getStudentStatus(submission));
  const canRejectSubmission = (submission) => getStudentStatus(submission) !== "rejected";
  const canBulkMarkSubmission = (submission) => Boolean(submission);
  const canUnmarkSubmission = (submission) => getStudentStatus(submission) === "marked";
  const canSetWaiting = (submission) => getStudentStatus(submission) !== "waiting";
  const canBulkDeleteSubmission = (submission) => isAdminApprovalsView && hasPersistedSubmission(submission);
  const canShowRowDelete = (submission) => isAdminApprovalsView && hasPersistedSubmission(submission);

  const toWorkflowItem = (item, action, extra = {}) => {
    const persisted = hasPersistedSubmission(item);
    const payload = persisted
      ? { id: getPrimarySubmissionId(item), scope: resolveActionScope(item), action }
      : { coursework: item.coursework, student: item.student, action };
    return { ...payload, ...extra };
  };

  const applyWorkflow = async (items, action, options = {}) => {
    const list = (Array.isArray(items) ? items : [items]).filter(Boolean);
    if (!list.length) {
      notify(options.emptyMessage || "No students selected for this action", "warning");
      return false;
    }
    try {
      const payload = {
        items: list.map((item) => toWorkflowItem(item, action, options.extraFor?.(item) || {})),
      };
      const { data } = await api.post(`${ENDPOINTS.submissions}set_workflow/`, payload);
      const updated = Number(data?.updated_count || 0);
      const failed = Number(data?.error_count || 0);
      if (options.shouldNotify !== false) {
        notify(
          failed
            ? `${updated} updated, ${failed} failed`
            : (options.successMessage || `${updated} student(s) updated`),
          failed ? "warning" : "success"
        );
      }
      if (options.clearSelection !== false) setSelectedSubmissionIds({});
      if (options.shouldReload !== false) {
        await Promise.all([loadData(), loadFeedbackMap(), loadWorkflowCounts(), loadSubmissionIndexRows()]);
      }
      return { updated, failed, submissions: data?.submissions || [] };
    } catch (err) {
      if (options.shouldNotify !== false) {
        notify(err?.response?.data?.detail || options.failMessage || "Action failed", "error");
      }
      return false;
    }
  };

  const approve = async (submission) =>
    applyWorkflow([submission], "approve", {
      emptyMessage: "This student cannot be approved right now.",
      successMessage: "Student approved",
      failMessage: "Approve failed",
    });

  const reject = async (submission) =>
    applyWorkflow([submission], "reject", {
      emptyMessage: "This student cannot be rejected right now.",
      successMessage: "Student rejected",
      failMessage: "Reject failed",
    });

  const setWaiting = async (submission) =>
    applyWorkflow([submission], "waiting", {
      emptyMessage: "This student is already waiting.",
      successMessage: "Student moved to waiting",
      failMessage: "Could not set waiting",
    });

  const unmark = async (submission) =>
    applyWorkflow([submission], "unmark", {
      emptyMessage: "This student is not marked.",
      successMessage: "Marks removed",
      failMessage: "Unmark failed",
    });

  const getRowActions = (item) => {
    const status = getStudentStatus(item);
    const actions = [];
    if (canShowMembersButton(item, groupsById)) {
      actions.push({ key: "members", label: "View members" });
    }
    if (["waiting", "pending", "rejected"].includes(status)) {
      actions.push({ key: "approve", label: "Approve" });
    }
    if (status !== "marked") {
      actions.push({ key: "mark", label: "Mark" });
    }
    if (status === "marked") {
      actions.push({ key: "unmark", label: "Unmark" });
    }
    if (status !== "waiting") {
      actions.push({ key: "waiting", label: "Set waiting" });
    }
    if (status !== "rejected") {
      actions.push({ key: "reject", label: "Reject" });
    }
    return actions;
  };

  const clampMarksInput = (value, maxMarks) => {
    const normalized = normalizeMarksValue(value);
    if (normalized === "") return "";
    const numeric = Number(normalized);
    if (!Number.isFinite(numeric)) return "";
    if (numeric < 0) return "0";
    if (maxMarks && numeric > Number(maxMarks)) return String(Math.trunc(Number(maxMarks)));
    return String(Math.trunc(numeric));
  };

  const toggleSelectSubmission = (submission, idx = 0) => {
    const key = getRowSelectKey(submission, idx);
    setSelectedSubmissionIds((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleSelectAllItems = (items = []) => {
    if (!items.length) return;
    const keys = items.map((item, idx) => getRowSelectKey(item, idx));
    const allOn = keys.every((key) => selectedSubmissionIds[key]);
    setSelectedSubmissionIds((prev) => {
      const next = { ...prev };
      keys.forEach((key) => {
        next[key] = !allOn;
      });
      return next;
    });
  };

  const toggleGroupExpand = (item, idx = 0) => {
    const key = getRowSelectKey(item, idx);
    setOpenGroupRows((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const openSubmissionMembers = async (submission, options = {}) => {
    try {
      if (options.singleOnly) {
        setMemberDialogItems([
          {
            id: submission?.student || submission?.id || "self",
            student_id: submission?.student || null,
            name: submission?.student_name || submission?.group_name || submission?.submitted_by_name || "-",
            roll_no: submission?.student_roll_no || "-",
            linked_submission: submission,
          },
        ]);
        setMemberDialogCourseworkId(submission?.coursework || "");
        setMemberDialogTitle(submission?.student_name || submission?.group_name || "Submission Member");
        setMemberDialogSource(submission);
        setMemberDialogOpen(true);
        return;
      }
      const members = await resolveSubmissionMembers(api, ENDPOINTS, submission);
      const params = new URLSearchParams();
      if (submission?.coursework) params.append("coursework", String(submission.coursework));
      if (submission?.group) params.append("group", String(submission.group));
      params.append("page_size", "500");
      const relatedRows = submission?.coursework
        ? ((await api.get(`${ENDPOINTS.submissions}?${params.toString()}`)).data?.results || [])
        : [];
      const relatedByStudent = new Map(
        relatedRows
          .filter((row) => row?.student)
          .map((row) => [String(row.student), row])
      );
      const enriched = members.map((member, idx) => {
        const studentId =
          member?.student_id ??
          member?.student ??
          (typeof member?.id === "number" ? member.id : null);
        const directLinkedSubmission =
          studentId !== null && studentId !== undefined ? relatedByStudent.get(String(studentId)) : null;
        const linkedSubmission = directLinkedSubmission || submission;
        return {
          ...member,
          student_id: studentId,
          linked_submission: linkedSubmission
            ? { ...linkedSubmission, coursework: submission?.coursework, group: submission?.group || linkedSubmission?.group }
            : null,
        };
      });

      setMemberDialogItems(enriched);
      setMemberDialogCourseworkId(submission?.coursework || "");
      setMemberDialogTitle(submission.topic || submission.group_name || "Submission Members");
      setMemberDialogSource(submission);
      setMemberDialogOpen(true);
    } catch {
      notify("Could not load submission members", "error");
    }
  };
  const closeMemberDialog = () => {
    setMemberDialogOpen(false);
    setMemberDialogSource(null);
  };

  const saveMemberDialogMarks = async () => {
    const memberRows = memberDialogItems
      .map((member) => member.linked_submission)
      .filter(Boolean);
    const source = memberDialogSource || memberRows[0];
    if (!source) {
      notify("No members available to save marks.", "warning");
      return;
    }
    const saved = await saveAllDraftMarks([
      {
        ...source,
        group_member_rows: memberRows.length ? memberRows : source.group_member_rows,
        is_group_lead_row: Boolean(source.group || memberRows.length > 1),
      },
    ]);
    if (saved) closeMemberDialog();
  };
  const handleMemberDialogClose = (_event, reason) => {
    if (reason === "backdropClick" || reason === "escapeKeyDown") return;
    closeMemberDialog();
  };

  const openFilePreview = (submission) => openSubmissionFilePreview(submission, notify);
  const downloadFile = (submission) => downloadSubmissionFile(submission, notify);
  const normalizeMarksValue = (value) => {
    if (value === "" || value === null || value === undefined) return "";
    const numeric = Number(value);
    if (!Number.isNaN(numeric) && Number.isFinite(numeric)) {
      return String(Math.trunc(numeric));
    }
    const cleaned = String(value).replace(/[^\d]/g, "");
    return cleaned;
  };

  const getFeedbackDraft = (submission, draftKeyOverride) => {
    const submissionKey = String(getPrimarySubmissionId(submission));
    const draftKey = String(draftKeyOverride ?? submissionKey);
    const saved = feedbackBySubmission[submissionKey];
    return feedbackDraftBySubmission[draftKey] || {
      marks: normalizeMarksValue(saved?.marks ?? submission.obtained_marks ?? ""),
      feedback: saved?.feedback || "",
    };
  };

  const updateFeedbackDraft = (submissionId, patch) => {
    setFeedbackDraftBySubmission((prev) => ({
      ...prev,
      [submissionId]: {
        ...prev[submissionId],
        ...patch,
      },
    }));
  };

  const saveFeedback = async (submission, scopeOverride, options = {}) => {
    let working = submission;
    let submissionId = getPrimarySubmissionId(submission);
    const targetStudentId = options?.targetStudentId || null;
    const shouldNotify = options?.shouldNotify !== false;
    const shouldReload = options?.shouldReload !== false;
    if (!hasPersistedSubmission(working) || working?.is_topic_not_submitted) {
      const created = await applyWorkflow([working], "approve", {
        shouldNotify: false,
        shouldReload: false,
        clearSelection: false,
      });
      const createdSubmission = created?.submissions?.[0];
      if (!createdSubmission?.id) {
        if (shouldNotify) notify("Could not create a submission to save marks", "error");
      return false;
      }
      working = { ...working, ...createdSubmission, is_topic_not_submitted: false };
      submissionId = createdSubmission.id;
    }
    const draft = options?.draft || getFeedbackDraft(submission, options?.draftKey);
    if (draft.marks === "" || draft.marks === null || draft.marks === undefined) {
      if (shouldNotify) notify("Marks are required", "error");
      return false;
    }
    const numericMarks = Math.trunc(Number(draft.marks));
    if (Number.isNaN(numericMarks)) {
      if (shouldNotify) notify("Marks must be numeric", "error");
      return false;
    }
    const maxMarks = courseworkById[String(working.coursework || submission.coursework)]?.max_marks;
    if (Number(maxMarks) && numericMarks > Number(maxMarks)) {
      if (shouldNotify) notify(`Marks cannot exceed ${maxMarks}`, "error");
      return false;
    }
    const draftKey = String(options?.savingKey || submissionId);
    setFeedbackSavingBySubmission((prev) => ({ ...prev, [draftKey]: true }));
    try {
      let targetSubmissionIds = [submissionId];
      const marksScope = scopeOverride || (submission.group ? "group" : "single");
      if (submission.group && marksScope === "group") {
        const params = new URLSearchParams();
        params.append("coursework", String(submission.coursework));
        params.append("group", String(submission.group));
        params.append("page_size", "500");
        const { data } = await api.get(`${ENDPOINTS.submissions}?${params.toString()}`);
        targetSubmissionIds = (data.results || []).map((item) => item.id);
      }

      for (const targetId of targetSubmissionIds) {
        const payload = {
          submission: targetId,
          marks: numericMarks,
          feedback: draft.feedback || "",
        };
        const requestParams = { scope: marksScope };
        if (targetStudentId) {
          requestParams.target_student_id = targetStudentId;
        }
        if (targetStudentId && marksScope === "single") {
          await api.post(ENDPOINTS.feedback, payload, { params: requestParams });
          continue;
        }
        const canReuseExisting =
          !targetStudentId ||
          marksScope === "group" ||
          String(working?.student || submission?.student || "") === String(targetStudentId);
        const existing = canReuseExisting ? feedbackBySubmission[String(targetId)] : null;
        if (existing?.id) {
          await api.patch(`${ENDPOINTS.feedback}${existing.id}/`, payload, { params: requestParams });
        } else {
          await api.post(ENDPOINTS.feedback, payload, { params: requestParams });
        }
      }
      if (shouldNotify) {
        if (working.group && marksScope === "group") {
          notify("Group marks & feedback saved for all members");
        } else {
          notify("Marks & feedback saved");
        }
      }
      if (shouldReload) {
        await Promise.all([loadFeedbackMap(), loadData(), loadWorkflowCounts(), loadSubmissionIndexRows()]);
      }
      return true;
    } catch (err) {
      if (shouldNotify) {
        notify(err?.response?.data?.detail || "Failed to save marks/feedback", "error");
      }
      return false;
    } finally {
      setFeedbackSavingBySubmission((prev) => ({ ...prev, [draftKey]: false }));
    }
  };
  const handleMarksDraftChange = (submission, value, draftKeyOverride) => {
    const submissionId = getPrimarySubmissionId(submission);
    const draftKey = String(draftKeyOverride ?? submissionId ?? submission?.id ?? "");
    if (!draftKey) return;
    const maxMarks = courseworkById[String(submission?.coursework)]?.max_marks;
    updateFeedbackDraft(draftKey, { marks: clampMarksInput(value, maxMarks) });
  };

  const getRowDraftKey = (item, idx) =>
    item.force_individual_row && item.synthetic_member_row
      ? String(item.id || `row-${item.coursework}-${item.student || idx}`)
      : String(getPrimarySubmissionId(item) || item.id || idx);

  const markRows = async (rows, options = {}) => {
    const list = (rows || []).filter(Boolean);
    const payloadItems = [];
    list.forEach((item, idx) => {
      const draftKey = getRowDraftKey(item, idx);
      const draft = getFeedbackDraft(item, draftKey);
      const marks = options.useBulkField && bulkMarks !== "" ? bulkMarks : draft.marks;
      if (marks === "" || marks == null) return;
      payloadItems.push(
        toWorkflowItem(item, "mark", {
          marks: Number(marks),
          feedback: draft.feedback || bulkFeedback || "",
        })
      );
    });
    if (!payloadItems.length) {
      notify(options.emptyMessage || "Enter marks first, then mark the student(s).", "warning");
      return false;
    }
    try {
      const { data } = await api.post(`${ENDPOINTS.submissions}set_workflow/`, { items: payloadItems });
      const updated = Number(data?.updated_count || 0);
      const failed = Number(data?.error_count || 0);
      notify(
        failed ? `${updated} marked, ${failed} failed` : `Marks saved for ${updated} student(s)`,
        failed ? "warning" : "success"
      );
      setSelectedSubmissionIds({});
      await Promise.all([loadData(), loadFeedbackMap(), loadWorkflowCounts(), loadSubmissionIndexRows()]);
      return true;
    } catch (err) {
      notify(err?.response?.data?.detail || "Could not save marks", "error");
      return false;
    }
  };

  const handleRowAction = async (item, action) => {
    setActionMenu({ anchor: null, item: null, idx: 0 });
    if (action === "members") return openSubmissionMembers(item);
    if (action === "approve") return approve(item);
    if (action === "reject") return reject(item);
    if (action === "waiting") return setWaiting(item);
    if (action === "unmark") return unmark(item);
    if (action === "mark") return markRows([item]);
    return null;
  };

  const hasDraftMarksValue = (item, draftKey) => {
    const marks = getFeedbackDraft(item, draftKey).marks;
    return marks !== "" && marks !== null && marks !== undefined;
  };

  const saveAllDraftMarks = async (items) => {
    const markable = items.filter(Boolean);
    if (!markable.length) {
      notify("No students available to save marks.", "warning");
      return false;
    }
    setSavingAllMarks(true);
    let ok = 0;
    let fail = 0;
    try {
      for (let idx = 0; idx < items.length; idx += 1) {
        const item = items[idx];
        if (!markable.includes(item)) continue;
        const draftKey = getRowDraftKey(item, idx);
        const memberRows = [
          ...(item.group_member_rows || []),
          ...getExpandableMemberRows(item, groupsById),
        ];
        const uniqueMembers = [];
        const seenMembers = new Set();
        memberRows.forEach((row) => {
          const key = String(row.student || getPrimarySubmissionId(row) || row.id);
          if (!key || seenMembers.has(key)) return;
          seenMembers.add(key);
          uniqueMembers.push(row);
        });
        const isGroupLead = Boolean(item.group || item.is_group_lead_row) && uniqueMembers.length > 1;
        if (isGroupLead) {
          const leadHasMarks = hasDraftMarksValue(item, draftKey);
          const individualRows = uniqueMembers.filter((row) => {
            if (String(row.student) === String(item.student)) return false;
            return hasDraftMarksValue(row);
          });
          if (leadHasMarks) {
            const success = await saveFeedback(item, "group", {
              shouldNotify: false,
              shouldReload: false,
              draftKey,
              savingKey: draftKey,
            });
            if (success) ok += uniqueMembers.length;
            else fail += 1;
          }
          for (const memberRow of individualRows) {
            const success = await saveFeedback(
              { ...memberRow, force_individual_row: true },
              "single",
              {
                shouldNotify: false,
                shouldReload: false,
                targetStudentId: memberRow.student,
              }
            );
            if (success) {
              if (!leadHasMarks) ok += 1;
            } else {
              fail += 1;
            }
          }
          if (leadHasMarks || individualRows.length) continue;
        }
        if (!hasDraftMarksValue(item, draftKey)) continue;
        const success = await saveFeedback(item, resolveRowSaveScope(item), {
          shouldNotify: false,
          shouldReload: false,
          targetStudentId: item.force_individual_row ? item.student : null,
          draftKey,
          savingKey: draftKey,
        });
        if (success) ok += 1;
        else fail += 1;
      }
      if (!ok && !fail) {
        notify("Enter marks first, then click Save marks.", "warning");
        return false;
      }
      await Promise.all([loadFeedbackMap(), loadData(), loadWorkflowCounts(), loadSubmissionIndexRows()]);
      notify(fail ? `${ok} saved, ${fail} failed` : `Marks saved for ${ok} student(s)`, fail ? "warning" : "success");
      return fail === 0;
    } finally {
      setSavingAllMarks(false);
    }
  };

  const allPendingNoRequestEntries = useMemo(() => {
    const entries = [];
    courseworksMeta.forEach((coursework) => {
      if (coursework.auto_approve_all_students) return;
      const deadline = coursework.deadline ? new Date(coursework.deadline).getTime() : NaN;
      if (Number.isFinite(deadline) && deadline < Date.now()) return;
      const courseEnrollments = enrollments.filter((enrollment) => String(enrollment.course) === String(coursework.course));
      if (!courseEnrollments.length) return;
      const submittedStudentIds = new Set();
      submissionIndexRows
        .filter((row) => String(row.coursework) === String(coursework.id))
        .forEach((row) => {
          if (row.student) submittedStudentIds.add(String(row.student));
          (row.requested_member_ids || []).forEach((memberId) => {
            if (memberId) submittedStudentIds.add(String(memberId));
          });
          (row.group_member_ids || []).forEach((memberId) => {
            if (memberId) submittedStudentIds.add(String(memberId));
          });
          const group = groupsById[String(row.group)];
          rosterMembers(group).forEach((member) => {
            if (member?.student) submittedStudentIds.add(String(member.student));
          });
        });
      const courseTitle = coursework.course_title || courses.find((course) => String(course.id) === String(coursework.course))?.title || "-";
      const courseObj = courses.find((course) => String(course.id) === String(coursework.course));
      courseEnrollments.forEach((enrollment) => {
        if (submittedStudentIds.has(String(enrollment.student))) return;
        entries.push({
          courseworkId: coursework.id,
          courseId: coursework.course,
          courseworkTitle: coursework.title || coursework.coursework_title || `Assessment #${coursework.id}`,
          courseTitle,
          semesterTitle: courseObj?.semester_name || "Semester",
          studentId: enrollment.student,
          studentName: enrollment.student_name || `Student #${enrollment.student}`,
          rollNo: enrollment.student_roll_no || "-",
        });
      });
    });
    return entries.sort((a, b) =>
      String(a.rollNo || "").localeCompare(String(b.rollNo || ""), undefined, {
        numeric: true,
        sensitivity: "base",
      })
    );
  }, [courseworksMeta, enrollments, submissionIndexRows, groupsById, courses]);

  const rosterRows = useMemo(() => {
    const submissionRows = buildSubmissionDisplayRows(submissionIndexRows, groupsById);
    const groupedStudentKeys = new Set();
    const existingGroupKeys = new Set();
    submissionRows.forEach((row) => {
      if (!row.group && !row.is_request_group) return;
      if (row.group) existingGroupKeys.add(`${row.coursework}-${row.group}`);
      groupedStudentKeys.add(`${row.coursework}-${row.student}`);
      (row.group_member_rows || []).forEach((member) => {
        groupedStudentKeys.add(`${row.coursework}-${member.student || member.student_id}`);
      });
      (row.requested_member_ids || []).forEach((memberId) => {
        if (memberId) groupedStudentKeys.add(`${row.coursework}-${memberId}`);
      });
      rosterMembers(groupsById[String(row.group)]).forEach((member) => {
        groupedStudentKeys.add(`${row.coursework}-${member.student}`);
      });
    });
    const waitingSet = new Set(allPendingNoRequestEntries.map((entry) => `${entry.courseworkId}-${entry.studentId}`));
    const waitingGroupRows = [];
    courseworksMeta.forEach((coursework) => {
      if (!["group", "both"].includes(String(coursework.submission_type || ""))) return;
      Object.values(groupsById).forEach((group) => {
        if (group.course && String(group.course) !== String(coursework.course)) return;
        if (group.coursework && String(group.coursework) !== String(coursework.id)) return;
        if (existingGroupKeys.has(`${coursework.id}-${group.id}`)) return;
        const members = rosterMembers(group);
        if (!members.some((member) => waitingSet.has(`${coursework.id}-${member.student}`))) return;
        const leadId = leadIdFromGroup(group) || members[0]?.student;
        const lead = members.find((member) => String(member.student) === String(leadId)) || members[0];
        if (!lead) return;
        const memberRows = members.map((member) => ({
          id: `missing-${coursework.id}-${member.student}`,
          submission_id: null,
          coursework: coursework.id,
          student: member.student,
          student_name: member.student_name || member.student_display || `Student #${member.student}`,
          student_roll_no: member.student_roll_no || "-",
          group: group.id,
          group_name: group.name,
          is_topic_not_submitted: true,
        })).sort(compareByRollNo);
        waitingGroupRows.push({
          id: `missing-group-${coursework.id}-${group.id}`,
          submission_id: null,
          coursework: coursework.id,
          coursework_title: coursework.title,
          course: coursework.course,
          student: lead.student,
          student_name: lead.student_name || lead.student_display || `Student #${lead.student}`,
          student_roll_no: lead.student_roll_no || "-",
          group: group.id,
          group_name: group.name,
          topic: "",
          approval_status: "pending",
          is_topic_not_submitted: true,
          is_group_lead_row: true,
          group_member_rows: memberRows,
        });
        members.forEach((member) => groupedStudentKeys.add(`${coursework.id}-${member.student}`));
      });
    });
    const waitingRows = allPendingNoRequestEntries
      .filter((entry) => !groupedStudentKeys.has(`${entry.courseworkId}-${entry.studentId}`))
      .map(toWaitingDisplayRow);
    waitingGroupRows.sort((a, b) => String(a.group_name || "").localeCompare(String(b.group_name || ""), undefined, { sensitivity: "base" }));
    const groupRows = [...submissionRows.filter((row) => row.group || row.is_request_group), ...waitingGroupRows];
    const individualRows = [...submissionRows.filter((row) => !row.group && !row.is_request_group), ...waitingRows].sort(compareByRollNo);
    return [...groupRows, ...individualRows];
  }, [submissionIndexRows, allPendingNoRequestEntries, groupsById, courseworksMeta]);

  const getRowCourseId = (row) =>
    String(row?.course || courseworkById[String(row?.coursework)]?.course || "");

  const courseFilterOptions = useMemo(() => {
    const ids = new Set(courseworksMeta.map((item) => String(item.course)));
    return courses
      .filter((course) => ids.has(String(course.id)))
      .slice()
      .sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), undefined, { sensitivity: "base" }))
      .map((course) => ({
        value: String(course.id),
        label: course.title || `Course ${course.id}`,
      }));
  }, [courses, courseworksMeta]);

  const assessmentFilterOptions = useMemo(() => {
    const courseSet = new Set(selectedCourseIds);
    const showCoursePrefix = selectedCourseIds.length !== 1;
    return courseworksMeta
      .filter((item) => !courseSet.size || courseSet.has(String(item.course)))
      .slice()
      .filter((item) => (viewMode === "closed" ? !isAssessmentOpen(item) : isAssessmentOpen(item)))
      .sort((a, b) => (viewMode === "closed" ? closedSortKey(a) - closedSortKey(b) : upcomingSortKey(a) - upcomingSortKey(b)))
      .map((item) => {
        const courseTitle = courses.find((course) => String(course.id) === String(item.course))?.title;
        const title = item.title || `Assessment #${item.id}`;
        return {
          value: String(item.id),
          label: showCoursePrefix && courseTitle ? `${courseTitle} · ${title}` : title,
        };
      });
  }, [courseworksMeta, courses, selectedCourseIds, viewMode]);

  const semesterFilterOptions = useMemo(
    () =>
      uniqueCourseSemesters(courses).map((item) => ({
        value: String(item.id),
        label: `Semester ${item.number}`,
      })),
    [courses]
  );
  const teacherFilterOptions = useMemo(() => uniqueCourseTeachers(courses), [courses]);
  const typeFilterOptions = useMemo(
    () => buildCourseworkTypeOptions(courseworksMeta.map((item) => item.coursework_type)),
    [courseworksMeta]
  );

  const groupFilterOptions = useMemo(() => {
    const map = new Map();
    rosterRows.forEach((row) => {
      if (!row.group) return;
      const courseId = getRowCourseId(row);
      const assessmentId = String(row.coursework || "");
      if (selectedCourseIds.length && !selectedCourseIds.includes(courseId)) return;
      if (selectedAssessmentIds.length && !selectedAssessmentIds.includes(assessmentId)) return;
      const id = String(row.group);
      if (!map.has(id)) map.set(id, row.group_name || groupsById[id]?.name || `Group ${id}`);
    });
    return [...map.entries()]
      .sort((a, b) => a[1].localeCompare(b[1], undefined, { sensitivity: "base" }))
      .map(([value, label]) => ({ value, label }));
  }, [rosterRows, groupsById, selectedCourseIds, selectedAssessmentIds, courseworkById]);

  const scopedRosterRows = useMemo(() => {
    return rosterRows.filter((row) => {
      const coursework = courseworkById[String(row.coursework)];
      const courseId = getRowCourseId(row);
      const course = courses.find((item) => String(item.id) === courseId);
      const assessmentId = String(row.coursework || "");
      if (selectedCourseIds.length && !selectedCourseIds.includes(courseId)) return false;
      if (selectedAssessmentIds.length && !selectedAssessmentIds.includes(assessmentId)) return false;
      if (selectedSemesterIds.length && !selectedSemesterIds.includes(String(course?.semester || ""))) return false;
      if (selectedTeacherNames.length && !(course?.teacher_names || []).some((name) => selectedTeacherNames.includes(name))) return false;
      if (selectedTypeFilters.length && !selectedTypeFilters.includes(normalizeCourseworkType(coursework?.coursework_type))) return false;
      if (selectedModeFilters.length && !selectedModeFilters.includes(String(coursework?.submission_type || ""))) return false;
      if (!matchesFlagFilter(selectedFileFilters, hasSubmissionFile(row))) return false;
      if (!matchesFlagFilter(selectedLateFilters, Boolean(row.is_late))) return false;
      if (!matchesFlagFilter(selectedTopicFilters, Boolean(String(row.topic || "").trim()))) return false;
      if (selectedGroupIds.length) {
        return Boolean(row.group) && selectedGroupIds.includes(String(row.group));
      }
      return true;
    });
  }, [
    rosterRows,
    selectedCourseIds,
    selectedAssessmentIds,
    selectedGroupIds,
    selectedSemesterIds,
    selectedTeacherNames,
    selectedTypeFilters,
    selectedModeFilters,
    selectedFileFilters,
    selectedLateFilters,
    selectedTopicFilters,
    courseworkById,
    courses,
  ]);

  const filteredRows = useMemo(
    () => scopedRosterRows.filter((row) => rowMatchesSearch(row, search) && rowMatchesStudentStatuses(row, selectedStatusFilters)),
    [scopedRosterRows, search, selectedStatusFilters]
  );

  const windowRows = useMemo(
    () =>
      filteredRows.filter((row) => {
        const open = isAssessmentOpen(courseworkById[String(row.coursework)]);
        return viewMode === "closed" ? !open : open;
      }),
    [filteredRows, courseworkById, viewMode]
  );

  const windowCounts = useMemo(() => {
    const open = new Set();
    const closed = new Set();
    filteredRows.forEach((row) => {
      const id = String(row.coursework || "");
      if (!id) return;
      if (isAssessmentOpen(courseworkById[id])) open.add(id);
      else closed.add(id);
    });
    return { open: open.size, closed: closed.size };
  }, [filteredRows, courseworkById]);

  const groupedByCourseAndCoursework = useMemo(
    () => groupRowsByCourseAndCoursework(windowRows, courseworksMeta, courses),
    [windowRows, courseworksMeta, courses]
  );

  const visibleGrouped = groupedByCourseAndCoursework;

  useEffect(() => {
    setSelectedCourseworkByCourse((prev) => {
      const next = { ...prev };
      let changed = false;
      Object.entries(visibleGrouped).forEach(([courseTitle, courseworkGroup]) => {
        const titles = Object.keys(courseworkGroup);
        if (!titles.length) return;
        const comingTitle = sortAssessmentTitlesByWindow(titles, courseworkGroup, courseworkById, viewMode)[0];
        if (!next[courseTitle] || !courseworkGroup[next[courseTitle]]) {
          next[courseTitle] = comingTitle;
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [visibleGrouped, courseworkById, viewMode]);

  const displayRows = useMemo(() => {
    if (selectedAssessmentIds.length || selectedStatusFilters.length) {
      return windowRows;
    }
    const list = [];
    Object.entries(visibleGrouped).forEach(([courseTitle, courseworkGroup]) => {
      const titles = Object.keys(courseworkGroup);
      if (!titles.length) return;
      const selectedTitle =
        selectedCourseworkByCourse[courseTitle] || sortAssessmentTitlesByWindow(titles, courseworkGroup, courseworkById, viewMode)[0];
      (courseworkGroup[selectedTitle] || []).forEach((row) => list.push(row));
    });
    return list;
  }, [visibleGrouped, selectedCourseworkByCourse, courseworkById, selectedAssessmentIds, selectedStatusFilters, windowRows, viewMode]);

  const statusFilterOptions = STUDENT_STATUS_OPTIONS;

  useEffect(() => {
    const allowed = new Set(assessmentFilterOptions.map((option) => option.value));
    setSelectedAssessmentIds((prev) => {
      const next = prev.filter((id) => allowed.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [assessmentFilterOptions]);

  useEffect(() => {
    const allowed = new Set(groupFilterOptions.map((option) => option.value));
    setSelectedGroupIds((prev) => {
      const next = prev.filter((id) => allowed.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [groupFilterOptions]);

  const courseNameById = useMemo(() => {
    const map = {};
    courses.forEach((course) => {
      map[String(course.id)] = course.title || `Course ${course.id}`;
    });
    return map;
  }, [courses]);
  const courseTeacherById = useMemo(() => {
    const map = {};
    courses.forEach((course) => {
      map[String(course.id)] = (course.teacher_names || []).join(", ") || "-";
    });
    return map;
  }, [courses]);
  const approvalReportColumns = [
    { width: "42px" },
    { width: "150px" },
    { width: "170px" },
    { wrap: true },
    { width: "130px" },
    { width: "90px" },
    { width: "160px" },
  ];
  const reportDetailFor = (item) => {
    const coursework = courseworkById[String(item.coursework)];
    const courseId = String(coursework?.course || "");
    const course = courses.find((row) => String(row.id) === courseId);
    return {
      semester: course?.semester_name || (course?.semester_number ? `Semester ${course.semester_number}` : "-"),
      course: courseNameById[courseId] || "-",
      teacher: courseTeacherById[courseId] || "-",
      type: typeFilterOptions.find((option) => option.value === normalizeCourseworkType(coursework?.coursework_type))?.label || coursework?.coursework_type || "-",
      mode: SUBMISSION_TYPE_OPTIONS.find((option) => option.value === coursework?.submission_type)?.label || coursework?.submission_type || "-",
      due: coursework?.deadline ? formatDate(coursework.deadline) : "No due date",
      maxMarks: coursework?.max_marks,
    };
  };
  const obtainedMarksFor = (person) => {
    const submissionId = getPrimarySubmissionId(person);
    const feedbackRow = feedbackBySubmission[String(submissionId)] || {};
    return formatMarks(feedbackRow.marks ?? person.obtained_marks);
  };
  const reportCellsFor = (person, lead, grouped) => {
    if (grouped) {
      return [person.student_roll_no || "-", person.student_name || "-", "", "", obtainedMarksFor(person), ""];
    }
    const submittedAt = getDisplayedSubmittedAt(person) || getDisplayedSubmittedAt(lead);
    const topic = String(person.topic || "").trim() || String(lead?.topic || "").trim() || "-";
    return [
      person.student_roll_no || "-",
      person.student_name || "-",
      topic,
      STATUS_CHIP[getStudentStatus(person)]?.label || "Waiting",
      obtainedMarksFor(person),
      submittedAt ? formatDate(submittedAt) : "-",
    ];
  };
  const buildApprovalReport = (sourceRows) => {
    const seen = new Set();
    const takePeople = (people, lead) => people.flatMap((person) => {
      const key = `${person.coursework || lead?.coursework}-${person.student}`;
      if (!person.student || seen.has(key)) return [];
      seen.add(key);
      return [person];
    });
    const groupBlocks = [];
    const individualPeople = [];
    const details = [];
    sourceRows.forEach((item) => {
      const members = getExpandableMemberRows(item, groupsById);
      const isGroup = members.length > 0 && (Boolean(item.group) || item.is_request_group);
      if (isGroup) {
        const people = takePeople([item, ...members].sort(compareByRollNo), item);
        if (!people.length) return;
        details.push(reportDetailFor(item));
        const submittedAt = getDisplayedSubmittedAt(item);
        groupBlocks.push({
          sortRoll: people[0]?.student_roll_no || "",
          banner: [
            { text: `Group: ${item.group_name || item.student_name || "Group"} · Members: ${people.length}`, colspan: 3 },
            { text: String(item.topic || "").trim() || "-", wrap: true },
            { text: STATUS_CHIP[getStudentStatus(item)]?.label || "Waiting" },
            { text: "" },
            { text: submittedAt ? formatDate(submittedAt) : "-" },
          ],
          rows: people.map((person) => reportCellsFor(person, item, true)),
        });
        return;
      }
      const people = takePeople([item], item);
      if (!people.length) return;
      details.push(reportDetailFor(item));
      individualPeople.push(...people.map((person) => ({ person, lead: item })));
    });
    groupBlocks.sort((a, b) => compareByRollNo(
      { student_roll_no: a.sortRoll },
      { student_roll_no: b.sortRoll }
    ));
    individualPeople.sort((a, b) => compareByRollNo(a.person, b.person));
    let serial = 0;
    const numberRows = (cells) => {
      serial += 1;
      return [serial, ...cells];
    };
    const groups = groupBlocks.map((block) => ({
      banner: block.banner,
      rows: block.rows.map(numberRows),
    }));
    if (individualPeople.length) {
      groups.push({
        label: groupBlocks.length ? "Individual" : "",
        rows: individualPeople.map(({ person, lead }) => numberRows(reportCellsFor(person, lead, false))),
      });
    }
    return { groups, details };
  };
  const exportApprovals = (kind, onlySelected = false) => {
    const sourceRows = onlySelected
      ? displayRows.filter((row, idx) => selectedSubmissionIds[getRowSelectKey(row, idx)])
      : displayRows;
    const report = buildApprovalReport(sourceRows);
    const rowCount = report.groups.reduce((sum, group) => sum + group.rows.length, 0);
    if (!rowCount) {
      notify(onlySelected ? "Select rows to export" : "Nothing to export in this view", "warning");
      return;
    }
    const headingValue = (key) => {
      const values = [...new Set(report.details.map((detail) => detail[key]).filter((value) => value && value !== "-"))];
      return values.length ? values.join(", ") : "-";
    };
    const subtitle = [
      `Semester: ${headingValue("semester")}`,
      `Course: ${headingValue("course")}`,
      `Teacher: ${headingValue("teacher")}`,
      `Type: ${headingValue("type")}`,
      `Mode: ${headingValue("mode")}`,
      `Due: ${headingValue("due")}`,
      onlySelected ? "Selected only" : "",
    ].filter(Boolean).join(" · ");
    const maxMarks = [...new Set(report.details.map((detail) => detail.maxMarks).filter((value) => value !== null && value !== undefined && value !== ""))];
    const marksHeader = maxMarks.length ? `Obtained/${maxMarks.map((value) => formatMarks(value)).join(", ")}` : "Obtained";
    exportTable({
      kind,
      filePrefix: `${isAdminApprovalsView ? "admin" : "teacher"}-approvals-${viewMode === "closed" ? "closed" : "open"}${onlySelected ? "-selected" : ""}`,
      title: "Assessment Approvals",
      subtitle,
      headers: ["Sr #", "Roll no", "Name", "Topic", "Status", marksHeader, "Date/time"],
      groups: report.groups,
      columns: approvalReportColumns,
    });
  };
  const selectedRows = useMemo(
    () => displayRows.filter((row, idx) => selectedSubmissionIds[getRowSelectKey(row, idx)]),
    [displayRows, selectedSubmissionIds]
  );
  const selectedApproveRows = useMemo(() => selectedRows.filter(canApproveSubmission), [selectedRows]);
  const selectedMarkRows = useMemo(() => selectedRows.filter(canBulkMarkSubmission), [selectedRows]);
  const selectedDeleteRows = useMemo(() => selectedRows.filter(canBulkDeleteSubmission), [selectedRows]);
  const visibleSelectKeys = useMemo(
    () => displayRows.map((row, idx) => getRowSelectKey(row, idx)),
    [displayRows]
  );

  const bulkApproveSelected = async (rowList) =>
    applyWorkflow((rowList || []).filter(canApproveSubmission), "approve", {
      emptyMessage: "Select students who can be approved",
      successMessage: "Selected students approved",
      failMessage: "Bulk approve failed",
    });
  const bulkRejectSelected = async (rowList) =>
    applyWorkflow((rowList || []).filter(canRejectSubmission), "reject", {
      emptyMessage: "Select students who can be rejected",
      successMessage: "Selected students rejected",
      failMessage: "Bulk reject failed",
    });
  const handleBulkAction = async (section, value) => {
    setBulkActionByCourse((prev) => ({ ...prev, [section.courseTitle]: "" }));
    if (!value) return;
    if (value === "approve-selected") return bulkApproveSelected(section.selectedApprove);
    if (value === "approve-all") return bulkApproveSelected(section.allApprove);
    if (value === "reject-selected") return bulkRejectSelected(section.selectedReject);
    if (value === "reject-all") return bulkRejectSelected(section.allReject);
    if (value === "mark-selected" || value === "mark-all") {
      if (String(bulkMarks ?? "").trim() === "") {
        notify("Pehle Bulk marks field mein marks add karein.", "warning");
        return null;
      }
      return markRows(value === "mark-selected" ? section.selectedItems : section.items, { useBulkField: true });
    }
    if (value === "waiting-selected") {
      return applyWorkflow(section.selectedWaiting, "waiting", {
        emptyMessage: "Select students who are not already waiting",
        successMessage: "Selected students moved to waiting",
      });
    }
    if (value === "waiting-all") {
      return applyWorkflow(section.allWaitingRows, "waiting", {
        emptyMessage: "No students to move to waiting",
        successMessage: "Students moved to waiting",
      });
    }
    if (value === "unmark-selected") {
      return applyWorkflow(section.selectedUnmark, "unmark", {
        emptyMessage: "Select marked students to unmark",
        successMessage: "Selected students unmarked",
      });
    }
    if (value === "unmark-all") {
      return applyWorkflow(section.allUnmark, "unmark", {
        emptyMessage: "No marked students in this list",
        successMessage: "Students unmarked",
      });
    }
    if (value === "save-typed") return saveAllDraftMarks(section.items);
    if (value === "delete-selected") return bulkDeleteSelected(section.selectedItems);
    if (value === "export-selected-csv") return exportApprovals("csv", true);
    if (value === "export-selected-pdf") return exportApprovals("pdf", true);
    if (value === "select-waiting") return selectRowsByStatus(section.items, "waiting");
    if (value === "select-requests") return selectRowsByStatus(section.items, "pending");
    if (value === "select-files") return selectRowsByStatus(section.items, "file_submitted");
    if (value === "expand-groups") return setGroupRowsExpanded(section.items, true);
    if (value === "collapse-groups") return setGroupRowsExpanded(section.items, false);
    return null;
  };
  const selectRowsByStatus = (items, status) => {
    setSelectedSubmissionIds((prev) => {
      const next = { ...prev };
      items.forEach((item, idx) => {
        if (getStudentStatus(item) === status) next[getRowSelectKey(item, idx)] = true;
      });
      return next;
    });
  };
  const setGroupRowsExpanded = (items, expanded) => {
    setOpenGroupRows((prev) => {
      const next = { ...prev };
      items.forEach((item, idx) => {
        if (!canShowMembersButton(item, groupsById)) return;
        next[getRowSelectKey(item, idx)] = expanded;
      });
      return next;
    });
  };
  const bulkSaveSelectedMarks = async (rowList) => {
    if (bulkSaveLockRef.current) return;
    const markRows = (rowList || selectedMarkRows).filter(canBulkMarkSubmission);
    if (!markRows.length) {
      notify("Select approved students to give the same marks", "warning");
      return;
    }
    const normalizedBulkMarks = normalizeMarksValue(bulkMarks);
    if (!normalizedBulkMarks) {
      notify("Bulk marks are required", "error");
      return;
    }
    bulkSaveLockRef.current = true;
    setBulkSavingMarks(true);
    try {
      const payload = {
        items: markRows.map((row) => ({
          submission: getPrimarySubmissionId(row),
          scope: resolveRowSaveScope(row),
          target_student_id: row.force_individual_row ? row.student : null,
          marks: Number(normalizedBulkMarks),
          feedback: bulkFeedback || "",
        })),
      };
      const { data } = await api.post(`${ENDPOINTS.feedback}bulk_upsert/`, payload);
      const successCount = Number(data?.updated_count || 0);
      const failedCount = Number(data?.error_count || 0);
      if (!successCount) {
        notify("No rows were saved", "warning");
        return;
      }
      notify(
        failedCount
          ? `Bulk marks saved for ${successCount}, failed ${failedCount}`
          : `Bulk marks saved for ${successCount} record(s)`,
        failedCount ? "warning" : "success"
      );
      await Promise.all([loadData(), loadWorkflowCounts()]);
    } catch {
      notify("Bulk marks save failed", "error");
    } finally {
      setBulkSavingMarks(false);
      bulkSaveLockRef.current = false;
    }
  };
  const applyBulkMarksToAssessment = async (items) => {
    if (bulkSaveLockRef.current) return;
    const targets = (items || []).filter(canBulkMarkSubmission);
    if (!targets.length) {
      notify("Approve the topic first, then enter marks.", "warning");
      return;
    }
    const normalizedBulkMarks = normalizeMarksValue(bulkMarks);
    if (!normalizedBulkMarks) {
      notify("Enter marks to apply to all students", "error");
      return;
    }
    bulkSaveLockRef.current = true;
    setBulkSavingMarks(true);
    try {
      const payload = {
        items: targets.map((row) => ({
          submission: getPrimarySubmissionId(row),
          scope: resolveRowSaveScope(row),
          target_student_id: row.force_individual_row ? row.student : null,
          marks: Number(normalizedBulkMarks),
          feedback: bulkFeedback || "",
        })),
      };
      const { data } = await api.post(`${ENDPOINTS.feedback}bulk_upsert/`, payload);
      const successCount = Number(data?.updated_count || 0);
      const failedCount = Number(data?.error_count || 0);
      if (!successCount) {
        notify("No rows were saved", "warning");
        return;
      }
      notify(
        failedCount
          ? `Bulk marks saved for ${successCount}, failed ${failedCount}`
          : `Marks applied to ${successCount} student(s)`,
        failedCount ? "warning" : "success"
      );
      await Promise.all([loadFeedbackMap(), loadData(), loadWorkflowCounts()]);
    } catch {
      notify("Bulk marks save failed", "error");
    } finally {
      setBulkSavingMarks(false);
      bulkSaveLockRef.current = false;
    }
  };
  const bulkDeleteSelected = async (rowList) => {
    if (bulkDeleteLockRef.current) return;
    const deleteRows = (rowList || selectedDeleteRows).filter(canBulkDeleteSubmission);
    if (!deleteRows.length) {
      notify("Select submitted records to delete", "warning");
      return;
    }
    if (!confirmDelete("selected records")) {
      return;
    }
    bulkDeleteLockRef.current = true;
    setBulkDeleting(true);
    try {
      const ids = deleteRows.map((row) => getPrimarySubmissionId(row)).filter(Boolean);
      const { data } = await api.post(`${ENDPOINTS.submissions}bulk_delete/`, { ids });
      const deletedCount = Number(data?.deleted_count || 0);
      notify(`${deletedCount} record(s) deleted`);
      setSelectedSubmissionIds({});
      await Promise.all([loadData(), loadWorkflowCounts(), loadSubmissionIndexRows()]);
    } catch {
      notify("Bulk delete failed", "error");
    } finally {
      setBulkDeleting(false);
      bulkDeleteLockRef.current = false;
    }
  };
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    resultsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [selectedCourseIds, selectedAssessmentIds, selectedGroupIds, selectedStatusFilters, selectedSemesterIds, selectedTeacherNames, selectedTypeFilters, selectedModeFilters, viewMode]);

  useEffect(() => {
    const courseKeys = Object.keys(groupedByCourseAndCoursework);
    const nextCourseState = {};
    courseKeys.forEach((key, idx) => {
      nextCourseState[key] = idx === 0;
    });
    setOpenCourses((prev) => (shallowEqualObjects(prev, nextCourseState) ? prev : nextCourseState));

    const nextCourseworkState = {};
    courseKeys.forEach((courseKey, courseIdx) => {
      const courseworkKeys = Object.keys(groupedByCourseAndCoursework[courseKey] || {});
      courseworkKeys.forEach((cwKey, cwIdx) => {
        nextCourseworkState[`${courseKey}__${cwKey}`] = courseIdx === 0 && cwIdx === 0;
      });
    });
    setOpenCourseworks((prev) => (shallowEqualObjects(prev, nextCourseworkState) ? prev : nextCourseworkState));
  }, [groupedByCourseAndCoursework]);

  useEffect(() => {
    setSelectedSubmissionIds((prev) => {
      const next = {};
      visibleSelectKeys.forEach((id) => {
        if (prev[id]) next[id] = true;
      });
      return shallowEqualObjects(prev, next) ? prev : next;
    });
  }, [visibleSelectKeys]);

  const courseSections = Object.entries(visibleGrouped).map(([courseTitle, courseworkGroup]) => {
    const assessmentTitles = sortAssessmentTitlesByWindow(Object.keys(courseworkGroup), courseworkGroup, courseworkById, viewMode);
    const selectedTitle = selectedCourseworkByCourse[courseTitle] || assessmentTitles[0];
    const items = orderApprovalRows(courseworkGroup[selectedTitle] || []);
    const selectedItems = items.filter((item, idx) => selectedSubmissionIds[getRowSelectKey(item, idx)]);
    const tableAllChecked = items.length > 0 && items.every((item, idx) => selectedSubmissionIds[getRowSelectKey(item, idx)]);
    const selectedCoursework = courseworkForTitle(selectedTitle, courseworkGroup, courseworkById);
    const courseId = String(selectedCoursework?.course || items[0]?.course || "");
    const course = courses.find((item) => String(item.id) === courseId);
    return {
      courseTitle,
      course,
      selectedCoursework,
      courseworkGroup,
      assessmentTitles,
      selectedTitle,
      items,
      selectedItems,
      selectedApprove: selectedItems.filter(canApproveSubmission),
      selectedReject: selectedItems.filter(canRejectSubmission),
      selectedMark: selectedItems.filter(canBulkMarkSubmission),
      selectedWaiting: selectedItems.filter(canSetWaiting),
      selectedUnmark: selectedItems.filter(canUnmarkSubmission),
      allApprove: items.filter(canApproveSubmission),
      allReject: items.filter(canRejectSubmission),
      allWaitingRows: items.filter(canSetWaiting),
      allUnmark: items.filter(canUnmarkSubmission),
      tableAllChecked,
      tableSomeChecked: selectedItems.length > 0 && !tableAllChecked,
    };
  }).sort((a, b) => (
    viewMode === "closed"
      ? closedSortKey(a.selectedCoursework) - closedSortKey(b.selectedCoursework)
      : upcomingSortKey(a.selectedCoursework) - upcomingSortKey(b.selectedCoursework)
  ));

  const renderApprovalTableRow = (item, idx, { sr, isMemberRow = false, isExpanded = false } = {}) => {
    const primarySubmissionId = getPrimarySubmissionId(item);
    const memberHintCount = getRowMemberCount(item, groupsById);
    const canViewMembers = !isMemberRow && canShowMembersButton(item, groupsById);
    const rowDraftKey = getRowDraftKey(item, idx);
    const studentLabel = item.student_name || item.submitted_by_name || item.student || "-";
    const maxMarks = courseworkById[String(item.coursework)]?.max_marks;
    const studentStatus = getStudentStatus(item);
    const statusChip = STATUS_CHIP[studentStatus] || STATUS_CHIP.waiting;
    const rowActions = getRowActions(item);
    const submittedAt = getDisplayedSubmittedAt(item);
    const savedMarks = feedbackBySubmission[String(primarySubmissionId)]?.marks ?? item.obtained_marks;
    const hasSavedMarks = Boolean(item.is_marked || (savedMarks !== "" && savedMarks !== null && savedMarks !== undefined));
    const showTopic = !isMemberRow && Boolean(String(item.topic || "").trim());
    const showFile = !isMemberRow && hasSubmissionFile(item);

    return (
      <TableRow key={`${item.id}-${idx}`} sx={isMemberRow ? { bgcolor: "#f8fafc" } : undefined}>
        <TableCell padding="checkbox">
          <Checkbox
            size="small"
            checked={!!selectedSubmissionIds[getRowSelectKey(item, idx)]}
            onChange={() => toggleSelectSubmission(item, idx)}
          />
        </TableCell>
        <TableCell>{isMemberRow ? "" : sr}</TableCell>
        <TableCell>
          <Stack direction="row" spacing={0.8} alignItems="center" flexWrap="wrap">
            <PersonNameCell person={item} name={studentLabel} size={28} />
            {!isMemberRow && item.group_name ? (
              <Chip size="small" variant="outlined" label={item.group_name} sx={{ fontWeight: 700 }} />
            ) : null}
            {!isMemberRow && item.is_group_lead_row ? (
              <Chip size="small" label="Lead" sx={{ bgcolor: "#dbeafe", color: "#1d4ed8", fontWeight: 700 }} />
            ) : null}
            {isMemberRow ? (
              <Chip size="small" variant="outlined" label="Member" />
            ) : null}
            {canViewMembers ? (
              <Chip
                size="small"
                label={isExpanded ? `Members (${memberHintCount}) · hide` : `Members (${memberHintCount})`}
                onClick={() => toggleGroupExpand(item, idx)}
                sx={{
                  bgcolor: "#facc15",
                  color: "#713f12",
                  fontWeight: 700,
                  cursor: "pointer",
                  "&:hover": { bgcolor: "#eab308" },
                }}
              />
            ) : null}
            {!isMemberRow && item.is_late ? (
              <Chip size="small" label="Late" sx={{ bgcolor: "#fee2e2", color: "#b91c1c", fontWeight: 700 }} />
            ) : null}
          </Stack>
          {showTopic ? (
            <Typography variant="caption" color="text.secondary" display="block">
              {item.topic}
            </Typography>
          ) : null}
        </TableCell>
        <TableCell>{item.student_roll_no || "-"}</TableCell>
        <TableCell>
          <Typography variant="body2" sx={{ whiteSpace: "nowrap" }}>
            {isMemberRow ? "—" : submittedAt ? formatDate(submittedAt) : "—"}
          </Typography>
        </TableCell>
        <TableCell>
          <Chip
            size="small"
            label={statusChip.label}
            sx={{
              bgcolor: statusChip.bgcolor,
              color: statusChip.color,
              fontWeight: 700,
            }}
          />
        </TableCell>
        <TableCell>
          <TextField
            size="small"
            type="number"
            placeholder={maxMarks ? ` / ${formatMarks(maxMarks)}` : isMemberRow ? "Individual" : "Group / marks"}
            value={getFeedbackDraft(item, rowDraftKey).marks}
            onChange={(e) => handleMarksDraftChange(item, e.target.value, rowDraftKey)}
            inputProps={{ min: 0, max: maxMarks || undefined, step: 1 }}
            sx={{
              width: 96,
              ...(hasSavedMarks
                ? {
                    "& .MuiOutlinedInput-root": {
                      bgcolor: "#dcfce7",
                      "& fieldset": { borderColor: "#22c55e" },
                      "&:hover fieldset": { borderColor: "#16a34a" },
                    },
                  }
                : {}),
            }}
          />
        </TableCell>
        <TableCell>
          {showFile ? (
            <Stack direction="row" spacing={0.3}>
              <IconButton size="small" onClick={() => openFilePreview(item)} title="View file">
                <VisibilityOutlinedIcon fontSize="small" />
              </IconButton>
              <IconButton size="small" onClick={() => downloadFile(item)} title="Download file">
                <DownloadRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          ) : (
            <Typography variant="caption" color="text.secondary">{isMemberRow ? "—" : "No file"}</Typography>
          )}
        </TableCell>
        <TableCell align="right">
          {isMemberRow ? null : (
            <>
              <IconButton size="small" onClick={(e) => setActionMenu({ anchor: e.currentTarget, item, idx })}>
                <MoreVertIcon fontSize="small" />
              </IconButton>
              <Menu
                anchorEl={actionMenu.anchor}
                open={Boolean(actionMenu.anchor) && actionMenu.item?.id === item.id}
                onClose={() => setActionMenu({ anchor: null, item: null, idx: 0 })}
              >
                {rowActions.map((action) => (
                  <MenuItem key={action.key} onClick={() => handleRowAction(item, action.key)}>
                    {action.label}
                  </MenuItem>
                ))}
              </Menu>
            </>
          )}
        </TableCell>
      </TableRow>
    );
  };

  return (
    <Box sx={{ flex: 1, minHeight: 0, height: "100%", display: "flex", flexDirection: "column", overflow: "hidden" }}>
    <ListingPage
      title="Assessment Approvals"
      subtitle="Open work is nearest due date first. Closed work is most recently due first. Group, individual, and both marking stay the same."
      tabs={(
        <Stack spacing={0.6}>
          <CompactTabs
            value={viewMode}
            onChange={setViewMode}
            tabs={[
              { value: "opening", label: `Open (${windowCounts.open})` },
              { value: "closed", label: `Closed (${windowCounts.closed})` },
            ]}
          />
          <Stack direction="row" spacing={0.6} useFlexGap flexWrap="wrap">
            {STUDENT_STATUS_OPTIONS.map((option) => {
              const count = displayRows.filter((row) => getStudentStatus(row) === option.value).length;
              if (!count) return null;
              return (
                <Chip
                  key={option.value}
                  size="small"
                  label={`${option.label} ${count}`}
                  onClick={() => setSelectedStatusFilters((prev) => (prev.length === 1 && prev[0] === option.value ? [] : [option.value]))}
                  sx={{
                    fontWeight: 700,
                    bgcolor: selectedStatusFilters.includes(option.value) ? STATUS_CHIP[option.value].bgcolor : "#f8fafc",
                    color: STATUS_CHIP[option.value].color,
                  }}
                />
              );
            })}
            {displayRows.some((row) => row.is_late) ? (
              <Chip
                size="small"
                label={`Late ${displayRows.filter((row) => row.is_late).length}`}
                onClick={() => setSelectedLateFilters((prev) => (prev.length === 1 && prev[0] === "yes" ? [] : ["yes"]))}
                sx={{ fontWeight: 700, bgcolor: "#fee2e2", color: "#b91c1c" }}
              />
            ) : null}
          </Stack>
        </Stack>
      )}
      actions={(
        <Stack direction="row" spacing={0.8}>
          <Button size="small" variant="outlined" startIcon={<DownloadRoundedIcon fontSize="small" />} onClick={(e) => setExportMenu(e.currentTarget)}>
            Export
          </Button>
          <Menu anchorEl={exportMenu} open={Boolean(exportMenu)} onClose={() => setExportMenu(null)}>
            <MenuItem onClick={() => { exportApprovals("csv"); setExportMenu(null); }}>CSV · this view</MenuItem>
            <MenuItem onClick={() => { exportApprovals("pdf"); setExportMenu(null); }}>PDF · this view</MenuItem>
            <MenuItem onClick={() => { exportApprovals("csv", true); setExportMenu(null); }}>CSV · selected</MenuItem>
            <MenuItem onClick={() => { exportApprovals("pdf", true); setExportMenu(null); }}>PDF · selected</MenuItem>
          </Menu>
        </Stack>
      )}
      filters={(
        <SearchToolbar
          label="Search student, topic or group"
          search={search}
          onSearchChange={setSearch}
          live
          onSearch={runSearch}
          onReset={() => {
            setSelectedCourseIds([]);
            setSelectedAssessmentIds([]);
            setSelectedGroupIds([]);
            setSelectedStatusFilters([]);
            setSelectedSemesterIds([]);
            setSelectedTeacherNames([]);
            setSelectedTypeFilters([]);
            setSelectedModeFilters([]);
            setSelectedFileFilters([]);
            setSelectedLateFilters([]);
            setSelectedTopicFilters([]);
            resetSearch();
          }}
          filters={(
            <>
              {semesterFilterOptions.length ? (
                <MultiFilterSelect
                  label="Semester"
                  value={selectedSemesterIds}
                  options={semesterFilterOptions}
                  onChange={setSelectedSemesterIds}
                />
              ) : null}
              <MultiFilterSelect
                label="Course"
                value={selectedCourseIds}
                options={courseFilterOptions}
                onChange={setSelectedCourseIds}
              />
              {isAdminApprovalsView && teacherFilterOptions.length ? (
                <MultiFilterSelect
                  label="Teacher"
                  value={selectedTeacherNames}
                  options={teacherFilterOptions}
                  onChange={setSelectedTeacherNames}
                />
              ) : null}
              <MultiFilterSelect
                label="Assessment"
                value={selectedAssessmentIds}
                options={assessmentFilterOptions}
                onChange={setSelectedAssessmentIds}
                minWidth={220}
              />
              <MultiFilterSelect
                label="Type"
                value={selectedTypeFilters}
                options={typeFilterOptions}
                onChange={setSelectedTypeFilters}
              />
              <MultiFilterSelect
                label="Mode"
                value={selectedModeFilters}
                options={SUBMISSION_TYPE_OPTIONS}
                onChange={setSelectedModeFilters}
              />
              {groupFilterOptions.length ? (
                <MultiFilterSelect
                  label="Group"
                  value={selectedGroupIds}
                  options={groupFilterOptions}
                  onChange={setSelectedGroupIds}
                  minWidth={200}
                />
              ) : null}
              <MultiFilterSelect
                label="Student status"
                value={selectedStatusFilters}
                options={statusFilterOptions}
                onChange={setSelectedStatusFilters}
                minWidth={200}
              />
              <MultiFilterSelect
                label="File"
                value={selectedFileFilters}
                options={FLAG_FILTER_OPTIONS}
                onChange={setSelectedFileFilters}
              />
              <MultiFilterSelect
                label="Late"
                value={selectedLateFilters}
                options={FLAG_FILTER_OPTIONS}
                onChange={setSelectedLateFilters}
              />
              <MultiFilterSelect
                label="Topic"
                value={selectedTopicFilters}
                options={FLAG_FILTER_OPTIONS}
                onChange={setSelectedTopicFilters}
              />
            </>
          )}
        />
      )}
      toolbar={courseSections.length ? (
        <Stack spacing={1.2} ref={resultsSectionRef}>
          {courseSections.map((section) => (
            <Box key={section.courseTitle}>
              <Stack spacing={0.2} sx={{ mb: 1 }}>
                <Typography sx={{ fontWeight: 800, color: "#13377a" }}>
                  {section.courseTitle}
                </Typography>
                <Typography variant="caption" sx={{ color: "#5b6f91" }}>
                  {[
                    section.course?.semester_name || (section.course?.semester_number ? `Semester ${section.course.semester_number}` : ""),
                    (section.course?.teacher_names || []).join(", "),
                    section.selectedCoursework?.deadline
                      ? `${viewMode === "closed" ? "Closed" : "Due"} ${formatDate(section.selectedCoursework.deadline)}`
                      : "No due date",
                  ].filter(Boolean).join(" · ")}
                </Typography>
              </Stack>
              <Box sx={{ mb: 1.2 }}>
                <Typography sx={{ fontSize: "0.75rem", fontWeight: 700, color: "#35507c", mb: 0.5 }}>
                  {viewMode === "closed" ? "Closed assessments" : "Open assessments"}
                </Typography>
                {section.assessmentTitles.length > 1 ? (
                  <CompactTabs
                    value={section.selectedTitle}
                    onChange={(next) => setSelectedCourseworkByCourse((prev) => ({ ...prev, [section.courseTitle]: next }))}
                    tabs={section.assessmentTitles.map((title) => {
                      const cw = courseworkForTitle(title, section.courseworkGroup, courseworkById);
                      return {
                        value: title,
                        label: `${title} · ${formatDueShort(cw?.deadline)} (${(section.courseworkGroup[title] || []).length})`,
                      };
                    })}
                  />
                ) : (
                  <Typography sx={{ fontWeight: 700, color: "#35507c" }}>
                    {section.selectedTitle} · {formatDueShort(section.selectedCoursework?.deadline)} ({section.items.length})
                  </Typography>
                )}
              </Box>
              <Box
                sx={{
                  p: 1.1,
                  borderRadius: 1.5,
                  bgcolor: "#f3f7ff",
                  border: "1px solid #dbeafe",
                }}
              >
                <Stack
                  direction={{ xs: "column", lg: "row" }}
                  spacing={1}
                  justifyContent="space-between"
                  alignItems={{ lg: "center" }}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 800, color: "#16356f" }}>
                      {`${section.selectedItems.length} selected of ${section.items.length} ${section.items.some((row) => row.group) ? "groups / students" : "students"}`}
            </Typography>
                    <Typography variant="caption" sx={{ color: "#5b6f91", display: "block", mt: 0.2 }}>
                      Groups show the lead only. Open Members to give the same marks to the group or different marks to each student, then use Save typed marks.
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={0.8} useFlexGap flexWrap="wrap" alignItems="center" justifyContent="flex-end">
            <TextField
              size="small"
              type="number"
                      label="Bulk marks"
              value={bulkMarks}
                      onChange={(e) => {
                        const maxMarks = courseworkById[String(section.items[0]?.coursework)]?.max_marks;
                        setBulkMarks(clampMarksInput(e.target.value, maxMarks));
                      }}
              inputProps={{ min: 0, step: 1 }}
                      sx={{ width: 110 }}
                    />
                    <FormControl size="small" sx={{ minWidth: 250 }}>
                      <InputLabel>Bulk action</InputLabel>
                      <Select
                        value={bulkActionByCourse[section.courseTitle] || ""}
                        label="Bulk action"
                        onChange={(e) => handleBulkAction(section, e.target.value)}
                      >
                        <MenuItem value="approve-selected" disabled={!section.selectedApprove.length}>
                          {`Approve selected (${section.selectedApprove.length})`}
                        </MenuItem>
                        <MenuItem value="approve-all" disabled={!section.allApprove.length}>
                          {`Approve all (${section.allApprove.length})`}
                        </MenuItem>
                        <MenuItem value="reject-selected" disabled={!section.selectedReject.length}>
                          {`Reject selected (${section.selectedReject.length})`}
                        </MenuItem>
                        <MenuItem value="reject-all" disabled={!section.allReject.length}>
                          {`Reject all (${section.allReject.length})`}
                        </MenuItem>
                        <MenuItem value="mark-selected" disabled={!section.selectedItems.length || !String(bulkMarks ?? "").trim()}>
                          {`Mark selected (${section.selectedItems.length})`}
                        </MenuItem>
                        <MenuItem value="mark-all" disabled={!section.items.length || !String(bulkMarks ?? "").trim()}>
                          {`Mark all (${section.items.length})`}
                        </MenuItem>
                        <MenuItem value="waiting-selected" disabled={!section.selectedWaiting.length}>
                          {`Waiting selected (${section.selectedWaiting.length})`}
                        </MenuItem>
                        <MenuItem value="waiting-all" disabled={!section.allWaitingRows.length}>
                          {`Waiting all (${section.allWaitingRows.length})`}
                        </MenuItem>
                        <MenuItem value="unmark-selected" disabled={!section.selectedUnmark.length}>
                          {`Unmark selected (${section.selectedUnmark.length})`}
                        </MenuItem>
                        <MenuItem value="unmark-all" disabled={!section.allUnmark.length}>
                          {`Unmark all (${section.allUnmark.length})`}
                        </MenuItem>
                        <MenuItem value="save-typed" disabled={!section.items.length || savingAllMarks}>
                          {savingAllMarks ? "Saving typed marks..." : "Save typed marks"}
                        </MenuItem>
                        <MenuItem value="select-waiting" disabled={!section.items.some((row) => getStudentStatus(row) === "waiting")}>
                          {`Select waiting (${section.items.filter((row) => getStudentStatus(row) === "waiting").length})`}
                        </MenuItem>
                        <MenuItem value="select-requests" disabled={!section.items.some((row) => getStudentStatus(row) === "pending")}>
                          Select requests
                        </MenuItem>
                        <MenuItem value="select-files" disabled={!section.items.some((row) => getStudentStatus(row) === "file_submitted")}>
                          Select file sent
                        </MenuItem>
                        <MenuItem value="expand-groups" disabled={!section.items.some((row) => canShowMembersButton(row, groupsById))}>
                          Expand group members
                        </MenuItem>
                        <MenuItem value="collapse-groups" disabled={!section.items.some((row) => canShowMembersButton(row, groupsById))}>
                          Hide group members
                        </MenuItem>
                        <MenuItem value="export-selected-csv" disabled={!section.selectedItems.length}>
                          {`Export selected CSV (${section.selectedItems.length})`}
                        </MenuItem>
                        <MenuItem value="export-selected-pdf" disabled={!section.selectedItems.length}>
                          {`Export selected PDF (${section.selectedItems.length})`}
                        </MenuItem>
                        {isAdminApprovalsView ? (
                          <MenuItem value="delete-selected" disabled={!section.selectedItems.length || bulkDeleting}>
                            {bulkDeleting ? "Deleting..." : `Delete selected (${section.selectedItems.length})`}
                          </MenuItem>
                        ) : null}
                      </Select>
                    </FormControl>
          </Stack>
        </Stack>
              </Box>
            </Box>
          ))}
        </Stack>
      ) : null}
      footer={displayRows.length ? (
        <Typography variant="body2" color="text.secondary" sx={{ pt: 0.8 }}>
          {(() => {
            const groupCount = displayRows.filter((row) => row.group || row.is_request_group).length;
            const individualCount = displayRows.length - groupCount;
            const windowLabel = viewMode === "closed" ? "Closed" : "Open";
            if (groupCount && individualCount) {
              return `${windowLabel} · ${groupCount} group${groupCount === 1 ? "" : "s"} and ${individualCount} individual student${individualCount === 1 ? "" : "s"} in this view`;
            }
            if (groupCount) {
              return `${windowLabel} · ${groupCount} group${groupCount === 1 ? "" : "s"} in this view`;
            }
            return `${windowLabel} · ${displayRows.length} student${displayRows.length === 1 ? "" : "s"} in this view`;
          })()}
                </Typography>
      ) : null}
    >
        {!courseSections.length && !loading && (
          <Box sx={{ py: 5, textAlign: "center" }}>
            <Typography sx={{ fontWeight: 700, color: "#13377a" }}>
              {viewMode === "closed" ? "No closed assessments in this filter" : "No open assessments in this filter"}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {viewMode === "closed"
                ? "Work still before its deadline is in Open. Reset filters or switch tabs."
                : "Work past its deadline is in Closed. Reset filters or switch tabs."}
                          </Typography>
          </Box>
        )}
        <Stack spacing={2}>
          {courseSections.map((section) => {
            const {
              courseTitle,
              items,
              tableAllChecked,
              tableSomeChecked,
            } = section;
            return (
            <Box key={courseTitle}>
                      <TableContainer sx={{ overflowX: "auto" }}>
                      <Table
                        size="small"
                        stickyHeader
                        sx={{
                          minWidth: 1040,
                          "& th": { py: 0.9, fontWeight: 700, color: "#35507c", bgcolor: "#f7faff" },
                          "& td": { py: 1, verticalAlign: "middle" },
                          "& tbody tr:nth-of-type(even)": { bgcolor: "#fbfdff" },
                        }}
                      >
                        <TableHead>
                          <TableRow>
                            <TableCell padding="checkbox">
                              <Checkbox
                                size="small"
                                checked={tableAllChecked}
                                indeterminate={tableSomeChecked}
                                onChange={() => toggleSelectAllItems(items)}
                              />
                            </TableCell>
                            <TableCell sx={{ width: 56 }}>Sr #</TableCell>
                                <TableCell>Name</TableCell>
                            <TableCell>Roll no</TableCell>
                            <TableCell>Date / time</TableCell>
                                <TableCell>Status</TableCell>
                            <TableCell>Marks</TableCell>
                                <TableCell>File</TableCell>
                            <TableCell align="right">Action</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {items.map((item, idx) => {
                            const memberRows = getExpandableMemberRows(item, groupsById);
                            const expanded = Boolean(openGroupRows[getRowSelectKey(item, idx)]);
                            return (
                              <Fragment key={item.id}>
                                {renderApprovalTableRow(item, idx, { sr: idx + 1, isExpanded: expanded })}
                                {expanded
                                  ? memberRows.map((member, memberIdx) =>
                                      renderApprovalTableRow(member, `${idx}-m${memberIdx}`, { isMemberRow: true })
                                    )
                                  : null}
                              </Fragment>
                            );
                          })}
                                            </TableBody>
                                          </Table>
                      </TableContainer>
                                        </Box>
                    );
                  })}
        </Stack>
        {loading && !isGlobalLoading && <Stack alignItems="center" sx={{ py: 2 }}><CircularProgress size={24} /></Stack>}
    </ListingPage>

      <Dialog
        open={memberDialogOpen}
        onClose={handleMemberDialogClose}
        maxWidth="md"
        fullWidth
        disableEscapeKeyDown
      >
        <DialogTitle>{memberDialogTitle || "Group members"}</DialogTitle>
        <DialogContent dividers sx={{ p: 0, maxHeight: "72vh" }}>
          <Box sx={{ px: 2, py: 1.2, bgcolor: "#f8fbff", borderBottom: "1px solid #e2e8f0" }}>
            <Typography variant="caption" sx={{ color: "#5b6f91", display: "block", mb: 0.8 }}>
              Lead marks apply to the whole group. Change any member to give individual marks. One save writes both.
            </Typography>
            {memberDialogSource ? (
              <TextField
                size="small"
                type="number"
                label="Group marks"
                value={getFeedbackDraft(memberDialogSource).marks}
                onChange={(e) => handleMarksDraftChange(memberDialogSource, e.target.value)}
                sx={{ width: 140 }}
              />
            ) : null}
          </Box>
          <Box sx={{ overflowX: "auto" }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ minWidth: 220 }}>Name</TableCell>
                  <TableCell sx={{ minWidth: 130 }}>Roll No</TableCell>
                  <TableCell sx={{ minWidth: 160 }}>Individual marks</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {memberDialogItems.map((member, idx) => {
                  const memberSubmission = member.linked_submission;
                  const maxMarks = courseworkById[String(memberSubmission?.coursework || memberDialogCourseworkId)]?.max_marks;
                  return (
                    <TableRow key={`${member.id || member.student_id || idx}-dialog`}>
                      <TableCell>
                        <PersonNameCell person={member} name={member.name} size={26} />
                      </TableCell>
                      <TableCell>{member.roll_no || "-"}</TableCell>
                      <TableCell>
                        {memberSubmission ? (
                          <TextField
                            size="small"
                            type="number"
                            placeholder={maxMarks ? ` / ${formatMarks(maxMarks)}` : "Marks"}
                            value={getFeedbackDraft(memberSubmission).marks}
                            onChange={(e) => handleMarksDraftChange(memberSubmission, e.target.value)}
                            inputProps={{ min: 0, max: maxMarks || undefined, step: 1 }}
                            sx={{ width: 110 }}
                          />
                        ) : (
                          <Typography variant="caption" color="text.secondary">No submission record</Typography>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeMemberDialog}>Close</Button>
          <Button variant="contained" onClick={saveMemberDialogMarks} disabled={savingAllMarks}>
            {savingAllMarks ? "Saving..." : "Save marks"}
          </Button>
        </DialogActions>
      </Dialog>

    </Box>
  );
};

export default SubmissionsPage;
