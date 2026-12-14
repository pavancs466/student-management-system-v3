const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { ROLES } = require("../utils/constants");

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // USN for students, teacher ID for teachers; empty for admins (who sign in with email)
    username: { type: String, unique: true, sparse: true, uppercase: true, trim: true },
    password: { type: String, required: true, minlength: [6, "Password must be at least 6 characters."], select: false },
    role: { type: String, enum: Object.values(ROLES), required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "Student", default: null },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", default: null },
    // true for accounts created with a temporary password; cleared when the user sets their own
    mustChangePassword: { type: Boolean, default: false }
  },
  { timestamps: true }
);

userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();
  this.password = await bcrypt.hash(this.password, 12);
  return next();
});

userSchema.methods.comparePassword = function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

module.exports = mongoose.model("User", userSchema);
