// @ts-check
/**
 * @param {*} value Firestore Timestamp, Date, or date-like value
 * @return {Date|null} A valid Date, or null when the value is not a time
 */
function toDateOrNull(value) {
  if (value === null || value === undefined) return null;
  const date = typeof value.toDate === "function" ?
    value.toDate() : new Date(value);
  return date instanceof Date && !isNaN(date.getTime()) ? date : null;
}

/**
 * The time range a booking document occupies. Availability checks read
 * every active booking of an amenity, so one document with a missing or
 * unreadable time must be skipped rather than fail the whole check.
 * @param {Object} booking Booking data
 * @return {{start: Date, end: Date}|null} null when either time is unusable
 */
function bookingInterval(booking) {
  const start = toDateOrNull(booking && booking.startTime);
  const end = toDateOrNull(booking && booking.endTime);
  return start && end ? {start, end} : null;
}

/**
 * bookingInterval, for a booking about to be judged on its own times: an
 * interval that does not end after it starts is unusable too.
 * @param {Object} booking Booking data
 * @return {{start: Date, end: Date}|null}
 */
function usableInterval(booking) {
  const interval = bookingInterval(booking);
  return interval && interval.end > interval.start ? interval : null;
}

module.exports = {bookingInterval, toDateOrNull, usableInterval};
