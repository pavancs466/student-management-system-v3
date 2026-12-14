const { allocateSeats } = require("./allocation");

/**
 * Order students for seating.
 *  - "alternate": sections take turns (A, B, A, B ...) so classmates never sit next to each other.
 *  - "usn": plain USN order.
 */
function orderStudents(students, pattern = "alternate") {
  const sorted = [...students].sort((a, b) => String(a.usn).localeCompare(String(b.usn)));
  if (pattern !== "alternate") return sorted;

  const groups = new Map();
  for (const s of sorted) {
    const key = s.section || "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  const lists = [...groups.keys()].sort().map((k) => groups.get(k));
  const out = [];
  for (let i = 0; out.length < sorted.length; i++) {
    for (const list of lists) if (i < list.length) out.push(list[i]);
  }
  return out;
}

/**
 * Builds the seating for one exam.
 * @param students       [{ _id, usn, section }]
 * @param cfg            { roomStart, roomEnd, studentsPerRoom }
 * @param occupied       Map<room, Set<seat>> seats already used by other exams in the same slot
 * @param pattern        "alternate" | "usn"
 * @param invigilators   teacher names of the department (one per room; extra rooms stay unassigned)
 * @param rotation       shifts which teachers are picked, so different exams get different invigilators
 */
function planSeating({ students, cfg, occupied = new Map(), pattern = "alternate", invigilators = [], rotation = 0 }) {
  const { allocations, unplaced } = allocateSeats(orderStudents(students, pattern), cfg, occupied);
  const rooms = [...new Set(allocations.map((a) => a.roomNumber))];
  const invigilatorOf = new Map(
    rooms.map((room, i) => [room, i < invigilators.length ? invigilators[(i + rotation) % invigilators.length] : "To be assigned"])
  );
  return {
    unplaced,
    rooms,
    seats: allocations.map((a) => ({
      student: a.student,
      roomNumber: a.roomNumber,
      seatNumber: a.seatNumber,
      floor: a.floor,
      invigilator: invigilatorOf.get(a.roomNumber)
    }))
  };
}

module.exports = { orderStudents, planSeating };
