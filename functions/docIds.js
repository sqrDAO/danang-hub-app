// Pure document-id checks, kept out of index.js so they can be unit-tested
// without initializing firebase-admin. Mirrors the split waitlist.js uses.

// Matches booking planGroupId rules (letters, digits, _-, length-capped).
// Firebase Auth uids and the wallet uids (eth_<addr>, sol_<addr>) fit it too.
const SAFE_DOC_ID_PART = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * @param {*} value Candidate document-id segment
 * @return {boolean} True when value is safe to embed in a Firestore doc path
 */
function isSafeDocIdPart(value) {
  return typeof value === "string" && SAFE_DOC_ID_PART.test(value);
}

/**
 * Reads a stored id list (an event's `attendees` or `waitlist`) defensively.
 * These fields are plain document data, so anything that reads them must not
 * assume an array of uids: a non-array counts as empty, and entries that are
 * not safe id strings are dropped. Order is kept (waitlist order is position)
 * and duplicates are removed.
 * @param {*} value Stored field value
 * @return {Array<string>} Unique safe ids, in stored order
 */
function toIdList(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(isSafeDocIdPart))];
}

// Firestore doc ids used for notifications/push markers must be path-safe.
/**
 * Coerces a subject id into a path-safe document-id segment.
 * @param {*} subjectId Event, booking, or plan identifier
 * @param {string} [fallback="default"] Used when subjectId is unsafe
 * @return {string} Safe subject id segment
 */
function toSafeSubjectId(subjectId, fallback = "default") {
  if (isSafeDocIdPart(subjectId)) return subjectId;
  console.error("Unsafe notification subject id; using fallback", {
    subjectId: String(subjectId || "").slice(0, 200),
    fallback,
  });
  return isSafeDocIdPart(fallback) ? fallback : "default";
}

module.exports = {isSafeDocIdPart, toIdList, toSafeSubjectId};
