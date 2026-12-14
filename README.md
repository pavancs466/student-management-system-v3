# CampusConnect – Student Management System

Role-based college portal (Admin / Teacher / Student) built with Node.js, Express, MongoDB, Mongoose, Passport Local sessions and a Bootstrap front end.

## Features
- **Admin:** students (sections A/B), teachers (unique IDs), room / section / semester-date settings, weekly timetable (add / edit / delete with teacher, room and class clash checks), attendance for any class, marks, automatic and manual exam seating.
- **Weekly timetable:** Monday–Friday, 6 one-hour periods (09:00–16:00, short break and lunch), labs as 2-hour blocks. One week is defined once and repeats until the semester ends. Shown as a grid to students, teachers and admin.
- **Attendance is taken per class (subject):** the teacher picks a date, then one of their timetable classes. The subject, class time and duration come from the timetable, and the time the attendance was taken is recorded. Re-opening a class lets the teacher correct it.
- **Students** see subject-wise attendance: classes held / attended, hours attended out of hours held, percentage bars, how many classes they must attend (or can still miss) around the 75% mark, and a class-by-class log with date, time, duration and when it was taken.
- **Teachers** see only their own classes and students of their own department, a list of classes already taken, and a class report showing every student's percentage (below 75% in red) with per-student subject details.
- Teacher IDs (T001, T002 …) are generated automatically from the configured range and are unique.
- **Sign-in:** students use their **USN** and teachers their **teacher ID** (email also works). Default passwords are `student` and `teacher`; nobody is forced to change them, and anyone can change theirs in My Profile. Admins can reset a student or teacher back to the default.
- **Exam seating:** one click seats every student of a class in the configured rooms, alternating sections (A, B, A, B…) so classmates are not side by side. Students see their rooms and seats as hall-ticket cards.

## Setup
```bash
npm install
cp .env.example .env      # then edit SESSION_SECRET
npm run seed              # demo data (wipes the database! run it again after upgrading)
npm start                 # http://localhost:3000
npm test                  # unit tests (node:test, no database needed)
```
### Demo data (created by `npm run seed`)
CSE, Semester 4, **sections A and B** – 120 students (60 per section, USN `4VV24CS001`–`4VV24CS120`), 10 teachers (`T001`–`T010`), the full weekly timetable and six weeks of attendance history. Today's classes are left empty so you can take attendance yourself.

| Role | Sign in with | Password |
|---|---|---|
| Admin | `admin@sms.local` | `Admin@12345` |
| Teachers | teacher ID `T001` … `T010` (T001 = Dr. Meena Rao) | `teacher` |
| Students | USN `4VV24CS001` … `4VV24CS120` (001 = Aarav Sharma, section A; 061 and above are section B) | `student` |

Also seeded: **Test 1 marks** for all 120 students in all six subjects, and **Test 2 exam seats** for all 120 students (one subject per weekday from the next Monday, 10:00–11:30, rooms 201–204, alternating sections).



## Production checklist
- `NODE_ENV=production` and a random `SESSION_SECRET` (32+ chars) – the app refuses to start otherwise.
- Serve over HTTPS; set `TRUST_PROXY=1` if behind a reverse proxy.
- `npm run seed` is blocked in production unless `ALLOW_SEED=true`.
- Run `npm install` once to generate `package-lock.json` and commit it.

## Security measures
bcrypt (cost 12) · httpOnly SameSite sessions stored in MongoDB · helmet + CSP · login rate limit (failed attempts only) · Origin check on state-changing requests (CSRF) · NoSQL-operator stripping · regex escaping · field whitelists on every write · express-validator on all inputs · role and department scoping in the API · timing-safe login.

## Exam seating rules
Students are seated in the configured room range, with sections alternating (or plain USN order if chosen). Floor = hundreds digit of the room number (room 204 → floor 2). Seats already used by another exam in an overlapping time slot are skipped. Teachers of the same department are assigned one per room, rotating between exams. Re-allocating an exam replaces its previous seating and restores it if saving fails.

## Project layout
`config/` env + DB + passport · `models/` · `validators/` · `middleware/` · `controllers/` · `routes/` · `utils/` (helpers, seating, scope) · `public/js/` (ES modules: `api.js`, `ui.js`, `main.js`, `pages/*`) · `tests/`.

## Notes
- **Upgrading from the previous version:** attendance is now stored per class session, so run `npm run seed` (it also rebuilds the database indexes). Old attendance records cannot be converted.
- Attendance can be taken for today or earlier dates only, on the weekday the class is scheduled, and inside the semester dates set in Room Settings. Changing the timetable later does not alter attendance already taken.
- If you upgrade an existing database, unique indexes on `Student.email` / `Teacher.email` need duplicate emails removed first, and the old exam index is unchanged.
- Existing timetable entries without a section are treated as section "A".
npm.cmd install
npm.cmd run seed
npm.cmd start