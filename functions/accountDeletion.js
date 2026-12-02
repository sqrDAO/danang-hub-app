const crypto = require("crypto");
const {HttpsError} = require("firebase-functions/v2/https");

// Admin account deletion (#356), matching the sqrdao.com privacy policy:
// the member's profile and personal data go; past bookings stay as anonymous
// usage history and events they organized keep the host's name.

const DELETED_MEMBER_ID = "deleted-member";
const ACCOUNT_DELETED_REASON = "account-deleted";
const OPEN_BOOKING_STATUSES = ["pending", "approved"];

// Per-uid docs keyed by the uid itself.
const UID_DOCS = ["mcpTokenOwners", "mcpMemberQuotas", "importRateLimits"];
// Docs that hold the uid in a field.
const UID_QUERIES = [
  ["oauthTokens", "uid"],
  ["oauthCodes", "uid"],
  ["oauthGrants", "uid"],
  ["mcpTokens", "uid"],
  ["notifications", "userId"],
  ["push_notifications", "recipientId"],
];

const sha256 = (value) =>
  crypto.createHash("sha256").update(value).digest("hex");

const millis = (value) => {
  if (value && typeof value.toMillis === "function") return value.toMillis();
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
};

/**
 * The write that anonymizes one booking, cancelling it first when it is
 * still open and has not started. Cancel and anonymize go in one write, so
 * notifyBookingApproval sees the silent reason and never targets the uid.
 * @param {Object} booking Booking data
 * memberId is a booking's only link to a person.
 * @param {number} now Epoch millis
 * @return {Object} Fields to update
 */
const bookingUpdate = (booking, now) => {
  const update = {memberId: DELETED_MEMBER_ID,
    anonymizedAt: new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString()};
  const upcoming = millis(booking.startTime) > now;
  if (upcoming && OPEN_BOOKING_STATUSES.includes(booking.status)) {
    update.status = "cancelled";
    update.cancelledReason = ACCOUNT_DELETED_REASON;
  }
  return update;
};

/**
 * @param {Object} deps
 * @param {FirebaseFirestore.Firestore} deps.db
 * @param {Object} deps.auth firebase-admin Auth (deleteUser)
 * @param {Object|null} deps.bucket Storage bucket (deleteFiles), or null
 * @param {Object} deps.FieldValue firebase-admin FieldValue
 * @return {{deleteMemberAccount: function(string, string): Promise<Object>}}
 */
const createAccountDeletion = ({db, auth, bucket, FieldValue}) => {
  const deleteAll = async (writer, snapshot) => {
    snapshot.docs.forEach((doc) => writer.delete(doc.ref));
    return snapshot.size;
  };

  const anonymizeBookings = async (writer, uid, now) => {
    const snapshot = await db.collection("bookings")
        .where("memberId", "==", uid).get();
    snapshot.docs.forEach((doc) => writer.update(doc.ref,
        bookingUpdate(doc.data(), now)));
    return snapshot.size;
  };

  const leaveEvents = async (writer, uid) => {
    const [attending, waiting] = await Promise.all(["attendees", "waitlist"]
        .map((field) => db.collection("events")
            .where(field, "array-contains", uid).get()));
    const refs = new Map();
    [...attending.docs, ...waiting.docs]
        .forEach((doc) => refs.set(doc.id, doc.ref));
    refs.forEach((ref) => writer.update(ref, {
      attendees: FieldValue.arrayRemove(uid),
      waitlist: FieldValue.arrayRemove(uid),
    }));
    return refs.size;
  };

  const deleteFirestoreData = async (uid, now) => {
    const writer = db.bulkWriter();
    const counts = {};
    counts.bookings = await anonymizeBookings(writer, uid, now);
    counts.events = await leaveEvents(writer, uid);
    for (const [collection, field] of UID_QUERIES) {
      counts[collection] = await deleteAll(writer,
          await db.collection(collection).where(field, "==", uid).get());
    }
    const keyed = [...UID_DOCS.map((name) => db.collection(name).doc(uid))];
    if (/^(eth|sol)_/.test(uid)) {
      keyed.push(db.collection("nonces").doc(uid.slice(4)));
    }
    keyed.forEach((ref) => writer.delete(ref));
    await writer.close();
    await db.recursiveDelete(db.collection("push_tokens").doc(uid));
    return counts;
  };

  const deleteStorage = async (uid) => {
    if (!bucket) return;
    await bucket.deleteFiles({prefix: `members/${uid}/`});
  };

  const deleteAuthUser = async (uid) => {
    try {
      await auth.deleteUser(uid);
    } catch (error) {
      if (error && error.code === "auth/user-not-found") return;
      throw error;
    }
  };

  const assertAllowed = async (callerUid, uid) => {
    if (!callerUid) {
      throw new HttpsError("unauthenticated", "User must be authenticated.");
    }
    if (typeof uid !== "string" || !uid || uid.includes("/")) {
      throw new HttpsError("invalid-argument", "A member id is required.");
    }
    const caller = await db.collection("members").doc(callerUid).get();
    if (!caller.exists || caller.data().membershipType !== "admin") {
      throw new HttpsError("permission-denied", "Admin access is required.");
    }
    if (uid === callerUid) {
      throw new HttpsError("failed-precondition",
          "Admins cannot delete their own account here.");
    }
  };

  const deleteMemberAccount = async (callerUid, uid, now = Date.now()) => {
    await assertAllowed(callerUid, uid);
    const counts = await deleteFirestoreData(uid, now);
    await deleteStorage(uid);
    await db.collection("members").doc(uid).delete();
    // Auth last: until here the member could still sign in, so a failure
    // part-way leaves an account an admin can delete again.
    await deleteAuthUser(uid);
    await db.collection("accountDeletions").add({
      uidHash: sha256(uid), deletedBy: callerUid,
      deletedAt: new Date(now).toISOString(), counts,
    });
    return {deleted: true, counts};
  };

  return {deleteMemberAccount};
};

module.exports = {
  createAccountDeletion, bookingUpdate,
  DELETED_MEMBER_ID, ACCOUNT_DELETED_REASON,
};
