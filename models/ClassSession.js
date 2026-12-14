const mongoose = require("mongoose");

/**
 * One class that actually took place on a date (a timetable slot + a date).
 * Subject/time fields are copied from the timetable so history stays correct even if the timetable changes later.
 */
const classSessionSchema = new mongoose.Schema(
  {
    timetable: { type: mongoose.Schema.Types.ObjectId, ref: "Timetable", required: true },
    date: { type: Date, required: true }, // midnight UTC of the class day
    academicYear: { type: String, required: true },
    semester: { type: Number, required: true },
    department: { type: String, required: true },
    section: { type: String, required: true },
    subject: { type: String, required: true },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", required: true },
    teacherName: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    durationMinutes: { type: Number, required: true },
    takenAt: { type: Date, required: true }, // when the attendance was first recorded
    takenBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    presentCount: { type: Number, default: 0 },
    absentCount: { type: Number, default: 0 }
  },
  { timestamps: true } // updatedAt shows when it was last edited
);

classSessionSchema.index({ timetable: 1, date: 1 }, { unique: true });
classSessionSchema.index({ teacher: 1, date: -1 });
classSessionSchema.index({ date: -1 });

module.exports = mongoose.model("ClassSession", classSessionSchema);
