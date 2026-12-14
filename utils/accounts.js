const User = require("../models/User");
const Student = require("../models/Student");
const Teacher = require("../models/Teacher");
const { ROLES } = require("./constants");

// Default sign-in passwords. Students sign in with their USN, teachers with their teacher ID.
// Users can change the password any time in My Profile; they are not forced to.
const DEFAULT_PASSWORDS = Object.freeze({ [ROLES.STUDENT]: "student", [ROLES.TEACHER]: "teacher" });

const except = (id) => (id ? { _id: { $ne: id } } : {});

/** True when the email is used by any user, student or teacher (optionally ignoring the owner's own records). */
async function emailInUse(email, { userId, studentId, teacherId } = {}) {
  const [user, student, teacher] = await Promise.all([
    User.exists({ email, ...except(userId) }),
    Student.exists({ email, ...except(studentId) }),
    Teacher.exists({ email, ...except(teacherId) })
  ]);
  return Boolean(user || student || teacher);
}

/** Puts the user's password back to the default for their role. Returns what to show the admin. */
async function resetToDefaultPassword(userId) {
  const user = await User.findById(userId).select("+password");
  const password = user && DEFAULT_PASSWORDS[user.role];
  if (!password) return null;
  user.password = password;
  user.mustChangePassword = false;
  await user.save();
  return { username: user.username, email: user.email, password };
}

module.exports = { DEFAULT_PASSWORDS, emailInUse, resetToDefaultPassword };
