import { api, qs, json } from "../api.js";
import {
  esc, fieldsHtml, formatDate, guard, toast, alertHtml, emptyHtml, pagerHtml, bindPager,
  fmtDuration, fmtHours, fmtClock, fmtDateTime, progressHtml, openInfoModal
} from "../ui.js";

const todayText = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in the user's own timezone
const classText = (c) => `${c.department} · Sem ${c.semester} · Sec ${c.section}`;

/* ---------------- shared: subject-wise report ---------------- */

function overviewHtml(summary) {
  const o = summary.overall;
  if (!o.total) return emptyHtml("No attendance has been recorded yet.");
  const low = summary.subjects.filter((s) => s.belowThreshold);
  return `<div class="row g-3 mb-3">
      <div class="col-md-4"><div class="card stat-card"><div class="small text-secondary">Overall attendance</div><div class="stat-number">${o.percentage}%</div>${progressHtml(o.percentage, summary.threshold)}</div></div>
      <div class="col-md-4"><div class="card stat-card"><div class="small text-secondary">Time in class</div><div class="stat-number">${fmtHours(o.minutesPresent)}</div><div class="small text-secondary">attended of ${fmtHours(o.minutesTotal)} held</div></div></div>
      <div class="col-md-4"><div class="card stat-card"><div class="small text-secondary">Classes</div><div class="stat-number">${o.present}/${o.total}</div><div class="small text-secondary">${o.total - o.present} missed</div></div></div></div>
    ${low.length ? `<div class="alert alert-warning">Below ${summary.threshold}% in: <b>${low.map((s) => esc(s.subject)).join(", ")}</b></div>` : ""}`;
}

function subjectTableHtml(summary) {
  if (!summary.subjects.length) return "";
  return `<div class="table-responsive"><table class="table align-middle"><thead><tr><th>Subject</th><th class="text-center">Classes held</th><th class="text-center">Attended</th>
    <th class="text-center">Hours attended</th><th style="min-width:150px">Attendance</th><th>Note</th></tr></thead><tbody>${summary.subjects
      .map((s) => `<tr><td class="fw-semibold">${esc(s.subject)}</td><td class="text-center">${s.total}</td><td class="text-center">${s.present}</td>
        <td class="text-center">${fmtHours(s.minutesPresent)} / ${fmtHours(s.minutesTotal)}</td><td>${progressHtml(s.percentage, summary.threshold)}</td>
        <td class="small ${s.belowThreshold ? "text-danger" : "text-secondary"}">${
          s.belowThreshold ? `Attend the next ${s.classesNeeded} class${s.classesNeeded === 1 ? "" : "es"} to reach ${summary.threshold}%`
          : `Can miss ${s.classesCanMiss} more class${s.classesCanMiss === 1 ? "" : "es"} and stay above ${summary.threshold}%`}</td></tr>`)
      .join("")}</tbody></table></div>`;
}

const logTableHtml = (records) =>
  `<div class="table-responsive"><table class="table table-sm align-middle"><thead><tr><th>Date</th><th>Subject</th><th>Class time</th><th>Duration</th><th>Taken by</th><th>Attendance taken at</th><th>Status</th></tr></thead><tbody>${records
    .map((a) => `<tr><td>${formatDate(a.date)}</td><td>${esc(a.subject)}</td><td>${esc(a.startTime)}–${esc(a.endTime)}</td><td>${fmtDuration(a.durationMinutes)}</td>
      <td>${esc(a.teacherName)}</td><td>${fmtDateTime(a.takenAt)}</td><td><span class="badge text-bg-${a.status === "Present" ? "success" : "danger"}">${esc(a.status)}</span></td></tr>`)
    .join("")}</tbody></table></div>`;

/* ---------------- student view ---------------- */

async function studentView(root) {
  const query = { page: 1, subject: "", date: "" };
  root.innerHTML = `<div data-role="summary"></div>
    <div class="card panel-card mb-3"><div class="card-body"><h2 class="h5">Subject-wise attendance</h2><div data-role="subjects"></div></div></div>
    <div class="card panel-card"><div class="card-body"><h2 class="h5">Class-by-class log</h2>
      <form data-role="filter" class="row g-2 mb-3 align-items-end"></form><div data-role="list"></div></div></div>`;
  const q = (role) => root.querySelector(`[data-role="${role}"]`);
  let filterBuilt = false;

  async function load() {
    try {
      const d = await api(`/api/attendance/my?${qs({ ...query, limit: 15 })}`);
      q("summary").innerHTML = overviewHtml(d.summary);
      q("subjects").innerHTML = subjectTableHtml(d.summary) || emptyHtml("No classes yet.");
      if (!filterBuilt) {
        filterBuilt = true;
        q("filter").innerHTML = `<div class="col-md-4"><label class="form-label small mb-1" for="sf-subject">Subject</label>
          <select id="sf-subject" name="subject" class="form-select"><option value="">All subjects</option>${d.summary.subjects.map((s) => `<option>${esc(s.subject)}</option>`).join("")}</select></div>
          ${fieldsHtml([{ name: "date", label: "Date", type: "date", col: "col-md-3" }], {}, "sf")}
          <div class="col-md-2"><button class="btn btn-outline-secondary w-100">Filter</button></div>`;
        q("filter").onsubmit = (e) => {
          e.preventDefault();
          Object.assign(query, { page: 1, subject: e.target.subject.value, date: e.target.date.value });
          load();
        };
      }
      q("list").innerHTML = d.records.length ? logTableHtml(d.records) + pagerHtml(d.page, d.pages, d.total) : emptyHtml("No classes match.");
      bindPager(q("list"), (p) => {
        query.page = p;
        load();
      });
    } catch (err) {
      q("summary").innerHTML = alertHtml(err.message);
    }
  }
  await load();
}

/* ---------------- teacher / admin view ---------------- */

async function staffView(root, { user }) {
  const admin = user.role === "admin";
  const { sections } = await api("/api/academic/rooms");
  const state = { date: todayText(), section: "", slots: [], sessionsPage: 1, sessionFilter: { date: "", section: "" } };

  root.innerHTML = `<div class="card panel-card mb-3"><div class="card-body">
      <h2 class="h5">Take attendance</h2>
      <p class="small text-secondary mb-3">Choose a date, then pick one of ${admin ? "the" : "your"} timetable classes. The subject, class time and duration come from the weekly timetable.</p>
      <form data-role="day" class="row g-2 mb-3 align-items-end">
        ${fieldsHtml([{ name: "date", label: "Date", type: "date", required: true, col: "col-md-3" }], { date: state.date }, "ad")}
        ${admin ? fieldsHtml([{ name: "section", label: "Section", type: "select", options: [{ value: "", label: "All sections" }, ...sections], col: "col-md-2" }], {}, "ad") : ""}
        <div class="col-md-2"><button class="btn btn-outline-primary w-100">Show classes</button></div></form>
      <div data-role="slots"></div><div data-role="roster" class="mt-3"></div></div></div>
    <div class="card panel-card mb-3"><div class="card-body"><h2 class="h5">Classes already taken</h2>
      <form data-role="sfilter" class="row g-2 mb-3 align-items-end">
        ${fieldsHtml([{ name: "date", label: "Date", type: "date", col: "col-md-3" }, { name: "section", label: "Section", type: "select", options: [{ value: "", label: "All" }, ...sections], col: "col-md-2" }], {}, "sf")}
        <div class="col-md-2"><button class="btn btn-outline-secondary w-100">Filter</button></div></form>
      <div data-role="sessions"></div></div></div>
    <div class="card panel-card"><div class="card-body"><h2 class="h5">Class attendance report</h2>
      <form data-role="rfilter" class="row g-2 mb-3 align-items-end">
        ${fieldsHtml([{ name: "semester", label: "Semester", type: "number", min: 1, max: 8, col: "col-md-2" }, { name: "section", label: "Section", type: "select", options: [{ value: "", label: "All" }, ...sections], col: "col-md-2" }], {}, "rf")}
        <div class="col-md-4"><label class="form-label small mb-1" for="rf-subject">Subject</label><select id="rf-subject" name="subject" class="form-select"><option value="">All subjects</option></select></div>
        <div class="col-md-2"><button class="btn btn-outline-secondary w-100">Show report</button></div></form>
      <div data-role="report"></div></div></div>`;
  const q = (role) => root.querySelector(`[data-role="${role}"]`);

  /* ---- classes on the chosen day ---- */
  async function loadSlots() {
    const slotsBox = q("slots");
    try {
      const d = await api(`/api/attendance/slots?${qs({ date: state.date, section: state.section })}`);
      state.slots = d.slots;
      if (!d.day) return void (slotsBox.innerHTML = emptyHtml("There are no classes on weekends."));
      slotsBox.innerHTML = d.slots.length
        ? `<div class="table-responsive"><table class="table align-middle"><thead><tr><th>Time</th><th>Subject</th><th>Class</th>${admin ? "<th>Teacher</th>" : ""}<th>Duration</th><th>Status</th><th></th></tr></thead><tbody>${d.slots
            .map((s) => `<tr><td>${esc(s.startTime)}–${esc(s.endTime)}</td><td class="fw-semibold">${esc(s.subject)}</td><td>${esc(classText(s))}</td>${admin ? `<td>${esc(s.teacher?.name)}</td>` : ""}
              <td>${fmtDuration(s.durationMinutes)}</td>
              <td>${s.session ? `<span class="badge text-bg-success">Taken at ${fmtClock(s.session.takenAt)}</span><div class="small text-secondary">${s.session.presentCount} present · ${s.session.absentCount} absent</div>` : '<span class="badge text-bg-secondary">Pending</span>'}</td>
              <td class="text-end"><button class="btn btn-sm ${s.session ? "btn-outline-primary" : "btn-primary"}" data-slot="${s._id}">${s.session ? "Edit" : "Take attendance"}</button></td></tr>`)
            .join("")}</tbody></table></div>`
        : emptyHtml(`No classes scheduled on ${d.day}.`);
      slotsBox.querySelectorAll("[data-slot]").forEach((b) => (b.onclick = guard(() => openRoster(b.dataset.slot))));
    } catch (err) {
      slotsBox.innerHTML = alertHtml(err.message);
    }
  }

  /* ---- roster for one class ---- */
  async function openRoster(timetableId) {
    const d = await api(`/api/attendance/roster?${qs({ timetable: timetableId, date: state.date })}`);
    const box = q("roster");
    const { slot } = d;
    box.innerHTML = `<div class="border rounded p-3"><div class="d-flex flex-wrap justify-content-between gap-2 mb-2">
        <div><h3 class="h6 mb-0">${esc(slot.subject)} · ${esc(classText(slot))}</h3>
          <div class="small text-secondary">${formatDate(d.date)} · ${esc(slot.startTime)}–${esc(slot.endTime)} (${fmtDuration(slot.durationMinutes)}) · Teacher: ${esc(slot.teacher?.name)} (${esc(slot.teacher?.teacherCode)})</div>
          ${d.session ? `<div class="small text-success">Attendance first taken at ${fmtDateTime(d.session.takenAt)}; last edited ${fmtDateTime(d.session.updatedAt)}.</div>` : ""}</div>
        <div class="btn-group btn-group-sm align-self-start"><button type="button" class="btn btn-outline-success" data-all="Present">All present</button><button type="button" class="btn btn-outline-danger" data-all="Absent">All absent</button></div></div>
      <form data-role="save"><div class="table-responsive" style="max-height:420px"><table class="table table-sm align-middle"><thead class="table-light"><tr><th>#</th><th>USN</th><th>Name</th><th class="text-center">Present</th><th class="text-center">Absent</th></tr></thead><tbody>${d.students
        .map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.usn)}</td><td>${esc(s.name)}</td>
          <td class="text-center"><input type="radio" class="form-check-input" name="st-${s._id}" value="Present" aria-label="${esc(s.name)} present" ${s.status !== "Absent" ? "checked" : ""}></td>
          <td class="text-center"><input type="radio" class="form-check-input" name="st-${s._id}" value="Absent" aria-label="${esc(s.name)} absent" ${s.status === "Absent" ? "checked" : ""}></td></tr>`)
        .join("")}</tbody></table></div>
        <div class="d-flex justify-content-between align-items-center mt-2"><span class="small text-secondary" data-role="count"></span><button class="btn btn-primary">Save attendance</button></div></form></div>`;

    const form = box.querySelector('[data-role="save"]');
    const count = () => {
      const present = d.students.filter((s) => form.elements[`st-${s._id}`].value === "Present").length;
      box.querySelector('[data-role="count"]').textContent = `${present} present · ${d.students.length - present} absent · ${d.students.length} students`;
    };
    count();
    form.onchange = count;
    box.querySelectorAll("[data-all]").forEach((b) => (b.onclick = () => {
      d.students.forEach((s) => (form.elements[`st-${s._id}`].value = b.dataset.all));
      count();
    }));
    form.onsubmit = guard(async (e) => {
      e.preventDefault();
      const records = d.students.map((s) => ({ student: s._id, status: form.elements[`st-${s._id}`].value }));
      const res = await api("/api/attendance/session", json("POST", { timetable: timetableId, date: state.date, records }));
      toast(res.message);
      box.innerHTML = "";
      loadSlots();
      loadSessions();
    });
    box.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  /* ---- sessions already taken ---- */
  async function loadSessions() {
    const box = q("sessions");
    try {
      const d = await api(`/api/attendance/sessions?${qs({ ...state.sessionFilter, page: state.sessionsPage })}`);
      box.innerHTML = d.sessions.length
        ? `<div class="table-responsive"><table class="table table-sm align-middle"><thead><tr><th>Date</th><th>Time</th><th>Subject</th><th>Class</th><th>Duration</th>${admin ? "<th>Teacher</th>" : ""}<th>Taken at</th><th>Present / Absent</th></tr></thead><tbody>${d.sessions
            .map((s) => `<tr><td>${formatDate(s.date)}</td><td>${esc(s.startTime)}–${esc(s.endTime)}</td><td>${esc(s.subject)}</td><td>${esc(classText(s))}</td><td>${fmtDuration(s.durationMinutes)}</td>${admin ? `<td>${esc(s.teacherName)}</td>` : ""}
              <td>${fmtDateTime(s.takenAt)}</td><td><span class="text-success">${s.presentCount}</span> / <span class="text-danger">${s.absentCount}</span></td></tr>`)
            .join("")}</tbody></table></div>${pagerHtml(d.page, d.pages, d.total)}`
        : emptyHtml("No classes found.");
      bindPager(box, (p) => {
        state.sessionsPage = p;
        loadSessions();
      });
    } catch (err) {
      box.innerHTML = alertHtml(err.message);
    }
  }

  /* ---- class report ---- */
  async function loadReport(filter = {}) {
    const box = q("report");
    try {
      const d = await api(`/api/attendance/report?${qs(filter)}`);
      const select = root.querySelector("#rf-subject");
      select.innerHTML = `<option value="">All subjects</option>${d.subjects.map((s) => `<option ${s === filter.subject ? "selected" : ""}>${esc(s)}</option>`).join("")}`;
      const low = d.students.filter((s) => s.percentage !== null && s.percentage < 75).length;
      box.innerHTML = d.students.length
        ? `<div class="small text-secondary mb-2">${d.students.length} students · <span class="text-danger fw-semibold">${low} below 75%</span> (shown in red)</div>
          <div class="table-responsive" style="max-height:480px"><table class="table table-sm align-middle"><thead class="table-light"><tr><th>USN</th><th>Name</th><th>Sec</th><th class="text-center">Attended</th><th class="text-center">Hours</th><th style="min-width:150px">Attendance</th><th></th></tr></thead><tbody>${d.students
            .map((s) => `<tr><td>${esc(s.usn)}</td><td>${esc(s.name)}</td><td>${esc(s.section)}</td><td class="text-center">${s.present}/${s.total}</td><td class="text-center">${fmtHours(s.minutesPresent)} / ${fmtHours(s.minutesTotal)}</td>
              <td>${progressHtml(s.percentage)}</td><td class="text-end"><button class="btn btn-sm btn-outline-secondary" data-student="${s._id}" data-name="${esc(s.name)}">Details</button></td></tr>`)
            .join("")}</tbody></table></div>`
        : emptyHtml("No students match.");
      box.querySelectorAll("[data-student]").forEach((b) => (b.onclick = guard(async () => {
        const r = await api(`/api/attendance/student/${b.dataset.student}?limit=1`);
        openInfoModal(`${b.dataset.name} · subject-wise attendance`, overviewHtml(r.summary) + subjectTableHtml(r.summary));
      })));
    } catch (err) {
      box.innerHTML = alertHtml(err.message);
    }
  }

  q("day").onsubmit = (e) => {
    e.preventDefault();
    state.date = e.target.date.value;
    state.section = e.target.section ? e.target.section.value : "";
    q("roster").innerHTML = "";
    loadSlots();
  };
  q("sfilter").onsubmit = (e) => {
    e.preventDefault();
    state.sessionsPage = 1;
    state.sessionFilter = { date: e.target.date.value, section: e.target.section.value };
    loadSessions();
  };
  q("rfilter").onsubmit = (e) => {
    e.preventDefault();
    loadReport({ semester: e.target.semester.value, section: e.target.section.value, subject: e.target.subject.value });
  };

  await Promise.all([loadSlots(), loadSessions(), loadReport()]);
}

export default async function attendance(root, ctx) {
  return ctx.user.role === "student" ? studentView(root) : staffView(root, ctx);
}
