const mongoose = require("mongoose");
const { ATTENDANCE_STATUS } = require("../utils/constants");

/** One student's status in one class session. Class details are copied in for fast subject-wise reports. */
const attendanceSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    session: { type: mongoose.Schema.Types.ObjectId, ref: "ClassSession", required: true },
    subject: { type: String, required: true },
    date: { type: Date, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    durationMinutes: { type: Number, required: true },
    teacherName: { type: String, default: "" },
    takenAt: { type: Date, required: true },
    status: { type: String, enum: ATTENDANCE_STATUS, required: true },
    markedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" }
  },
  { timestamps: true }
);

attendanceSchema.index({ student: 1, session: 1 }, { unique: true });
attendanceSchema.index({ student: 1, subject: 1 });
attendanceSchema.index({ student: 1, date: -1, startTime: -1 });
attendanceSchema.index({ session: 1 });

module.exports = mongoose.model("Attendance", attendanceSchema);
