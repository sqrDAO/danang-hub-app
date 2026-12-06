const {getAuth} = require("firebase-admin/auth");
const {FieldValue, Timestamp} = require("firebase-admin/firestore");
const {
  onDocumentCreated,
  onDocumentUpdated,
} = require("firebase-functions/v2/firestore");
const {computeBookingAvailability} = require("./bookingAvailability");
const {getCancellationNotice, isDeskPlan} = require("./bookingNotifications");
const {approvePendingIfFree, updatePendingBooking} = require("./bookingStatus");
const {usableInterval} = require("./bookingTimes");
const {toIdList} = require("./docIds");
const {buildEventStatusEmail} = require("./emailHtml");
const {getTransporter} = require("./emailTransport");
const {getNotificationSubjectId, getRevision} = require("./eventLifecycle");
const {db} = require("./firebaseAdmin");
const {
  MONTHLY_HOURS_LIMIT_REASON,
  legacyStringWindow,
  monthOverLimit,
  monthWindow,
} = require("./monthlyHours");
const {
  createNotificationIfAbsent,
  getMemberName,
  notifyAdmins,
  notifyBookingApproved,
  notifyBookingCancelled,
  notifyPendingBookingReview,
} = require("./notifications");
const {isSyncedPartnerDay} = require("./partnerDesks");
const {notifyAdminsPush, notifyMemberPush} = require("./push");
const {slotRefusal} = require("./slotChecks");
const {getNewlyPromoted} = require("./waitlist");

/**
 * Returns the user's Firebase Auth email only when Firebase has verified it.
 * The members/{uid}.email profile field mirrors the Auth email but may be
 * unverified (or typed by a wallet member), so it is never a mail recipient.
 * A failed lookup (e.g. a deleted organizer) is logged and returns null.
 * @param {string} uid Firebase Auth uid
 * @return {Promise<string|null>} verified email, or null
 */
async function getVerifiedEmail(uid) {
  try {
    const user = await getAuth().getUser(uid);
    return user.emailVerified && user.email ? user.email : null;
  } catch (error) {
    console.error(
        "[verified-email] recipient lookup failed:", {uid}, error);
    return null;
  }
}

/**
 * The 40-hour monthly desk limit (monthlyHours.js), enforced here because
 * members write bookings straight to Firestore and rules cannot add up hours.
 * Runs only on member-created (pending) single desk bookings, so anything an
 * admin books for a member is exempt; admins' own bookings are exempt too.
 * The booking page checks first, so this rarely fires.
 * @param {Object} booking New booking data
 * @param {string} bookingId Booking document id
 * @param {Object} snap Booking document snapshot
 * @return {Promise<boolean>} Whether the monthly limit was exceeded
 */
async function cancelIfOverMonthlyHours(booking, bookingId, snap) {
  // The member's bookings in the month(s) this one touches. Same shape as
  // the member bookings page query (memberId ==, startTime range, newest
  // first), so it is served by the existing memberId+startTime DESC index.
  // A range filter matches one value type only, so bookings from before
  // times were stored as timestamps (ISO strings) are read separately.
  const window = monthWindow(booking.startTime, booking.endTime);
  const legacy = legacyStringWindow(window);
  const inWindow = (from, to) => db.collection("bookings")
      .where("memberId", "==", booking.memberId)
      .where("startTime", ">=", from)
      .where("startTime", "<", to)
      .orderBy("startTime", "desc")
      .get();
  const [memberDoc, timed, stringTimed, amenities] = await Promise.all([
    db.collection("members").doc(booking.memberId).get(),
    inWindow(Timestamp.fromMillis(window.from),
        Timestamp.fromMillis(window.to)),
    inWindow(legacy.from, legacy.to),
    db.collection("amenities").get(),
  ]);
  if (memberDoc.exists && memberDoc.get("membershipType") === "admin") {
    return false;
  }
  const over = monthOverLimit(
      {id: bookingId, createMs: snap.createTime.toMillis(), ...booking},
      [...timed.docs, ...stringTimed.docs].map((d) => ({
        id: d.id, createMs: d.createTime.toMillis(), ...d.data(),
      })),
      new Map(amenities.docs.map((d) => [d.id, d.data()])),
  );
  if (!over) return false;
  await updatePendingBooking(db, snap.ref, {
    status: "cancelled",
    cancelledReason: MONTHLY_HOURS_LIMIT_REASON,
    limitHoursLeft: over.hoursLeft,
    limitMonth: over.month,
    updatedAt: new Date().toISOString(),
  });
  return true;
}

/**
 * cancelIfOverMonthlyHours, failing open: a read error must not leave the
 * booking stranded without auto-approval or an admin review notice.
 * @param {Object} booking New booking data
 * @param {string} bookingId Booking document id
 * @param {Object} snap Booking document snapshot
 * @return {Promise<boolean>} Whether the monthly limit was exceeded
 */
async function enforceMonthlyHours(booking, bookingId, snap) {
  try {
    return await cancelIfOverMonthlyHours(booking, bookingId, snap);
  } catch (error) {
    console.error("Monthly desk-hours check failed:", error);
    return false;
  }
}

/**
 * Single desk bookings only. Desk plans never are: Fixed Desk plans wait for
 * an admin, and real Partner Desk days are written already approved by
 * syncPartnerDesks — a client-written partner-desk booking (rules let any
 * member set planType) is left for an admin like any plan.
 * @param {Object} booking Booking document data
 * @param {Object|null} amenity Amenity document data
 * @return {boolean}
 */
function isAutoApprovable(booking, amenity) {
  if (!amenity || amenity.type !== "desk") return false;
  return !isDeskPlan(booking.planType);
}

/**
 * Approves a pending desk booking if the desk still has a free seat. The
 * count and the approval are one transaction, so bookings made at the same
 * moment cannot each take the last seat. A failed transaction is reported as
 * "full": the booking then goes to an admin instead of being stranded.
 * @param {Object} snap Booking document snapshot
 * @param {Object} amenity Amenity document data
 * @param {{start: Date, end: Date}} interval The booking's time range
 * @return {Promise<string>} "approved", "full", or "skipped" when the booking
 *   is no longer pending
 */
async function approveDeskIfFree(snap, amenity, interval) {
  try {
    return await approvePendingIfFree(db, snap.ref, async (tx) => {
      const {hasConflicts} = await computeBookingAvailability({
        amenityId: snap.get("amenityId"),
        amenity,
        startTime: interval.start.toISOString(),
        endTime: interval.end.toISOString(),
        excludeBookingId: snap.id,
        readQuery: (query) => tx.get(query),
      });
      return !hasConflicts;
    });
  } catch (error) {
    console.error("Desk auto-approval transaction failed:", error);
    return "full";
  }
}

/**
 * Decides a new pending booking that may be auto-approved.
 * @param {Object} snap Booking document snapshot
 * @param {Object} amenity Amenity document data
 * @param {{start: Date, end: Date}} interval The booking's time range
 * @return {Promise<boolean>} Whether an admin still has to review it
 */
async function autoApproveNeedsReview(snap, amenity, interval) {
  const booking = snap.data();
  if (await enforceMonthlyHours(booking, snap.id, snap)) return false;
  // Members write bookings straight to Firestore, so the booking page's
  // checkBookingConflicts call cannot be assumed: a slot the Hub or the desk
  // does not take is never approved here.
  const refusal = slotRefusal(amenity,
      interval.start.toISOString(), interval.end.toISOString());
  if (refusal) {
    console.warn(`Desk booking ${snap.id} left for review: ${refusal}`);
    return true;
  }
  return await approveDeskIfFree(snap, amenity, interval) === "full";
}

// Auto-approve desk bookings (excluding Fixed Desk plans) when the Hub and
// the desk take that time slot and the desk still has capacity for it;
// otherwise leave pending for manual admin review.
exports.autoApproveDeskBooking = onDocumentCreated(
    "bookings/{bookingId}",
    async (event) => {
      const snap = event.data;
      if (!snap) return null;
      const booking = snap.data();
      const bookingId = event.params.bookingId;

      if (booking.status === "approved") {
        if (!isSyncedPartnerDay(booking)) {
          await notifyBookingApproved(booking, bookingId);
        }
        return null;
      }
      if (booking.status !== "pending") return null;

      try {
        const amenityDoc = await db.collection("amenities")
            .doc(booking.amenityId).get();
        const amenity = amenityDoc.exists ? amenityDoc.data() : null;

        // A booking whose times cannot be read, or that ends before it
        // starts, is never judged automatically.
        const interval = usableInterval(booking);
        const needsReview = !interval || !isAutoApprovable(booking, amenity) ||
          await autoApproveNeedsReview(snap, amenity, interval);
        if (needsReview) await notifyPendingBookingReview(booking, bookingId);
        return null;
      } catch (error) {
        console.error("Error auto-approving desk booking:", error);
        return null;
      }
    });

// Notify members when an existing booking becomes approved, or when someone
// else cancels it. Fixed-desk plan bookings share a deterministic notification
// document, so a bulk approval or a multi-day cancellation is represented by
// one message rather than one per working day.
//
// Both status changes live in this one trigger on purpose. A separate export
// would be a first-of-kind deploy, and the CI service account cannot set the
// Cloud Run invoker policy — that is how editOwnEvent and reviewEvent shipped
// unreachable on 2026-08-14. Extending an existing function keeps CI able to
// deploy this unaided.
exports.notifyBookingApproval = onDocumentUpdated(
    "bookings/{bookingId}",
    async (event) => {
      const before = event.data.before.data();
      const after = event.data.after.data();
      const bookingId = event.params.bookingId;

      if (before.status !== after.status && after.status === "approved") {
        // Synced partner days are reactivated by the hourly sync, silently.
        if (isSyncedPartnerDay(after)) return null;
        try {
          await notifyBookingApproved(after, bookingId);
        } catch (error) {
          console.error("Error notifying booking approval:", error);
        }
        return null;
      }

      const notice = getCancellationNotice(before, after);
      if (!notice) return null;

      try {
        await notifyBookingCancelled(after, bookingId, notice);
      } catch (error) {
        console.error("Error notifying booking cancellation:", error);
      }
      return null;
    });

const notifyEventReviewRequest = async (eventId, eventData) => {
  const eventTitle = eventData.title || eventData.name || "";
  const revision = getRevision(eventData);
  const subjectId = getNotificationSubjectId(eventId, revision, "pending");
  const [organizerName, admins] = await Promise.all([
    eventData.organizerDisplayName ?
      Promise.resolve(eventData.organizerDisplayName) :
      getMemberName(eventData.organizerId),
    db.collection("members").where("membershipType", "==", "admin").get(),
  ]);
  await notifyAdmins("event_pending_review", subjectId, {
    eventId,
    eventTitle,
    organizerName,
    revision,
    resubmittedFromStatus: eventData.resubmittedFromStatus || null,
    link: "/admin/events",
  }, admins.docs);
  const orgEn = organizerName || "A member";
  const orgVi = organizerName || "Một thành viên";
  try {
    await notifyAdminsPush(subjectId, {
      messages: {
        en: {
          title: "Event needs review",
          body: `${orgEn} submitted "${eventTitle}" for approval.`,
        },
        vi: {
          title: "Sự kiện cần được duyệt",
          body: `${orgVi} đã gửi "${eventTitle}" để duyệt.`,
        },
      },
      link: "/admin/events",
      type: "event_pending_review",
    }, admins.docs);
  } catch (pushError) {
    console.error("Error sending event review push:", pushError);
  }
};

// Notify admins when a member creates or resubmits an event for review.
exports.notifyEventPendingReview = onDocumentCreated(
    "events/{eventId}",
    async (event) => {
      const snap = event.data;
      if (!snap || snap.data().status !== "pending") return null;
      try {
        await notifyEventReviewRequest(event.params.eventId, snap.data());
      } catch (error) {
        console.error("Error notifying event review:", error);
      }
      return null;
    });

exports.notifyEventResubmission = onDocumentUpdated(
    "events/{eventId}",
    async (event) => {
      const before = event.data.before.data();
      const after = event.data.after.data();
      if (after.status !== "pending" ||
          !["approved", "rejected"].includes(before.status)) {
        return null;
      }
      try {
        await notifyEventReviewRequest(event.params.eventId, after);
      } catch (error) {
        console.error("Error notifying event resubmission:", error);
      }
      return null;
    });

// Notify event organizer when event status changes to approved or rejected.
exports.notifyEventStatusChange = onDocumentUpdated(
    {document: "events/{eventId}", secrets: ["EMAIL_PASS"]},
    async (event) => {
      const before = event.data.before.data();
      const after = event.data.after.data();

      // Only act on status transitions.
      if (before.status === after.status) return null;
      if (!["approved", "rejected"].includes(after.status)) return null;

      const eventId = event.params.eventId;
      const eventTitle = after.title || after.name || "";
      const isApproved = after.status === "approved";
      const rejectionReason = after.rejectionReason || "";
      const subjectId = getNotificationSubjectId(
          eventId, getRevision(after), after.status,
      );

      try {
        await createNotificationIfAbsent(
            after.organizerId,
            "event_status",
            subjectId,
            {
              eventId,
              eventTitle,
              status: after.status,
              rejectionReason,
              link: "/member/events",
            },
        );

        const memberDoc = await db.collection("members")
            .doc(after.organizerId).get();
        const member = memberDoc.exists ? memberDoc.data() : null;

        try {
          await notifyMemberPush(after.organizerId, {
            messages: {
              en: isApproved ? {
                title: "Event approved",
                body: `Your event "${eventTitle}" has been approved.`,
              } : {
                title: "Event not approved",
                body: rejectionReason ?
                  `Your event "${eventTitle}" was not approved: ` +
                    `${rejectionReason}` :
                  `Your event "${eventTitle}" was not approved.`,
              },
              vi: isApproved ? {
                title: "Sự kiện đã được duyệt",
                body: `Sự kiện "${eventTitle}" của bạn đã được duyệt.`,
              } : {
                title: "Sự kiện chưa được duyệt",
                body: rejectionReason ?
                  `Sự kiện "${eventTitle}" của bạn chưa được duyệt: ` +
                    `${rejectionReason}` :
                  `Sự kiện "${eventTitle}" của bạn chưa được duyệt.`,
              },
            },
            link: "/member/events",
            type: "event_status",
            subjectId,
          }, memberDoc);
        } catch (pushError) {
          console.error("Error sending event status push:", pushError);
        }
        // About the organizer's own submission, so it is always sent; it is
        // not a notification and no preference turns it off. Only a verified
        // Auth email receives it, so an unverified sign-up can't make the hub
        // mail someone else's address. A missing profile doesn't skip it.
        const recipient = process.env.EMAIL_USER ?
          await getVerifiedEmail(after.organizerId) :
          null;

        if (recipient) {
          const displayName = (member && member.displayName) || recipient;
          const fromName =
            process.env.EMAIL_FROM_NAME || "Da Nang Blockchain Hub";
          const appUrl =
            process.env.APP_URL || "https://app.danangblockchainhub.com";

          const subject = isApproved ?
            `Your event "${eventTitle}" has been approved` :
            `Your event "${eventTitle}" was not approved`;

          const bodyHtml = buildEventStatusEmail({
            isApproved, eventTitle, displayName, rejectionReason, appUrl,
          });

          try {
            await getTransporter().sendMail({
              from: {name: fromName, address: process.env.EMAIL_USER},
              to: recipient,
              subject,
              html: bodyHtml,
            });
            console.log("Event status email sent:", {
              to: recipient,
              eventId,
              status: after.status,
            });
          } catch (mailError) {
            console.error("[event-status-email] send failed:", {
              eventId,
              status: after.status,
            }, mailError);
          }
        }

        return null;
      } catch (error) {
        console.error("Error in notifyEventStatusChange:", error);
        return null;
      }
    });

// Existing participants need to know when a previously live event is taken down
// for revision and when that revision is approved or rejected. This is in-app
// only; organizer email/push remains owned by notifyEventStatusChange above.
exports.notifyEventRevisionParticipants = onDocumentUpdated(
    "events/{eventId}",
    async (event) => {
      const before = event.data.before.data();
      const after = event.data.after.data();
      // `everApproved` is set as part of an initial approval, so inspecting the
      // after snapshot would misclassify that first approval as a revision.
      // The prior snapshot is the source of truth; `before.status` also covers
      // legacy live events that predate the metadata field.
      const wasPreviouslyApproved = before.everApproved === true ||
          before.status === "approved";
      if (before.status === after.status || !wasPreviouslyApproved) return null;
      const transition = after.status;
      if (!["pending", "approved", "rejected"].includes(transition)) {
        return null;
      }

      const recipients = toIdList([
        ...toIdList(after.attendees), ...toIdList(after.waitlist),
      ]).filter((uid) => uid !== after.organizerId);
      if (!recipients.length) return null;

      const eventId = event.params.eventId;
      const revision = getRevision(after);
      const subjectId = getNotificationSubjectId(eventId, revision, transition);
      try {
        await Promise.all(recipients.map((userId) => createNotificationIfAbsent(
            userId, "event_revision", subjectId, {
              eventId,
              eventTitle: after.title || after.name || "",
              reviewStatus: transition,
              revision,
              link: "/member/events",
            },
        )));
      } catch (error) {
        console.error("Error notifying event revision participants:", error);
      }
      return null;
    });

/**
 * Notifies members just moved from an event's waitlist into its attendee
 * list — by the auto-promotion transaction below or by an admin's manual
 * `promoteFromWaitlist` call. Keying the subject id off the write's own
 * commit time (not bare eventId) lets a member promoted, later re-waitlisted,
 * and promoted again receive a second notification instead of having the
 * dedup marker from the first promotion silently swallow it.
 * @param {string} eventId Event document id
 * @param {Object} afterData Event data after the write
 * @param {string} updateTimeMillis Commit time of the write
 * @param {Array<string>} uids Newly promoted member uids
 * @return {Promise<void>}
 */
async function notifyWaitlistPromoted(
    eventId, afterData, updateTimeMillis, uids,
) {
  const subjectId = `${eventId}_${updateTimeMillis}`;
  const eventTitle = afterData.title || afterData.name || "";
  await Promise.all(uids.map(async (uid) => {
    await createNotificationIfAbsent(uid, "waitlist_promoted", subjectId, {
      eventId,
      eventTitle,
      link: "/member/events",
    });
    try {
      await notifyMemberPush(uid, {
        messages: {
          en: {
            title: "You're off the waitlist",
            body: `A spot opened up — you're now registered for ` +
              `"${eventTitle}".`,
          },
          vi: {
            title: "Bạn đã có chỗ",
            body: `Đã có chỗ trống — bạn đã được đăng ký "${eventTitle}".`,
          },
        },
        link: "/member/events",
        type: "waitlist_promoted",
        subjectId,
      });
    } catch (error) {
      console.error("Error sending waitlist promotion push:", error);
    }
  }));
}

// Auto-promote from waitlist when spots open
exports.autoPromoteWaitlist = onDocumentUpdated(
    "events/{eventId}",
    async (event) => {
      const before = event.data.before.data();
      const afterSnap = event.data.after;
      const after = afterSnap.data();

      // Spoof guard lives in getNewlyPromoted (functions/waitlist.js).
      const newlyPromoted = getNewlyPromoted(before, after);

      // Best-effort: a notification failure must never block the actual
      // promotion transaction below, which is the load-bearing behavior here.
      if (newlyPromoted.length > 0) {
        try {
          await notifyWaitlistPromoted(
              event.params.eventId,
              after,
              String(afterSnap.updateTime.toMillis()),
              newlyPromoted,
          );
        } catch (error) {
          console.error("Error notifying waitlist promotion:", error);
        }
      }

      // The snapshot decides only *whether* to look — someone left, so a spot
      // may have opened. It never decides how many to promote: the document can
      // have changed again since this snapshot, so attendees/waitlist/capacity
      // are re-read inside the transaction below. Keeping the guard here also
      // stops this function's own write from re-entering.
      const beforeAttendees = toIdList(before.attendees).length;
      const afterAttendees = toIdList(after.attendees).length;

      if (beforeAttendees <= afterAttendees) {
        return null;
      }

      const eventRef = db.collection("events").doc(event.params.eventId);

      try {
        const toPromote = await db.runTransaction(async (tx) => {
          const snapshot = await tx.get(eventRef);
          if (!snapshot.exists) return 0;

          const data = snapshot.data();
          // An event can move back to pending while this trigger is queued.
          // Registrations are frozen during review, so do not promote a
          // waitlisted member until the current revision is live again.
          if (data.status !== "approved") return 0;

          const attendees = toIdList(data.attendees);
          const waitlist = toIdList(data.waitlist);
          const capacity = data.capacity;

          if (!capacity || waitlist.length === 0) return 0;

          const availableSpots = capacity - attendees.length;
          if (availableSpots <= 0) return 0;

          const promoteCount = Math.min(availableSpots, waitlist.length);
          const promoted = waitlist.slice(0, promoteCount);

          tx.update(eventRef, {
            attendees: FieldValue.arrayUnion(...promoted),
            waitlist: waitlist.slice(promoteCount),
          });

          return promoteCount;
        });

        if (toPromote > 0) {
          console.log(
              `Auto-promoted ${toPromote} member(s) from waitlist ` +
              `for event ${event.params.eventId}`,
          );
        }

        return null;
      } catch (error) {
        console.error("Error auto-promoting waitlist:", error);
        return null;
      }
    });
