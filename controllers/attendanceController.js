const mongoose = require("mongoose");
const Attendance = require("../models/Attendance");
const ClassSession = require("../models/ClassSession");
const Timetable = require("../models/Timetable");
const Student = require("../models/Student");
const RoomConfig = require("../models/RoomConfig");
const wrap = require("../utils/asyncHandler");
const httpError = require("../utils/httpError");
const { ROLES, DAYS, OBJECT_ID_RE } = require("../utils/constants");
const { dayStart, paginate, str } = require("../utils/helpers");
const { minutesBetween, weekdayIndex } = require("../utils/schedule");
const { buildSummary } = require("../utils/attendanceMath");
const { canAccessStudent, studentFilterFor } = require("../utils/scope");

const isId = (v) => typeof v === "string" && OBJECT_ID_RE.test(v);

async function latestAcademicYear() {
  const years = (await Timetable.distinct("academicYear")).sort().reverse();
  return years[0] || null;
}

/** Loads a timetable slot and checks that this user may take attendance for it on the given date. */
async function resolveSlot(req, timetableId, dateInput) {
  if (!isId(timetableId)) throw httpError(400, "Choose a class from the timetable.");
  const date = dayStart(dateInput);
  if (!date) throw httpError(400, "Date is invalid.");

  const slot = await Timetable.findById(timetableId).populate("teacher", "name teacherCode");
  if (!slot) throw httpError(404, "Timetable slot not found.");

  if (req.user.role === ROLES.TEACHER && String(slot.teacher?._id) !== String(req.user.teacherId)) {
    throw httpError(403, "You can only take attendance for your own classes.");
  }
  if (DAYS[weekdayIndex(date)] !== slot.day) {
    throw httpError(400, `${slot.subject} is scheduled on ${slot.day}, not on the selected date.`);
  }
  if (date > dayStart()) throw httpError(400, "Attendance cannot be taken for a future date.");

  const cfg = await RoomConfig.findOne().select("semesterStart semesterEnd").lean();
  if (cfg?.semesterStart && date < cfg.semesterStart) throw httpError(400, "That date is before the semester started.");
  if (cfg?.semesterEnd && date > cfg.semesterEnd) throw httpError(400, "That date is after the semester ended.");
  return { slot, date };
}

const classOf = (slot) => ({ department: slot.department, semester: slot.semester, section: slot.section });

/* ---------- staff: which classes are there on a day? ---------- */
const listSlots = wrap(async (req, res) => {
  const date = dayStart(str(req.query.date) || undefined);
  if (!date) return res.status(400).json({ success: false, message: "Date is invalid." });
  const day = DAYS[weekdayIndex(date)];
  if (!day) return res.json({ success: true, date, day: null, slots: [], message: "No classes on weekends." });

  const academicYear = await latestAcademicYear();
  const filter = { academicYear, day };
  if (req.user.role === ROLES.TEACHER) filter.teacher = req.user.teacherId;
  const section = str(req.query.section);
  if (section) filter.section = section.toUpperCase();

  const slots = await Timetable.find(filter).populate("teacher", "name teacherCode").sort({ startTime: 1, section: 1 });
  const sessions = await ClassSession.find({ date, timetable: { $in: slots.map((s) => s._id) } });
  const byTimetable = new Map(sessions.map((s) => [String(s.timetable), s]));

  res.json({
    success: true,
    date,
    day,
    slots: slots.map((s) => {
      const session = byTimetable.get(String(s._id));
      return {
        ...s.toObject(),
        durationMinutes: minutesBetween(s.startTime, s.endTime),
        session: session && {
          takenAt: session.takenAt,
          updatedAt: session.updatedAt,
          presentCount: session.presentCount,
          absentCount: session.absentCount
        }
      };
    })
  });
});

/* ---------- staff: the class list for one slot + date (with any existing marks) ---------- */
const getRoster = wrap(async (req, res) => {
  const { slot, date } = await resolveSlot(req, str(req.query.timetable), str(req.query.date));
  const students = await Student.find(classOf(slot)).sort({ usn: 1 }).select("name usn").lean();
  const session = await ClassSession.findOne({ timetable: slot._id, date });
  const marked = session ? await Attendance.find({ session: session._id }).select("student status").lean() : [];
  const statusOf = new Map(marked.map((a) => [String(a.student), a.status]));

  res.json({
    success: true,
    slot: { ...slot.toObject(), durationMinutes: minutesBetween(slot.startTime, slot.endTime) },
    date,
    session,
    students: students.map((s) => ({ ...s, status: statusOf.get(String(s._id)) || null }))
  });
});

/* ---------- staff: save attendance for one class session ---------- */
const takeAttendance = wrap(async (req, res) => {
  const { slot, date } = await resolveSlot(req, req.body.timetable, req.body.date);
  const roster = await Student.find(classOf(slot)).select("_id").lean();
  if (!roster.length) throw httpError(400, "There are no students in this class.");

  const rosterIds = new Set(roster.map((s) => String(s._id)));
  const requested = new Map();
  for (const r of req.body.records) {
    if (!rosterIds.has(r.student)) throw httpError(400, "A student in the list does not belong to this class.");
    requested.set(r.student, r.status); // last entry wins
  }
  // anyone not listed is recorded as Absent so that every student always has a record for the class
  const statusOf = (id) => requested.get(id) || "Absent";
  const presentCount = roster.filter((s) => statusOf(String(s._id)) === "Present").length;
  const durationMinutes = minutesBetween(slot.startTime, slot.endTime);
  const now = new Date();

  const session = await ClassSession.findOneAndUpdate(
    { timetable: slot._id, date },
    {
      $set: {
        academicYear: slot.academicYear,
        semester: slot.semester,
        department: slot.department,
        section: slot.section,
        subject: slot.subject,
        teacher: slot.teacher._id,
        teacherName: slot.teacher.name,
        startTime: slot.startTime,
        endTime: slot.endTime,
        durationMinutes,
        takenBy: req.user._id,
        presentCount,
        absentCount: roster.length - presentCount
      },
      $setOnInsert: { takenAt: now }
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  await Attendance.bulkWrite(
    roster.map((s) => ({
      updateOne: {
        filter: { student: s._id, session: session._id },
        update: {
          $set: {
            subject: slot.subject,
            date,
            startTime: slot.startTime,
            endTime: slot.endTime,
            durationMinutes,
            teacherName: slot.teacher.name,
            takenAt: session.takenAt,
            status: statusOf(String(s._id)),
            markedBy: req.user._id
          }
        },
        upsert: true
      }
    })),
    { ordered: false }
  );

  res.status(201).json({
    success: true,
    message: `Attendance saved: ${presentCount} present, ${roster.length - presentCount} absent.`,
    session
  });
});

/* ---------- staff: sessions already taken ---------- */
const listSessions = wrap(async (req, res) => {
  const filter = {};
  if (req.user.role === ROLES.TEACHER) filter.teacher = req.user.teacherId;
  const dateText = str(req.query.date);
  if (dateText) {
    const date = dayStart(dateText);
    if (!date) return res.status(400).json({ success: false, message: "Date is invalid." });
    filter.date = date;
  }
  for (const key of ["subject", "section"]) {
    const value = str(req.query[key]);
    if (value) filter[key] = key === "section" ? value.toUpperCase() : value;
  }

  const { page, limit, skip } = paginate(req.query, { defaultLimit: 15, maxLimit: 100 });
  const [sessions, total] = await Promise.all([
    ClassSession.find(filter).sort({ date: -1, startTime: -1 }).skip(skip).limit(limit),
    ClassSession.countDocuments(filter)
  ]);
  res.json({ success: true, total, page, pages: Math.max(Math.ceil(total / limit), 1), sessions });
});

/* ---------- a student's subject-wise report (own, or any visible student for staff) ---------- */
async function subjectRows(studentId, extraMatch = {}) {
  const present = { $cond: [{ $eq: ["$status", "Present"] }, 1, 0] };
  const rows = await Attendance.aggregate([
    { $match: { student: new mongoose.Types.ObjectId(String(studentId)), ...extraMatch } },
    {
      $group: {
        _id: "$subject",
        total: { $sum: 1 },
        present: { $sum: present },
        minutesTotal: { $sum: "$durationMinutes" },
        minutesPresent: { $sum: { $cond: [{ $eq: ["$status", "Present"] }, "$durationMinutes", 0] } }
      }
    }
  ]);
  return rows.map((r) => ({ subject: r._id, total: r.total, present: r.present, minutesTotal: r.minutesTotal, minutesPresent: r.minutesPresent }));
}

const studentReport = wrap(async (req, res) => {
  let studentId;
  if (req.user.role === ROLES.STUDENT) {
    studentId = req.user.studentId;
    if (!studentId) return res.status(404).json({ success: false, message: "Student profile not linked." });
  } else {
    studentId = req.params.studentId;
    if (!(await canAccessStudent(req.user, studentId))) {
      return res.status(404).json({ success: false, message: "Student not found." });
    }
  }

  const filter = { student: studentId };
  const subject = str(req.query.subject);
  if (subject) filter.subject = subject;
  const dateText = str(req.query.date);
  if (dateText) {
    const date = dayStart(dateText);
    if (!date) return res.status(400).json({ success: false, message: "Date is invalid." });
    filter.date = date;
  }

  const { page, limit, skip } = paginate(req.query, { defaultLimit: 15, maxLimit: 100 });
  const [rows, records, total, student] = await Promise.all([
    subjectRows(studentId),
    Attendance.find(filter).sort({ date: -1, startTime: -1 }).skip(skip).limit(limit).lean(),
    Attendance.countDocuments(filter),
    Student.findById(studentId).select("name usn department semester section")
  ]);

  res.json({
    success: true,
    student,
    summary: buildSummary(rows),
    records,
    total,
    page,
    pages: Math.max(Math.ceil(total / limit), 1)
  });
});

/* ---------- staff: class-wise report (every student's percentage) ---------- */
const classReport = wrap(async (req, res) => {
  const scope = await studentFilterFor(req.user);
  if (!scope) return res.json({ success: true, subjects: [], students: [] });

  const filter = { ...scope };
  const semester = parseInt(req.query.semester, 10);
  if (semester >= 1 && semester <= 8) filter.semester = semester;
  const section = str(req.query.section);
  if (section) filter.section = section.toUpperCase();
  const department = str(req.query.department);
  if (department && !scope.department) filter.department = department;

  const students = await Student.find(filter).sort({ usn: 1 }).select("name usn section").lean();
  const ids = students.map((s) => s._id);
  const subject = str(req.query.subject);
  const match = { student: { $in: ids } };
  if (subject) match.subject = subject;

  const [totals, subjects] = await Promise.all([
    Attendance.aggregate([
      { $match: match },
      {
        $group: {
          _id: "$student",
          total: { $sum: 1 },
          present: { $sum: { $cond: [{ $eq: ["$status", "Present"] }, 1, 0] } },
          minutesTotal: { $sum: "$durationMinutes" },
          minutesPresent: { $sum: { $cond: [{ $eq: ["$status", "Present"] }, "$durationMinutes", 0] } }
        }
      }
    ]),
    Attendance.distinct("subject", { student: { $in: ids } })
  ]);
  const byStudent = new Map(totals.map((t) => [String(t._id), t]));

  res.json({
    success: true,
    subjects: subjects.sort(),
    students: students.map((s) => {
      const t = byStudent.get(String(s._id)) || { total: 0, present: 0, minutesTotal: 0, minutesPresent: 0 };
      return {
        ...s,
        total: t.total,
        present: t.present,
        minutesTotal: t.minutesTotal,
        minutesPresent: t.minutesPresent,
        percentage: t.total ? Math.round((t.present / t.total) * 1000) / 10 : null
      };
    })
  });
});

module.exports = { listSlots, getRoster, takeAttendance, listSessions, studentReport, classReport, subjectRows };
