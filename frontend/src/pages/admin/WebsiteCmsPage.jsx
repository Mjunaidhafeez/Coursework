import LanguageRoundedIcon from "@mui/icons-material/LanguageRounded";
import SaveRoundedIcon from "@mui/icons-material/SaveRounded";
import { Alert, Box, Button, Chip, FormControlLabel, Paper, Stack, Switch, TextField, Typography } from "@mui/material";
import { useEffect, useState } from "react";

import api from "../../api/client";
import { ENDPOINTS } from "../../api/endpoints";
import CmsMediaField from "../../components/shared/CmsMediaField";
import CompactTabs from "../../components/shared/CompactTabs";
import ListingPage from "../../components/shared/ListingPage";
import { useUi } from "../../context/UiContext";
import { extractApiErrorMessage } from "../../utils/apiErrors";
import { coverAndExtras, mergeUploadedUrls, uploadWebsiteFiles } from "../../utils/websiteCms";
import { listRows } from "../campus/listRows";

const emptyAnnouncement = { title: "", excerpt: "", body: "", image_url: "", image_urls: [], published: true };
const emptyGallery = { title: "", album: "Campus", image_url: "", published: true };
const emptyDownload = { title: "", description: "", file_url: "", published: true };
const emptyTeacher = { name: "", designation: "", department: "", degrees: "", bio: "", photo_url: "", published: true };
const emptyAlumni = { name: "", batch: "", program: "", current_role: "", story: "", photo_url: "", published: true };
const emptyResult = { student_name: "", roll_no: "", program: "", year: "", grade: "", marks: "", teacher_names: "", degrees: "", photo_url: "", published: true };
const emptyStudent = { name: "", roll_no: "", semester: "", class_name: "", note: "", photo_url: "", published: true };
const emptyActivity = { title: "", body: "", image_url: "", image_urls: [], posted_on: "", semester: "", class_name: "", places: [], published: true };

const TABS = [
  { value: "brand", label: "Brand" },
  { value: "pages", label: "Pages" },
  { value: "teachers", label: "Faculty" },
  { value: "alumni", label: "Alumni" },
  { value: "students", label: "Students" },
  { value: "activities", label: "Activities" },
  { value: "results", label: "Results" },
  { value: "announcements", label: "Announcements" },
  { value: "gallery", label: "Gallery" },
  { value: "downloads", label: "Downloads" },
  { value: "inquiries", label: "Inquiries" },
  { value: "login", label: "Login" },
];

const hexColor = (value, fallback) => (/^#[0-9a-fA-F]{6}$/.test(value || "") ? value : fallback);

const ColorField = ({ label, value, fallback, onChange }) => (
  <Stack direction="row" spacing={1} alignItems="center" sx={{ flex: 1, minWidth: 160 }}>
    <Box
      component="input"
      type="color"
      value={hexColor(value, fallback)}
      onChange={(e) => onChange(e.target.value)}
      sx={{ width: 42, height: 38, p: 0, border: "1px solid #d5deea", borderRadius: 1, bgcolor: "#fff", cursor: "pointer" }}
    />
    <TextField size="small" label={label} value={value || ""} onChange={(e) => onChange(e.target.value)} fullWidth />
  </Stack>
);

const blankRow = (fields) => Object.fromEntries(fields.map((field) => [field.key, ""]));

const PairEditor = ({ rows, fields, onChange, addLabel }) => {
  const list = Array.isArray(rows) ? rows : [];
  const update = (index, key, value) => onChange(list.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
  return (
    <Stack spacing={0.7}>
      {list.map((row, index) => (
        <Stack key={index} direction={{ xs: "column", sm: "row" }} spacing={0.6} alignItems={{ sm: "center" }}>
          {fields.map((field) => (
            <TextField
              key={field.key}
              size="small"
              label={field.label}
              value={row[field.key] || ""}
              onChange={(e) => update(index, field.key, e.target.value)}
              fullWidth
            />
          ))}
          <Button color="error" onClick={() => onChange(list.filter((_, i) => i !== index))}>
            Remove
          </Button>
        </Stack>
      ))}
      <Button size="small" onClick={() => onChange([...list, blankRow(fields)])} sx={{ alignSelf: "flex-start" }}>
        {addLabel}
      </Button>
    </Stack>
  );
};

const Panel = ({ title, hint, children }) => (
  <Paper variant="outlined" sx={{ p: 1.4, borderColor: "#e2e8f0", borderRadius: 2 }}>
    {title ? <Typography sx={{ fontWeight: 800, mb: 0.4 }}>{title}</Typography> : null}
    {hint ? (
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.1 }}>
        {hint}
      </Typography>
    ) : null}
    <Stack spacing={1}>{children}</Stack>
  </Paper>
);

const PublishedList = ({ rows, titleOf, imageOf, onRemove, onEdit, onToggle }) => {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const visible = needle ? rows.filter((item) => titleOf(item).toLowerCase().includes(needle)) : rows;
  return (
    <Stack spacing={0.8}>
      <TextField size="small" label={`Search ${rows.length}`} value={query} onChange={(e) => setQuery(e.target.value)} />
      {!visible.length ? <Typography color="text.secondary">{rows.length ? "No matches." : "Nothing published yet."}</Typography> : null}
      {visible.map((item) => (
        <Stack key={item.id} direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap" sx={{ p: 1, border: "1px solid #e2e8f0", borderRadius: 1.5 }}>
          {imageOf?.(item) ? (
            <Box component="img" src={imageOf(item)} alt="" sx={{ width: 52, height: 52, objectFit: "cover", borderRadius: 1 }} />
          ) : null}
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ overflow: "hidden", textOverflow: "ellipsis" }}>{titleOf(item)}</Typography>
            <Chip size="small" label={item.published === false ? "Hidden" : "Live"} color={item.published === false ? "default" : "success"} sx={{ mt: 0.4, height: 20 }} />
          </Box>
          {onEdit ? (
            <Button size="small" onClick={() => onEdit(item)}>
              Edit
            </Button>
          ) : null}
          {onToggle ? (
            <Button size="small" onClick={() => onToggle(item)}>
              {item.published === false ? "Show" : "Hide"}
            </Button>
          ) : null}
          <Button size="small" color="error" onClick={() => onRemove(item.id)}>
            Remove
          </Button>
        </Stack>
      ))}
    </Stack>
  );
};

const WebsiteCmsPage = () => {
  const { notify } = useUi();
  const [tab, setTab] = useState("brand");
  const [form, setForm] = useState({});
  const [lists, setLists] = useState({
    announcements: [],
    gallery: [],
    downloads: [],
    teachers: [],
    alumni: [],
    results: [],
    students: [],
    activities: [],
    inquiries: [],
  });
  const [announcement, setAnnouncement] = useState(emptyAnnouncement);
  const [photo, setPhoto] = useState(emptyGallery);
  const [download, setDownload] = useState(emptyDownload);
  const [teacher, setTeacher] = useState(emptyTeacher);
  const [alumnus, setAlumnus] = useState(emptyAlumni);
  const [result, setResult] = useState(emptyResult);
  const [student, setStudent] = useState(emptyStudent);
  const [activity, setActivity] = useState(emptyActivity);
  const [reply, setReply] = useState({});
  const [pageQuery, setPageQuery] = useState("");
  const [busy, setBusy] = useState("");

  const load = async () => {
    const [settingsRes, annRes, galRes, dlRes, teachRes, alumRes, resRes, stuRes, actRes, inqRes] = await Promise.all([
      api.get(ENDPOINTS.websiteSettings),
      api.get(`${ENDPOINTS.websiteAnnouncements}?page_size=50`),
      api.get(`${ENDPOINTS.websiteGallery}?page_size=120`),
      api.get(`${ENDPOINTS.websiteDownloads}?page_size=80`),
      api.get(`${ENDPOINTS.websiteTeachers}?page_size=50`),
      api.get(`${ENDPOINTS.websiteAlumni}?page_size=50`),
      api.get(`${ENDPOINTS.websiteResults}?page_size=50`),
      api.get(`${ENDPOINTS.websiteStudents}?page_size=200`),
      api.get(`${ENDPOINTS.websiteActivities}?page_size=100`),
      api.get(`${ENDPOINTS.websiteInquiries}?page_size=50`),
    ]);
    setForm(settingsRes.data);
    setLists({
      announcements: listRows(annRes.data),
      gallery: listRows(galRes.data),
      downloads: listRows(dlRes.data),
      teachers: listRows(teachRes.data),
      alumni: listRows(alumRes.data),
      results: listRows(resRes.data),
      students: listRows(stuRes.data),
      activities: listRows(actRes.data),
      inquiries: listRows(inqRes.data),
    });
  };

  useEffect(() => {
    load().catch(() => notify("Could not load website CMS", "error"));
  }, []);

  const setField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  const setPage = (slug, key, value) => {
    setForm((prev) => ({
      ...prev,
      pages: { ...(prev.pages || {}), [slug]: { ...(prev.pages?.[slug] || {}), [key]: value } },
    }));
  };
  const setFlag = (key, enabled) => {
    setForm((prev) => ({ ...prev, page_flags: { ...(prev.page_flags || {}), [key]: enabled, home: true } }));
  };

  const pickFiles = async (files, applyUrls) => {
    setBusy("upload");
    try {
      const urls = await uploadWebsiteFiles(api, ENDPOINTS.websiteUpload, files);
      if (!urls.length) throw new Error("Upload returned no file URL");
      applyUrls(urls);
      notify(urls.length > 1 ? `${urls.length} files uploaded` : "File uploaded");
      return urls;
    } catch (err) {
      notify(extractApiErrorMessage(err), "error");
      return [];
    } finally {
      setBusy("");
    }
  };

  const createRow = async (endpoint, payload, reset, ok = "Published on the website") => {
    setBusy("save");
    try {
      const { id, published_at, created_at, source_user, images, ...body } = payload;
      if (id) await api.patch(`${endpoint}${id}/`, body);
      else await api.post(endpoint, body);
      reset();
      await load();
      notify(ok);
    } catch (err) {
      notify(extractApiErrorMessage(err), "error");
    } finally {
      setBusy("");
    }
  };

  const togglePublished = async (endpoint, item) => {
    const show = item.published === false;
    setBusy("save");
    try {
      await api.patch(`${endpoint}${item.id}/`, { published: show });
      await load();
      notify(show ? "Shown on the website" : "Hidden from the website");
    } catch (err) {
      notify(extractApiErrorMessage(err), "error");
    } finally {
      setBusy("");
    }
  };

  const createMany = async (endpoint, items, reset, ok) => {
    if (!items.length) return;
    setBusy("save");
    try {
      await api.post(`${endpoint}bulk/`, { items });
      reset();
      await load();
      notify(ok);
    } catch (err) {
      notify(extractApiErrorMessage(err), "error");
    } finally {
      setBusy("");
    }
  };

  const requireText = (value, message) => {
    if (String(value || "").trim()) return true;
    notify(message, "error");
    return false;
  };

  const removeRow = async (endpoint, id) => {
    if (!window.confirm("Remove this from the website? This cannot be undone.")) return;
    try {
      await api.delete(`${endpoint}${id}/`);
      await load();
    } catch (err) {
      notify(extractApiErrorMessage(err), "error");
    }
  };

  const activityImages = mergeUploadedUrls([activity.image_url], activity.image_urls);
  const announcementImages = mergeUploadedUrls([announcement.image_url], announcement.image_urls);

  const publishActivity = () => {
    if (!activity.title.trim() || !activity.body.trim()) {
      notify("Activity title and details are required", "error");
      return;
    }
    const media = coverAndExtras(activityImages);
    return createRow(
      ENDPOINTS.websiteActivities,
      { ...activity, ...media, posted_on: activity.posted_on || new Date().toISOString().slice(0, 10) },
      () => setActivity(emptyActivity),
      activity.id ? "Activity updated" : "Activity published on the website"
    );
  };

  const publishAnnouncement = () => {
    if (!announcement.title.trim() || !announcement.body.trim()) {
      notify("Announcement title and body are required", "error");
      return;
    }
    const media = coverAndExtras(announcementImages);
    return createRow(
      ENDPOINTS.websiteAnnouncements,
      { ...announcement, ...media },
      () => setAnnouncement(emptyAnnouncement),
      announcement.id ? "Announcement updated" : "Announcement published"
    );
  };

  const publishGallery = async (files) => {
    if (photo.id && !files?.length) {
      return createRow(
        ENDPOINTS.websiteGallery,
        { id: photo.id, title: photo.title, album: photo.album || "Campus", image_url: photo.image_url, published: photo.published !== false },
        () => setPhoto(emptyGallery),
        "Photo updated"
      );
    }
    const uploaded = files?.length ? await pickFiles(files, () => {}) : [];
    const urls = mergeUploadedUrls([photo.image_url], uploaded);
    if (!urls.length) {
      notify("Choose one or more photos first", "error");
      return;
    }
    return createMany(
      ENDPOINTS.websiteGallery,
      urls.map((image_url) => ({ title: photo.title, album: photo.album || "Campus", image_url, published: true })),
      () => setPhoto(emptyGallery),
      `${urls.length} photo${urls.length === 1 ? "" : "s"} published`
    );
  };

  const publishDownloads = async (files) => {
    if (download.id && !files?.length) {
      return createRow(
        ENDPOINTS.websiteDownloads,
        {
          id: download.id,
          title: download.title,
          description: download.description,
          file_url: download.file_url,
          original_name: download.original_name || "",
          published: download.published !== false,
        },
        () => setDownload(emptyDownload),
        "Download updated"
      );
    }
    const list = Array.from(files || []);
    const uploaded = list.length ? await pickFiles(list, () => {}) : [];
    const urls = mergeUploadedUrls([download.file_url], uploaded);
    if (!urls.length) {
      notify("Choose one or more files first", "error");
      return;
    }
    return createMany(
      ENDPOINTS.websiteDownloads,
      urls.map((file_url, idx) => ({
        title: download.title || list[idx]?.name?.replace(/\.[^.]+$/, "") || "Download",
        description: download.description,
        file_url,
        original_name: list[idx]?.name || "",
        published: true,
      })),
      () => setDownload(emptyDownload),
      `${urls.length} file${urls.length === 1 ? "" : "s"} published`
    );
  };

  const saveSettings = async () => {
    setBusy("settings");
    try {
      const { data } = await api.patch(ENDPOINTS.websiteSettings, form);
      setForm(data);
      notify("Website saved");
    } catch (err) {
      notify(extractApiErrorMessage(err), "error");
    } finally {
      setBusy("");
    }
  };

  const importPortalStudents = async () => {
    try {
      const { data } = await api.post(`${ENDPOINTS.websiteStudents}import-portal/`);
      notify(`Imported ${data.created} students, skipped ${data.skipped}`);
      load();
    } catch (err) {
      notify(extractApiErrorMessage(err), "error");
    }
  };

  const sendReply = async (id) => {
    if (!requireText(reply[id], "Write a reply before sending")) return;
    try {
      await api.post(`${ENDPOINTS.websiteInquiries}${id}/reply/`, { body: reply[id] || "" });
      notify("Reply emailed and saved in Messages");
      setReply((prev) => ({ ...prev, [id]: "" }));
      load();
    } catch (err) {
      notify(extractApiErrorMessage(err), "error");
    }
  };

  const pages = form.pages || {};
  const flags = form.page_flags || {};
  const catalog = form.page_catalog || [];

  return (
    <ListingPage
      title="University website"
      icon={<LanguageRoundedIcon />}
      subtitle="Brand, pages, and campus content for the public website."
      actions={
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" href="/" target="_blank" rel="noreferrer">
            View website
          </Button>
          <Button variant="contained" startIcon={<SaveRoundedIcon />} onClick={saveSettings} disabled={Boolean(busy)}>
            Save website
          </Button>
        </Stack>
      }
    >
      <Stack spacing={1.3}>
        <Alert severity="info" sx={{ py: 0.4 }}>
          Save website updates brand, colours, pages, and login. Published activities float full-size on the homepage as soon as the site opens. Hide keeps a post off the site without deleting it. Edit loads it back into the form.
        </Alert>
        <CompactTabs value={tab} onChange={setTab} tabs={TABS} />

        {tab === "brand" ? (
          <Stack direction={{ xs: "column", md: "row" }} spacing={1.2} alignItems="stretch">
            <Panel title="Identity" hint="This name, logo, and colours appear on every public page.">
              <TextField size="small" label="Site name" value={form.site_name || ""} onChange={(e) => setField("site_name", e.target.value)} />
              <TextField size="small" label="Tagline" value={form.tagline || ""} onChange={(e) => setField("tagline", e.target.value)} />
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                <ColorField label="Primary" value={form.primary_color} fallback="#102a5c" onChange={(value) => setField("primary_color", value)} />
                <ColorField label="Accent" value={form.accent_color} fallback="#c9a227" onChange={(value) => setField("accent_color", value)} />
              </Stack>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                <ColorField label="Secondary" value={form.secondary_color} fallback="#8c1d2c" onChange={(value) => setField("secondary_color", value)} />
                <ColorField label="Header" value={form.header_color} fallback="#0b1c40" onChange={(value) => setField("header_color", value)} />
                <ColorField label="Footer" value={form.footer_color} fallback="#071428" onChange={(value) => setField("footer_color", value)} />
              </Stack>
              <TextField size="small" label="Footer text" value={form.footer_text || ""} onChange={(e) => setField("footer_text", e.target.value)} />
              <TextField size="small" label="Phone" value={form.phone || ""} onChange={(e) => setField("phone", e.target.value)} />
              <TextField size="small" label="Email" value={form.email || ""} onChange={(e) => setField("email", e.target.value)} />
              <TextField size="small" label="Address" value={form.address || ""} onChange={(e) => setField("address", e.target.value)} />
              <TextField size="small" label="Facebook" value={form.facebook || ""} onChange={(e) => setField("facebook", e.target.value)} />
              <TextField size="small" label="Twitter / X" value={form.twitter || ""} onChange={(e) => setField("twitter", e.target.value)} />
              <TextField size="small" label="Instagram" value={form.instagram || ""} onChange={(e) => setField("instagram", e.target.value)} />
              <TextField size="small" label="YouTube" value={form.youtube || ""} onChange={(e) => setField("youtube", e.target.value)} />
            </Panel>
            <Panel title="Logo & hero" hint="Upload one image at a time. Changes appear after Save website.">
              {form.logo_url ? <Box component="img" src={form.logo_url} alt="" sx={{ height: 56, objectFit: "contain" }} /> : null}
              <CmsMediaField
                urls={form.logo_url ? [form.logo_url] : []}
                onUrls={(urls) => setField("logo_url", urls[0] || "")}
                multiple={false}
                label="Upload logo"
                busy={busy === "upload"}
                onPick={(files) => pickFiles(files, (urls) => setField("logo_url", urls[0] || ""))}
              />
              {form.hero_image_url ? (
                <Box component="img" src={form.hero_image_url} alt="" sx={{ width: "100%", maxHeight: 180, objectFit: "cover", borderRadius: 1.5 }} />
              ) : null}
              <CmsMediaField
                urls={form.hero_image_url ? [form.hero_image_url] : []}
                onUrls={(urls) => setField("hero_image_url", urls[0] || "")}
                multiple={false}
                label="Upload hero"
                busy={busy === "upload"}
                onPick={(files) => pickFiles(files, (urls) => setField("hero_image_url", urls[0] || ""))}
              />
              <Paper sx={{ p: 2, bgcolor: form.header_color || "#0b1c40", color: "#fff", borderRadius: 2 }}>
                <Typography sx={{ fontWeight: 800 }}>{form.site_name || "University"}</Typography>
                <Typography variant="body2" sx={{ opacity: 0.8 }}>
                  {form.tagline || "Your public website preview"}
                </Typography>
              </Paper>
            </Panel>
          </Stack>
        ) : null}

        {tab === "pages" ? (
          <Stack spacing={1.2}>
            <Typography color="text.secondary">Switch a page off to hide it from the public menu. Home stays on.</Typography>
            <TextField size="small" label="Find a page" value={pageQuery} onChange={(e) => setPageQuery(e.target.value)} />
            {catalog.filter((item) => item.label.toLowerCase().includes(pageQuery.trim().toLowerCase())).map((item) => {
              const page = pages[item.key] || {};
              return (
                <Panel key={item.key} title={item.label}>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ sm: "center" }}>
                    <FormControlLabel
                      disabled={item.key === "home"}
                      control={<Switch checked={flags[item.key] !== false} onChange={(e) => setFlag(item.key, e.target.checked)} />}
                      label="Visible"
                    />
                    <TextField size="small" label="Menu name" value={page.nav_label || ""} onChange={(e) => setPage(item.key, "nav_label", e.target.value)} />
                    <TextField
                      size="small"
                      label="Page title"
                      value={page.title || page.hero_title || ""}
                      onChange={(e) => setPage(item.key, item.key === "home" ? "hero_title" : "title", e.target.value)}
                    />
                  </Stack>
                  {page.background_url ? (
                    <Box component="img" src={page.background_url} alt="" sx={{ width: "100%", maxHeight: 120, objectFit: "cover", borderRadius: 1 }} />
                  ) : null}
                  <CmsMediaField
                    urls={page.background_url ? [page.background_url] : []}
                    onUrls={(urls) => setPage(item.key, "background_url", urls[0] || "")}
                    multiple={false}
                    label="Upload background"
                    busy={busy === "upload"}
                    onPick={(files) => pickFiles(files, (urls) => setPage(item.key, "background_url", urls[0] || ""))}
                  />
                  <TextField
                    size="small"
                    multiline
                    minRows={2}
                    label={item.key === "home" ? "Hero subtitle" : item.key === "about" ? "Mission" : item.key === "vc" ? "Message" : "Intro"}
                    value={page[item.key === "home" ? "hero_subtitle" : item.key === "about" ? "mission" : item.key === "vc" ? "body" : "intro"] || ""}
                    onChange={(e) => setPage(item.key, item.key === "home" ? "hero_subtitle" : item.key === "about" ? "mission" : item.key === "vc" ? "body" : "intro", e.target.value)}
                  />
                  {item.key === "home" ? (
                    <PairEditor rows={page.highlights} fields={[{ key: "title", label: "Highlight" }, { key: "text", label: "Text" }]} onChange={(rows) => setPage(item.key, "highlights", rows)} addLabel="Add highlight" />
                  ) : null}
                  {item.key === "about" ? (
                    <TextField size="small" multiline minRows={3} label="History" value={page.history || ""} onChange={(e) => setPage(item.key, "history", e.target.value)} />
                  ) : null}
                  {item.key === "vc" ? (
                    <Stack spacing={1}>
                      <TextField size="small" label="Name" value={page.name || ""} onChange={(e) => setPage(item.key, "name", e.target.value)} />
                      <TextField size="small" label="Role" value={page.role || ""} onChange={(e) => setPage(item.key, "role", e.target.value)} />
                      <CmsMediaField
                        urls={page.photo_url ? [page.photo_url] : []}
                        onUrls={(urls) => setPage(item.key, "photo_url", urls[0] || "")}
                        multiple={false}
                        label="Upload portrait"
                        busy={busy === "upload"}
                        onPick={(files) => pickFiles(files, (urls) => setPage(item.key, "photo_url", urls[0] || ""))}
                      />
                    </Stack>
                  ) : null}
                  {item.key === "programs" ? (
                    <PairEditor rows={page.items} fields={[{ key: "name", label: "Programme" }, { key: "summary", label: "Summary" }]} onChange={(rows) => setPage(item.key, "items", rows)} addLabel="Add programme" />
                  ) : null}
                  {item.key === "admissions" ? (
                    <Stack spacing={1}>
                      <PairEditor rows={page.steps} fields={[{ key: "title", label: "Step" }, { key: "text", label: "Detail" }]} onChange={(rows) => setPage(item.key, "steps", rows)} addLabel="Add step" />
                      <TextField size="small" multiline minRows={2} label="Requirements" value={page.requirements || ""} onChange={(e) => setPage(item.key, "requirements", e.target.value)} />
                    </Stack>
                  ) : null}
                  {["campus", "scholarships", "why"].includes(item.key) ? (
                    <PairEditor rows={page.items} fields={[{ key: "title", label: "Title" }, { key: "text", label: "Text" }]} onChange={(rows) => setPage(item.key, "items", rows)} addLabel="Add card" />
                  ) : null}
                </Panel>
              );
            })}
          </Stack>
        ) : null}

        {tab === "teachers" ? (
          <Stack direction={{ xs: "column", md: "row" }} spacing={1.2}>
            <Panel title="Add faculty" hint="Portal teachers with “Show on website” appear automatically. Use this for extra profiles.">
              <TextField size="small" label="Name" value={teacher.name} onChange={(e) => setTeacher({ ...teacher, name: e.target.value })} />
              <TextField size="small" label="Designation" value={teacher.designation} onChange={(e) => setTeacher({ ...teacher, designation: e.target.value })} />
              <TextField size="small" label="Department" value={teacher.department} onChange={(e) => setTeacher({ ...teacher, department: e.target.value })} />
              <TextField size="small" label="Professional degrees" value={teacher.degrees} onChange={(e) => setTeacher({ ...teacher, degrees: e.target.value })} />
              <TextField size="small" multiline minRows={2} label="Bio" value={teacher.bio} onChange={(e) => setTeacher({ ...teacher, bio: e.target.value })} />
              <CmsMediaField
                urls={teacher.photo_url ? [teacher.photo_url] : []}
                onUrls={(urls) => setTeacher((prev) => ({ ...prev, photo_url: urls[0] || "" }))}
                multiple={false}
                label="Upload photo"
                busy={busy === "upload"}
                onPick={(files) => pickFiles(files, (urls) => setTeacher((prev) => ({ ...prev, photo_url: urls[0] || "" })))}
              />
              <Stack direction="row" spacing={1}>
                <Button variant="contained" disabled={Boolean(busy)} onClick={() => { if (!requireText(teacher.name, "Faculty name is required")) return; createRow(ENDPOINTS.websiteTeachers, teacher, () => setTeacher(emptyTeacher), teacher.id ? "Faculty updated" : "Published on the website"); }} sx={{ alignSelf: "flex-start" }}>
                  {teacher.id ? "Update faculty" : "Add faculty"}
                </Button>
                {teacher.id ? <Button onClick={() => setTeacher(emptyTeacher)}>Cancel</Button> : null}
              </Stack>
            </Panel>
            <Panel title="Published faculty">
              <PublishedList
                rows={lists.teachers}
                titleOf={(item) => `${item.name} · ${item.degrees || item.designation || ""}`}
                imageOf={(item) => item.photo_url}
                onEdit={setTeacher}
                onToggle={(item) => togglePublished(ENDPOINTS.websiteTeachers, item)}
                onRemove={(id) => removeRow(ENDPOINTS.websiteTeachers, id)}
              />
            </Panel>
          </Stack>
        ) : null}

        {tab === "alumni" ? (
          <Stack direction={{ xs: "column", md: "row" }} spacing={1.2}>
            <Panel title="Add alumnus">
              <TextField size="small" label="Name" value={alumnus.name} onChange={(e) => setAlumnus({ ...alumnus, name: e.target.value })} />
              <TextField size="small" label="Batch" value={alumnus.batch} onChange={(e) => setAlumnus({ ...alumnus, batch: e.target.value })} />
              <TextField size="small" label="Program" value={alumnus.program} onChange={(e) => setAlumnus({ ...alumnus, program: e.target.value })} />
              <TextField size="small" label="Current role" value={alumnus.current_role} onChange={(e) => setAlumnus({ ...alumnus, current_role: e.target.value })} />
              <TextField size="small" multiline minRows={2} label="Story" value={alumnus.story} onChange={(e) => setAlumnus({ ...alumnus, story: e.target.value })} />
              <CmsMediaField
                urls={alumnus.photo_url ? [alumnus.photo_url] : []}
                onUrls={(urls) => setAlumnus((prev) => ({ ...prev, photo_url: urls[0] || "" }))}
                multiple={false}
                label="Upload photo"
                busy={busy === "upload"}
                onPick={(files) => pickFiles(files, (urls) => setAlumnus((prev) => ({ ...prev, photo_url: urls[0] || "" })))}
              />
              <Stack direction="row" spacing={1}>
                <Button variant="contained" disabled={Boolean(busy)} onClick={() => { if (!requireText(alumnus.name, "Alumnus name is required")) return; createRow(ENDPOINTS.websiteAlumni, alumnus, () => setAlumnus(emptyAlumni), alumnus.id ? "Alumnus updated" : "Published on the website"); }} sx={{ alignSelf: "flex-start" }}>
                  {alumnus.id ? "Update alumnus" : "Add alumnus"}
                </Button>
                {alumnus.id ? <Button onClick={() => setAlumnus(emptyAlumni)}>Cancel</Button> : null}
              </Stack>
            </Panel>
            <Panel title="Published alumni">
              <PublishedList
                rows={lists.alumni}
                titleOf={(item) => `${item.name} · ${item.batch || ""}`}
                imageOf={(item) => item.photo_url}
                onEdit={setAlumnus}
                onToggle={(item) => togglePublished(ENDPOINTS.websiteAlumni, item)}
                onRemove={(id) => removeRow(ENDPOINTS.websiteAlumni, id)}
              />
            </Panel>
          </Stack>
        ) : null}

        {tab === "results" ? (
          <Stack direction={{ xs: "column", md: "row" }} spacing={1.2}>
            <Panel title="Add result">
              <TextField size="small" label="Student name" value={result.student_name} onChange={(e) => setResult({ ...result, student_name: e.target.value })} />
              <TextField size="small" label="Roll no" value={result.roll_no} onChange={(e) => setResult({ ...result, roll_no: e.target.value })} />
              <TextField size="small" label="Program" value={result.program} onChange={(e) => setResult({ ...result, program: e.target.value })} />
              <TextField size="small" label="Year" value={result.year} onChange={(e) => setResult({ ...result, year: e.target.value })} />
              <TextField size="small" label="Grade / CGPA" value={result.grade} onChange={(e) => setResult({ ...result, grade: e.target.value })} />
              <TextField size="small" label="Marks" value={result.marks} onChange={(e) => setResult({ ...result, marks: e.target.value })} />
              <TextField size="small" label="Teacher names" value={result.teacher_names} onChange={(e) => setResult({ ...result, teacher_names: e.target.value })} />
              <TextField size="small" label="Degrees" value={result.degrees} onChange={(e) => setResult({ ...result, degrees: e.target.value })} />
              <CmsMediaField
                urls={result.photo_url ? [result.photo_url] : []}
                onUrls={(urls) => setResult((prev) => ({ ...prev, photo_url: urls[0] || "" }))}
                multiple={false}
                label="Upload student photo"
                busy={busy === "upload"}
                onPick={(files) => pickFiles(files, (urls) => setResult((prev) => ({ ...prev, photo_url: urls[0] || "" })))}
              />
              <Stack direction="row" spacing={1}>
                <Button variant="contained" disabled={Boolean(busy)} onClick={() => { if (!requireText(result.student_name, "Student name is required") || !requireText(result.roll_no, "Roll number is required")) return; createRow(ENDPOINTS.websiteResults, result, () => setResult(emptyResult), result.id ? "Result updated" : "Published on the website"); }} sx={{ alignSelf: "flex-start" }}>
                  {result.id ? "Update result" : "Add result"}
                </Button>
                {result.id ? <Button onClick={() => setResult(emptyResult)}>Cancel</Button> : null}
              </Stack>
            </Panel>
            <Panel title="Published results">
              <PublishedList
                rows={lists.results}
                titleOf={(item) => `${item.student_name} · ${item.roll_no}`}
                imageOf={(item) => item.photo_url}
                onEdit={setResult}
                onToggle={(item) => togglePublished(ENDPOINTS.websiteResults, item)}
                onRemove={(id) => removeRow(ENDPOINTS.websiteResults, id)}
              />
            </Panel>
          </Stack>
        ) : null}

        {tab === "students" ? (
          <Stack direction={{ xs: "column", md: "row" }} spacing={1.2}>
            <Panel title="Extra student profiles" hint="Portal students with “Show on website” appear automatically.">
              <Button variant="outlined" onClick={importPortalStudents} sx={{ alignSelf: "flex-start" }}>
                Publish portal students
              </Button>
              <TextField size="small" label="Name" value={student.name} onChange={(e) => setStudent({ ...student, name: e.target.value })} />
              <TextField size="small" label="Roll no" value={student.roll_no} onChange={(e) => setStudent({ ...student, roll_no: e.target.value })} />
              <TextField size="small" label="Semester" value={student.semester} onChange={(e) => setStudent({ ...student, semester: e.target.value })} />
              <TextField size="small" label="Class / course" value={student.class_name} onChange={(e) => setStudent({ ...student, class_name: e.target.value })} />
              <TextField size="small" label="Note" value={student.note} onChange={(e) => setStudent({ ...student, note: e.target.value })} />
              <CmsMediaField
                urls={student.photo_url ? [student.photo_url] : []}
                onUrls={(urls) => setStudent((prev) => ({ ...prev, photo_url: urls[0] || "" }))}
                multiple={false}
                label="Upload photo"
                busy={busy === "upload"}
                onPick={(files) => pickFiles(files, (urls) => setStudent((prev) => ({ ...prev, photo_url: urls[0] || "" })))}
              />
              <Stack direction="row" spacing={1}>
                <Button variant="contained" disabled={Boolean(busy)} onClick={() => { if (!requireText(student.name, "Student name is required")) return; createRow(ENDPOINTS.websiteStudents, student, () => setStudent(emptyStudent), student.id ? "Student updated" : "Published on the website"); }} sx={{ alignSelf: "flex-start" }}>
                  {student.id ? "Update student" : "Add student"}
                </Button>
                {student.id ? <Button onClick={() => setStudent(emptyStudent)}>Cancel</Button> : null}
              </Stack>
            </Panel>
            <Panel title="CMS student profiles">
              <PublishedList
                rows={lists.students}
                titleOf={(item) => `${item.name} · ${item.roll_no}`}
                imageOf={(item) => item.photo_url}
                onEdit={(item) => setStudent({ ...emptyStudent, ...item })}
                onToggle={(item) => togglePublished(ENDPOINTS.websiteStudents, item)}
                onRemove={(id) => removeRow(ENDPOINTS.websiteStudents, id)}
              />
            </Panel>
          </Stack>
        ) : null}

        {tab === "activities" ? (
          <Stack direction={{ xs: "column", md: "row" }} spacing={1.2}>
            <Panel title={activity.id ? "Edit activity" : "Publish activity"} hint="Photos on a published activity float full-size across the homepage, then play on the Activities page.">
              <TextField size="small" label="Title" value={activity.title} onChange={(e) => setActivity({ ...activity, title: e.target.value })} />
              <TextField size="small" type="date" label="Date" InputLabelProps={{ shrink: true }} value={activity.posted_on} onChange={(e) => setActivity({ ...activity, posted_on: e.target.value })} />
              <TextField size="small" label="Semester (optional)" value={activity.semester} onChange={(e) => setActivity({ ...activity, semester: e.target.value })} />
              <TextField size="small" label="Class (optional)" value={activity.class_name} onChange={(e) => setActivity({ ...activity, class_name: e.target.value })} />
              <Typography variant="body2" color="text.secondary">Show this activity on</Typography>
              <Stack direction="row" spacing={0.6} useFlexGap flexWrap="wrap">
                {(form.activity_places || []).map((place) => {
                  const on = (activity.places || []).includes(place.key);
                  return (
                    <Chip
                      key={place.key}
                      label={place.label}
                      color={on ? "primary" : "default"}
                      variant={on ? "filled" : "outlined"}
                      onClick={() =>
                        setActivity((prev) => ({
                          ...prev,
                          places: on ? (prev.places || []).filter((key) => key !== place.key) : [...(prev.places || []), place.key],
                        }))
                      }
                    />
                  );
                })}
              </Stack>
              <TextField size="small" multiline minRows={3} label="What happened" value={activity.body} onChange={(e) => setActivity({ ...activity, body: e.target.value })} />
              <CmsMediaField
                urls={activityImages}
                onUrls={(urls) => setActivity((prev) => ({ ...prev, ...coverAndExtras(urls) }))}
                label="Upload photos"
                busy={busy === "upload"}
                onPick={(files) => pickFiles(files, (urls) => setActivity((prev) => ({ ...prev, ...coverAndExtras(mergeUploadedUrls([prev.image_url], [...(prev.image_urls || []), ...urls])) })))}
              />
              <Stack direction="row" spacing={1}>
                <Button variant="contained" disabled={Boolean(busy)} onClick={publishActivity} sx={{ alignSelf: "flex-start" }}>
                  {activity.id ? "Update activity" : "Publish activity"}
                </Button>
                {activity.id ? <Button onClick={() => setActivity(emptyActivity)}>Cancel</Button> : null}
              </Stack>
            </Panel>
            <Panel title="Published activities">
              <PublishedList
                rows={lists.activities}
                titleOf={(item) => `${item.posted_on || ""} · ${item.title}`}
                imageOf={(item) => item.image_url || item.image_urls?.[0]}
                onEdit={(item) => setActivity({ ...emptyActivity, ...item, image_urls: item.image_urls || [], posted_on: item.posted_on || "", places: item.places || [] })}
                onToggle={(item) => togglePublished(ENDPOINTS.websiteActivities, item)}
                onRemove={(id) => removeRow(ENDPOINTS.websiteActivities, id)}
              />
            </Panel>
          </Stack>
        ) : null}

        {tab === "announcements" ? (
          <Stack direction={{ xs: "column", md: "row" }} spacing={1.2}>
            <Panel title="Publish announcement" hint="You can attach several images to one announcement.">
              <TextField size="small" label="Title" value={announcement.title} onChange={(e) => setAnnouncement({ ...announcement, title: e.target.value })} />
              <TextField size="small" label="Excerpt" value={announcement.excerpt} onChange={(e) => setAnnouncement({ ...announcement, excerpt: e.target.value })} />
              <TextField size="small" multiline minRows={3} label="Body" value={announcement.body} onChange={(e) => setAnnouncement({ ...announcement, body: e.target.value })} />
              <CmsMediaField
                urls={announcementImages}
                onUrls={(urls) => setAnnouncement((prev) => ({ ...prev, ...coverAndExtras(urls) }))}
                label="Upload images"
                busy={busy === "upload"}
                onPick={(files) => pickFiles(files, (urls) => setAnnouncement((prev) => ({ ...prev, ...coverAndExtras(mergeUploadedUrls([prev.image_url], [...(prev.image_urls || []), ...urls])) })))}
              />
              <Stack direction="row" spacing={1}>
                <Button variant="contained" disabled={Boolean(busy)} onClick={publishAnnouncement} sx={{ alignSelf: "flex-start" }}>
                  {announcement.id ? "Update announcement" : "Publish"}
                </Button>
                {announcement.id ? <Button onClick={() => setAnnouncement(emptyAnnouncement)}>Cancel</Button> : null}
              </Stack>
            </Panel>
            <Panel title="Published announcements">
              <PublishedList
                rows={lists.announcements}
                titleOf={(item) => item.title}
                imageOf={(item) => item.image_url}
                onEdit={(item) => setAnnouncement({ ...emptyAnnouncement, ...item, image_urls: item.image_urls || [] })}
                onToggle={(item) => togglePublished(ENDPOINTS.websiteAnnouncements, item)}
                onRemove={(id) => removeRow(ENDPOINTS.websiteAnnouncements, id)}
              />
            </Panel>
          </Stack>
        ) : null}

        {tab === "gallery" ? (
          <Stack direction={{ xs: "column", md: "row" }} spacing={1.2}>
            <Panel title="Add photos" hint="Select many images in one go. Each file is saved as its own gallery photo.">
              <TextField size="small" label="Title (optional)" value={photo.title} onChange={(e) => setPhoto({ ...photo, title: e.target.value })} />
              <TextField size="small" label="Album" value={photo.album} onChange={(e) => setPhoto({ ...photo, album: e.target.value })} />
              <CmsMediaField
                urls={photo.image_url ? [photo.image_url] : []}
                onUrls={(urls) => setPhoto((prev) => ({ ...prev, image_url: urls[0] || "" }))}
                label="Choose photos"
                busy={busy === "upload"}
                onPick={(files) => publishGallery(files)}
              />
              <Stack direction="row" spacing={1}>
                <Button variant="contained" disabled={Boolean(busy)} onClick={() => publishGallery()} sx={{ alignSelf: "flex-start" }}>
                  {photo.id ? "Update photo" : "Add photo"}
                </Button>
                {photo.id ? <Button onClick={() => setPhoto(emptyGallery)}>Cancel</Button> : null}
              </Stack>
            </Panel>
            <Panel title="Published gallery">
              <PublishedList
                rows={lists.gallery}
                titleOf={(item) => `${item.album} · ${item.title || "Photo"}`}
                imageOf={(item) => item.image_url}
                onEdit={(item) => setPhoto({ ...emptyGallery, ...item })}
                onToggle={(item) => togglePublished(ENDPOINTS.websiteGallery, item)}
                onRemove={(id) => removeRow(ENDPOINTS.websiteGallery, id)}
              />
            </Panel>
          </Stack>
        ) : null}

        {tab === "downloads" ? (
          <Stack direction={{ xs: "column", md: "row" }} spacing={1.2}>
            <Panel title="Add downloads" hint="Select several files together. Each file becomes its own download.">
              <TextField size="small" label="Title (optional)" value={download.title} onChange={(e) => setDownload({ ...download, title: e.target.value })} />
              <TextField size="small" label="Description" value={download.description} onChange={(e) => setDownload({ ...download, description: e.target.value })} />
              <CmsMediaField
                urls={download.file_url ? [download.file_url] : []}
                onUrls={(urls) => setDownload((prev) => ({ ...prev, file_url: urls[0] || "" }))}
                accept=""
                label="Choose files"
                busy={busy === "upload"}
                onPick={(files) => publishDownloads(files)}
              />
              <Stack direction="row" spacing={1}>
                <Button variant="contained" disabled={Boolean(busy)} onClick={() => publishDownloads()} sx={{ alignSelf: "flex-start" }}>
                  {download.id ? "Update download" : "Add download"}
                </Button>
                {download.id ? <Button onClick={() => setDownload(emptyDownload)}>Cancel</Button> : null}
              </Stack>
            </Panel>
            <Panel title="Published downloads">
              <PublishedList
                rows={lists.downloads}
                titleOf={(item) => item.title}
                onEdit={(item) => setDownload({ ...emptyDownload, ...item })}
                onToggle={(item) => togglePublished(ENDPOINTS.websiteDownloads, item)}
                onRemove={(id) => removeRow(ENDPOINTS.websiteDownloads, id)}
              />
            </Panel>
          </Stack>
        ) : null}

        {tab === "inquiries" ? (
          <Stack spacing={1.2}>
            <Typography color="text.secondary">Public Contact form messages land here and in Messages. Reply emails the visitor.</Typography>
            {!lists.inquiries.length ? <Typography color="text.secondary">No enquiries yet.</Typography> : null}
            {lists.inquiries.map((item) => (
              <Panel key={item.id} title={`${item.name} · ${item.email} · ${item.status}`}>
                <Typography variant="body2">{item.subject}</Typography>
                <Typography variant="body2">{item.message}</Typography>
                {item.admin_reply ? (
                  <Typography variant="body2" color="text.secondary">
                    Replied: {item.admin_reply}
                  </Typography>
                ) : null}
                <TextField size="small" multiline minRows={2} label="Reply" value={reply[item.id] || ""} onChange={(e) => setReply((prev) => ({ ...prev, [item.id]: e.target.value }))} />
                <Stack direction="row" spacing={1}>
                  <Button size="small" variant="contained" onClick={() => sendReply(item.id)}>
                    Send reply
                  </Button>
                  <Button size="small" color="error" onClick={() => removeRow(ENDPOINTS.websiteInquiries, item.id)}>
                    Remove
                  </Button>
                </Stack>
              </Panel>
            ))}
          </Stack>
        ) : null}

        {tab === "login" ? (
          <Panel title="Public login button">
            <FormControlLabel
              control={<Switch checked={form.show_login_button !== false} onChange={(e) => setField("show_login_button", e.target.checked)} />}
              label="Show Login button on the public website"
            />
            <TextField size="small" label="Button label" value={form.login_label || ""} onChange={(e) => setField("login_label", e.target.value)} />
            <TextField size="small" label="Login path" value={form.login_path || "/login"} onChange={(e) => setField("login_path", e.target.value)} />
          </Panel>
        ) : null}
      </Stack>
    </ListingPage>
  );
};

export default WebsiteCmsPage;
