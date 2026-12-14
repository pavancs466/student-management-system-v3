const env = require("../config/env");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const connectDB = require("../config/database");
const User = require("../models/User");
const Student = require("../models/Student");
const Teacher = require("../models/Teacher");
const Attendance = require("../models/Attendance");
const ClassSession = require("../models/ClassSession");
const ExamAllotment = require("../models/ExamAllotment");
const Mark = require("../models/Mark");
const RoomConfig = require("../models/RoomConfig");
const Timetable = require("../models/Timetable");
const data = require("./seedData");
const { planSeating } = require("../utils/examSeating");

const MODELS = [User, Student, Teacher, Attendance, ClassSession, ExamAllotment, Mark, RoomConfig, Timetable];
const DAY = 86400000;

const utcDay = (d) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
const mondayOf = (d) => new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY);

async function insertInChunks(Model, docs, size = 5000) {
  for (let i = 0; i < docs.length; i += size) await Model.insertMany(docs.slice(i, i + size), { ordered: false });
}

async function seed() {
  if (env.isProd && process.env.ALLOW_SEED !== "true") {
    throw new Error("Refusing to seed in production: this script deletes ALL data. Set ALLOW_SEED=true to override.");
  }
  await connectDB();

  // wipe data AND rebuild indexes (older versions had a different attendance index)
  await Promise.all(MODELS.map((M) => M.deleteMany({})));
  await Promise.all(MODELS.map((M) => M.syncIndexes()));

  const today = utcDay(new Date());
  const semesterStart = mondayOf(new Date(today.getTime() - 42 * DAY)); // six weeks of history
  const semesterEnd = new Date(semesterStart.getTime() + (18 * 7 - 3) * DAY); // ends on a Friday, 18 weeks later

  await RoomConfig.create({
    building: "Main Academic Block",
    floorCount: 3,
    roomStart: 201,
    roomEnd: 210,
    studentsPerRoom: 30,
    teacherIdPrefix: "T",
    teacherIdStart: 1,
    teacherIdEnd: 50,
    sections: data.SECTIONS,
    semesterStart,
    semesterEnd
  });

  // password hashes are computed once and reused for all demo accounts (fast; demo data only)
  const hashes = {
    admin: await bcrypt.hash("Admin@12345", 12),
    teacher: await bcrypt.hash("teacher", 12),
    student: await bcrypt.hash("student", 12)
  };

  /* ---- teachers (unique IDs T001..T010) ---- */
  const teacherDocs = await Teacher.insertMany(
    data.TEACHERS.map((t) => ({ teacherCode: t.code, name: t.name, email: t.email, department: data.DEPARTMENT, subject: t.subject }))
  );
  const teacherByCode = new Map(teacherDocs.map((t) => [t.teacherCode, t]));

  /* ---- students (60 per section) ---- */
  const studentDocs = await Student.insertMany(data.buildStudents(60));

  /* ---- logins ---- */
  // students sign in with their USN, teachers with their teacher ID (email also works); the admin uses email
  const [admin] = await User.insertMany([
    { name: "System Admin", email: "admin@sms.local", password: hashes.admin, role: "admin" },
    ...teacherDocs.map((t) => ({ name: t.name, email: t.email, username: t.teacherCode, password: hashes.teacher, role: "teacher", teacherId: t._id })),
    ...studentDocs.map((s) => ({ name: s.name, email: s.email, username: s.usn, password: hashes.student, role: "student", studentId: s._id }))
  ]);

  /* ---- weekly timetable: the same week repeats until the semester ends ---- */
  const slotDocs = await Timetable.insertMany(
    data.planWeek().map((e) => ({
      academicYear: data.ACADEMIC_YEAR,
      semester: data.SEMESTER,
      department: data.DEPARTMENT,
      section: e.section,
      day: e.day,
      subject: e.subject,
      teacher: teacherByCode.get(e.teacherCode)._id,
      room: e.room,
      startTime: e.startTime,
      endTime: e.endTime
    }))
  );

  /* ---- six weeks of attendance history (today's classes are left for you to take) ---- */
  const rosterBySection = {};
  for (const s of studentDocs) (rosterBySection[s.section] ||= []).push({ _id: s._id });
  const nameOfTeacher = new Map(teacherDocs.map((t) => [String(t._id), t.name]));
  const { sessions, attendance } = data.buildHistory({
    slots: slotDocs.map((d) => ({ ...d.toObject(), teacherName: nameOfTeacher.get(String(d.teacher)) })),
    rosterBySection,
    from: semesterStart,
    to: new Date(today.getTime() - DAY),
    makeId: () => new mongoose.Types.ObjectId()
  });
  await insertInChunks(ClassSession, sessions);
  await insertInChunks(Attendance, attendance);

  /* ---- Test 1 marks for every student, in every subject ---- */
  const subjects = data.THEORY.map((t) => t.subject);
  const marks = data.buildMarks({
    students: studentDocs,
    subjects,
    academicYear: data.ACADEMIC_YEAR,
    semester: data.SEMESTER,
    testName: "Test 1",
    maximumMarks: 30
  });
  await insertInChunks(Mark, marks);

  /* ---- Test 2: exam seats for every student, one subject per weekday ---- */
  const cfg = await RoomConfig.findOne();
  const students = studentDocs.map((s) => ({ _id: s._id, usn: s.usn, section: s.section }));
  const invigilators = teacherDocs.map((t) => t.name);
  const examSeats = [];
  data.testSchedule(today, subjects).forEach(({ subject, date }, i) => {
    const plan = planSeating({ students, cfg, pattern: "alternate", invigilators, rotation: i });
    for (const seat of plan.seats) {
      examSeats.push({
        examName: "Test 2",
        subject,
        examDate: date,
        startTime: "10:00",
        endTime: "11:30",
        semester: data.SEMESTER,
        department: data.DEPARTMENT,
        building: cfg.building,
        roomNumber: seat.roomNumber,
        floor: seat.floor,
        seatNumber: seat.seatNumber,
        invigilator: seat.invigilator,
        instructions: "Carry your college ID card and arrive 15 minutes early.",
        student: seat.student._id,
        createdBy: admin._id
      });
    }
  });
  await insertInChunks(ExamAllotment, examSeats);

  console.log(`\nDemo data created: ${teacherDocs.length} teachers, ${studentDocs.length} students (sections ${data.SECTIONS.join(", ")}),`);
  console.log(`${slotDocs.length} weekly timetable slots, ${sessions.length} classes and ${attendance.length} attendance records.`);
  console.log(`${marks.length} Test 1 marks (all students) and ${examSeats.length} Test 2 exam seats (${subjects.length} exams).`);
  console.log("\nSign in with:");
  console.log("  Admin:   admin@sms.local / Admin@12345");
  console.log("  Teacher: T001 (to T010) / teacher");
  console.log("  Student: 4VV24CS001 (to 4VV24CS120) / student");
  await mongoose.disconnect();
}

seed().catch(async (error) => {
  console.error(error.message);
  await mongoose.disconnect();
  process.exit(1);
});
