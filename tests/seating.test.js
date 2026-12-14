const test = require("node:test");
const assert = require("node:assert/strict");
const { lookupFor } = require("../utils/identifier");
const { orderStudents, planSeating } = require("../utils/examSeating");
const data = require("../scripts/seedData");

const cfg = { roomStart: 201, roomEnd: 210, studentsPerRoom: 30 };
const people = () => data.buildStudents(60).map((s, i) => ({ ...s, _id: `st${i}` }));

test("sign-in identifier: email, USN and teacher ID", () => {
  assert.deepEqual(lookupFor("Admin@SMS.local "), { email: "admin@sms.local" });
  assert.deepEqual(lookupFor("4vv24cs001"), { username: "4VV24CS001" });
  assert.deepEqual(lookupFor(" t001 "), { username: "T001" });
  assert.equal(lookupFor(""), null);
  assert.equal(lookupFor(undefined), null);
});

test("alternate pattern: sections take turns, USN order inside each section", () => {
  const ordered = orderStudents(people(), "alternate");
  assert.equal(ordered.length, 120);
  ordered.forEach((s, i) => assert.equal(s.section, i % 2 === 0 ? "A" : "B"));
  assert.equal(ordered[0].usn, "4VV24CS001");
  assert.equal(ordered[1].usn, "4VV24CS061");
  assert.equal(orderStudents(people(), "usn")[1].usn, "4VV24CS002");
});

test("every seated student gets a unique seat and no two classmates sit side by side", () => {
  const plan = planSeating({ students: people(), cfg, pattern: "alternate", invigilators: ["T1", "T2", "T3", "T4", "T5"] });
  assert.equal(plan.unplaced, 0);
  assert.equal(plan.seats.length, 120);
  assert.deepEqual(plan.rooms, ["201", "202", "203", "204"]);
  assert.equal(new Set(plan.seats.map((s) => `${s.roomNumber}-${s.seatNumber}`)).size, 120);
  assert.ok(plan.seats.every((s) => s.floor === 2));
  for (let i = 1; i < plan.seats.length; i++) {
    const [prev, cur] = [plan.seats[i - 1], plan.seats[i]];
    if (prev.roomNumber === cur.roomNumber) assert.notEqual(prev.student.section, cur.student.section);
  }
});

test("invigilators: one per room, rotated between exams, extra rooms unassigned", () => {
  const names = ["T1", "T2", "T3", "T4", "T5"];
  const first = planSeating({ students: people(), cfg, invigilators: names, rotation: 0 });
  const second = planSeating({ students: people(), cfg, invigilators: names, rotation: 1 });
  const byRoom = (plan) => Object.fromEntries(plan.seats.map((s) => [s.roomNumber, s.invigilator]));
  assert.deepEqual(byRoom(first), { 201: "T1", 202: "T2", 203: "T3", 204: "T4" });
  assert.deepEqual(byRoom(second), { 201: "T2", 202: "T3", 203: "T4", 204: "T5" });
  const few = planSeating({ students: people(), cfg, invigilators: ["T1"] });
  assert.equal(byRoom(few)["204"], "To be assigned");
});

test("seats held by another exam in the same slot are skipped; overflow is reported", () => {
  const occupied = new Map([["201", new Set(["01", "02"])]]);
  const plan = planSeating({ students: people(), cfg, occupied, pattern: "usn" });
  assert.equal(plan.seats[0].seatNumber, "03");
  const tiny = planSeating({ students: people(), cfg: { roomStart: 201, roomEnd: 201, studentsPerRoom: 30 } });
  assert.equal(tiny.unplaced, 90);
});

test("Test 1 marks: every student has a mark in every subject, all within range", () => {
  const students = people().map((s) => ({ _id: s._id }));
  const subjects = data.THEORY.map((t) => t.subject);
  const marks = data.buildMarks({ students, subjects, academicYear: "2026-27", semester: 4, testName: "Test 1", maximumMarks: 30 });
  assert.equal(marks.length, students.length * subjects.length);
  assert.ok(marks.every((m) => Number.isInteger(m.marksObtained) && m.marksObtained >= 0 && m.marksObtained <= 30));
  assert.equal(new Set(marks.map((m) => `${m.student}|${m.subject}`)).size, marks.length);
});

test("Test 2 schedule: starts on a Monday at least 5 days away, one subject per weekday", () => {
  const subjects = data.THEORY.map((t) => t.subject);
  const schedule = data.testSchedule(new Date(Date.UTC(2026, 11, 13)), subjects); // Sunday 13 Dec 2026
  assert.equal(schedule.length, 6);
  assert.equal(schedule[0].date.toISOString().slice(0, 10), "2026-12-21");
  assert.ok(schedule.every((s) => s.date.getUTCDay() >= 1 && s.date.getUTCDay() <= 5));
  assert.equal(schedule[5].date.toISOString().slice(0, 10), "2026-12-28"); // skips the weekend
});
