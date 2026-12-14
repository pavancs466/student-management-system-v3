const router = require("express").Router();
const c = require("../controllers/attendanceController");
const validate = require("../middleware/validate");
const { sessionAuth, allowRoles, staffOnly } = require("../middleware/auth");
const { ROLES } = require("../utils/constants");
const { idParam, sessionAttendanceRules } = require("../validators");

router.use(sessionAuth);

// staff
router.get("/slots", staffOnly, c.listSlots);
router.get("/roster", staffOnly, c.getRoster);
router.post("/session", staffOnly, sessionAttendanceRules, validate, c.takeAttendance);
router.get("/sessions", staffOnly, c.listSessions);
router.get("/report", staffOnly, c.classReport);
router.get("/student/:studentId", staffOnly, idParam("studentId"), validate, c.studentReport);

// student
router.get("/my", allowRoles(ROLES.STUDENT), c.studentReport);

module.exports = router;
