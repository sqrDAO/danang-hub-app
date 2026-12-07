const {bookingInterval} = require("./bookingTimes");
const {db} = require("./firebaseAdmin");
const {deskCapacity} = require("./partnerDesks");
const {holdsSeat} = require("./renewals");

// Amenity types that support multiple concurrent bookings up to capacity
const AMENITY_TYPES_WITH_CAPACITY_CONCURRENCY = ["desk"];

/**
 * Counts overlapping active bookings for an amenity/time-slot and derives
 * whether the slot is at capacity. Shared by checkBookingConflicts and
 * the desk auto-approval trigger.
 * @param {object} params
 * @param {string} params.amenityId
 * @param {object|null} params.amenity Amenity doc data, or null if missing
 * @param {string} params.startTime ISO string
 * @param {string} params.endTime ISO string
 * @param {string} [params.excludeBookingId] Booking id to ignore (e.g. self)
 * @param {Function} [params.readQuery] Transactional reader for MCP writes
 * @return {Promise<{hasConflicts: boolean, conflicts: Array}>}
 */
async function computeBookingAvailability({
  amenityId, amenity, startTime, endTime, excludeBookingId,
  readQuery = (query) => query.get(),
}) {
  const amenityType = amenity && amenity.type ? amenity.type : null;

  const amenityCapacity = deskCapacity(amenity);

  const bookingsQuery = db.collection("bookings")
      .where("amenityId", "==", amenityId)
      .where("status", "in", ["pending", "approved", "checked-in"]);

  const snapshot = await readQuery(bookingsQuery);
  const conflicts = [];
  const newStart = new Date(startTime);
  const newEnd = new Date(endTime);

  snapshot.forEach((doc) => {
    if (excludeBookingId && doc.id === excludeBookingId) {
      return;
    }

    const booking = doc.data();
    // A renewal waiting for an admin does not hold the desk.
    if (!holdsSeat(booking)) return;
    const interval = bookingInterval(booking);
    if (!interval) {
      console.warn(`Skipping booking ${doc.id}: unreadable times`);
      return;
    }
    const bookingStart = interval.start;
    const bookingEnd = interval.end;

    // Check for overlap
    if (
      (newStart >= bookingStart && newStart < bookingEnd) ||
      (newEnd > bookingStart && newEnd <= bookingEnd) ||
      (newStart <= bookingStart && newEnd >= bookingEnd)
    ) {
      conflicts.push({
        id: doc.id,
        startTime: bookingStart,
        endTime: bookingEnd,
      });
    }
  });

  const overlapCount = conflicts.length;
  let hasConflicts;

  if (
    amenityType &&
    AMENITY_TYPES_WITH_CAPACITY_CONCURRENCY.includes(amenityType) &&
    amenityCapacity > 1
  ) {
    // Allow concurrent bookings up to capacity; block only when full
    hasConflicts = overlapCount >= amenityCapacity;
  } else {
    // For single-occupancy amenities, any overlap is a conflict
    hasConflicts = overlapCount > 0;
  }

  return {hasConflicts, conflicts};
}

module.exports = {computeBookingAvailability};
