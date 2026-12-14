const ExamAllotment = require("../models/ExamAllotment");
const RoomConfig = require("../models/RoomConfig");
const Student = require("../models/Student");
const Teacher = require("../models/Teacher");
const wrap = require("../utils/asyncHandler");
const { ROLES } = require("../utils/constants");
const { pick, str, escapeRegex, dayStart, paginate } = require("../utils/helpers");
const { planSeating } = require("../utils/examSeating");
const { teacherDepartment } = require("../utils/scope");

const FIELDS = [
  "examName",
  "subject",
  "examDate",
  "startTime",
  "endTime",
  "semester",
  "department",
  "roomNumber",
  "floor",
  "building",
  "seatNumber",
  "invigilator",
  "instructions"
];

const populateStudent = ["student", "name usn section department semester"];
const exactly = (text) => new RegExp(`^${escapeRegex(text.trim())}$`, "i");

/** True when another student already holds that seat in an overlapping exam slot. */
function seatTaken(a, excludeId) {
  const filter = {
    examDate: a.examDate,
    building: a.building,
    roomNumber: a.roomNumber,
    seatNumber: a.seatNumber,
    startTime: { $lt: a.endTime },
    endTime: { $gt: a.startTime }
  };
  if (excludeId) filter._id = { $ne: excludeId };
  return ExamAllotment.exists(filter);
}

const listAllotments = wrap(async (req, res) => {
  const filter = {};
  const semester = parseInt(req.query.semester, 10);
  if (semester >= 1 && semester <= 8) filter.semester = semester;
  const department = str(req.query.department);
  if (department) filter.department = exactly(department);
  for (const key of ["examName", "subject"]) {
    const value = str(req.query[key]);
    if (value) filter[key] = new RegExp(escapeRegex(value), "i");
  }
  const q = str(req.query.q);
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    filter.student = { $in: await Student.find({ $or: [{ name: rx }, { usn: rx }] }).distinct("_id") };
  }

  if (req.user.role === ROLES.STUDENT) {
    if (!req.user.studentId) {
      return res.status(404).json({ success: false, message: "Student profile is not linked to this account." });
    }
    filter.student = req.user.studentId; // students only ever see their own seat
  } else if (req.user.role === ROLES.TEACHER) {
    const ownDepartment = await teacherDepartment(req.user);
    if (!ownDepartment) return res.json({ success: true, count: 0, total: 0, page: 1, pages: 1, allotments: [] });
    filter.department = exactly(ownDepartment);
  }

  const { page, limit, skip } = paginate(req.query, { defaultLimit: 50, maxLimit: 500 });
  const [allotments, total] = await Promise.all([
    ExamAllotment.find(filter)
      .populate(...populateStudent)
      .sort({ examDate: 1, startTime: 1, roomNumber: 1, seatNumber: 1 })
      .skip(skip)
      .limit(limit),
    ExamAllotment.countDocuments(filter)
  ]);
  res.json({ success: true, count: allotments.length, total, page, pages: Math.max(Math.ceil(total / limit), 1), allotments });
});

const createAllotment = wrap(async (req, res) => {
  const data = pick(req.body, FIELDS);
  data.examDate = dayStart(data.examDate);
  if (!(await Student.exists({ _id: req.body.student }))) {
    return res.status(404).json({ success: false, message: "Student not found." });
  }
  if (await seatTaken(data)) {
    return res.status(409).json({ success: false, message: "That seat is already taken in an overlapping exam." });
  }
  const allotment = await ExamAllotment.create({ ...data, student: req.body.student, createdBy: req.user._id });
  await allotment.populate(...populateStudent);
  res.status(201).json({ success: true, message: "Exam room allotment created.", allotment });
});

const updateAllotment = wrap(async (req, res) => {
  const allotment = await ExamAllotment.findById(req.params.id);
  if (!allotment) return res.status(404).json({ success: false, message: "Exam allotment not found." });

  const data = pick(req.body, FIELDS);
  if (data.examDate) data.examDate = dayStart(data.examDate);
  allotment.set(data);
  if (allotment.startTime >= allotment.endTime) {
    return res.status(400).json({ success: false, message: "End time must be after start time." });
  }
  if (await seatTaken(allotment.toObject(), allotment._id)) {
    return res.status(409).json({ success: false, message: "That seat is already taken in an overlapping exam." });
  }
  await allotment.save();
  await allotment.populate(...populateStudent);
  return res.json({ success: true, message: "Exam allotment updated.", allotment });
});

const deleteAllotment = wrap(async (req, res) => {
  const allotment = await ExamAllotment.findByIdAndDelete(req.params.id);
  if (!allotment) return res.status(404).json({ success: false, message: "Exam allotment not found." });
  return res.json({ success: true, message: "Exam allotment deleted." });
});

/**
 * Seats every student of a department + semester (all sections) in the configured rooms.
 * - Sections alternate (A, B, A, B ...) so classmates do not sit together; pattern "usn" gives plain USN order.
 * - The department is matched ignoring upper/lower case.
 * - Seats held by other exams in an overlapping time slot are skipped, so rooms are never double-booked.
 * - Floors come from the room number (room 204 -> floor 2).
 * - Teachers of the same department are assigned as invigilators, one per room.
 * - Allocating the same exam again replaces its earlier seating, and restores it if saving fails.
 */
const autoAllocate = wrap(async (req, res) => {
  const { examName, subject, startTime, endTime, semester, department, pattern } = req.body;
  const examDate = dayStart(req.body.examDate);
  if (!examDate) return res.status(400).json({ success: false, message: "Exam date is invalid." });

  const cfg = await RoomConfig.findOne();
  if (!cfg) return res.status(400).json({ success: false, message: "Admin must configure rooms first (Room Settings)." });

  const students = await Student.find({ semester, department: exactly(department) }).select("name usn section department").lean();
  if (!students.length) {
    return res.status(404).json({ success: false, message: `No students found for ${department} semester ${semester}. Check the class or add students first.` });
  }
  const dept = students[0].department;
  const studentIds = students.map((s) => s._id);

  // Allotments being replaced: the same exam (name + subject) for this class / these students
  const scope = { examName, subject, $or: [{ department: dept, semester }, { student: { $in: studentIds } }] };

  const busy = await ExamAllotment.find({
    examDate,
    building: cfg.building,
    startTime: { $lt: endTime },
    endTime: { $gt: startTime },
    $nor: [scope]
  })
    .select("roomNumber seatNumber")
    .lean();
  const occupied = new Map();
  for (const { roomNumber, seatNumber } of busy) {
    if (!occupied.has(roomNumber)) occupied.set(roomNumber, new Set());
    occupied.get(roomNumber).add(seatNumber);
  }

  const teachers = await Teacher.find({ department: exactly(dept) }).sort({ teacherCode: 1 }).lean();
  const plan = planSeating({ students, cfg, occupied, pattern, invigilators: teachers.map((t) => t.name) });
  if (plan.unplaced > 0) {
    return res.status(400).json({
      success: false,
      message: `${plan.unplaced} of ${students.length} students cannot be seated: the configured rooms are full for that time slot. Increase the room range or capacity in Room Settings.`
    });
  }

  const docs = plan.seats.map((a) => ({
    examName,
    subject,
    examDate,
    startTime,
    endTime,
    semester,
    department: dept,
    building: cfg.building,
    roomNumber: a.roomNumber,
    seatNumber: a.seatNumber,
    floor: a.floor,
    invigilator: a.invigilator,
    student: a.student._id,
    createdBy: req.user._id
  }));

  const previous = await ExamAllotment.find(scope).lean();
  await ExamAllotment.deleteMany(scope);
  try {
    await ExamAllotment.insertMany(docs);
  } catch (err) {
    // roll back: remove anything that was inserted and put the old allotments back
    await ExamAllotment.deleteMany({ examName, subject, student: { $in: studentIds } }).catch(() => {});
    if (previous.length) await ExamAllotment.insertMany(previous, { ordered: false }).catch(() => {});
    throw err;
  }

  const sections = [...new Set(students.map((s) => s.section))].sort().join(", ");
  res.status(201).json({
    success: true,
    message: `Seated ${docs.length} students (sections ${sections}) in ${plan.rooms.length} rooms: ${plan.rooms.join(", ")}.`,
    count: docs.length,
    rooms: plan.rooms
  });
});

module.exports = { listAllotments, createAllotment, updateAllotment, deleteAllotment, autoAllocate };
