const RoomConfig = require("../models/RoomConfig");
const Timetable = require("../models/Timetable");
const Teacher = require("../models/Teacher");
const Student = require("../models/Student");
const wrap = require("../utils/asyncHandler");
const httpError = require("../utils/httpError");
const { ROLES, DAYS } = require("../utils/constants");
const { pick, str, dayStart } = require("../utils/helpers");
const { PERIODS, BREAKS, slotOptions, isValidSlot, minutesBetween } = require("../utils/schedule");
const { checkSection, allowedSections } = require("../utils/sections");

/* ---------------- room / teacher-ID / section configuration ---------------- */

const CONFIG_FIELDS = [
  "building",
  "floorCount",
  "roomStart",
  "roomEnd",
  "studentsPerRoom",
  "teacherIdPrefix",
  "teacherIdStart",
  "teacherIdEnd",
  "sections",
  "semesterStart",
  "semesterEnd"
];

const getConfig = wrap(async (req, res) => {
  const config = await RoomConfig.findOne();
  res.json({ success: true, config, sections: await allowedSections() });
});

const saveConfig = wrap(async (req, res) => {
  const data = pick(req.body, CONFIG_FIELDS);
  if (typeof data.sections === "string") {
    data.sections = [...new Set(data.sections.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean))];
  }
  for (const key of ["semesterStart", "semesterEnd"]) if (data[key]) data[key] = dayStart(data[key]);

  const config = await RoomConfig.findOneAndUpdate({}, { $set: data }, { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true });
  res.json({ success: true, config });
});

/** The fixed weekly period grid, shared with the front end so it is defined in one place. */
const getSchedule = wrap(async (req, res) => {
  res.json({ success: true, days: DAYS, periods: PERIODS, breaks: BREAKS, slots: slotOptions() });
});

/* ---------------- timetable (one week, repeated all semester) ---------------- */

const TIMETABLE_FIELDS = [
  "academicYear",
  "semester",
  "department",
  "section",
  "day",
  "subject",
  "teacher",
  "room",
  "startTime",
  "endTime"
];

const withDuration = (doc) => ({ ...doc.toObject(), durationMinutes: minutesBetween(doc.startTime, doc.endTime) });

/** Looks for a session that overlaps in time and shares the teacher, the room or the class. */
async function findConflict(entry, excludeId) {
  const filter = {
    academicYear: entry.academicYear,
    day: entry.day,
    startTime: { $lt: entry.endTime },
    endTime: { $gt: entry.startTime },
    $or: [
      { teacher: entry.teacher },
      { room: entry.room },
      { semester: entry.semester, department: entry.department, section: entry.section }
    ]
  };
  if (excludeId) filter._id = { $ne: excludeId };
  const hit = await Timetable.findOne(filter);
  if (!hit) return null;
  if (String(hit.teacher) === String(entry.teacher)) return "This teacher already has a session during that time.";
  if (hit.room === entry.room) return `Room ${entry.room} is already booked during that time.`;
  return "This class already has another session during that time.";
}

async function validateEntry(entry) {
  if (!isValidSlot(entry.startTime, entry.endTime)) {
    throw httpError(400, "Choose a period or a lab block from the college's weekly period grid.");
  }
  const section = await checkSection(entry.section);
  if (!section) throw httpError(400, `Section ${entry.section} is not configured. Add it in Room Settings first.`);
  entry.section = section;
  if (!(await Teacher.exists({ _id: entry.teacher }))) throw httpError(400, "Teacher not found.");
}

const getTimetable = wrap(async (req, res) => {
  const filter = {};
  const { role } = req.user;

  if (role === ROLES.STUDENT) {
    const student = req.user.studentId && (await Student.findById(req.user.studentId));
    if (!student) return res.json({ success: true, timetable: [] });
    Object.assign(filter, { semester: student.semester, department: student.department, section: student.section });
  } else if (role === ROLES.TEACHER) {
    if (!req.user.teacherId) return res.json({ success: true, timetable: [] });
    filter.teacher = req.user.teacherId;
  } else {
    const semester = parseInt(req.query.semester, 10);
    if (semester >= 1 && semester <= 8) filter.semester = semester;
    const department = str(req.query.department);
    if (department) filter.department = department;
    const section = str(req.query.section);
    if (section) filter.section = section.toUpperCase();
  }

  // The weekly timetable of the most recent academic year is shown unless another year is requested.
  const requestedYear = str(req.query.academicYear);
  if (requestedYear) filter.academicYear = requestedYear;
  else {
    const years = (await Timetable.distinct("academicYear")).sort().reverse();
    if (years.length) filter.academicYear = years[0];
  }

  const items = await Timetable.find(filter).populate("teacher", "name teacherCode");
  items.sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.startTime.localeCompare(b.startTime));
  res.json({ success: true, academicYear: filter.academicYear || null, timetable: items.map(withDuration) });
});

const createTimetable = wrap(async (req, res) => {
  const data = pick(req.body, TIMETABLE_FIELDS);
  data.section = data.section || "A";
  await validateEntry(data);
  const conflict = await findConflict(data);
  if (conflict) return res.status(409).json({ success: false, message: `Timetable conflict: ${conflict}` });
  const item = await Timetable.create(data);
  return res.status(201).json({ success: true, item });
});

const updateTimetable = wrap(async (req, res) => {
  const item = await Timetable.findById(req.params.id);
  if (!item) return res.status(404).json({ success: false, message: "Timetable entry not found." });

  item.set(pick(req.body, TIMETABLE_FIELDS));
  const entry = item.toObject();
  await validateEntry(entry);
  item.section = entry.section;
  const conflict = await findConflict(entry, item._id);
  if (conflict) return res.status(409).json({ success: false, message: `Timetable conflict: ${conflict}` });
  await item.save();
  return res.json({ success: true, item });
});

const deleteTimetable = wrap(async (req, res) => {
  const item = await Timetable.findByIdAndDelete(req.params.id);
  if (!item) return res.status(404).json({ success: false, message: "Timetable entry not found." });
  return res.json({ success: true, message: "Timetable entry deleted. Attendance already taken is kept." });
});

module.exports = { getConfig, saveConfig, getSchedule, getTimetable, createTimetable, updateTimetable, deleteTimetable };
