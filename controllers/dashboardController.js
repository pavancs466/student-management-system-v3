const Student = require("../models/Student");
const Teacher = require("../models/Teacher");
const Timetable = require("../models/Timetable");
const ClassSession = require("../models/ClassSession");
const Mark = require("../models/Mark");
const Exam = require("../models/ExamAllotment");
const wrap = require("../utils/asyncHandler");
const { ROLES, DAYS } = require("../utils/constants");
const { dayStart } = require("../utils/helpers");
const { weekdayIndex, minutesBetween } = require("../utils/schedule");
const { teacherDepartment } = require("../utils/scope");
const { buildSummary } = require("../utils/attendanceMath");
const { subjectRows } = require("./attendanceController");

const stat = (label, value, hint) => ({ label, value, hint });
const formatDate = (d) => d.toISOString().slice(0, 10);
const hours = (minutes) => `${Math.round((minutes / 60) * 10) / 10} h`;

async function adminStats() {
  const [students, teachers, timetable, sessions, allotments] = await Promise.all([
    Student.countDocuments(),
    Teacher.countDocuments(),
    Timetable.countDocuments(),
    ClassSession.countDocuments(),
    Exam.countDocuments()
  ]);
  const sections = await Student.distinct("section");
  return [
    stat("Students", students, `Sections: ${sections.sort().join(", ") || "-"}`),
    stat("Teachers", teachers),
    stat("Weekly timetable slots", timetable),
    stat("Classes with attendance taken", sessions),
    stat("Exam seat allotments", allotments)
  ];
}

async function teacherStats(user) {
  const department = await teacherDepartment(user);
  const today = dayStart();
  const day = DAYS[weekdayIndex(today)];
  const teacher = user.teacherId && (await Teacher.findById(user.teacherId).select("teacherCode"));
  const years = (await Timetable.distinct("academicYear")).sort().reverse();
  const mine = user.teacherId ? await Timetable.find({ teacher: user.teacherId, academicYear: years[0] }) : [];
  const todays = day ? mine.filter((t) => t.day === day) : [];
  const weeklyMinutes = mine.reduce((sum, t) => sum + minutesBetween(t.startTime, t.endTime), 0);
  const [students, takenToday, taken] = await Promise.all([
    department ? Student.countDocuments({ department }) : 0,
    user.teacherId ? ClassSession.countDocuments({ teacher: user.teacherId, date: today }) : 0,
    user.teacherId ? ClassSession.countDocuments({ teacher: user.teacherId }) : 0
  ]);
  return [
    stat("Teacher ID", teacher?.teacherCode || "—", department || undefined),
    stat("Today's classes", todays.length, `${takenToday} with attendance taken`),
    stat("Weekly teaching load", hours(weeklyMinutes), `${mine.length} slots a week`),
    stat("Students in my department", students),
    stat("Classes taken so far", taken)
  ];
}

async function studentStats(user) {
  if (!user.studentId) return [stat("Profile", "Not linked", "Ask the admin to link your account.")];
  const [rows, marks, nextExam] = await Promise.all([
    subjectRows(user.studentId),
    Mark.aggregate([
      { $match: { student: user.studentId } },
      { $group: { _id: null, obtained: { $sum: "$marksObtained" }, maximum: { $sum: "$maximumMarks" } } }
    ]),
    Exam.findOne({ student: user.studentId, examDate: { $gte: dayStart() } }).sort({ examDate: 1, startTime: 1 })
  ]);
  const summary = buildSummary(rows);
  const low = summary.subjects.filter((s) => s.belowThreshold);
  const average = marks[0]?.maximum ? `${Math.round((marks[0].obtained / marks[0].maximum) * 1000) / 10}%` : "No marks yet";
  return [
    stat(
      "Overall attendance",
      summary.overall.total ? `${summary.overall.percentage}%` : "No records",
      summary.overall.total ? `${hours(summary.overall.minutesPresent)} attended of ${hours(summary.overall.minutesTotal)}` : undefined
    ),
    stat("Subjects below 75%", low.length, low.length ? low.map((s) => s.subject).join(", ") : "All subjects are on track"),
    stat("Average marks", average),
    nextExam
      ? stat("Next exam", `${nextExam.examName} · ${nextExam.subject}`, `${formatDate(nextExam.examDate)} ${nextExam.startTime} · Room ${nextExam.roomNumber}, seat ${nextExam.seatNumber}`)
      : stat("Next exam", "None scheduled")
  ];
}

const getDashboard = wrap(async (req, res) => {
  const { role } = req.user;
  let stats = [];
  if (role === ROLES.ADMIN) stats = await adminStats();
  else if (role === ROLES.TEACHER) stats = await teacherStats(req.user);
  else if (role === ROLES.STUDENT) stats = await studentStats(req.user);
  res.json({ success: true, role, stats });
});

module.exports = { getDashboard };
