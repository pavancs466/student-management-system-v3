const test = require("node:test");
const assert = require("node:assert/strict");
const { PERIODS, slotOptions, isValidSlot, minutesBetween, weekdayIndex } = require("../utils/schedule");
const { buildSummary } = require("../utils/attendanceMath");
const data = require("../scripts/seedData");

test("slot options: 6 periods + 3 lab blocks, labs never cross a break", () => {
  const options = slotOptions();
  assert.equal(options.filter((o) => o.periods === 1).length, 6);
  assert.equal(options.filter((o) => o.periods === 2).length, 3);
  assert.ok(isValidSlot("09:00", "11:00"));
  assert.ok(isValidSlot("14:00", "16:00"));
  assert.ok(!isValidSlot("10:00", "12:15"), "crosses the short break");
  assert.ok(!isValidSlot("09:30", "10:30"));
  assert.equal(PERIODS.length, 6);
});

test("durations and weekdays", () => {
  assert.equal(minutesBetween("09:00", "10:00"), 60);
  assert.equal(minutesBetween("11:15", "13:15"), 120);
  assert.equal(weekdayIndex(new Date(Date.UTC(2026, 11, 14))), 0); // Monday
  assert.equal(weekdayIndex(new Date(Date.UTC(2026, 11, 18))), 4); // Friday
  assert.equal(weekdayIndex(new Date(Date.UTC(2026, 11, 13))), -1); // Sunday
});

test("attendance summary: percentages, hours and 75% guidance", () => {
  const s = buildSummary([
    { subject: "Maths", total: 20, present: 12, minutesTotal: 1200, minutesPresent: 720 },
    { subject: "DBMS", total: 20, present: 18, minutesTotal: 1200, minutesPresent: 1080 }
  ]);
  const maths = s.subjects.find((x) => x.subject === "Maths");
  assert.equal(maths.percentage, 60);
  assert.ok(maths.belowThreshold);
  // 12 + n >= 0.75 * (20 + n)  ->  n = 12
  assert.equal(maths.classesNeeded, 12);
  const dbms = s.subjects.find((x) => x.subject === "DBMS");
  assert.equal(dbms.percentage, 90);
  // 18 / (20 + m) >= 0.75  ->  m = 4
  assert.equal(dbms.classesCanMiss, 4);
  assert.equal(s.overall.percentage, 75);
  assert.equal(s.overall.minutesPresent, 1800);
});

test("seed timetable: no clashes, 27 sessions per section, all slots on the grid", () => {
  const week = data.planWeek();
  assert.equal(week.length, 54);
  const busy = new Map();
  for (const e of week) {
    assert.ok(isValidSlot(e.startTime, e.endTime), `${e.subject} is off the period grid`);
    for (const who of [`T:${e.teacherCode}`, `R:${e.room}`, `S:${e.section}`]) {
      for (const p of PERIODS.filter((x) => x.startTime >= e.startTime && x.endTime <= e.endTime)) {
        const k = `${who}|${e.day}|${p.number}`;
        assert.ok(!busy.has(k), `clash: ${k}`);
        busy.set(k, true);
      }
    }
  }
  for (const section of data.SECTIONS) {
    const mine = week.filter((e) => e.section === section);
    assert.equal(mine.length, 27);
    assert.equal(mine.filter((e) => e.periods === 2).length, 3);
    // every one of the 30 weekly periods is used
    assert.equal(mine.reduce((n, e) => n + e.periods, 0), 30);
    for (const t of data.THEORY) assert.equal(mine.filter((e) => e.subject === t.subject).length, 4);
  }
});

test("seed people: unique teacher IDs, 60 students per section, unique USNs", () => {
  assert.equal(new Set(data.TEACHERS.map((t) => t.code)).size, data.TEACHERS.length);
  assert.equal(data.TEACHERS.length, 10);
  const students = data.buildStudents(60);
  assert.equal(students.length, 120);
  assert.equal(new Set(students.map((s) => s.usn)).size, 120);
  assert.equal(new Set(students.map((s) => s.email)).size, 120);
  assert.equal(students.filter((s) => s.section === "A").length, 60);
  assert.equal(students.filter((s) => s.section === "B").length, 60);
});

test("seed history: one record per student per class, weekdays only", () => {
  const students = data.buildStudents(60);
  const roster = { A: [], B: [] };
  students.forEach((s, i) => roster[s.section].push({ _id: `st${i}` }));
  const slots = data.planWeek().map((e, i) => ({ _id: `tt${i}`, ...e, teacher: `t${e.teacherCode}`, teacherName: e.teacherCode, academicYear: "2026-27", semester: 4, department: "CSE" }));
  let n = 0;
  const { sessions, attendance } = data.buildHistory({
    slots,
    rosterBySection: roster,
    from: new Date(Date.UTC(2026, 10, 2)), // Mon 2 Nov
    to: new Date(Date.UTC(2026, 10, 8)), // Sun 8 Nov
    makeId: () => `s${n++}`
  });
  assert.equal(sessions.length, 54); // one full week
  assert.equal(attendance.length, 54 * 60);
  assert.equal(new Set(attendance.map((a) => `${a.student}|${a.session}`)).size, attendance.length);
  assert.ok(sessions.every((s) => s.date.getUTCDay() >= 1 && s.date.getUTCDay() <= 5));
  const lab = sessions.find((s) => s.subject.endsWith("Lab"));
  assert.equal(lab.durationMinutes, 120);
});
