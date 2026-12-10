// @ts-check
const {db} = require("./firebaseAdmin");
const {decideAvailability} = require("./availabilityDecision");

/**
 * Loads an amenity's active bookings and decides whether a time slot is
 * free (availabilityDecision.js holds the rule). Shared by
 * checkBookingConflicts, the desk auto-approval trigger and MCP booking.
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
  const bookingsQuery = db.collection("bookings")
      .where("amenityId", "==", amenityId)
      .where("status", "in", ["pending", "approved", "checked-in"]);

  const snapshot = await readQuery(bookingsQuery);
  const bookings = [];
  snapshot.forEach((doc) => bookings.push({id: doc.id, data: doc.data()}));

  const {hasConflicts, conflicts, unreadable} = decideAvailability({
    bookings, amenity, startTime, endTime, excludeBookingId,
  });
  unreadable.forEach((id) => {
    console.warn(`Skipping booking ${id}: unreadable times`);
  });
  return {hasConflicts, conflicts};
}

module.exports = {computeBookingAvailability};
