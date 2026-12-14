import { api, json } from "../api.js";
import { fieldsHtml, readForm, guard, toast } from "../ui.js";

const FIELDS = [
  { name: "building", label: "Building name", required: true },
  { name: "floorCount", label: "Number of floors", type: "number", min: 1, max: 30, required: true },
  { name: "roomStart", label: "First room number", type: "number", min: 1, required: true },
  { name: "roomEnd", label: "Last room number", type: "number", min: 1, required: true },
  { name: "studentsPerRoom", label: "Students per room", type: "number", min: 1, required: true },
  { name: "teacherIdPrefix", label: "Teacher ID prefix (letters)", pattern: "[A-Za-z]{1,5}" },
  { name: "teacherIdStart", label: "Teacher ID start", type: "number", min: 1, required: true },
  { name: "teacherIdEnd", label: "Teacher ID end", type: "number", min: 1, required: true },
  { name: "sections", label: "Class sections (comma separated)", placeholder: "A, B", pattern: "[A-Za-z0-9]{1,3}(\\s*,\\s*[A-Za-z0-9]{1,3}){0,5}", col: "col-md-3" },
  { name: "semesterStart", label: "Semester start date", type: "date", col: "col-md-3" },
  { name: "semesterEnd", label: "Semester end date", type: "date", col: "col-md-3" }
];
const DEFAULTS = { building: "Main Block", floorCount: 3, roomStart: 101, roomEnd: 110, studentsPerRoom: 30, teacherIdPrefix: "T", teacherIdStart: 1, teacherIdEnd: 50, sections: "A, B" };

export default async function rooms(root) {
  const { config } = await api("/api/academic/rooms");
  const day = (v) => (v ? String(v).slice(0, 10) : "");
  const values = config
    ? { ...config, sections: (config.sections || []).join(", "), semesterStart: day(config.semesterStart), semesterEnd: day(config.semesterEnd) }
    : DEFAULTS;
  root.innerHTML = `<div class="card panel-card"><div class="card-body">
    <h2 class="h5">Rooms, sections, IDs &amp; semester dates</h2>
    <p class="text-secondary">Set the building, floor count, room number range, student capacity per room and teacher ID range.
      The floor of a room is taken from its number (room 204 is on floor 2), so the last room must fit within the number of floors.
      Sections are the class divisions (for example A, B) offered in student and timetable forms. The weekly timetable repeats between the semester start and end dates,
      and attendance can only be taken inside them.</p>
    <form class="row g-3">${fieldsHtml(FIELDS, values, "r")}<div class="col-12"><button class="btn btn-primary">Save configuration</button></div></form>
  </div></div>`;
  root.querySelector("form").onsubmit = guard(async (e) => {
    e.preventDefault();
    await api("/api/academic/rooms", json("PUT", readForm(e.target, FIELDS)));
    toast("Room and teacher ID settings saved.");
  });
}
