import { api, qs, json } from "../api.js";
import { esc, fieldsHtml, readForm, formatDate, openFormModal, guard, toast, alertHtml, emptyHtml, pagerHtml, bindPager } from "../ui.js";

const EDIT_FIELDS = [
  { name: "examName", label: "Exam name", required: true, col: "col-md-4" },
  { name: "subject", label: "Subject", required: true, col: "col-md-4" },
  { name: "examDate", label: "Date", type: "date", required: true, col: "col-md-4" },
  { name: "startTime", label: "Start", type: "time", required: true, col: "col-md-4" },
  { name: "endTime", label: "End", type: "time", required: true, col: "col-md-4" },
  { name: "department", label: "Department", required: true, col: "col-md-4" },
  { name: "semester", label: "Semester", type: "number", min: 1, max: 8, required: true, col: "col-md-4" },
  { name: "building", label: "Building", required: true, col: "col-md-4" },
  { name: "roomNumber", label: "Room", required: true, col: "col-md-3" },
  { name: "floor", label: "Floor", type: "number", min: 1, col: "col-md-2" },
  { name: "seatNumber", label: "Seat", required: true, col: "col-md-3" },
  { name: "invigilator", label: "Invigilator", col: "col-md-4" }
];

const todayText = () => new Date().toISOString().slice(0, 10);

/* ---------------- student: hall-ticket cards ---------------- */
async function studentView(root) {
  const d = await api("/api/exam-allotments?limit=100");
  const today = todayText();
  const upcoming = d.allotments.filter((a) => String(a.examDate).slice(0, 10) >= today);
  const past = d.allotments.filter((a) => String(a.examDate).slice(0, 10) < today);

  const card = (a, isNext) => `<div class="col-md-6 col-xl-4"><div class="card panel-card h-100 ${isNext ? "border-primary" : ""}"><div class="card-body">
      <div class="d-flex justify-content-between align-items-start"><div><div class="small text-secondary">${esc(a.examName)}</div><h3 class="h6 mb-1">${esc(a.subject)}</h3></div>
        ${isNext ? '<span class="badge text-bg-primary">Next exam</span>' : ""}</div>
      <div class="small mb-3">${formatDate(a.examDate)} · ${esc(a.startTime)}–${esc(a.endTime)}</div>
      <div class="row text-center g-2 mb-3">
        <div class="col-4"><div class="small text-secondary">Room</div><div class="stat-number">${esc(a.roomNumber)}</div></div>
        <div class="col-4"><div class="small text-secondary">Seat</div><div class="stat-number">${esc(a.seatNumber)}</div></div>
        <div class="col-4"><div class="small text-secondary">Floor</div><div class="stat-number">${esc(a.floor || 1)}</div></div></div>
      <div class="small text-secondary">${esc(a.building)}${a.invigilator ? ` · Invigilator: ${esc(a.invigilator)}` : ""}</div>
      ${a.instructions ? `<div class="small mt-2">${esc(a.instructions)}</div>` : ""}</div></div></div>`;

  root.innerHTML = `<div class="card panel-card"><div class="card-body"><h2 class="h5">My exam rooms and seats</h2>
    ${d.allotments.length ? "" : emptyHtml("No exam seats have been allotted to you yet.")}
    ${upcoming.length ? `<h3 class="h6 text-uppercase text-secondary mt-3">Upcoming</h3><div class="row g-3">${upcoming.map((a, i) => card(a, i === 0)).join("")}</div>` : ""}
    ${past.length ? `<h3 class="h6 text-uppercase text-secondary mt-4">Completed</h3><div class="row g-3">${past.map((a) => card(a, false)).join("")}</div>` : ""}
    </div></div>`;
}

/* ---------------- admin / teacher ---------------- */
async function staffView(root, { user }) {
  const admin = user.role === "admin";
  const query = { page: 1, q: "", examName: "", subject: "" };
  let rows = [];

  const classes = admin ? (await api("/api/students/classes")).classes : [];
  const autoFields = [
    { name: "examName", label: "Exam name", required: true, col: "col-md-3" },
    { name: "subject", label: "Subject", required: true, col: "col-md-3" },
    { name: "examDate", label: "Date", type: "date", required: true, col: "col-md-2" },
    { name: "startTime", label: "Start", type: "time", required: true, col: "col-md-2" },
    { name: "endTime", label: "End", type: "time", required: true, col: "col-md-2" },
    {
      name: "class", label: "Class", type: "select", required: true, col: "col-md-4",
      options: classes.map((c) => ({ value: `${c.department}|${c.semester}`, label: `${c.department} · Semester ${c.semester} · ${c.count} students (sections ${c.sections.join(", ")})` }))
    },
    {
      name: "pattern", label: "Seating pattern", type: "select", col: "col-md-3",
      options: [{ value: "alternate", label: "Alternate sections (A, B, A, B…)" }, { value: "usn", label: "USN order" }]
    }
  ];

  root.innerHTML = `${admin ? `<div class="card panel-card mb-3"><div class="card-body">
      <h2 class="h5">Automatic exam room allocation</h2>
      <p class="small text-secondary">Choose the exam and the class. All sections of the class are seated in the configured rooms (Room Settings). With the alternate pattern,
        sections take turns in each room so classmates are not next to each other. Seats used by another exam in the same time slot are skipped,
        and teachers of the department are assigned as invigilators. Allocating the same exam again replaces its earlier seating.</p>
      ${classes.length ? `<form data-role="auto" class="row g-2 align-items-end">${fieldsHtml(autoFields, { examName: "Test 2", pattern: "alternate", startTime: "10:00", endTime: "11:30" }, "ea")}
        <div class="col-md-3"><button class="btn btn-primary w-100">Allocate all students</button></div></form>` : emptyHtml("Add students first, then come back to allocate rooms.")}
      <div data-role="result" class="mt-3"></div>
      <button type="button" class="btn btn-link px-0 mt-2" data-role="manual">Add a single seat manually</button></div></div>` : ""}
    <div class="card panel-card"><div class="card-body"><h2 class="h5">Exam room and seat allocations</h2>
      <form data-role="filter" class="row g-2 mb-3 align-items-end">${fieldsHtml([
        { name: "q", label: "Student name or USN", col: "col-md-3" },
        { name: "examName", label: "Exam name", col: "col-md-3" },
        { name: "subject", label: "Subject", col: "col-md-3" }
      ], {}, "ef")}<div class="col-md-2"><button class="btn btn-outline-secondary w-100">Search</button></div></form>
      <div data-role="list"></div></div></div>`;
  const list = root.querySelector('[data-role="list"]');

  async function load() {
    try {
      const d = await api(`/api/exam-allotments?${qs({ ...query, limit: 50 })}`);
      rows = d.allotments;
      list.innerHTML = rows.length
        ? `<div class="table-responsive"><table class="table table-sm align-middle"><thead><tr><th>Exam</th><th>Student</th><th>Date &amp; time</th><th>Building</th><th>Floor</th><th>Room</th><th>Seat</th><th>Invigilator</th>${admin ? "<th>Actions</th>" : ""}</tr></thead><tbody>${rows
            .map((a) => `<tr><td>${esc(a.examName)}<br><small class="text-secondary">${esc(a.subject)}</small></td>
              <td>${esc(a.student?.name)}<br><small class="text-secondary">${esc(a.student?.usn)} · Sec ${esc(a.student?.section)}</small></td>
              <td>${formatDate(a.examDate)}<br><small>${esc(a.startTime)}–${esc(a.endTime)}</small></td><td>${esc(a.building)}</td><td>${esc(a.floor || 1)}</td><td>${esc(a.roomNumber)}</td><td>${esc(a.seatNumber)}</td><td>${esc(a.invigilator || "—")}</td>
              ${admin ? `<td class="table-actions"><button class="btn btn-sm btn-outline-primary me-1" data-edit="${a._id}">Edit</button><button class="btn btn-sm btn-outline-danger" data-del="${a._id}">Delete</button></td>` : ""}</tr>`)
            .join("")}</tbody></table></div>${pagerHtml(d.page, d.pages, d.total)}`
        : emptyHtml("No room allocations found.");
      bindPager(list, (p) => {
        query.page = p;
        load();
      });
      list.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => {
        const a = rows.find((x) => x._id === b.dataset.edit);
        openFormModal({
          title: `Edit seat · ${a.student?.name || ""}`,
          fields: EDIT_FIELDS,
          values: { ...a, examDate: String(a.examDate).slice(0, 10) },
          onSubmit: async (v) => {
            await api(`/api/exam-allotments/${a._id}`, json("PUT", v));
            toast("Allotment updated.");
            load();
          }
        });
      }));
      list.querySelectorAll("[data-del]").forEach((b) => (b.onclick = guard(async () => {
        if (!confirm("Delete this seat allotment?")) return;
        await api(`/api/exam-allotments/${b.dataset.del}`, json("DELETE"));
        toast("Allotment deleted.");
        load();
      })));
    } catch (err) {
      list.innerHTML = alertHtml(err.message);
    }
  }

  if (admin) {
    const auto = root.querySelector('[data-role="auto"]');
    if (auto) {
      auto.onsubmit = guard(async (e) => {
        e.preventDefault();
        const { class: cls, ...v } = readForm(e.target, autoFields);
        const [department, semester] = cls.split("|");
        const d = await api("/api/exam-allotments/auto-allot", json("POST", { ...v, department, semester: Number(semester) }));
        root.querySelector('[data-role="result"]').innerHTML = `<div class="alert alert-success mb-0">${esc(d.message)}</div>`;
        toast("Seats allocated.");
        load();
      });
    }

    root.querySelector('[data-role="manual"]').onclick = guard(async () => {
      const { students } = await api("/api/students?limit=500");
      const fields = [
        { name: "student", label: "Student", type: "select", required: true, col: "col-md-12", options: students.map((s) => ({ value: s._id, label: `${s.name} (${s.usn})` })) },
        ...EDIT_FIELDS
      ];
      openFormModal({
        title: "Add a seat allotment",
        fields,
        onSubmit: async (v) => {
          await api("/api/exam-allotments", json("POST", v));
          toast("Allotment created.");
          load();
        }
      });
    });
  }

  root.querySelector('[data-role="filter"]').onsubmit = (e) => {
    e.preventDefault();
    Object.assign(query, { page: 1, q: e.target.q.value.trim(), examName: e.target.examName.value.trim(), subject: e.target.subject.value.trim() });
    load();
  };
  await load();
}

export default async function exams(root, ctx) {
  return ctx.user.role === "student" ? studentView(root) : staffView(root, ctx);
}
