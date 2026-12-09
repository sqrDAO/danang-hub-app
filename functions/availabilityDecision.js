// Pure availability decision behind computeBookingAvailability (issue #422),
// kept out of bookingAvailability.js so it can be unit-tested without
// firebase-admin. The local dev store (src/services/localDevStore.js) mirrors
// the desk rule; test/bookingAvailability.property.test.js checks both.

// The Partner Desk sync (partnerDesks.js) counts its seats with seatsTaken
// too, so this module must not require partnerDesks.js.

const {bookingInterval} = require("./bookingTimes");
const {holdsSeat} = require("./renewals");

// Amenity types that support multiple concurrent bookings up to capacity
const AMENITY_TYPES_WITH_CAPACITY_CONCURRENCY = ["desk"];

/**
 * Seats on a desk: a positive number capacity, else 1. The conflict check
 * and the Partner Desk sync both read it here, so they agree.
 * @param {Object} amenity Amenity data
 * @return {number}
 */
function deskCapacity(amenity) {
  const raw = amenity && typeof amenity.capacity === "number" ?
    amenity.capacity : 1;
  return raw > 0 ? raw : 1;
}

/**
 * Whether an existing booking overlaps the requested window. For non-empty
 * intervals this is half-open overlap: a booking ending exactly when the
 * request starts (or starting when it ends) does not overlap.
 * @param {number} newStart Request start, epoch ms
 * @param {number} newEnd Request end, epoch ms
 * @param {number} start Booking start, epoch ms
 * @param {number} end Booking end, epoch ms
 * @return {boolean}
 */
function overlaps(newStart, newEnd, start, end) {
  return (newStart >= start && newStart < end) ||
    (newEnd > start && newEnd <= end) ||
    (newStart <= start && newEnd >= end);
}

/**
 * The most intervals in use at any one instant of [windowStart, windowEnd),
 * by a sweep over the interval endpoints. Intervals are half-open, so one
 * ending exactly when another starts never counts twice.
 * @param {Array<{start: number, end: number}>} intervals Epoch ms
 * @param {number} windowStart Epoch ms
 * @param {number} windowEnd Epoch ms
 * @return {number}
 */
function peakOccupancy(intervals, windowStart, windowEnd) {
  const events = [];
  intervals.forEach(({start, end}) => {
    const from = Math.max(start, windowStart);
    const to = Math.min(end, windowEnd);
    if (from < to) events.push([from, 1], [to, -1]);
  });
  // At equal times, ends (-1) sort before starts (+1).
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let current = 0;
  let peak = 0;
  events.forEach(([, delta]) => {
    current += delta;
    peak = Math.max(peak, current);
  });
  return peak;
}

/**
 * Seats the overlapping bookings take at their busiest moment in the window.
 * A conflict with no length inside the window (only possible with an empty
 * request or an empty booking, which rules and slot checks refuse) counts as
 * one seat throughout, so such cases decide exactly as a plain count did.
 * @param {Array<{start: number, end: number}>} conflicts Epoch ms
 * @param {number} newStart Epoch ms
 * @param {number} newEnd Epoch ms
 * @return {number}
 */
function seatsTaken(conflicts, newStart, newEnd) {
  const hasLength = ({start, end}) =>
    Math.max(start, newStart) < Math.min(end, newEnd);
  const empty = conflicts.filter((c) => !hasLength(c)).length;
  return peakOccupancy(conflicts.filter(hasLength), newStart, newEnd) + empty;
}

/**
 * Decides whether a slot is free, from the amenity's active bookings. No
 * database access: callers load the bookings and pass them in.
 * @param {object} params
 * @param {Array<{id: string, data: object}>} params.bookings Active bookings
 *   of the amenity (status pending, approved or checked-in)
 * @param {object|null} params.amenity Amenity doc data, or null if missing
 * @param {string|Date} params.startTime Requested start
 * @param {string|Date} params.endTime Requested end
 * @param {string} [params.excludeBookingId] Booking id to ignore (e.g. self)
 * @return {{hasConflicts: boolean, conflicts: Array, unreadable: Array}}
 *   conflicts: overlapping bookings; unreadable: ids skipped for bad times
 */
function decideAvailability({
  bookings, amenity, startTime, endTime, excludeBookingId,
}) {
  const newStart = new Date(startTime).getTime();
  const newEnd = new Date(endTime).getTime();
  const conflicts = [];
  const unreadable = [];

  bookings.forEach(({id, data}) => {
    if (excludeBookingId && id === excludeBookingId) return;
    // A renewal waiting for an admin does not hold the desk.
    if (!holdsSeat(data)) return;
    const interval = bookingInterval(data);
    if (!interval) {
      unreadable.push(id);
      return;
    }
    const {start, end} = interval;
    if (overlaps(newStart, newEnd, start.getTime(), end.getTime())) {
      conflicts.push({id, startTime: start, endTime: end});
    }
  });

  const capacity = deskCapacity(amenity);
  const shared = Boolean(amenity && amenity.type) &&
    AMENITY_TYPES_WITH_CAPACITY_CONCURRENCY.includes(amenity.type) &&
    capacity > 1;
  const hasConflicts = shared ?
    // Allow concurrent bookings up to capacity; block only when, at some
    // moment of the request, every seat is already taken.
    seatsTaken(conflicts.map((c) => ({
      start: c.startTime.getTime(), end: c.endTime.getTime(),
    })), newStart, newEnd) >= capacity :
    // For single-occupancy amenities, any overlap is a conflict
    conflicts.length > 0;

  return {hasConflicts, conflicts, unreadable};
}

module.exports = {
  AMENITY_TYPES_WITH_CAPACITY_CONCURRENCY,
  decideAvailability,
  deskCapacity,
  peakOccupancy,
  seatsTaken,
};
