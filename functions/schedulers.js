const {FieldValue, Timestamp} = require("firebase-admin/firestore");
const {HttpsError, onCall} = require("firebase-functions/v2/https");
const {onSchedule} = require("firebase-functions/v2/scheduler");
const {toIdList} = require("./docIds");
const {db} = require("./firebaseAdmin");
const {HUB_UTC_OFFSET_HOURS} = require("./hubClosures");
const {createNotificationIfAbsent} = require("./notifications");
const {
  bookingsToCancel,
  isSyncedPartnerDay,
  partnerDeskDays,
  partnerDeskPlanGroupId,
  planPartnerDeskSync,
} = require("./partnerDesks");
const {notifyMemberPush, sendPushToMembers} = require("./push");
const {
  RENEWAL_EXPIRED_REASON,
  isPendingRenewal,
  plansEndingSoon,
} = require("./renewals");
const {requireAdmin} = require("./requireAdmin");
const {HUB_TIMEZONE} = require("./slotChecks");

/**
 * Get start-of-day timestamp for today in hub timezone (Asia/Ho_Chi_Minh).
 * Bookings with startTime before this have a booking date that has passed.
 * @return {Timestamp}
 */
function getStartOfTodayHubTimezone() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: HUB_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parseInt(parts.find((p) => p.type === "year").value, 10);
  const month = parseInt(parts.find((p) => p.type === "month").value, 10) - 1;
  const day = parseInt(parts.find((p) => p.type === "day").value, 10);
  const midnightUtc = Date.UTC(year, month, day, 0, 0, 0, 0);
  const startOfTodayVN = new Date(
      midnightUtc - HUB_UTC_OFFSET_HOURS * 60 * 60 * 1000,
  );
  return Timestamp.fromDate(startOfTodayVN);
}

/**
 * What the sweep writes to an expired booking. A renewal day nobody approved
 * did not happen, so it is cancelled rather than marked completed.
 * @param {Object} booking Booking data
 * @return {Object} Update payload
 */
function sweepPayload(booking) {
  const updatedAt = new Date().toISOString();
  if (isPendingRenewal(booking)) {
    return {
      status: "cancelled", cancelledReason: RENEWAL_EXPIRED_REASON, updatedAt,
    };
  }
  return {
    status: "completed", checkOutTime: FieldValue.serverTimestamp(), updatedAt,
  };
}

/**
 * Collect the docs one sweep query matches into the shared completion map.
 * Isolated per step: a step that throws must not cost us the other steps'
 * work, so failures are recorded and reported by the caller rather than
 * propagated here. Silently swallowing them is what let this sweep fail
 * unnoticed from the initial commit until 2026-08-26.
 *
 * @param {Map} toComplete docPath -> update payload, mutated in place
 * @param {Array} failures step labels that threw, mutated in place
 * @param {string} label human-readable step name, used in logs
 * @param {Function} buildQuery returns the Firestore query to run
 * @return {Promise<number>} how many docs this step contributed
 */
async function collectSweepStep(toComplete, failures, label, buildQuery) {
  try {
    const snapshot = await buildQuery().get();
    snapshot.forEach((doc) => {
      toComplete.set(doc.ref.path, sweepPayload(doc.data()));
    });
    return snapshot.size;
  } catch (error) {
    failures.push(label);
    console.error(`Auto checkout step "${label}" failed:`, error);
    return 0;
  }
}

/**
 * Commit the collected completions in batches.
 *
 * @param {Map} toComplete docPath -> update payload
 * @return {Promise<void>}
 */
async function commitSweep(toComplete) {
  const paths = Array.from(toComplete.keys());
  const updates = Array.from(toComplete.values());
  const batchSize = 500;
  for (let i = 0; i < paths.length; i += batchSize) {
    const batch = db.batch();
    paths.slice(i, i + batchSize).forEach((path, idx) => {
      batch.update(db.doc(path), updates[i + idx]);
    });
    await batch.commit();
  }
}

/**
 * Load everything planPartnerDeskSync needs. Bookings come from one
 * single-field range query (auto-indexed; CI does not deploy composite
 * indexes), filtered in memory.
 * @param {Timestamp} startOfToday Hub midnight today
 * @return {Promise<Object>} Planner input, minus days
 */
async function loadPartnerDeskState(startOfToday) {
  const [members, partners, amenities, bookings] = await Promise.all([
    db.collection("members").where("partnerId", "!=", null).get(),
    db.collection("partners").get(),
    db.collection("amenities").get(),
    db.collection("bookings").where("startTime", ">=", startOfToday).get(),
  ]);
  return {
    members: members.docs.map((d) => ({
      id: d.id, partnerId: d.get("partnerId"),
    })),
    partners: partners.docs.map((d) => ({id: d.id, ...d.data()})),
    amenities: new Map(amenities.docs.map((d) => [d.id, d.data()])),
    bookings: bookings.docs.map((d) => ({
      id: d.id, updateTime: d.updateTime, ...d.data(),
    })),
  };
}

// Firestore error codes a sync write may hit when the snapshot it planned
// from is out of date. They are expected, not failures.
const STALE_WRITE_CODES = [
  5, // NOT_FOUND: the booking was deleted
  6, // ALREADY_EXISTS: a retried or overlapping run created the day
  9, // FAILED_PRECONDITION: the booking changed since it was read
];

/**
 * Data for a new synced partner day.
 * @param {Object} b Planned booking from planPartnerDeskSync
 * @param {string} now ISO timestamp
 * @return {Object} Booking document data
 */
function partnerDayData(b, now) {
  return {
    memberId: b.memberId,
    amenityId: b.amenityId,
    partnerId: b.partnerId,
    startTime: Timestamp.fromDate(b.startTime),
    endTime: Timestamp.fromDate(b.endTime),
    status: "approved",
    planType: "partner-desk",
    planGroupId: partnerDeskPlanGroupId(b.memberId),
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Keep partner members booked on their partner's desk (see partnerDesks.js).
 * Days are written approved and send no approval notice (an hourly rolling
 * window would otherwise keep pushing one); a detach still notifies through
 * the cancellation path.
 *
 * Writes go through a BulkWriter, each on its own: updates carry the read's
 * update time as a precondition, so a check-in or a member's own cancel made
 * after the read is never overwritten, and one stale write skips just itself.
 * @param {Object} state Output of loadPartnerDeskState
 * @param {Timestamp} startOfToday Hub midnight today
 * @return {Promise<Object>} Counts of written and skipped days
 */
async function syncPartnerDesks(state, startOfToday) {
  const nowMs = Date.now();
  const days = partnerDeskDays(startOfToday.toMillis(), nowMs);
  const {create, reactivate, cancel, blocked} =
    planPartnerDeskSync({...state, days, nowMs});
  const now = new Date().toISOString();
  const readTimes = new Map(state.bookings.map((b) => [b.id, b.updateTime]));
  const ref = (id) => db.collection("bookings").doc(id);
  // blocked: day ids held by a doc the sync does not own, so never written.
  const counts = {
    created: 0, reactivated: 0, cancelled: 0, skipped: 0,
    blocked: blocked.length,
  };
  if (blocked.length > 0) {
    console.warn("Partner desk days blocked by docs the sync does not own", {
      ids: blocked,
    });
  }
  const unexpected = [];
  const track = (key) => (promise) => promise.then(
      () => counts[key]++,
      (error) => STALE_WRITE_CODES.includes(error.code) ?
        counts.skipped++ : unexpected.push(error));

  const writer = db.bulkWriter();
  writer.onWriteError((error) =>
    !STALE_WRITE_CODES.includes(error.code) && error.failedAttempts < 3);
  const pending = [
    ...cancel.map(({id, reason}) => track("cancelled")(writer.update(ref(id), {
      status: "cancelled", cancelledReason: reason, updatedAt: now,
    }, {lastUpdateTime: readTimes.get(id)}))),
    // A reactivated day is rewritten as planned now (hours, partner), keeping
    // only its original createdAt.
    ...reactivate.map((b) => {
      const day = partnerDayData(b, now);
      delete day.createdAt;
      return track("reactivated")(writer.update(ref(b.id), {
        ...day, cancelledReason: FieldValue.delete(),
      }, {lastUpdateTime: readTimes.get(b.id)}));
    }),
    ...create.map((b) => track("created")(
        writer.create(ref(b.id), partnerDayData(b, now)))),
  ];
  await writer.close();
  await Promise.all(pending);
  if (unexpected.length > 0) throw unexpected[0];
  return counts;
}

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

/**
 * Remind members 3 days before an approved Fixed Desk plan ends, unless they
 * have renewed. Deduped per plan, so the hourly run reminds once.
 * @param {Object} state Output of loadPartnerDeskState (shared snapshot)
 * @param {Timestamp} startOfToday Hub midnight today
 * @return {Promise<number>} Plans checked
 */
async function remindEndingFixedDesks(state, startOfToday) {
  const ending = plansEndingSoon(
      state.bookings, startOfToday.toMillis(), Date.now());
  await Promise.all(ending.map((plan) => remindEndingPlan(state, plan)));
  return ending.length;
}

/**
 * One plan's ending reminder: in-app notice, then push if it was new.
 * @param {Object} state Output of loadPartnerDeskState
 * @param {Object} plan Entry from plansEndingSoon
 * @return {Promise<void>}
 */
async function remindEndingPlan(state, plan) {
  const amenity = state.amenities.get(plan.amenityId);
  const amenityName = (amenity && amenity.name) || "your desk";
  const endDate = formatHubDay(plan.lastDayStart);
  const created = await createNotificationIfAbsent(
      plan.memberId, "fixed_desk_ending", plan.planGroupId,
      {amenityName, endDate, link: "/member/bookings"},
  );
  if (created === false) return;
  try {
    await notifyMemberPush(plan.memberId, {
      messages: {
        en: {
          title: "Fixed desk ending soon",
          body: `Your fixed desk plan for "${amenityName}" ends on ` +
            `${endDate}. Renew it from your bookings.`,
        },
        vi: {
          title: "Gói bàn cố định sắp kết thúc",
          body: `Gói bàn cố định "${amenityName}" kết thúc ngày ` +
            `${endDate}. Gia hạn trong mục đặt chỗ.`,
        },
      },
      link: "/member/bookings",
      type: "fixed_desk_ending",
      subjectId: plan.planGroupId,
    });
  } catch (error) {
    console.error("Error sending fixed desk ending push:", error);
  }
}

/**
 * @param {number} ms Epoch ms
 * @return {string} DD/MM/YYYY on the hub calendar
 */
function formatHubDay(ms) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: HUB_TIMEZONE, day: "2-digit", month: "2-digit", year: "numeric",
  }).format(new Date(ms));
}

// Auto check-out expired bookings + auto-complete past-day bookings, then
// sync Partner Desk days. The sync rides on this schedule because a new
// scheduled function is a first-of-kind deploy CI cannot do.
//
// Every step runs independently and the commit runs on whatever was
// collected, so one broken query degrades the sweep instead of cancelling
// it. The handler rethrows at the end: a partial sweep must show up as a
// failed run in Cloud Scheduler, not as a success that quietly did nothing.
exports.autoCheckoutExpiredBookings = onSchedule(
    {schedule: "every 1 hours", timeoutSeconds: 300},
    async () => {
      const now = Timestamp.now();
      const oneHourAgo = Timestamp.fromMillis(
          now.toMillis() - 60 * 60 * 1000,
      );
      const startOfToday = getStartOfTodayHubTimezone();
      const bookings = db.collection("bookings");

      const toComplete = new Map(); // docPath -> update data
      const failures = [];

      // 1. Checked-in bookings past their end time: auto check-out
      await collectSweepStep(
          toComplete, failures, "expired checked-in", () => bookings
              .where("status", "==", "checked-in")
              .where("endTime", "<=", oneHourAgo),
      );

      // 2. Any pending/approved booking whose end time has passed:
      //    auto-complete. Covers past days AND same-day expired slots.
      for (const status of ["pending", "approved"]) {
        await collectSweepStep(
            toComplete, failures, `expired ${status}`, () => bookings
                .where("status", "==", status)
                .where("endTime", "<=", now),
        );
      }

      // 3. Past-day checked-in bookings not caught by step 1
      //    (endTime within last hour but startTime before today)
      await collectSweepStep(
          toComplete, failures, "past-day checked-in", () => bookings
              .where("status", "==", "checked-in")
              .where("startTime", "<", startOfToday),
      );

      let commitFailure = null;
      try {
        await commitSweep(toComplete);
        // Logged on every run, zero included: a sweep that stops reporting
        // is the signal that it has broken again.
        console.log(`Auto-completed ${toComplete.size} past/expired`);
      } catch (error) {
        commitFailure = error;
        console.error("Auto checkout commit failed:", error);
      }

      // One read of future bookings, members, partners and amenities serves
      // both desk-plan steps below.
      let deskState = null;
      try {
        deskState = await loadPartnerDeskState(startOfToday);
      } catch (error) {
        failures.push("desk plan state");
        console.error("Loading desk plan state failed:", error);
      }

      if (deskState) {
        try {
          const counts = await syncPartnerDesks(deskState, startOfToday);
          console.log("Partner desk sync", counts);
        } catch (error) {
          failures.push("partner desk sync");
          console.error("Partner desk sync failed:", error);
        }

        try {
          const ending = await remindEndingFixedDesks(deskState, startOfToday);
          console.log(`Fixed desk ending reminders checked ${ending} plan(s)`);
        } catch (error) {
          failures.push("fixed desk reminders");
          console.error("Fixed desk reminders failed:", error);
        }
      }

      if (commitFailure) throw commitFailure;
      if (failures.length > 0) {
        throw new Error(
            `Auto checkout steps failed: ${failures.join(", ")}`,
        );
      }
      return null;
    });

// Remove expired browser push dedupe markers. The markers also carry
// expiresAt so a Firestore TTL policy can be enabled later as defense in depth.
exports.cleanupPushNotificationMarkers = onSchedule(
    "every 24 hours",
    async () => {
      try {
        let deletedCount = 0;
        let batches = 0;
        const maxBatches = 10;

        while (batches < maxBatches) {
          const expiredMarkers = await db.collection("push_notifications")
              .where("expiresAt", "<=", Timestamp.now())
              .limit(500)
              .get();

          if (expiredMarkers.empty) break;

          const batch = db.batch();
          expiredMarkers.docs.forEach((doc) => batch.delete(doc.ref));
          await batch.commit();

          deletedCount += expiredMarkers.size;
          batches++;
        }

        if (deletedCount > 0) {
          console.log(`Deleted ${deletedCount} push notification markers`);
        }

        return null;
      } catch (error) {
        console.error("Error cleaning push notification markers:", error);
        return null;
      }
    });

/**
 * Formats an event start as a hub-timezone 24h clock time (e.g. "18:00").
 * @param {*} date Firestore Timestamp, Date, or date-like value
 * @return {string} HH:mm in Asia/Ho_Chi_Minh, or "" when unparseable
 */
function formatHubTime(date) {
  const asDate = date && typeof date.toDate === "function" ?
    date.toDate() :
    new Date(date);
  if (Number.isNaN(asDate.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: HUB_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(asDate);
}

/**
 * Splits members into reminder segments for one event. Members who opted out
 * via preferences.eventReminders are dropped entirely.
 * @param {Array<FirebaseFirestore.QueryDocumentSnapshot>} memberDocs Members
 * @param {Array<string>} attendees Event attendee uids
 * @param {Array<string>} waitlist Event waitlist uids (order is position)
 * @return {Object} {attendee, waitlisted, other} arrays of member docs
 */
function segmentReminderRecipients(memberDocs, attendees, waitlist) {
  const attendeeSet = new Set(attendees);
  const waitlistSet = new Set(waitlist);
  const segments = {attendee: [], waitlisted: [], other: []};
  memberDocs.forEach((doc) => {
    const prefs = doc.data().preferences || {};
    if (prefs.eventReminders === false) return;
    if (attendeeSet.has(doc.id)) segments.attendee.push(doc);
    else if (waitlistSet.has(doc.id)) segments.waitlisted.push(doc);
    else segments.other.push(doc);
  });
  return segments;
}

/**
 * Builds the localized push copy for one segment of one event.
 * @param {string} segment "attendee" | "waitlisted" | "other"
 * @param {Object} ctx {title, time, taken, capacity, position}
 * @return {Object} Locale-keyed {title, body} map
 */
function buildReminderMessages(segment, ctx) {
  const {title, time, taken, capacity, position} = ctx;
  if (segment === "attendee") {
    return {
      en: {title: "Event tomorrow",
        body: `${title} starts tomorrow at ${time}.`},
      vi: {title: "Sự kiện ngày mai",
        body: `${title} bắt đầu vào ngày mai lúc ${time}.`},
    };
  }
  if (segment === "waitlisted") {
    return {
      en: {title: "Event tomorrow",
        body: `You're #${position} on the waitlist for ${title}.`},
      vi: {title: "Sự kiện ngày mai",
        body: `Bạn đang ở vị trí #${position} trong danh sách chờ ${title}.`},
    };
  }
  // A full event has no spots to advertise — point at the waitlist instead,
  // or the copy contradicts itself ("spots open ... 50 of 50 spots taken").
  if (capacity && taken >= capacity) {
    return {
      en: {title: "Event tomorrow — waitlist open",
        body: `${title} starts tomorrow at ${time}. ` +
          `All ${capacity} spots are taken — join the waitlist.`},
      vi: {title: "Sự kiện ngày mai — còn danh sách chờ",
        body: `${title} bắt đầu vào ngày mai lúc ${time}. ` +
          `Đã kín ${capacity} chỗ — tham gia danh sách chờ.`},
    };
  }
  const spotsEn = capacity ? ` ${taken} of ${capacity} spots taken.` : "";
  const spotsVi = capacity ? ` Đã nhận ${taken}/${capacity} chỗ.` : "";
  return {
    en: {title: "Event tomorrow — spots open",
      body: `${title} starts tomorrow at ${time}.${spotsEn} Register now.`},
    vi: {title: "Sự kiện ngày mai — còn chỗ",
      body: `${title} bắt đầu vào ngày mai lúc ${time}.` +
        `${spotsVi} Đăng ký ngay.`},
  };
}

/**
 * Delivers in-app + push reminders to one segment for one event.
 * @param {string} segment "attendee" | "waitlisted" | "other"
 * @param {Array<FirebaseFirestore.QueryDocumentSnapshot>} docs Segment members
 * @param {Object} ctx {eventId, title, time, taken, capacity, waitlist}
 * @return {Promise<number>} Count of members newly notified in-app
 */
async function deliverReminderSegment(segment, docs, ctx) {
  if (!docs.length) return 0;
  const created = await Promise.all(docs.map((doc) => {
    const position = segment === "waitlisted" ?
      ctx.waitlist.indexOf(doc.id) + 1 :
      null;
    return createNotificationIfAbsent(doc.id, "event_reminder", ctx.eventId, {
      eventId: ctx.eventId,
      eventTitle: ctx.title,
      eventTime: ctx.time,
      segment,
      attendeeCount: ctx.taken,
      capacity: ctx.capacity || null,
      waitlistPosition: position,
      link: "/member/events",
    });
  }));

  // Push copy differs per segment, and a waitlisted member's position differs
  // per member, so waitlisted push is sent one member at a time. The other two
  // segments share copy and go out as a single locale-grouped batch each.
  try {
    if (segment === "waitlisted") {
      for (const doc of docs) {
        await sendPushToMembers([doc], {
          messages: buildReminderMessages(segment, {
            ...ctx, position: ctx.waitlist.indexOf(doc.id) + 1,
          }),
          link: "/member/events",
          type: "event_reminder",
          subjectId: ctx.eventId,
        });
      }
    } else {
      await sendPushToMembers(docs, {
        messages: buildReminderMessages(segment, ctx),
        link: "/member/events",
        type: "event_reminder",
        subjectId: ctx.eventId,
      });
    }
  } catch (pushError) {
    console.error("Error sending event reminder push:", pushError);
  }
  return created.filter(Boolean).length;
}

// Remind every member about approved events starting in ~24h, so people who
// have not registered still hear about it in time to join or waitlist.
// Members who set preferences.eventReminders = false are excluded.
exports.sendEventReminders = onSchedule(
    "every 1 hours",
    async () => {
      try {
        const now = Timestamp.now();
        const in24Hours = Timestamp.fromMillis(
            now.toMillis() + 24 * 60 * 60 * 1000,
        );
        const in25Hours = Timestamp.fromMillis(
            now.toMillis() + 25 * 60 * 60 * 1000,
        );

        // Status is filtered below rather than in the query: adding an
        // equality on `status` to this range needs a composite
        // (status ASC, date ASC) index, and firestore.indexes.json only has
        // (status ASC, date DESC). Index deploys are manual-as-owner, so a
        // query-only change would fail in prod until someone deployed it.
        const upcomingEvents = await db.collection("events")
            .where("date", ">=", in24Hours)
            .where("date", "<=", in25Hours)
            .get();

        const approved = upcomingEvents.docs
            .filter((doc) => doc.data().status === "approved");
        if (!approved.length) {
          console.log("No approved events in the reminder window");
          return null;
        }

        const memberDocs = (await db.collection("members").get()).docs;
        let notifiedCount = 0;

        for (const eventDoc of approved) {
          // Per event: one event that fails must not cost the others in this
          // hour their reminder (the window never comes round again).
          try {
            const eventData = eventDoc.data();
            const attendees = toIdList(eventData.attendees);
            const waitlist = toIdList(eventData.waitlist);
            const ctx = {
              eventId: eventDoc.id,
              title: eventData.title || eventData.name || "",
              time: formatHubTime(eventData.date),
              taken: attendees.length,
              capacity: eventData.capacity || null,
              waitlist,
            };

            const segments = segmentReminderRecipients(
                memberDocs, attendees, waitlist,
            );
            for (const segment of ["attendee", "waitlisted", "other"]) {
              notifiedCount += await deliverReminderSegment(
                  segment, segments[segment], ctx,
              );
            }

            console.log(`Event reminder sent for ${ctx.title}`, {
              eventId: ctx.eventId,
              attendees: segments.attendee.length,
              waitlisted: segments.waitlisted.length,
              other: segments.other.length,
            });
          } catch (error) {
            console.error("Error sending reminders for one event:", {
              eventId: eventDoc.id,
              error,
            });
          }
        }

        console.log(`Reminded ${notifiedCount} members across ` +
          `${approved.length} events`);
        return null;
      } catch (error) {
        console.error("Error sending event reminders:", error);
        return null;
      }
    });
