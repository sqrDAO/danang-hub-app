// Pure decision logic for the updateEventRegistration callable, kept out of
// index.js so it can be unit-tested without initializing firebase-admin.
// Mirrors the split waitlist.js uses.
//
// The rules are the ones the member portal already applied client-side
// (src/pages/member/Events.jsx, src/utils/eventRegistrationAction.js): the
// event must be approved and not yet started, registering needs a free spot,
// and the waitlist opens only once the event is full. The callable is the only
// member write path to `attendees`/`waitlist` (firestore.rules), so these
// checks are now the enforcement, and the caller's own uid is the only id it
// ever adds or removes.
const {toIdList} = require("./docIds");

const REGISTRATION_ACTIONS = [
  "register", "unregister", "joinWaitlist", "leaveWaitlist",
];

/**
 * @param {*} date Stored event date (Timestamp, Date, ISO string or millis)
 * @return {number} Epoch millis, NaN when the value is not a date
 */
const toMillis = (date) => {
  if (date && typeof date.toMillis === "function") return date.toMillis();
  if (date === null || date === undefined) return NaN;
  return new Date(date).getTime();
};

/**
 * @param {*} capacity Stored event capacity
 * @return {number|null} Positive capacity, or null for no limit
 */
const toCapacity = (capacity) => {
  const value = Number(capacity);
  return capacity && Number.isFinite(value) && value > 0 ? value : null;
};

const refuse = (code, reason, message) => ({ok: false, code, reason, message});
const noChange = () => ({ok: true, changed: false});
const change = (field, op) => ({ok: true, changed: true, field, op});

const decideAdd = (action, state) => {
  const {attendees, waitlist, uid, hasProfile, full} = state;
  const registered = attendees.includes(uid);
  if (action === "register" && registered) return noChange();
  if (action === "joinWaitlist" && waitlist.includes(uid)) return noChange();
  if (!hasProfile) {
    return refuse("permission-denied", "no-profile", "Members only.");
  }
  if (action === "register") {
    return full ?
      refuse("failed-precondition", "full", "This event is full.") :
      change("attendees", "add");
  }
  if (registered) {
    return refuse("failed-precondition", "already-registered",
        "You are already registered for this event.");
  }
  return full ?
    change("waitlist", "add") :
    refuse("failed-precondition", "not-full",
        "This event still has spots. Register instead.");
};

const decideRemove = (action, {attendees, waitlist, uid}) => {
  const field = action === "unregister" ? "attendees" : "waitlist";
  const list = field === "attendees" ? attendees : waitlist;
  return list.includes(uid) ? change(field, "remove") : noChange();
};

/**
 * Decides what one registration request may do to an event.
 * @param {Object} input
 * @param {string} input.action One of REGISTRATION_ACTIONS
 * @param {Object} input.event Event document data
 * @param {string} input.uid The caller's own uid
 * @param {boolean} input.hasProfile Whether members/{uid} exists
 * @param {number} input.nowMs Current time, epoch millis
 * @return {Object} {ok: true, changed, field?, op?} or
 *   {ok: false, code, reason, message}
 */
const decideRegistration = ({action, event, uid, hasProfile, nowMs}) => {
  if (!REGISTRATION_ACTIONS.includes(action)) {
    return refuse("invalid-argument", "unknown-action", "Unknown action.");
  }
  if (!event || event.status !== "approved") {
    return refuse("failed-precondition", "not-approved",
        "This event is not open for registration.");
  }
  // NaN (missing or unreadable date) fails this comparison, as on the portal.
  if (!(toMillis(event.date) > nowMs)) {
    return refuse("failed-precondition", "started",
        "This event has already started.");
  }
  const attendees = toIdList(event.attendees);
  const capacity = toCapacity(event.capacity);
  const state = {
    attendees,
    waitlist: toIdList(event.waitlist),
    uid,
    hasProfile,
    full: capacity !== null && attendees.length >= capacity,
  };
  return action === "register" || action === "joinWaitlist" ?
    decideAdd(action, state) : decideRemove(action, state);
};

module.exports = {REGISTRATION_ACTIONS, decideRegistration};
