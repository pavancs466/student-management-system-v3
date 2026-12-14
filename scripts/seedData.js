/**
 * Pure demo-data generators (no database access) so they can be unit tested.
 * Used by scripts/seed.js.
 */
const { DAYS } = require("../utils/constants");
const { PERIODS, minutesBetween, toMinutes } = require("../utils/schedule");

const ACADEMIC_YEAR = "2026-27";
const DEPARTMENT = "CSE";
const SEMESTER = 4;
const SECTIONS = ["A", "B"];

/* ---------------- teachers ---------------- */
const TEACHERS = [
  { code: "T001", name: "Dr. Meena Rao", email: "teacher@sms.local", subject: "Analysis & Design of Algorithms" },
  { code: "T002", name: "Prof. Suresh Kumar", email: "suresh.kumar@sms.local", subject: "Microcontrollers" },
  { code: "T003", name: "Dr. Anitha Reddy", email: "anitha.reddy@sms.local", subject: "Database Management Systems" },
  { code: "T004", name: "Prof. Rakesh Gowda", email: "rakesh.gowda@sms.local", subject: "Database Management Systems" },
  { code: "T005", name: "Prof. Lakshmi Narayan", email: "lakshmi.narayan@sms.local", subject: "Discrete Mathematical Structures" },
  { code: "T006", name: "Dr. Harish Babu", email: "harish.babu@sms.local", subject: "Python Programming" },
  { code: "T007", name: "Prof. Kavitha Shetty", email: "kavitha.shetty@sms.local", subject: "Universal Human Values" },
  { code: "T008", name: "Prof. Nandini Murthy", email: "nandini.murthy@sms.local", subject: "Laboratory (ADA / Microcontrollers)" },
  { code: "T009", name: "Prof. Vinay Prasad", email: "vinay.prasad@sms.local", subject: "Laboratory (ADA / Microcontrollers)" },
  { code: "T010", name: "Dr. Shalini Hegde", email: "shalini.hegde@sms.local", subject: "Discrete Mathematical Structures" }
];

/* ---------------- subjects (4 one-hour periods a week each, 2-hour lab blocks) ---------------- */
const THEORY = [
  { subject: "Analysis & Design of Algorithms", teachers: { A: "T001", B: "T001" } },
  { subject: "Microcontrollers", teachers: { A: "T002", B: "T002" } },
  { subject: "Database Management Systems", teachers: { A: "T003", B: "T004" } },
  { subject: "Discrete Mathematical Structures", teachers: { A: "T005", B: "T010" } },
  { subject: "Python Programming", teachers: { A: "T006", B: "T006" } },
  { subject: "Universal Human Values", teachers: { A: "T007", B: "T007" } }
];
const THEORY_HOURS_PER_WEEK = 4;

const LABS = [
  { subject: "ADA Lab", room: "Lab 1", teachers: { A: "T008", B: "T009" } },
  { subject: "DBMS Lab", room: "Lab 2", teachers: { A: "T003", B: "T004" } },
  { subject: "Microcontrollers Lab", room: "Lab 3", teachers: { A: "T009", B: "T008" } }
];

const CLASSROOM = { A: "201", B: "202" };

/* ---------------- weekly timetable planner ---------------- */
const LAB_BLOCKS = [
  [4, 5], // 14:00-16:00
  [2, 3], // 11:15-13:15
  [0, 1] //  09:00-11:00
];

/**
 * Builds one weekly timetable (Mon-Fri) for every section with no teacher, room or class clashes.
 * Labs are placed first (one per day per section), then the remaining periods are filled with theory
 * subjects (each subject at most once a day) using backtracking.
 * Returns entries like { section, day, subject, teacherCode, room, startTime, endTime, periods }.
 */
function planWeek() {
  const busy = { teacher: new Set(), room: new Set(), cell: new Set() };
  const key = (...parts) => parts.join("|");
  const entries = [];

  const cellFree = (section, day, p) => !busy.cell.has(key(section, day, p));
  const place = (entry, periodIdx) => {
    for (const p of periodIdx) {
      busy.cell.add(key(entry.section, entry.day, p));
      busy.teacher.add(key(entry.teacherCode, entry.day, p));
      busy.room.add(key(entry.room, entry.day, p));
    }
    entries.push(entry);
  };
  const unplace = (entry, periodIdx) => {
    for (const p of periodIdx) {
      busy.cell.delete(key(entry.section, entry.day, p));
      busy.teacher.delete(key(entry.teacherCode, entry.day, p));
      busy.room.delete(key(entry.room, entry.day, p));
    }
    entries.pop();
  };
  const canPlace = (section, day, periodIdx, teacherCode, room) =>
    periodIdx.every(
      (p) =>
        cellFree(section, day, p) &&
        !busy.teacher.has(key(teacherCode, day, p)) &&
        !busy.room.has(key(room, day, p))
    );

  const makeEntry = (section, day, periodIdx, subject, teacherCode, room) => ({
    section,
    day,
    subject,
    teacherCode,
    room,
    startTime: PERIODS[periodIdx[0]].startTime,
    endTime: PERIODS[periodIdx[periodIdx.length - 1]].endTime,
    periods: periodIdx.length
  });

  // 1. labs
  const labTasks = [];
  SECTIONS.forEach((section, si) =>
    LABS.forEach((lab, li) => labTasks.push({ section, lab, order: li * 2 + si }))
  );
  const labDays = new Set(); // section|day -> one lab per day per section

  function placeLabs(i) {
    if (i === labTasks.length) return true;
    const { section, lab, order } = labTasks[i];
    for (let d = 0; d < DAYS.length; d++) {
      const day = DAYS[(d + order) % DAYS.length];
      if (labDays.has(key(section, day))) continue;
      for (const block of LAB_BLOCKS) {
        const teacherCode = lab.teachers[section];
        if (!canPlace(section, day, block, teacherCode, lab.room)) continue;
        const entry = makeEntry(section, day, block, lab.subject, teacherCode, lab.room);
        place(entry, block);
        labDays.add(key(section, day));
        if (placeLabs(i + 1)) return true;
        labDays.delete(key(section, day));
        unplace(entry, block);
      }
    }
    return false;
  }
  if (!placeLabs(0)) throw new Error("Could not place labs");

  // 2. theory: fill every free cell, each subject at most once per day per section
  // interleave the sections (day by day, period by period) so teacher clashes show up early
  const cells = [];
  for (const day of DAYS) {
    for (let p = 0; p < PERIODS.length; p++) {
      for (const section of SECTIONS) if (cellFree(section, day, p)) cells.push({ section, day, p });
    }
  }
  const remaining = new Map();
  for (const section of SECTIONS) for (const t of THEORY) remaining.set(key(section, t.subject), THEORY_HOURS_PER_WEEK);
  const usedToday = new Set();

  function fill(i) {
    if (i === cells.length) return true;
    const { section, day, p } = cells[i];
    // try the subject with the most hours still to place first (ties rotate so days look different)
    const order = THEORY.map((t, k) => ({ t, k: (k + p + DAYS.indexOf(day)) % THEORY.length }))
      .sort((a, b) => remaining.get(key(section, b.t.subject)) - remaining.get(key(section, a.t.subject)) || a.k - b.k)
      .map((x) => x.t);
    for (const t of order) {
      const rk = key(section, t.subject);
      if (remaining.get(rk) === 0 || usedToday.has(key(section, day, t.subject))) continue;
      const teacherCode = t.teachers[section];
      if (!canPlace(section, day, [p], teacherCode, CLASSROOM[section])) continue;
      const entry = makeEntry(section, day, [p], t.subject, teacherCode, CLASSROOM[section]);
      place(entry, [p]);
      remaining.set(rk, remaining.get(rk) - 1);
      usedToday.add(key(section, day, t.subject));
      if (fill(i + 1)) return true;
      usedToday.delete(key(section, day, t.subject));
      remaining.set(rk, remaining.get(rk) + 1);
      unplace(entry, [p]);
    }
    return false;
  }
  if (!fill(0)) throw new Error("Could not fill theory periods");

  return entries.sort(
    (a, b) =>
      a.section.localeCompare(b.section) || DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.startTime.localeCompare(b.startTime)
  );
}

/* ---------------- students ---------------- */
const FIRST = ["Aarav", "Vivaan", "Aditya", "Arjun", "Rohan", "Karthik", "Pranav", "Rahul", "Sanjay", "Varun", "Nikhil", "Harsha", "Manoj", "Deepak", "Suhas", "Tejas", "Yash", "Bharath", "Chetan", "Darshan",
  "Ananya", "Diya", "Meghana", "Sneha", "Pooja", "Priya", "Divya", "Kavya", "Nisha", "Shreya", "Aishwarya", "Bhavana", "Chaitra", "Deepika", "Harini", "Ishita", "Jyothi", "Keerthi", "Lavanya", "Manasa",
  "Navya", "Pallavi", "Rakshitha", "Sahana", "Tanvi", "Usha", "Varsha", "Yamini", "Akash", "Girish", "Hemanth", "Kiran", "Lokesh", "Mohan", "Naveen", "Omkar", "Prajwal", "Rakesh", "Sachin", "Vinay"];
const LAST = ["Sharma", "Gowda", "Rao", "Reddy", "Nair", "Shetty", "Hegde", "Patil", "Kulkarni", "Bhat", "Naik", "Iyer", "Murthy", "Prasad", "Kumar", "Joshi", "Desai", "Pai", "Acharya", "Swamy",
  "Shenoy", "Kamath", "Urs", "Gupta", "Menon", "Rai", "Chandra", "Bhandari", "Hiremath", "Sagar"];

function buildStudents(perSection = 60) {
  const students = [];
  SECTIONS.forEach((section, si) => {
    for (let n = 0; n < perSection; n++) {
      const i = si * perSection + n;
      const usn = `4VV24CS${String(i + 1).padStart(3, "0")}`;
      const first = FIRST[i % FIRST.length];
      const last = LAST[(i * 7 + Math.floor(i / FIRST.length) * 11 + 3) % LAST.length];
      students.push({
        name: i === 0 ? "Aarav Sharma" : `${first} ${last}`,
        usn,
        email: i === 0 ? "student@sms.local" : `${usn.toLowerCase()}@sms.local`,
        department: DEPARTMENT,
        semester: SEMESTER,
        section,
        age: 19 + (i % 3),
        phone: `98${String(45000000 + i * 7919).slice(0, 8)}`
      });
    }
  });
  return students;
}

/* ---------------- attendance history ---------------- */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Creates class sessions + per-student attendance for every date in [from, to] that has a timetable slot.
 * slots: [{ _id, day, section, subject, teacher, teacherName, startTime, endTime, ... }]
 * rosterBySection: { A: [{ _id }], B: [{ _id }] }
 */
function buildHistory({ slots, rosterBySection, from, to, makeId, seed = 2026, markedBy = null }) {
  const random = mulberry32(seed);
  const sessions = [];
  const attendance = [];

  // each student has an overall habit plus a small per-subject variation; ~1 in 8 are habitual absentees
  const habit = new Map();
  for (const students of Object.values(rosterBySection)) {
    for (const s of students) habit.set(String(s._id), random() < 0.13 ? 0.55 + random() * 0.2 : 0.8 + random() * 0.18);
  }

  for (let d = new Date(from); d <= to; d = new Date(d.getTime() + 86400000)) {
    const dayName = DAYS[(d.getUTCDay() + 6) % 7];
    if (!dayName || (d.getUTCDay() + 6) % 7 > 4) continue;
    for (const slot of slots.filter((s) => s.day === dayName)) {
      const roster = rosterBySection[slot.section] || [];
      const sessionId = makeId();
      const [h, m] = slot.startTime.split(":").map(Number);
      const takenAt = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h, m + 4 + Math.floor(random() * 10));
      const durationMinutes = minutesBetween(slot.startTime, slot.endTime);

      let present = 0;
      for (const student of roster) {
        const subjectShift = (toMinutes(slot.startTime) % 7) / 100 - 0.03; // tiny stable per-subject variation
        const isPresent = random() < Math.min(0.99, Math.max(0.3, habit.get(String(student._id)) + subjectShift));
        if (isPresent) present++;
        attendance.push({
          student: student._id,
          session: sessionId,
          subject: slot.subject,
          date: new Date(d),
          startTime: slot.startTime,
          endTime: slot.endTime,
          durationMinutes,
          teacherName: slot.teacherName,
          takenAt,
          status: isPresent ? "Present" : "Absent",
          markedBy
        });
      }
      sessions.push({
        _id: sessionId,
        timetable: slot._id,
        date: new Date(d),
        academicYear: slot.academicYear,
        semester: slot.semester,
        department: slot.department,
        section: slot.section,
        subject: slot.subject,
        teacher: slot.teacher,
        teacherName: slot.teacherName,
        startTime: slot.startTime,
        endTime: slot.endTime,
        durationMinutes,
        takenAt,
        takenBy: markedBy,
        presentCount: present,
        absentCount: roster.length - present
      });
    }
  }
  return { sessions, attendance };
}

/* ---------------- marks ---------------- */
/**
 * Marks for every student in every subject of one test. Each student has an overall ability,
 * with a little variation per subject, so the results look natural.
 */
function buildMarks({ students, subjects, academicYear, semester, testName, maximumMarks = 30, seed = 7 }) {
  const random = mulberry32(seed);
  const marks = [];
  for (const student of students) {
    const ability = 0.5 + random() * 0.45; // 50% - 95%
    for (const subject of subjects) {
      const ratio = Math.min(1, Math.max(0.2, ability + (random() - 0.5) * 0.25));
      marks.push({
        student: student._id,
        subject,
        testName,
        academicYear,
        semester,
        marksObtained: Math.round(ratio * maximumMarks),
        maximumMarks
      });
    }
  }
  return marks;
}

/**
 * One subject per weekday, starting on the first Monday at least `minGapDays` after `from`.
 * Returns [{ subject, date }] with dates at midnight UTC.
 */
function testSchedule(from, subjects, minGapDays = 5) {
  const DAY_MS = 86400000;
  let d = new Date(from.getTime() + minGapDays * DAY_MS);
  while (d.getUTCDay() !== 1) d = new Date(d.getTime() + DAY_MS);
  const out = [];
  for (const subject of subjects) {
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d = new Date(d.getTime() + DAY_MS);
    out.push({ subject, date: new Date(d) });
    d = new Date(d.getTime() + DAY_MS);
  }
  return out;
}

module.exports = {
  buildMarks,
  testSchedule,
  ACADEMIC_YEAR,
  DEPARTMENT,
  SEMESTER,
  SECTIONS,
  TEACHERS,
  THEORY,
  LABS,
  CLASSROOM,
  planWeek,
  buildStudents,
  buildHistory
};
