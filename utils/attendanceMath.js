const { ATTENDANCE_THRESHOLD } = require("./constants");

const round1 = (n) => Math.round(n * 10) / 10;
const percent = (present, total) => (total ? round1((present / total) * 100) : null);

/**
 * Turns per-subject totals into the report shown to students.
 * rows: [{ subject, total, present, minutesTotal, minutesPresent }]
 */
function buildSummary(rows, threshold = ATTENDANCE_THRESHOLD) {
  const subjects = rows
    .map((r) => {
      const pct = percent(r.present, r.total);
      // classes that must be attended in a row to reach the threshold / classes that can still be missed
      const need = Math.max(0, Math.ceil(((threshold / 100) * r.total - r.present) / (1 - threshold / 100)));
      const canMiss = Math.max(0, Math.floor(r.present / (threshold / 100) - r.total));
      return {
        subject: r.subject,
        total: r.total,
        present: r.present,
        absent: r.total - r.present,
        percentage: pct,
        minutesTotal: r.minutesTotal,
        minutesPresent: r.minutesPresent,
        belowThreshold: pct !== null && pct < threshold,
        classesNeeded: pct !== null && pct < threshold ? need : 0,
        classesCanMiss: pct !== null && pct >= threshold ? canMiss : 0
      };
    })
    .sort((a, b) => a.subject.localeCompare(b.subject));

  const sum = (key) => subjects.reduce((acc, s) => acc + s[key], 0);
  const total = sum("total");
  const present = sum("present");
  return {
    threshold,
    overall: {
      total,
      present,
      percentage: percent(present, total),
      minutesTotal: sum("minutesTotal"),
      minutesPresent: sum("minutesPresent")
    },
    subjects
  };
}

module.exports = { buildSummary, percent };
