// Pure waitlist logic, kept out of index.js so it can be unit-tested without
// initializing firebase-admin. Mirrors the split eventLifecycle.js uses.
const {toIdList} = require("./docIds");

/**
 * Returns the uids an event write moved from `waitlist` into `attendees`.
 *
 * A real promotion moves a uid from `waitlist` into `attendees` in the SAME
 * write. Requiring removal from `after.waitlist` (not just prior membership in
 * `before.waitlist`) keeps an `attendees`-only write naming a uid that still
 * sits in `waitlist` from reading as a promotion. Members now change these
 * lists only through the updateEventRegistration callable, which never moves
 * a uid between them, so a diff that passes here comes from the promotion
 * transaction or an admin. The lists are still read through toIdList: they are
 * document data, and a non-array or a non-id entry must not throw or notify.
 *
 * @param {Object} before Event document data before the write
 * @param {Object} after Event document data after the write
 * @return {Array<string>} Newly promoted member uids
 */
const getNewlyPromoted = (before, after) => {
  const beforeAttendeeSet = new Set(toIdList(before.attendees));
  const beforeWaitlistSet = new Set(toIdList(before.waitlist));
  const afterWaitlistSet = new Set(toIdList(after.waitlist));
  return toIdList(after.attendees).filter((uid) =>
    !beforeAttendeeSet.has(uid) &&
    beforeWaitlistSet.has(uid) &&
    !afterWaitlistSet.has(uid),
  );
};

module.exports = {getNewlyPromoted};
