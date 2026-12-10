// @ts-check
// Pure checks on whether an amenity takes a slot at all: Hub closures, the
// amenity's available days and its opening hours. Kept out of index.js so
// they can be unit-tested without firebase-admin. Shared by the
// checkBookingConflicts callable and the desk auto-approval trigger: members
// write bookings straight to Firestore, so the trigger cannot assume the
// callable ran.

const {rangeOverlapsClosure} = require("./hubClosures");

const HUB_TIMEZONE = "Asia/Ho_Chi_Minh";
const BUSINESS_START_HOUR = 9;
const BUSINESS_END_HOUR = 18;

const AMENITY_TYPES_WITH_BUSINESS_HOURS = [
  "desk", "meeting-room", "podcast-room",
];

/**
 * @param {Date} date The date to extract time from
 * @param {string} timeZone IANA timezone (e.g. Asia/Ho_Chi_Minh)
 * @return {number} Minutes since midnight in that timezone
 */
function getMinutesSinceMidnight(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const hour = parseInt(parts.find((p) => p.type === "hour").value, 10);
  const minute = parseInt(parts.find((p) => p.type === "minute").value, 10);
  const second = parseInt(parts.find((p) => p.type === "second").value, 10);
  return hour * 60 + minute + second / 60;
}

/**
 * Returns the day-of-week index (0=Sun … 6=Sat) for a given date in the hub
 * timezone.
 * @param {Date|string} date
 * @return {number}
 */
function getDayNumber(date) {
  const weekdayShort = new Intl.DateTimeFormat("en-US", {
    timeZone: HUB_TIMEZONE, weekday: "short",
  }).format(new Date(date));
  const DAY_INDEX = {Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6};
  return DAY_INDEX[weekdayShort] ?? -1;
}

/**
 * Returns true if the booking start time falls on one of the amenity's
 * configured available days.  Reads top-level fields (availableDays) from the
 * amenity document.  Defaults to Mon–Fri when not set.
 * @param {string} startTime ISO start time
 * @param {Object} amenity Amenity Firestore document data
 * @return {boolean}
 */
function isOnAvailableDay(startTime, amenity) {
  const availableDays = Array.isArray(amenity && amenity.availableDays) ?
    amenity.availableDays : [1, 2, 3, 4, 5];
  return availableDays.includes(getDayNumber(startTime));
}

/**
 * @param {string} startTime ISO start time
 * @param {string} endTime ISO end time
 * @param {Object} amenity Amenity data with optional availability config
 * @return {boolean} True if within the amenity's configured hours and days
 */
function isWithinAmenityHours(startTime, endTime, amenity) {
  const startDate = new Date(startTime);
  const endDate = new Date(endTime);
  // Read top-level amenity fields (not nested under amenity.availability)
  const avail = amenity || {};
  const startHour = typeof avail.startHour === "number" ?
    avail.startHour : BUSINESS_START_HOUR;
  const endHour = typeof avail.endHour === "number" ?
    avail.endHour : BUSINESS_END_HOUR;

  // Day check is handled by isOnAvailableDay; skip it here.
  if (!isOnAvailableDay(startTime, amenity)) return false;

  const fmt = (d) => new Intl.DateTimeFormat("en-CA", {
    timeZone: HUB_TIMEZONE,
    year: "numeric", month: "2-digit", day: "2-digit",
  }).format(d);
  if (fmt(startDate) !== fmt(endDate)) return false;

  const startMins = getMinutesSinceMidnight(startDate, HUB_TIMEZONE);
  const endMins = getMinutesSinceMidnight(endDate, HUB_TIMEZONE);
  const openMins = startHour * 60;
  const closeMins = endHour * 60;
  if (endMins <= startMins) return false;
  return startMins >= openMins && endMins <= closeMins;
}

/**
 * Why an amenity does not take a slot, from its own settings: "days" when
 * the start is not on one of its available days, "hours" when the range is
 * outside its opening hours (only the types that keep hours). A missing
 * amenity is not judged here.
 * @param {Object|null} amenity Amenity document data
 * @param {string} startTime ISO start time
 * @param {string} endTime ISO end time
 * @return {?string} "days", "hours", or null when the amenity takes the slot
 */
function amenitySlotRefusal(amenity, startTime, endTime) {
  if (!amenity) return null;
  if (!isOnAvailableDay(startTime, amenity)) return "days";
  if (AMENITY_TYPES_WITH_BUSINESS_HOURS.includes(amenity.type) &&
      !isWithinAmenityHours(startTime, endTime, amenity)) {
    return "hours";
  }
  return null;
}

/**
 * amenitySlotRefusal, after Hub closures: "closure" when the range touches a
 * day the whole Hub is shut.
 * @param {Object|null} amenity Amenity document data
 * @param {string} startTime ISO start time
 * @param {string} endTime ISO end time
 * @return {?string} "closure", "days", "hours", or null
 */
function slotRefusal(amenity, startTime, endTime) {
  if (rangeOverlapsClosure(startTime, endTime)) return "closure";
  return amenitySlotRefusal(amenity, startTime, endTime);
}

module.exports = {
  AMENITY_TYPES_WITH_BUSINESS_HOURS,
  BUSINESS_END_HOUR,
  BUSINESS_START_HOUR,
  HUB_TIMEZONE,
  amenitySlotRefusal,
  getMinutesSinceMidnight,
  isOnAvailableDay,
  isWithinAmenityHours,
  slotRefusal,
};
