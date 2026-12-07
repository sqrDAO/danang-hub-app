const {FieldValue} = require("firebase-admin/firestore");
const {deskPlanLabel, isDeskPlan} = require("./bookingNotifications");
const {isSafeDocIdPart, toSafeSubjectId} = require("./docIds");
const {db} = require("./firebaseAdmin");
const {
  MONTHLY_DESK_HOURS,
  MONTHLY_HOURS_LIMIT_REASON,
} = require("./monthlyHours");
const {isSyncedPartnerDay} = require("./partnerDesks");
const {notifyAdminsPush, notifyMemberPush} = require("./push");
const {isPendingRenewal} = require("./renewals");
const {HUB_TIMEZONE} = require("./slotChecks");

/**
 * @param {Error} error Firestore write error
 * @return {boolean} True when a dedupe marker already exists
 */
function isAlreadyExistsError(error) {
  return error && (
    error.code === 6 ||
    error.code === "already-exists" ||
    String(error.message || "").includes("ALREADY_EXISTS")
  );
}

/**
 * Stores a notification only if the deterministic document is absent.
 * @param {string} userId Notification recipient uid
 * @param {string} type Notification type
 * @param {string} subjectId Event, booking, or plan identifier
 * @param {Object} data Notification payload
 * @return {Promise<boolean>} True when a new notification was created
 */
async function createNotificationIfAbsent(userId, type, subjectId, data) {
  // userId is part of the document id, and some callers take it from stored
  // lists (an event's attendees/waitlist), so it is checked like subjectId.
  if (!isSafeDocIdPart(userId)) {
    console.error("Unsafe notification user id; skipping", {
      userId: String(userId || "").slice(0, 200),
      type,
    });
    return false;
  }
  const safeSubjectId = toSafeSubjectId(subjectId);
  const notificationId = `${type}_${userId}_${safeSubjectId}`;
  try {
    await db.collection("notifications").doc(notificationId).create({
      ...data,
      userId,
      type,
      read: false,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    if (!isAlreadyExistsError(error)) {
      throw error;
    }
    return false;
  }
  return true;
}

/**
 * Writes a notification, re-surfacing it as unread if it already exists.
 *
 * Deliberately not createNotificationIfAbsent: that uses .create() and swallows
 * ALREADY_EXISTS, which is right for a once-per-subject event like approval but
 * wrong for cancellation. A fixed-desk plan can be cancelled in more than one
 * batch — three closure days now, the remaining days later — and the second
 * batch must still reach the member. Sharing the subject id keeps one batch
 * collapsed to a single message; the overwrite keeps later batches audible.
 * @param {string} userId Recipient member id
 * @param {string} type Notification type
 * @param {string} subjectId Booking or plan identifier
 * @param {Object} data Notification payload
 * @return {Promise<void>}
 */
async function upsertNotification(userId, type, subjectId, data) {
  const safeSubjectId = toSafeSubjectId(subjectId);
  const notificationId = `${type}_${userId}_${safeSubjectId}`;
  await db.collection("notifications").doc(notificationId).set({
    ...data,
    userId,
    type,
    read: false,
    createdAt: FieldValue.serverTimestamp(),
  });
}

/**
 * Sends the same notification to every current admin.
 * @param {string} type Notification type
 * @param {string} subjectId Event, booking, or plan identifier
 * @param {Object} data Notification payload
 * @param {Array<FirebaseFirestore.QueryDocumentSnapshot>} [adminDocs]
 * Previously fetched admin documents
 * @return {Promise<Array<boolean>>}
 */
async function notifyAdmins(type, subjectId, data, adminDocs) {
  const admins = adminDocs || (await db.collection("members")
      .where("membershipType", "==", "admin").get()).docs;
  const writes = admins.map((admin) =>
    createNotificationIfAbsent(admin.id, type, subjectId, data),
  );
  return Promise.all(writes);
}

/**
 * @param {string} amenityId Amenity document id
 * @return {Promise<string>} Amenity name or id when unavailable
 */
async function getAmenityName(amenityId) {
  const amenityDoc = await db.collection("amenities").doc(amenityId).get();
  const amenity = amenityDoc.exists ? amenityDoc.data() : null;
  return amenity && amenity.name ? amenity.name : amenityId;
}

/**
 * @param {string} memberId Member document id
 * @return {Promise<string>} Member display name or empty string when missing
 */
async function getMemberName(memberId) {
  const memberDoc = await db.collection("members").doc(memberId).get();
  const member = memberDoc.exists ? memberDoc.data() : null;
  if (!member) return "";
  return member.displayName || member.email || "";
}

/**
 * @param {Object} booking Booking Firestore document data
 * @param {string} bookingId Booking document id
 * @return {string} Stable id for a booking or its fixed-desk plan
 */
function getBookingSubjectId(booking, bookingId) {
  const planGroupId = booking && booking.planGroupId;
  if (isSafeDocIdPart(planGroupId)) return planGroupId;
  if (planGroupId) {
    console.error("Unsafe planGroupId on booking; falling back to bookingId", {
      bookingId,
      planGroupId: String(planGroupId).slice(0, 200),
    });
  }
  return bookingId;
}

/**
 * @param {Object} booking Booking Firestore document data
 * @param {string} bookingId Booking document id
 * @return {Promise<void>}
 */
async function notifyPendingBookingReview(booking, bookingId) {
  const [amenityName, memberName, admins] = await Promise.all([
    getAmenityName(booking.amenityId),
    getMemberName(booking.memberId),
    db.collection("members").where("membershipType", "==", "admin").get(),
  ]);
  const subjectId = getBookingSubjectId(booking, bookingId);
  await notifyAdmins("booking_pending_review", subjectId, {
    bookingId,
    amenityName,
    memberName,
    planType: booking.planType || "standard",
    isRenewal: isPendingRenewal(booking),
    link: "/admin/bookings",
  }, admins.docs);
  const isPlan = isDeskPlan(booking.planType);
  const plan = deskPlanLabel(booking.planType);
  const requesterName = memberName || "A member";
  const requesterNameVi = memberName || "Một thành viên";
  const action = isPendingRenewal(booking) ?
    {en: "asked to renew", vi: "đã yêu cầu gia hạn"} :
    {en: "requested", vi: "đã yêu cầu"};
  const reviewBodyEn = isPlan ?
    `${requesterName} ${action.en} a ${plan.en} plan for "${amenityName}".` :
    `${requesterName} requested "${amenityName}".`;
  const reviewBodyVi = isPlan ?
    `${requesterNameVi} ${action.vi} gói ${plan.vi} cho "${amenityName}".` :
    `${requesterNameVi} đã yêu cầu "${amenityName}".`;
  try {
    await notifyAdminsPush(subjectId, {
      messages: {
        en: {title: "Booking needs review", body: reviewBodyEn},
        vi: {title: "Đặt chỗ cần duyệt", body: reviewBodyVi},
      },
      link: "/admin/bookings",
      type: "booking_pending_review",
    }, admins.docs);
  } catch (error) {
    console.error("Error sending booking review push:", error);
  }
}

/**
 * @param {Object} booking Booking Firestore document data
 * @param {string} bookingId Booking document id
 * @return {Promise<void>}
 */
async function notifyBookingApproved(booking, bookingId) {
  const amenityName = await getAmenityName(booking.amenityId);
  const subjectId = getBookingSubjectId(booking, bookingId);
  await createNotificationIfAbsent(
      booking.memberId,
      "booking_approved",
      subjectId,
      {
        bookingId,
        amenityName,
        planType: booking.planType || "standard",
        link: "/member/bookings",
      },
  );
  try {
    const isPlan = isDeskPlan(booking.planType);
    const plan = deskPlanLabel(booking.planType);
    await notifyMemberPush(booking.memberId, {
      messages: {
        en: {
          title: "Booking approved",
          body: isPlan ?
            `Your ${plan.en} plan for "${amenityName}" has been approved.` :
            `Your booking for "${amenityName}" has been approved.`,
        },
        vi: {
          title: "Đặt chỗ đã được duyệt",
          body: isPlan ?
            `Gói ${plan.vi} cho "${amenityName}" đã được duyệt.` :
            `Đặt chỗ "${amenityName}" của bạn đã được duyệt.`,
        },
      },
      link: "/member/bookings",
      type: "booking_approved",
      subjectId,
    });
  } catch (error) {
    console.error("Error sending booking approval push:", error);
  }
}

/**
 * Push copy for a booking cancelled by the monthly desk-hours limit.
 * @param {string} amenityName Resolved amenity name
 * @param {Object} notice Result of getCancellationNotice
 * @return {Object} {en, vi} title/body pair
 */
function getMonthlyLimitPushMessages(amenityName, notice) {
  const left = formatHours(notice.limitHoursLeft || 0);
  const month = formatMonth(notice.limitMonth);
  return {
    en: {
      title: "Booking cancelled",
      body: `Your booking for "${amenityName}" goes over your ` +
        `${MONTHLY_DESK_HOURS} desk hours for ${month} (${left}h left).`,
    },
    vi: {
      title: "Đặt chỗ đã bị huỷ",
      body: `Đặt chỗ "${amenityName}" vượt quá ${MONTHLY_DESK_HOURS} giờ ` +
        `bàn của bạn trong tháng ${month} (còn ${left} giờ).`,
    },
  };
}

/**
 * @param {?string} key Hub month, "YYYY-MM"
 * @return {string} "MM/YYYY", or "" when missing
 */
function formatMonth(key) {
  if (typeof key !== "string" || !/^\d{4}-\d{2}$/.test(key)) return "";
  const [year, month] = key.split("-");
  return `${month}/${year}`;
}

/**
 * @param {number} hours Hours, possibly fractional
 * @return {string} Up to one decimal, no trailing ".0"
 */
function formatHours(hours) {
  return String(Math.round(hours * 10) / 10);
}

/**
 * Push copy for a rejected Fixed Desk renewal, with the admin's reason.
 * @param {string} amenityName Resolved amenity name
 * @param {Object} notice Result of getCancellationNotice
 * @return {Object} {en, vi} title/body pair
 */
function getRenewalRejectedPushMessages(amenityName, notice) {
  const unavailable = notice.reason === "renewal-unavailable" ?
    {en: " The desk is no longer free on those days.",
      vi: " Bàn không còn trống vào những ngày đó."} :
    null;
  const why = notice.rejectionReason ? ` ${notice.rejectionReason}` : "";
  return {
    en: {
      title: "Renewal not approved",
      body: `Your fixed desk renewal for "${amenityName}" ` +
        `was not approved.${unavailable ? unavailable.en : why}`,
    },
    vi: {
      title: "Gia hạn không được duyệt",
      body: `Yêu cầu gia hạn bàn cố định "${amenityName}" ` +
        `không được duyệt.${unavailable ? unavailable.vi : why}`,
    },
  };
}

/**
 * Push copy for a cancellation, in both locales.
 * @param {string} amenityName Resolved amenity name
 * @param {Object} notice Result of getCancellationNotice
 * @return {Object} {en, vi} title/body pair
 */
function getCancellationPushMessages(amenityName, notice) {
  if (notice.reason === MONTHLY_HOURS_LIMIT_REASON) {
    return getMonthlyLimitPushMessages(amenityName, notice);
  }
  if (notice.isRenewalRejection) {
    return getRenewalRejectedPushMessages(amenityName, notice);
  }
  const key = `${notice.isPlan ? "plan" : "booking"}` +
    `${notice.isHubClosure ? "Closure" : ""}`;
  const plan = deskPlanLabel(notice.planType);
  const bodies = {
    booking: {
      en: `Your booking for "${amenityName}" has been cancelled.`,
      vi: `Đặt chỗ "${amenityName}" của bạn đã bị huỷ.`,
    },
    bookingClosure: {
      en: `Your booking for "${amenityName}" has been cancelled — ` +
        "the Hub is closed on that date.",
      vi: `Đặt chỗ "${amenityName}" của bạn đã bị huỷ — ` +
        "Hub đóng cửa vào ngày đó.",
    },
    plan: {
      en: `Some days of your ${plan.en} plan for "${amenityName}" ` +
        "have been cancelled.",
      vi: `Một số ngày trong gói ${plan.vi} cho "${amenityName}" ` +
        "đã bị huỷ.",
    },
    planClosure: {
      en: `Some days of your ${plan.en} plan for "${amenityName}" ` +
        "have been cancelled — the Hub is closed.",
      vi: `Một số ngày trong gói ${plan.vi} cho "${amenityName}" ` +
        "đã bị huỷ — Hub đóng cửa.",
    },
  };
  return {
    en: {title: "Booking cancelled", body: bodies[key].en},
    vi: {title: "Đặt chỗ đã bị huỷ", body: bodies[key].vi},
  };
}

/**
 * A synced partner desk keeps one planGroupId for the whole membership, so a
 * second detach months later would reuse the first one's push dedupe marker
 * and go unsent. Its cancellations are keyed per hub day of the cancellation
 * instead; every other booking keeps its plan or booking subject.
 * @param {Object} booking Booking document data
 * @param {string} bookingId Booking document id
 * @return {string} Notification subject id
 */
function getCancellationSubjectId(booking, bookingId) {
  const subjectId = getBookingSubjectId(booking, bookingId);
  if (!isSyncedPartnerDay(booking)) return subjectId;
  const day = new Intl.DateTimeFormat("en-CA", {timeZone: HUB_TIMEZONE})
      .format(new Date()).replace(/-/g, "");
  return `${subjectId}_${day}`;
}

/**
 * Tells a member that someone else cancelled their booking. Fixed-desk plans
 * collapse to one message via the shared planGroupId subject, so cancelling
 * three days of a plan notifies once.
 * @param {Object} booking Booking document data after the write
 * @param {string} bookingId Booking document id
 * @param {Object} notice Result of getCancellationNotice
 * @return {Promise<void>}
 */
async function notifyBookingCancelled(booking, bookingId, notice) {
  const amenityName = await getAmenityName(booking.amenityId);
  const subjectId = getCancellationSubjectId(booking, bookingId);
  await upsertNotification(
      booking.memberId,
      "booking_cancelled",
      subjectId,
      {
        bookingId,
        amenityName,
        planType: booking.planType || "standard",
        cancelledReason: notice.reason,
        isHubClosure: notice.isHubClosure,
        rejectionReason: notice.rejectionReason,
        limitHoursLeft: notice.limitHoursLeft,
        limitMonth: notice.limitMonth,
        limitHours: MONTHLY_DESK_HOURS,
        link: "/member/bookings",
      },
  );
  try {
    await notifyMemberPush(booking.memberId, {
      messages: getCancellationPushMessages(amenityName, notice),
      link: "/member/bookings",
      type: "booking_cancelled",
      subjectId,
    });
  } catch (error) {
    console.error("Error sending booking cancellation push:", error);
  }
}

module.exports = {
  createNotificationIfAbsent,
  getMemberName,
  notifyAdmins,
  notifyBookingApproved,
  notifyBookingCancelled,
  notifyPendingBookingReview,
};
