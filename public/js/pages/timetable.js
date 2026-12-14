import { api, json } from "../api.js";
import { esc, fieldsHtml, readForm, openFormModal, guard, toast, alertHtml, emptyHtml, fmtDuration, fmtHours } from "../ui.js";

/** Weekly grid: rows are the college periods and breaks, columns are Monday-Friday. Labs span two rows. */
function gridHtml(entries, schedule, mode) {
  const rows = [
    ...schedule.periods.map((p) => ({ kind: "period", ...p })),
    ...schedule.breaks.map((b) => ({ kind: "break", ...b }))
  ].sort((a, b) => a.startTime.localeCompare(b.startTime));
  const covered = new Set();

  const body = rows
    .map((row, i) => {
      if (row.kind === "break") {
        return `<tr class="break-row"><th class="small text-secondary">${row.startTime}–${row.endTime}</th><td colspan="${schedule.days.length}" class="text-center text-secondary">${esc(row.label)}</td></tr>`;
      }
      const cells = schedule.days
        .map((day) => {
          if (covered.has(`${day}|${i}`)) return "";
          const entry = entries.find((e) => e.day === day && e.startTime === row.startTime);
          if (!entry) return '<td class="text-secondary">—</td>';
          const span = schedule.periods.filter((p) => p.startTime >= entry.startTime && p.endTime <= entry.endTime).length;
          for (let k = 1; k < span; k++) covered.add(`${day}|${i + k}`);
          const second =
            mode === "teacher"
              ? `${esc(entry.department)} · Sem ${entry.semester} · Sec ${esc(entry.section)}`
              : esc(entry.teacher?.name || "");
          return `<td rowspan="${span}" class="slot ${span > 1 ? "slot-lab" : ""}"><div class="fw-semibold">${esc(entry.subject)}</div>
            <div class="small">${second}</div><div class="small text-secondary">Room ${esc(entry.room)}${span > 1 ? ` · ${fmtDuration(entry.durationMinutes)} lab` : ""}</div></td>`;
        })
        .join("");
      return `<tr><th class="small text-nowrap">P${row.number}<br><span class="text-secondary fw-normal">${row.startTime}–${row.endTime}</span></th>${cells}</tr>`;
    })
    .join("");

  return `<div class="table-responsive"><table class="table table-bordered text-center align-middle timetable-grid mb-0">
    <thead class="table-light"><tr><th>Time</th>${schedule.days.map((d) => `<th>${esc(d)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
}

const totalMinutes = (entries) => entries.reduce((sum, e) => sum + e.durationMinutes, 0);
const classKey = (e) => `${e.department}|${e.semester}|${e.section}`;
const classLabel = (key) => {
  const [dept, sem, sec] = key.split("|");
  return `${dept} · Semester ${sem} · Section ${sec}`;
};

export default async function timetable(root, { user }) {
  const admin = user.role === "admin";
  const [schedule, tt, rooms, teachers] = await Promise.all([
    api("/api/academic/schedule"),
    api("/api/academic/timetable"),
    api("/api/academic/rooms"),
    admin ? api("/api/teachers") : { teachers: [] }
  ]);
  let entries = tt.timetable;
  let selected = entries.length ? classKey(entries[0]) : "";

  const slotOptions = schedule.slots.map((s) => ({ value: `${s.startTime}|${s.endTime}`, label: s.label }));
  const fields = [
    { name: "academicYear", label: "Academic year", pattern: "\\d{4}-\\d{2}", required: true, col: "col-md-2" },
    { name: "semester", label: "Semester", type: "number", min: 1, max: 8, required: true, col: "col-md-2" },
    { name: "department", label: "Department", required: true, col: "col-md-2" },
    { name: "section", label: "Section", type: "select", options: rooms.sections, col: "col-md-2" },
    { name: "day", label: "Day", type: "select", options: schedule.days, col: "col-md-2" },
    { name: "slot", label: "Period / lab block", type: "select", options: slotOptions, col: "col-md-4" },
    { name: "subject", label: "Subject", required: true, col: "col-md-4" },
    { name: "teacher", label: "Teacher", type: "select", required: true, col: "col-md-4", options: teachers.teachers.map((t) => ({ value: t._id, label: `${t.name} (${t.teacherCode})` })) },
    { name: "room", label: "Room", required: true, col: "col-md-2" }
  ];
  const toPayload = (v) => {
    const [startTime, endTime] = v.slot.split("|");
    const { slot, ...rest } = v;
    return { ...rest, startTime, endTime };
  };

  const heading = { admin: "Weekly timetable", teacher: "My weekly teaching timetable", student: "My weekly class timetable" }[user.role];
  root.innerHTML = `<div class="card panel-card mb-3"><div class="card-body">
      <div class="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-3">
        <div><h2 class="h5 mb-1">${heading}</h2>
          <div class="small text-secondary">Monday to Friday · the same week repeats until the end of the semester${tt.academicYear ? ` · ${esc(tt.academicYear)}` : ""}</div></div>
        ${admin ? '<div data-role="picker"></div>' : ""}
      </div>
      <div data-role="summary" class="small text-secondary mb-2"></div>
      <div data-role="grid"></div></div></div>
    ${admin ? `<div class="card panel-card"><div class="card-body"><h2 class="h5">Manage timetable entries</h2>
      <form data-role="create" class="row g-2 mb-3 align-items-end">${fieldsHtml(fields, { academicYear: tt.academicYear || "2026-27", semester: 4, department: "CSE" }, "tt")}
        <div class="col-md-2"><button class="btn btn-primary w-100">Add entry</button></div></form>
      <div data-role="list"></div></div></div>` : ""}`;

  const grid = root.querySelector('[data-role="grid"]');
  const summary = root.querySelector('[data-role="summary"]');
  const picker = root.querySelector('[data-role="picker"]');
  const list = root.querySelector('[data-role="list"]');

  function visibleEntries() {
    return admin ? entries.filter((e) => classKey(e) === selected) : entries;
  }

  function render() {
    const shown = visibleEntries();
    if (admin && picker) {
      const keys = [...new Set(entries.map(classKey))].sort();
      picker.innerHTML = keys.length
        ? `<label class="form-label small mb-1" for="class-pick">Class</label>
           <select id="class-pick" class="form-select">${keys.map((k) => `<option value="${esc(k)}" ${k === selected ? "selected" : ""}>${esc(classLabel(k))}</option>`).join("")}</select>`
        : "";
      const select = picker.querySelector("select");
      if (select) select.onchange = () => {
        selected = select.value;
        render();
      };
    }
    summary.textContent = shown.length ? `${shown.length} sessions a week · ${fmtHours(totalMinutes(shown))} of class time per week` : "";
    grid.innerHTML = shown.length ? gridHtml(shown, schedule, user.role === "student" || admin ? "student" : "teacher") : emptyHtml("No timetable has been set up yet.");

    if (!admin) return;
    list.innerHTML = shown.length
      ? `<div class="table-responsive"><table class="table table-sm"><thead><tr><th>Day</th><th>Time</th><th>Duration</th><th>Subject</th><th>Teacher</th><th>Room</th><th>Actions</th></tr></thead><tbody>${shown
          .map((t) => `<tr><td>${esc(t.day)}</td><td>${esc(t.startTime)}–${esc(t.endTime)}</td><td>${fmtDuration(t.durationMinutes)}</td><td>${esc(t.subject)}</td>
            <td>${esc(t.teacher?.name)} <span class="text-secondary small">${esc(t.teacher?.teacherCode)}</span></td><td>${esc(t.room)}</td>
            <td class="table-actions"><button class="btn btn-sm btn-outline-primary me-1" data-edit="${t._id}">Edit</button><button class="btn btn-sm btn-outline-danger" data-del="${t._id}">Delete</button></td></tr>`)
          .join("")}</tbody></table></div>`
      : "";
    list.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => {
      const t = entries.find((x) => x._id === b.dataset.edit);
      openFormModal({
        title: "Edit timetable entry",
        fields: fields.map((f) => ({ ...f, col: "col-md-4" })),
        values: { ...t, teacher: t.teacher?._id, slot: `${t.startTime}|${t.endTime}` },
        onSubmit: async (v) => {
          await api(`/api/academic/timetable/${t._id}`, json("PUT", toPayload(v)));
          toast("Timetable entry updated.");
          await reload();
        }
      });
    }));
    list.querySelectorAll("[data-del]").forEach((b) => (b.onclick = guard(async () => {
      if (!confirm("Delete this timetable entry? Attendance already taken is kept.")) return;
      await api(`/api/academic/timetable/${b.dataset.del}`, json("DELETE"));
      toast("Timetable entry deleted.");
      await reload();
    })));
  }

  async function reload() {
    entries = (await api("/api/academic/timetable")).timetable;
    if (!entries.some((e) => classKey(e) === selected)) selected = entries.length ? classKey(entries[0]) : "";
    render();
  }

  if (admin) {
    root.querySelector('[data-role="create"]').onsubmit = guard(async (e) => {
      e.preventDefault();
      const v = readForm(e.target, fields);
      await api("/api/academic/timetable", json("POST", toPayload(v)));
      toast("Timetable entry saved.");
      selected = classKey({ department: v.department, semester: v.semester, section: v.section });
      await reload();
    });
  }
  render();
}
