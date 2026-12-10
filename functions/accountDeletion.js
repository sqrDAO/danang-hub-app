// @ts-check
const {HttpsError} = require("firebase-functions/v2/https");

// Admin account deletion (#356), matching the sqrdao.com privacy policy:
// the member's profile and personal data go; past bookings stay as anonymous
// usage history and published events they organized keep the host's name.
// Events are world-readable and a wallet uid holds the address, so no event
// keeps the uid either (#362).

const DELETED_MEMBER_ID = "deleted-member";
const ACCOUNT_DELETED_REASON = "account-deleted";
const OPEN_BOOKING_STATUSES = ["pending", "approved"];
const NOT_FOUND = 5; // gRPC: the doc went away between query and write.
const IN_LIMIT = 30; // Firestore `in` filter size.

// Per-uid docs keyed by the uid itself.
const UID_DOCS = ["mcpTokenOwners", "mcpMemberQuotas", "importRateLimits"];
// Docs that hold the uid in a field.
const UID_QUERIES = [
  ["oauthTokens", "uid"],
  ["oauthCodes", "uid"],
  ["oauthGrants", "uid"],
  ["mcpTokens", "uid"],
  ["nonces", "uid"],
  ["notifications", "userId"],
  ["push_notifications", "recipientId"],
];

const millis = (value) => {
  if (value && typeof value.toMillis === "function") return value.toMillis();
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
};

const chunks = (items, size) => {
  const out = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
};

/**
 * The write that anonymizes one booking, cancelling it first when it is
 * still open and has not started. Cancel and anonymize go in one write, so
 * notifyBookingApproval sees the silent reason and never targets the uid.
 * memberId and a partner plan group (`partner_<uid>`) are a booking's only
 * links to a person.
 * @param {Object} booking Booking data
 * @param {string} uid The deleted member's uid
 * @param {number} now Epoch millis
 * @return {Object} Fields to update
 */
const bookingUpdate = (booking, uid, now) => {
  const update = {memberId: DELETED_MEMBER_ID,
    anonymizedAt: new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString()};
  if (typeof booking.planGroupId === "string" &&
      booking.planGroupId.includes(uid)) {
    update.planGroupId = booking.planGroupId.split(uid)
        .join(DELETED_MEMBER_ID);
  }
  const upcoming = millis(booking.startTime) > now;
  if (upcoming && OPEN_BOOKING_STATUSES.includes(booking.status)) {
    update.status = "cancelled";
    update.cancelledReason = ACCOUNT_DELETED_REASON;
  }
  return update;
};

// An event still running or to come: leaving a past one would promote its
// waitlist and message members about an event that is over.
const eventNotEnded = (event, now) => {
  const start = millis(event.date);
  return start + (Number(event.duration) || 60) * 60000 > now;
};

// Hosts keep their name only on events that are or were published.
const wasPublished = (event) =>
  event.status === "approved" || event.everApproved === true;

// An ended event's lists are its attendance history: the uid becomes the
// placeholder so the counts stay. Removing it instead would fire
// autoPromoteWaitlist, which has no end-time check.
const replaceInList = (list, uid) => Array.isArray(list) ?
  list.map((id) => id === uid ? DELETED_MEMBER_ID : id) : list;

/**
 * A kept hosted event loses the uid but keeps the host's name. A photo URL
 * of the member's own upload holds the uid in its path (and the file is
 * deleted with members/{uid}/), so it goes.
 * @param {Object} event Event data
 * @param {string} uid The deleted member's uid
 * @param {string|null} displayName The profile's name, for older events
 * @return {Object} Fields to update
 */
const hostedEventUpdate = (event, uid, displayName) => {
  const update = {organizerId: DELETED_MEMBER_ID,
    organizerDisplayName: event.organizerDisplayName || displayName || null};
  if (String(event.organizerPhotoURL || "").includes(uid)) {
    update.organizerPhotoURL = null;
  }
  return update;
};

/**
 * The Storage path of a banner the app uploaded (a download URL of
 * events/banners/...). Imported covers live on other hosts and are skipped.
 * @param {*} url Event bannerUrl
 * @return {string|null} Object path, or null
 */
const bannerPath = (url) => {
  try {
    const parsed = new URL(url);
    const [, encoded] = parsed.pathname.split("/o/");
    const path = encoded ? decodeURIComponent(encoded) : "";
    return /^events\/banners\/[^/]+$/.test(path) ? path : null;
  } catch (error) {
    return null;
  }
};

/**
 * Wallet nonces now sit under a random id and carry the uid (UID_QUERIES).
 * Ones written before that were keyed by the address as the client sent it:
 * Solana's is the uid's address, an EVM one is usually checksummed while the
 * uid is lowercased.
 * @param {string} uid
 * @return {string[]} Doc ids of address-keyed nonces
 */
const nonceIds = (uid) => {
  if (uid.startsWith("sol_")) return [uid.slice(4)];
  if (!uid.startsWith("eth_")) return [];
  const address = uid.slice(4);
  try {
    const {ethers} = require("ethers");
    return [...new Set([address, ethers.getAddress(address)])];
  } catch (error) {
    return [address];
  }
};

/**
 * Queues writes on a BulkWriter and remembers failures: BulkWriter.close()
 * never rejects, so each write's own promise is the only failure signal.
 * @param {FirebaseFirestore.BulkWriter} writer
 * @return {Object} {update, delete, failures}
 */
const trackedWriter = (writer) => {
  const failures = [];
  const track = (promise) => promise.catch((error) => {
    if (error && error.code === NOT_FOUND) return;
    failures.push(error);
  });
  return {
    update: (ref, data, precondition) =>
      track(precondition ? writer.update(ref, data, precondition) :
        writer.update(ref, data)),
    delete: (ref) => track(writer.delete(ref)),
    failures,
  };
};

/**
 * @param {Object} deps
 * @param {FirebaseFirestore.Firestore} deps.db
 * @param {Object} deps.auth firebase-admin Auth (updateUser,
 *   revokeRefreshTokens, deleteUser)
 * @param {Object|null} deps.bucket Storage bucket (deleteFiles, file), or null
 * @param {Object} deps.FieldValue firebase-admin FieldValue
 * @return {{deleteMemberAccount: function(string, string): Promise<Object>}}
 */
const createAccountDeletion = ({db, auth, bucket, FieldValue}) => {
  const byIds = async (collection, field, ids) => {
    const snapshots = await Promise.all(chunks(ids, IN_LIMIT).map((part) =>
      db.collection(collection).where(field, "in", part).get()));
    return snapshots.flatMap((snapshot) => snapshot.docs);
  };

  // A synced Partner Desk day's doc id holds the uid (pd_<uid>_...), and an
  // id can't be rewritten, so those days are deleted; the rest anonymized.
  const anonymizeBookings = async (writer, uid, now) => {
    const snapshot = await db.collection("bookings")
        .where("memberId", "==", uid).get();
    snapshot.docs.forEach((doc) => {
      if (doc.id.includes(uid)) writer.delete(doc.ref);
      else writer.update(doc.ref, bookingUpdate(doc.data(), uid, now));
    });
    return snapshot.docs.map((doc) => doc.id);
  };

  // Leaves events that haven't ended; in ended ones the uid is replaced,
  // which rewrites whole lists, so that write only lands on the version read.
  const listUpdates = async (uid, now) => {
    const [attending, waiting] = await Promise.all(["attendees", "waitlist"]
        .map((field) => db.collection("events")
            .where(field, "array-contains", uid).get()));
    const writes = new Map();
    [...attending.docs, ...waiting.docs].forEach((doc) => {
      const event = doc.data();
      writes.set(doc.id, eventNotEnded(event, now) ?
        {ref: doc.ref, left: true,
          data: {attendees: FieldValue.arrayRemove(uid),
            waitlist: FieldValue.arrayRemove(uid)}} :
        {ref: doc.ref, ended: true,
          data: {attendees: replaceInList(event.attendees, uid),
            waitlist: replaceInList(event.waitlist, uid)},
          precondition: {lastUpdateTime: doc.updateTime}});
    });
    return writes;
  };

  // A never-published event's banner is deleted before the event, so a
  // failed run still finds the event (and its banner) on the re-run.
  const deleteBanners = async (events) => {
    const paths = events.map((event) => bannerPath(event.bannerUrl))
        .filter(Boolean);
    if (!bucket || !paths.length) return;
    await Promise.all(paths.map((path) =>
      bucket.file(path).delete({ignoreNotFound: true})));
  };

  // One write per event: an event can need both a list and a host change.
  const scrubEvents = async (writer, uid, now, displayName) => {
    const writes = await listUpdates(uid, now);
    const hosted = await db.collection("events")
        .where("organizerId", "==", uid).get();
    const [kept, unpublished] = [true, false].map((published) =>
      hosted.docs.filter((doc) => wasPublished(doc.data()) === published));
    kept.forEach((doc) => {
      const write = writes.get(doc.id) || {ref: doc.ref, data: {}};
      Object.assign(write.data,
          hostedEventUpdate(doc.data(), uid, displayName));
      writes.set(doc.id, write);
    });
    unpublished.forEach((doc) => writes.delete(doc.id));
    writes.forEach(({ref, data, precondition}) =>
      writer.update(ref, data, precondition));
    await deleteBanners(unpublished.map((doc) => doc.data()));
    unpublished.forEach((doc) => writer.delete(doc.ref));
    const count = (flag) =>
      [...writes.values()].filter((write) => write[flag]).length;
    return {
      counts: {events: count("left"), endedEvents: count("ended"),
        hostedEvents: kept.length, unpublishedEvents: unpublished.length},
      eventIds: unpublished.map((doc) => doc.id),
    };
  };

  // Admin review notices name the member; drop the ones about their
  // bookings and their deleted events.
  const deleteAdminNotices = async (writer, bookingIds, eventIds) => {
    const docs = [
      ...await byIds("notifications", "bookingId", bookingIds),
      ...await byIds("notifications", "eventId", eventIds),
    ];
    docs.forEach((doc) => writer.delete(doc.ref));
    return docs.length;
  };

  const deleteFirestoreData = async (uid, now) => {
    const profile = await db.collection("members").doc(uid).get();
    const displayName = profile.exists ?
      profile.data().displayName || null : null;
    const bulk = db.bulkWriter();
    const writer = trackedWriter(bulk);
    const bookingIds = await anonymizeBookings(writer, uid, now);
    const events = await scrubEvents(writer, uid, now, displayName);
    /** @type {Record<string, number>} */
    const counts = {bookings: bookingIds.length, ...events.counts};
    const eventIds = events.eventIds;
    counts.adminNotices = await deleteAdminNotices(
        writer, bookingIds, eventIds);
    for (const [collection, field] of UID_QUERIES) {
      const snapshot = await db.collection(collection)
          .where(field, "==", uid).get();
      snapshot.docs.forEach((doc) => writer.delete(doc.ref));
      counts[collection] = snapshot.size;
    }
    UID_DOCS.forEach((name) => writer.delete(db.collection(name).doc(uid)));
    nonceIds(uid).forEach((id) =>
      writer.delete(db.collection("nonces").doc(id)));
    await bulk.close();
    if (writer.failures.length) {
      console.error("Account deletion writes failed", writer.failures);
      throw new HttpsError("internal",
          "Some of the member's data could not be deleted. Try again.");
    }
    await db.recursiveDelete(db.collection("push_tokens").doc(uid));
    return counts;
  };

  const deleteStorage = async (uid) => {
    if (!bucket) return;
    await bucket.deleteFiles({prefix: `members/${uid}/`});
  };

  const ignoreMissingUser = (error) => {
    if (error && error.code === "auth/user-not-found") return;
    throw error;
  };

  // Disabling stops sign-ins and token refresh; revoking ends the refresh
  // tokens. An ID token already issued still passes Firestore rules until it
  // expires (at most an hour): rules can't see either.
  const lockAuthUser = async (uid) => {
    try {
      await auth.updateUser(uid, {disabled: true});
      await auth.revokeRefreshTokens(uid);
    } catch (error) {
      ignoreMissingUser(error);
    }
  };

  const deleteAuthUser = async (uid) => {
    try {
      await auth.deleteUser(uid);
    } catch (error) {
      ignoreMissingUser(error);
    }
  };

  const assertAllowed = async (callerUid, uid) => {
    if (!callerUid) {
      throw new HttpsError("unauthenticated", "User must be authenticated.");
    }
    if (typeof uid !== "string" || !uid || uid.includes("/") ||
        uid === DELETED_MEMBER_ID) {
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

  // Any failure stops before the profile and Auth user go, so the admin can
  // simply delete again: every step is safe to repeat. The member is locked
  // out first, so their session can't write while the cleanup runs.
  const deleteMemberAccount = async (callerUid, uid, now = Date.now()) => {
    await assertAllowed(callerUid, uid);
    await lockAuthUser(uid);
    const counts = await deleteFirestoreData(uid, now);
    await deleteStorage(uid);
    await db.collection("members").doc(uid).delete();
    await deleteAuthUser(uid);
    await db.collection("accountDeletions").add({
      deletedBy: callerUid,
      deletedAt: new Date(now).toISOString(), counts,
    });
    return {deleted: true, counts};
  };

  return {deleteMemberAccount};
};

module.exports = {
  createAccountDeletion, bookingUpdate, trackedWriter, nonceIds, bannerPath,
  DELETED_MEMBER_ID, ACCOUNT_DELETED_REASON,
};
