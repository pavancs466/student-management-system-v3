const Student = require("../models/Student");
const User = require("../models/User");
const Mark = require("../models/Mark");
const Attendance = require("../models/Attendance");
const Exam = require("../models/ExamAllotment");
const wrap = require("../utils/asyncHandler");
const { ROLES } = require("../utils/constants");
const { pick, str, escapeRegex, paginate } = require("../utils/helpers");
const { emailInUse, resetToDefaultPassword, DEFAULT_PASSWORDS } = require("../utils/accounts");
const { checkSection } = require("../utils/sections");
const { studentFilterFor, canAccessStudent } = require("../utils/scope");

const FIELDS = ["name", "usn", "email", "department", "semester", "section", "age", "phone"];

const listStudents = wrap(async (req, res) => {
  const scope = await studentFilterFor(req.user);
  if (!scope) return res.json({ success: true, count: 0, total: 0, page: 1, pages: 1, students: [] });

  const filter = { ...scope };
  const q = str(req.query.q);
  const department = str(req.query.department);
  const semester = parseInt(req.query.semester, 10);
  if (department && !filter.department) filter.department = department;
  const section = str(req.query.section);
  if (section) filter.section = section.toUpperCase();
  if (semester >= 1 && semester <= 8) filter.semester = semester;
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ name: rx }, { usn: rx }, { email: rx }];
  }

  const { page, limit, skip } = paginate(req.query, { defaultLimit: 20, maxLimit: 500 });
  const [students, total] = await Promise.all([
    Student.find(filter).sort({ name: 1 }).skip(skip).limit(limit),
    Student.countDocuments(filter)
  ]);
  return res.json({
    success: true,
    count: students.length,
    total,
    page,
    pages: Math.max(Math.ceil(total / limit), 1),
    students
  });
});

const getStudent = wrap(async (req, res) => {
  if (!(await canAccessStudent(req.user, req.params.id))) {
    return res.status(404).json({ success: false, message: "Student not found." });
  }
  const student = await Student.findById(req.params.id);
  return res.json({ success: true, student });
});

const createStudent = wrap(async (req, res) => {
  const data = pick(req.body, FIELDS);
  if (!data.age) delete data.age;
  data.section = await checkSection(data.section || "A");
  if (!data.section) return res.status(400).json({ success: false, message: "That section is not configured." });

  if (await emailInUse(data.email)) {
    return res.status(409).json({ success: false, message: "Email already exists." });
  }

  const student = await Student.create(data);
  const password = DEFAULT_PASSWORDS[ROLES.STUDENT];
  try {
    await User.create({
      name: student.name,
      email: student.email,
      username: student.usn, // students sign in with their USN
      password,
      role: ROLES.STUDENT,
      studentId: student._id
    });
  } catch (err) {
    await Student.findByIdAndDelete(student._id); // do not leave a student without a login
    throw err;
  }
  return res.status(201).json({ success: true, student, login: { username: student.usn, email: student.email, password } });
});

const updateStudent = wrap(async (req, res) => {
  const student = await Student.findById(req.params.id);
  if (!student) return res.status(404).json({ success: false, message: "Student not found." });

  const data = pick(req.body, FIELDS);
  if (!data.age) delete data.age;
  if (data.section !== undefined) {
    data.section = await checkSection(data.section);
    if (!data.section) return res.status(400).json({ success: false, message: "That section is not configured." });
  }

  const linkedUser = await User.findOne({ studentId: student._id });
  if (data.email && data.email !== student.email) {
    const taken = await emailInUse(data.email, { userId: linkedUser?._id, studentId: student._id });
    if (taken) return res.status(409).json({ success: false, message: "Email already exists." });
  }

  student.set(data);
  await student.save();
  if (linkedUser) {
    linkedUser.name = student.name;
    linkedUser.email = student.email;
    linkedUser.username = student.usn; // keeps the sign-in ID in step with the USN
    await linkedUser.save();
  }
  return res.json({ success: true, student });
});

const deleteStudent = wrap(async (req, res) => {
  const student = await Student.findByIdAndDelete(req.params.id);
  if (!student) return res.status(404).json({ success: false, message: "Student not found." });
  await Promise.all([
    User.deleteOne({ studentId: student._id }),
    Mark.deleteMany({ student: student._id }),
    Attendance.deleteMany({ student: student._id }),
    Exam.deleteMany({ student: student._id })
  ]);
  return res.json({ success: true, message: "Student and linked login deleted." });
});

const resetStudentPassword = wrap(async (req, res) => {
  const user = await User.findOne({ studentId: req.params.id });
  const login = user && (await resetToDefaultPassword(user._id));
  if (!login) return res.status(404).json({ success: false, message: "Login for this student not found." });
  return res.json({ success: true, login });
});

/** Department / semester groups with their sections and head-counts (used by the exam seating form). */
const listClasses = wrap(async (req, res) => {
  const rows = await Student.aggregate([
    { $group: { _id: { department: "$department", semester: "$semester" }, count: { $sum: 1 }, sections: { $addToSet: "$section" } } },
    { $sort: { "_id.department": 1, "_id.semester": 1 } }
  ]);
  res.json({
    success: true,
    classes: rows.map((r) => ({ department: r._id.department, semester: r._id.semester, count: r.count, sections: r.sections.sort() }))
  });
});

const myProfile = wrap(async (req, res) => {
  const student = req.user.studentId && (await Student.findById(req.user.studentId));
  if (!student) return res.status(404).json({ success: false, message: "Student profile not linked." });
  return res.json({ success: true, student });
});

module.exports = { listClasses, listStudents, getStudent, createStudent, updateStudent, deleteStudent, resetStudentPassword, myProfile };
