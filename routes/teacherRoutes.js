const router = require("express").Router();
const c = require("../controllers/teacherController");
const validate = require("../middleware/validate");
const { sessionAuth, allowRoles, adminOnly } = require("../middleware/auth");
const { ROLES } = require("../utils/constants");
const { idParam, teacherCreateRules, teacherUpdateRules } = require("../validators");

router.use(sessionAuth);
router.get("/me", allowRoles(ROLES.TEACHER), c.myProfile);

router.use(adminOnly);

router.get("/", c.listTeachers);
router.post("/", teacherCreateRules, validate, c.createTeacher);
router.put("/:id", idParam(), teacherUpdateRules, validate, c.updateTeacher);
router.post("/:id/reset-password", idParam(), validate, c.resetTeacherPassword);
router.delete("/:id", idParam(), validate, c.deleteTeacher);

module.exports = router;
