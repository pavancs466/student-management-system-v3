/**
 * Works out how a sign-in value should be looked up:
 *   "aarav@sms.local" -> by email
 *   "4vv24cs001"      -> by username (a student's USN)
 *   "t001"            -> by username (a teacher's ID)
 */
function lookupFor(identifier) {
  const value = String(identifier || "").trim();
  if (!value) return null;
  return value.includes("@") ? { email: value.toLowerCase() } : { username: value.toUpperCase() };
}

module.exports = { lookupFor };
