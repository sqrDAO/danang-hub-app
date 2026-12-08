const {getAuth} = require("firebase-admin/auth");
const {FieldValue, Timestamp} = require("firebase-admin/firestore");
const {HttpsError, onCall} = require("firebase-functions/v2/https");
const {computeBookingAvailability} = require("./bookingAvailability");
const {bookingInterval} = require("./bookingTimes");
const {isSafeDocIdPart} = require("./docIds");
const {
  extractEventJsonLd,
  fetchEventPage,
  parseImportUrl,
  toEventDraft,
} = require("./eventImport");
const {getRevision, normalizeEditPayload} = require("./eventLifecycle");
const {getEventOrganizerProfile} = require("./eventOrganizer");
const {decideRegistration} = require("./eventRegistration");
const {db} = require("./firebaseAdmin");
const {rangeOverlapsClosure} = require("./hubClosures");
const {nextRateLimitState} = require("./importRateLimit");
const {
  STALE_WRITE_CODES,
  bookingsToCancel,
  isSyncedPartnerDay,
  partnerDeskPlanGroupId,
} = require("./partnerDesks");
const {holdsSeat} = require("./renewals");
const {requireAdmin} = require("./requireAdmin");
const {amenitySlotRefusal} = require("./slotChecks");

// Details on the invalid-argument raised for a slot the amenity does not take
// (closure, available days, hours). Clients skip such a day in a series; a
// plain invalid-argument (malformed input) has no details and fails the series.
const SLOT_UNAVAILABLE = {reason: "slot-unavailable"};

// Check for booking conflicts
exports.checkBookingConflicts = onCall(
    async (request) => {
      if (!request.auth) {
        throw new HttpsError(
            "unauthenticated",
            "User must be authenticated",
        );
      }

      const {amenityId, startTime, endTime, excludeBookingId} =
        request.data || {};

      // Rejected before any read, which also makes the client's warm-up call
      // (no amenity) cheap and keeps it out of the error log below.
      if (typeof amenityId !== "string" || !amenityId) {
        throw new HttpsError("invalid-argument", "amenityId is required");
      }
      if (isNaN(new Date(startTime).getTime()) ||
          isNaN(new Date(endTime).getTime())) {
        throw new HttpsError(
            "invalid-argument",
            "startTime and endTime must be valid dates",
        );
      }

      // Closures shut the whole Hub, so they are checked before any
      // per-amenity availability and regardless of amenity type, without a
      // Firestore read.
      const closure = rangeOverlapsClosure(startTime, endTime);
      if (closure) {
        throw new HttpsError(
            "invalid-argument",
            `The Hub is closed ${closure.start} to ${closure.end} ` +
            `(${closure.label}).`,
            SLOT_UNAVAILABLE,
        );
      }

      try {
        const amenityRef = db.collection("amenities").doc(amenityId);
        const amenitySnap = await amenityRef.get();
        const amenity = amenitySnap.exists ? amenitySnap.data() : null;

        // Available days for every amenity type (including event-space);
        // opening hours only for desk/meeting-room/podcast-room. The desk
        // auto-approval trigger runs the same check (slotChecks.js).
        const refusal = amenitySlotRefusal(amenity, startTime, endTime);
        if (refusal) {
          throw new HttpsError(
              "invalid-argument",
              refusal === "days" ?
                "Booking date is outside the amenity's available days." :
                "Booking time is outside the amenity's available hours.",
              SLOT_UNAVAILABLE,
          );
        }

        // Only the verdict leaves the server: the overlapping bookings'
        // ids and times belong to other members (the calendar's busy ranges
        // come from getAmenityBookingRanges, without ids).
        const {hasConflicts} = await computeBookingAvailability({
          amenityId, amenity, startTime, endTime, excludeBookingId,
        });

        return {hasConflicts};
      } catch (error) {
        // The day/hours rejections above are answers, not failures: clients
        // skip a slot-unavailable day, so it must not become "internal".
        if (error instanceof HttpsError) throw error;
        console.error("Error checking booking conflicts:", error);
        throw new HttpsError(
            "internal",
            "Error checking conflicts",
        );
      }
    },
);

const getEventError = (error) => {
  if (error instanceof HttpsError) return error;
  console.error("Event lifecycle error:", error);
  return new HttpsError(
      "invalid-argument", error.message || "Invalid event request.");
};

// Organizer content writes go through this callable so the status transition
// and revision check are one server-authorized action.
exports.editOwnEvent = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "User must be authenticated.");
  }

  const {eventId, expectedRevision, data} = request.data || {};
  if (typeof eventId !== "string" || !eventId) {
    throw new HttpsError("invalid-argument", "eventId is required.");
  }

  try {
    return await db.runTransaction(async (tx) => {
      const eventRef = db.collection("events").doc(eventId);
      const eventSnap = await tx.get(eventRef);
      if (!eventSnap.exists) {
        throw new HttpsError("not-found", "Event not found.");
      }

      const event = eventSnap.data();
      if (event.organizerId !== request.auth.uid) {
        throw new HttpsError(
            "permission-denied", "Only the organizer can edit this event.");
      }
      const revision = getRevision(event);
      if (expectedRevision !== revision) {
        throw new HttpsError(
            "aborted", "This event changed. Refresh and try again.");
      }

      const normalized = normalizeEditPayload(data, event, new Date());
      const resubmitted = event.status === "approved" ||
          event.status === "rejected";
      const update = {
        ...normalized,
        date: Timestamp.fromDate(normalized.date),
        revision: revision + 1,
        updatedAt: new Date().toISOString(),
      };

      if (resubmitted) {
        update.status = "pending";
        update.resubmittedAt = new Date().toISOString();
        update.resubmittedFromStatus = event.status;
        update.approvedAt = FieldValue.delete();
        update.approvedRevision = FieldValue.delete();
        update.rejectedAt = FieldValue.delete();
        update.rejectionReason = FieldValue.delete();
      }
      if (event.status === "approved") update.everApproved = true;

      tx.update(eventRef, update);
      return {
        eventId,
        status: update.status || event.status,
        revision: revision + 1,
        resubmitted,
      };
    });
  } catch (error) {
    throw getEventError(error);
  }
});

// Approval/rejection only changes status: events reach the Hub after ops and
// the organizer agree, so there is no Event Hall booking to create or cancel.
exports.reviewEvent = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "User must be authenticated.");
  }
  const {eventId, expectedRevision, action, reason = ""} = request.data || {};
  if (typeof eventId !== "string" || !eventId ||
      !["approved", "rejected"].includes(action)) {
    throw new HttpsError(
        "invalid-argument", "A valid event review is required.");
  }

  try {
    await requireAdmin(request.auth.uid);
    const eventRef = db.collection("events").doc(eventId);
    return await db.runTransaction(async (tx) => {
      const eventSnap = await tx.get(eventRef);
      if (!eventSnap.exists) {
        throw new HttpsError("not-found", "Event not found.");
      }
      const event = eventSnap.data();
      const revision = getRevision(event);
      if (revision !== expectedRevision) {
        throw new HttpsError(
            "aborted", "This event changed. Refresh and try again.");
      }

      if (event.date.toDate() <= new Date()) {
        throw new HttpsError(
            "failed-precondition", "Past events cannot be reviewed.");
      }
      if (action === "approved" && event.status !== "pending") {
        throw new HttpsError(
            "failed-precondition", "Only pending events can be approved.");
      }
      if (action === "rejected" &&
          !["pending", "approved"].includes(event.status)) {
        throw new HttpsError(
            "failed-precondition", "This event cannot be rejected.");
      }

      const update = {status: action, updatedAt: new Date().toISOString()};
      if (action === "approved") {
        update.approvedAt = new Date().toISOString();
        update.approvedRevision = revision;
        update.everApproved = true;
        update.rejectedAt = FieldValue.delete();
        update.rejectionReason = FieldValue.delete();
      } else {
        update.rejectionReason = typeof reason === "string" ?
          reason.trim() : "";
        update.rejectedAt = new Date().toISOString();
      }
      tx.update(eventRef, update);
      return {eventId, status: action, revision};
    });
  } catch (error) {
    throw getEventError(error);
  }
});

// The host modal's organizer profile; access rules in eventOrganizer.js.
// The only member write path to an event's `attendees` and `waitlist`
// (firestore.rules gives members no update on events). It adds or removes
// request.auth.uid and nothing else; the checks are in eventRegistration.js.
// Promotion off the waitlist stays with autoPromoteWaitlist below.
exports.updateEventRegistration = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "User must be authenticated.");
  }
  const uid = request.auth.uid;
  const {eventId, action} = request.data || {};
  if (!isSafeDocIdPart(eventId)) {
    throw new HttpsError("invalid-argument", "eventId is required.");
  }

  const eventRef = db.collection("events").doc(eventId);
  const memberRef = db.collection("members").doc(uid);
  return db.runTransaction(async (tx) => {
    const [eventSnap, memberSnap] = await tx.getAll(eventRef, memberRef);
    if (!eventSnap.exists) {
      throw new HttpsError("not-found", "Event not found.");
    }
    const decision = decideRegistration({
      action,
      event: eventSnap.data(),
      uid,
      hasProfile: memberSnap.exists,
      nowMs: Date.now(),
    });
    if (!decision.ok) {
      throw new HttpsError(
          decision.code, decision.message, {reason: decision.reason});
    }
    if (decision.changed) {
      tx.update(eventRef, {
        [decision.field]: decision.op === "add" ?
          FieldValue.arrayUnion(uid) : FieldValue.arrayRemove(uid),
      });
    }
    return {eventId, action, changed: decision.changed};
  });
});

exports.getEventOrganizer = onCall((request) => getEventOrganizerProfile(
    db, request.auth && request.auth.uid, (request.data || {}).eventId));

// Reserves import quota before fetching; event creation still requires submit.
exports.importEventFromUrl = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "User must be authenticated.");
  }
  const startUrl = parseImportUrl(request.data && request.data.url);
  if (!startUrl) {
    throw new HttpsError("invalid-argument", "This link is not supported.");
  }

  const limitRef = db.collection("importRateLimits").doc(request.auth.uid);
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(limitRef);
    const next = nextRateLimitState(snapshot.data(), Date.now());
    if (!next) {
      throw new HttpsError("resource-exhausted",
          "Import limit reached. Try again after the hourly window resets.");
    }
    transaction.set(limitRef, next);
  });

  let page;
  try {
    page = await fetchEventPage(startUrl);
  } catch (error) {
    console.error("Event import fetch failed:", error.message);
    throw new HttpsError(error.callableCode || "unavailable",
        "Could not read the event page.");
  }

  const draft = toEventDraft(extractEventJsonLd(page.html), page.url);
  if (!draft) {
    throw new HttpsError("not-found", "No event details found on this page.");
  }
  return draft;
});

// Statuses that occupy a slot on the booking calendar.
const OCCUPYING_STATUSES = ["pending", "approved", "checked-in"];

// The calendar pads its visible week by -7/+15 days; anything beyond a
// couple of months is a scrape, not a calendar.
const MAX_RANGE_WINDOW_DAYS = 60;
const MAX_RANGE_WINDOW_MS = MAX_RANGE_WINDOW_DAYS * 24 * 60 * 60 * 1000;

// Occupancy for the booking calendar, stripped of who booked what.
//
// Members cannot run this query themselves: firestore.rules scopes their
// booking reads to their own documents, and rules are evaluated against the
// query rather than its results, so an amenity-scoped list is denied outright.
// The calendar needs other members' busy ranges to grey out taken slots, so it
// reads them here — start, end, and status only, never memberId or booking id.
exports.getAmenityBookingRanges = onCall(
    async (request) => {
      if (!request.auth) {
        throw new HttpsError(
            "unauthenticated",
            "User must be authenticated",
        );
      }

      const {amenityId, startTime, endTime} = request.data || {};

      if (typeof amenityId !== "string" || !amenityId) {
        throw new HttpsError("invalid-argument", "amenityId is required");
      }

      const windowStart = new Date(startTime);
      const windowEnd = new Date(endTime);

      if (isNaN(windowStart.getTime()) || isNaN(windowEnd.getTime())) {
        throw new HttpsError(
            "invalid-argument",
            "startTime and endTime must be valid dates",
        );
      }
      if (windowEnd <= windowStart) {
        throw new HttpsError(
            "invalid-argument",
            "endTime must be after startTime",
        );
      }
      if (windowEnd - windowStart > MAX_RANGE_WINDOW_MS) {
        throw new HttpsError(
            "invalid-argument",
            `Requested window exceeds ${MAX_RANGE_WINDOW_DAYS} days`,
        );
      }

      try {
        // Filters on startTime, matching the query the client used to run:
        // a booking starting just before the window is covered by the
        // calendar's own -7 day padding.
        const snapshot = await db.collection("bookings")
            .where("amenityId", "==", amenityId)
            .where("status", "in", OCCUPYING_STATUSES)
            .where("startTime", ">=", Timestamp.fromDate(windowStart))
            .where("startTime", "<=", Timestamp.fromDate(windowEnd))
            .get();

        const ranges = [];
        snapshot.forEach((doc) => {
          const booking = doc.data();
          if (!holdsSeat(booking)) return;
          const interval = bookingInterval(booking);
          if (!interval) {
            console.warn(`Skipping booking ${doc.id}: unreadable times`);
            return;
          }
          ranges.push({
            startTime: interval.start.toISOString(),
            endTime: interval.end.toISOString(),
            status: booking.status,
          });
        });

        return {ranges};
      } catch (error) {
        console.error("Error loading amenity booking ranges:", error);
        throw new HttpsError(
            "internal",
            "Error loading availability",
        );
      }
    },
);

// Admin-only account deletion (#356); what goes and what stays is in
// functions/accountDeletion.js and the README.
exports.deleteMemberAccount = onCall(
    {timeoutSeconds: 120},
    (request) => {
      const {createAccountDeletion} = require("./accountDeletion");
      const {getStorage} = require("firebase-admin/storage");
      return createAccountDeletion({db, auth: getAuth(),
        bucket: getStorage().bucket(), FieldValue})
          .deleteMemberAccount(request.auth && request.auth.uid,
              (request.data || {}).uid);
    });

/**
 * Detach a partner's members, release its desk and delete it, in one
 * transaction. Its queries run inside the transaction, so a member attached
 * meanwhile is either detached here or attached after the partner is gone.
 * @param {string} partnerId Partner to remove
 * @return {Promise<Array<string>>} Uids of the detached members
 * @throws {HttpsError} not-found when the partner does not exist
 */
async function detachAndDeletePartner(partnerId) {
  const now = new Date().toISOString();
  return db.runTransaction(async (tx) => {
    const [partner, members, desks] = await Promise.all([
      tx.get(db.collection("partners").doc(partnerId)),
      tx.get(db.collection("members").where("partnerId", "==", partnerId)),
      tx.get(db.collection("amenities")
          .where("reservedForPartnerId", "==", partnerId)),
    ]);
    // A stale list (removed in another tab) must not report success.
    if (!partner.exists) {
      throw new HttpsError("not-found", "Partner not found.");
    }
    members.docs.forEach((d) =>
      tx.update(d.ref, {partnerId: null, updatedAt: now}));
    desks.docs.forEach((d) =>
      tx.update(d.ref, {reservedForPartnerId: null, updatedAt: now}));
    tx.delete(partner.ref);
    return members.docs.map((d) => d.id);
  });
}

/**
 * Cancel detached members' synced days not yet started, as the hourly sync
 * would: with no entitled desks, bookingsToCancel gives every day the
 * partner-removed reason. Writes carry the same precondition as
 * syncPartnerDesks, so a day changed since it was read is skipped.
 * @param {Array<string>} uids Detached members
 * @return {Promise<void>}
 */
async function cancelDetachedPartnerDays(uids) {
  const snaps = await Promise.all(uids.map((uid) => db.collection("bookings")
      .where("planGroupId", "==", partnerDeskPlanGroupId(uid)).get()));
  const days = snaps.flatMap((snap) => snap.docs)
      .map((d) => ({id: d.id, updateTime: d.updateTime, ...d.data()}))
      .filter(isSyncedPartnerDay);
  const readTimes = new Map(days.map((b) => [b.id, b.updateTime]));
  const now = new Date().toISOString();
  const unexpected = [];
  const writer = db.bulkWriter();
  writer.onWriteError((error) =>
    !STALE_WRITE_CODES.includes(error.code) && error.failedAttempts < 3);
  const pending = bookingsToCancel(days, new Map(), Date.now())
      .map(({id, reason}) => writer.update(db.collection("bookings").doc(id), {
        status: "cancelled", cancelledReason: reason, updatedAt: now,
      }, {lastUpdateTime: readTimes.get(id)}).catch((error) => {
        if (!STALE_WRITE_CODES.includes(error.code)) unexpected.push(error);
      }));
  await writer.close();
  await Promise.all(pending);
  if (unexpected.length > 0) throw unexpected[0];
}

// Admin-only partner removal (PartnersPanel). Members are detached before
// their days are cancelled: while still attached, the hourly sync would bring
// cancelled days straight back. If cancelling fails the partner is still
// gone, so this resolves {daysPending: true} and the next hourly run cancels
// the days for the detached members.
exports.removePartner = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "User must be authenticated.");
  }
  const {partnerId} = request.data || {};
  if (typeof partnerId !== "string" || !partnerId) {
    throw new HttpsError("invalid-argument", "A partner id is required.");
  }
  await requireAdmin(request.auth.uid);
  const detached = await detachAndDeletePartner(partnerId);
  try {
    await cancelDetachedPartnerDays(detached);
    return {daysPending: false};
  } catch (error) {
    console.error("Partner removed; cancelling its days failed", error);
    return {daysPending: true};
  }
});
