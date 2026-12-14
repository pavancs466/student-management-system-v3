/**
 * The fixed weekly period grid (Monday-Friday). The same grid repeats every week of the semester.
 * A "block" is a stretch of periods without a break; a 2-hour lab must sit inside one block.
 */
const PERIODS = Object.freeze([
  { number: 1, startTime: "09:00", endTime: "10:00", block: 0 },
  { number: 2, startTime: "10:00", endTime: "11:00", block: 0 },
  { number: 3, startTime: "11:15", endTime: "12:15", block: 1 },
  { number: 4, startTime: "12:15", endTime: "13:15", block: 1 },
  { number: 5, startTime: "14:00", endTime: "15:00", block: 2 },
  { number: 6, startTime: "15:00", endTime: "16:00", block: 2 }
]);

const BREAKS = Object.freeze([
  { label: "Short break", startTime: "11:00", endTime: "11:15" },
  { label: "Lunch break", startTime: "13:15", endTime: "14:00" }
]);

const toMinutes = (time) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};
const minutesBetween = (start, end) => toMinutes(end) - toMinutes(start);

/** Every slot a timetable entry may use: 6 single periods and 3 two-period lab blocks. */
function slotOptions() {
  const options = [];
  PERIODS.forEach((p, i) => {
    options.push({
      startTime: p.startTime,
      endTime: p.endTime,
      periods: 1,
      label: `Period ${p.number} (${p.startTime}–${p.endTime})`
    });
    const next = PERIODS[i + 1];
    if (next && next.block === p.block) {
      options.push({
        startTime: p.startTime,
        endTime: next.endTime,
        periods: 2,
        label: `Lab block: periods ${p.number}–${next.number} (${p.startTime}–${next.endTime})`
      });
    }
  });
  return options;
}

const isValidSlot = (start, end) => slotOptions().some((s) => s.startTime === start && s.endTime === end);

/** Index into DAYS (Monday = 0) for a date, or -1 on weekends. */
function weekdayIndex(date) {
  const index = (date.getUTCDay() + 6) % 7;
  return index <= 4 ? index : -1;
}

module.exports = { PERIODS, BREAKS, toMinutes, minutesBetween, slotOptions, isValidSlot, weekdayIndex };
