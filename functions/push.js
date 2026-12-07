const {FieldValue, Timestamp} = require("firebase-admin/firestore");
const {getMessaging} = require("firebase-admin/messaging");
const {toSafeSubjectId} = require("./docIds");
const {db} = require("./firebaseAdmin");
const {decideMemberMarkers, getPushTokens} = require("./pushTokens");

const PUSH_MARKER_TTL_DAYS = 90;
const PUSH_MARKER_TTL_MS = PUSH_MARKER_TTL_DAYS * 24 * 60 * 60 * 1000;
const PUSH_MARKER_PENDING_MS = 10 * 60 * 1000;

/**
 * @param {string} recipientId Member document id
 * @param {string} type Notification type
 * @param {string} subjectId Stable booking or plan identifier
 * @return {FirebaseFirestore.DocumentReference}
 */
function getPushMarkerRef(recipientId, type, subjectId) {
  const safeSubjectId = toSafeSubjectId(subjectId, "default");
  const markerId = `${type}_${recipientId}_${safeSubjectId}`;
  return db.collection("push_notifications").doc(markerId);
}

/**
 * @param {string} recipientId Member document id
 * @param {string} type Notification type
 * @param {string} subjectId Stable booking or plan identifier
 * @return {Promise<boolean>} True when this execution reserved the push send
 */
async function reservePushRecipient(recipientId, type, subjectId) {
  const markerRef = getPushMarkerRef(recipientId, type, subjectId);
  let reserved = false;
  await db.runTransaction(async (transaction) => {
    // Firestore may rerun this callback after contention.
    reserved = false;
    const markerDoc = await transaction.get(markerRef);
    const now = Date.now();

    if (markerDoc.exists) {
      const marker = markerDoc.data();
      const pendingUntil = marker && marker.pendingUntil ?
        marker.pendingUntil.toMillis() :
        0;
      if (marker.status !== "pending" || pendingUntil > now) {
        return;
      }
    }

    transaction.set(markerRef, {
      recipientId,
      type,
      subjectId: subjectId || "",
      status: "pending",
      createdAt: markerDoc.exists ?
        markerDoc.data().createdAt || FieldValue.serverTimestamp() :
        FieldValue.serverTimestamp(),
      pendingUntil: Timestamp.fromMillis(now + PUSH_MARKER_PENDING_MS),
      expiresAt: Timestamp.fromMillis(now + PUSH_MARKER_TTL_MS),
    }, {merge: true});
    reserved = true;
  });
  return reserved;
}

/**
 * Marks a reserved dedupe marker after a push recipient was sent successfully.
 * @param {string} recipientId Member document id
 * @param {string} type Notification type
 * @param {string} subjectId Stable booking or plan identifier
 * @return {Promise<boolean>} True if the marker was created
 */
async function markPushRecipient(recipientId, type, subjectId) {
  const markerRef = getPushMarkerRef(recipientId, type, subjectId);
  await markerRef.set({
    recipientId,
    type,
    subjectId: subjectId || "",
    status: "sent",
    sentAt: FieldValue.serverTimestamp(),
    pendingUntil: FieldValue.delete(),
    expiresAt: Timestamp.fromMillis(Date.now() + PUSH_MARKER_TTL_MS),
  }, {merge: true});
  return true;
}

/**
 * Releases a reserved marker so failed sends can retry later.
 * @param {string} recipientId Member document id
 * @param {string} type Notification type
 * @param {string} subjectId Stable booking or plan identifier
 * @return {Promise<void>}
 */
async function releasePushRecipient(recipientId, type, subjectId) {
  await getPushMarkerRef(recipientId, type, subjectId).delete();
}

/**
 * @param {Error} error FCM per-token send error
 * @return {boolean} True when retrying this token cannot recover
 */
function isUnrecoverablePushTokenError(error) {
  const code = String(error && error.code ? error.code : "");
  const message = String(error && error.message ? error.message : "");
  return (
    code === "messaging/registration-token-not-registered" ||
    code === "messaging/invalid-registration-token" ||
    message.includes("NOT_REGISTERED") ||
    message.includes("registration-token-not-registered") ||
    message.includes("invalid-registration-token")
  );
}

/**
 * @param {string} recipientId Member document id
 * @param {FirebaseFirestore.DocumentReference} tokenRef Doc holding the token
 * @param {string} failedToken Token rejected by FCM
 * @return {Promise<void>}
 */
async function deleteStalePushToken(recipientId, tokenRef, failedToken) {
  // Transactional because the launch-time refresh writes the phone's token doc
  // concurrently. Between a plain get() and delete(), a relaunching device can
  // land a replacement token that this cleanup would then destroy.
  // Preference is account intent, not device health — a dead token must not
  // write preferences.pushNotifications = false.
  let outcome;
  try {
    outcome = await db.runTransaction(async (tx) => {
      const tokenDoc = await tx.get(tokenRef);
      const tokenData = tokenDoc.exists ? tokenDoc.data() : null;

      // A newer token already replaced the one that just failed — leave it.
      if (tokenData && tokenData.token !== failedToken) return "superseded";
      if (!tokenDoc.exists) return "absent";

      tx.delete(tokenRef);
      return "deleted";
    });
  } catch (error) {
    // Never fail the whole multicast batch over one recipient's cleanup. At
    // error level because the member is left with a dead token until their
    // own device re-issues one.
    console.error("Unable to delete stale push token", {
      recipientId,
      code: error.code,
    });
    return;
  }

  if (outcome === "superseded" || outcome === "absent") return;
  console.log("Deleted stale push token", {recipientId});
}

// Push copy is localized per recipient. i18n lives in the browser
// (localStorage + react-i18next), which functions cannot read, so the member
// doc carries a `locale` mirror written by the language switcher.
const DEFAULT_PUSH_LOCALE = "en";
const SUPPORTED_PUSH_LOCALES = ["en", "vi"];

/**
 * Resolves a member's push locale, falling back to English for missing or
 * unrecognized values.
 * @param {Object} member Member document data
 * @return {string} A locale from SUPPORTED_PUSH_LOCALES
 */
function resolvePushLocale(member) {
  const raw = member && (member.locale ||
    (member.preferences && member.preferences.locale));
  if (typeof raw !== "string") return DEFAULT_PUSH_LOCALE;
  const normalized = raw.toLowerCase().split(/[-_]/)[0];
  return SUPPORTED_PUSH_LOCALES.includes(normalized) ?
    normalized :
    DEFAULT_PUSH_LOCALE;
}

/**
 * Picks the message for a locale, falling back to English.
 * @param {Object} messages Locale-keyed {title, body} map
 * @param {string} locale Resolved recipient locale
 * @return {Object} {title, body}
 */
function pickPushMessage(messages, locale) {
  const safe = messages || {};
  return safe[locale] || safe[DEFAULT_PUSH_LOCALE] || {};
}

const DEFAULT_APP_URL = "https://app.danangblockchainhub.com";

/**
 * Resolves APP_URL (or default) to origin for absolute push asset URLs.
 * Uses origin only so a path on APP_URL cannot break `/assets/...` resolution.
 * Malformed env must not throw — that would fail the whole multicast batch.
 * @return {string} Absolute origin URL (no trailing path)
 */
function resolvePushAppUrl() {
  const raw = process.env.APP_URL || DEFAULT_APP_URL;
  try {
    return new URL(raw).origin;
  } catch (error) {
    console.warn("Invalid APP_URL for push; using default", {raw});
    return DEFAULT_APP_URL;
  }
}

/**
 * Absolute URL under the push app base; falls back to base on bad paths.
 * @param {string} appUrl Resolved app base
 * @param {string} path Relative or absolute path
 * @return {string}
 */
function absolutePushUrl(appUrl, path) {
  try {
    return new URL(path || "/", appUrl).href;
  } catch (error) {
    console.warn("Invalid push URL path; using app base", {path});
    return appUrl;
  }
}

/**
 * Builds web-display fields so Chrome does not fall back to its default
 * "site updated in the background" shell when the SW cannot show custom UI.
 * @param {Object} data FCM data payload (title/body/link/tag as strings)
 * @return {Object} webpush config for sendEachForMulticast
 */
function buildWebPushConfig(data) {
  const appUrl = resolvePushAppUrl();
  const title = data.title || "Da Nang Blockchain Hub";
  const body = data.body || "";
  return {
    notification: {
      title,
      body,
      icon: absolutePushUrl(
          appUrl, "/assets/favicon/android-chrome-192x192.png"),
      badge: absolutePushUrl(appUrl, "/assets/favicon/favicon-32x32.png"),
      tag: data.tag || undefined,
      renotify: true,
    },
  };
}

/**
 * Sends push in FCM-sized batches and deletes dead tokens.
 * @param {Array<Object>} recipients Push recipients, one per token
 * @param {Object} data FCM data payload
 * @param {Array<Object>} outcomes Collects {memberId, success} per token
 * @return {Promise<Array>}
 */
async function sendPushBatches(recipients, data, outcomes) {
  const messaging = getMessaging();
  const results = [];
  const batchSize = 500;
  const webpush = buildWebPushConfig(data);

  for (let i = 0; i < recipients.length; i += batchSize) {
    const batchRecipients = recipients.slice(i, i + batchSize);
    let response;
    try {
      response = await messaging.sendEachForMulticast({
        tokens: batchRecipients.map((recipient) => recipient.token),
        data,
        webpush,
      });
    } catch (error) {
      // The whole batch never reached FCM. Without this the throw below is the
      // only trace, and it names no recipient, type, or failure code.
      console.error("Push batch failed", {
        type: batchRecipients[0].type,
        subjectId: batchRecipients[0].subjectId,
        attempted: batchRecipients.length,
        code: error.code,
      });
      batchRecipients.forEach((recipient) => outcomes.push({
        memberId: recipient.memberId,
        success: false,
      }));
      throw error;
    }
    results.push(response);
    // Push sends were previously silent in both directions, so a member getting
    // nothing was indistinguishable in the logs from a delivered notification.
    console.log("Push batch sent", {
      type: batchRecipients[0].type,
      subjectId: batchRecipients[0].subjectId,
      attempted: batchRecipients.length,
      succeeded: response.successCount,
      failed: response.failureCount,
      failureCodes: response.responses
          .filter((sendResult) => !sendResult.success)
          .map((sendResult) => (sendResult.error && sendResult.error.code) ||
            "unknown"),
    });

    const cleanups = response.responses.map((sendResult, index) => {
      const recipient = batchRecipients[index];
      outcomes.push({
        memberId: recipient.memberId,
        success: sendResult.success,
      });
      if (sendResult.success ||
          !isUnrecoverablePushTokenError(sendResult.error)) {
        return null;
      }
      return Promise.all(recipient.refs.map((ref) =>
        deleteStalePushToken(recipient.memberId, ref, recipient.token),
      ));
    });
    await Promise.all(cleanups);
  }

  return results;
}

/**
 * Sends one push payload, one recipient per phone token, then settles each
 * member's dedupe marker once from the outcomes of every batch.
 * @param {Array<Object>} recipients Push recipients, one per token
 * @param {Object} data FCM data payload
 * @return {Promise<Array>}
 */
async function sendPushToRecipients(recipients, data) {
  if (!recipients.length) return [];

  const outcomes = [];
  try {
    return await sendPushBatches(recipients, data, outcomes);
  } finally {
    // A member's tokens can span batches, so marking per batch would release a
    // member whose other phone already got it. Outcomes follow recipient
    // order, so anything past them was never sent and counts as failed.
    recipients.slice(outcomes.length).forEach(({memberId}) => {
      outcomes.push({memberId, success: false});
    });
    const {type, subjectId} = recipients[0];
    const {marked, released} = decideMemberMarkers(outcomes);
    // Settled, not Promise.all: a throw here would replace the send error.
    const settled = await Promise.allSettled([
      ...marked.map((id) => markPushRecipient(id, type, subjectId)),
      ...released.map((id) => releasePushRecipient(id, type, subjectId)),
    ]);
    settled
        .filter((result) => result.status === "rejected")
        .forEach((result) => console.error("Push marker write failed", {
          type,
          subjectId,
          error: result.reason && result.reason.message,
        }));
  }
}

/**
 * Sends a push payload to member docs that have opted in.
 * @param {Array<FirebaseFirestore.QueryDocumentSnapshot>} docs Member docs
 * @param {Object} payload Notification payload
 * @return {Promise<Array>}
 */
async function sendPushToMembers(docs, payload) {
  const type = payload.type || "notification";
  const subjectId = payload.subjectId || "";

  const recipients = (await Promise.all(docs.map(async (doc) => {
    const member = doc.data();
    const pushTokens = await getPushTokens(db, doc.id, member);
    if (!pushTokens.length) {
      return [];
    }
    // Fixed-desk plans generate one booking doc per working day. Use a
    // recipient/subject marker so push follows the same grouped behavior as
    // the in-app notification id. One marker per member, not per phone.
    const shouldSend = await reservePushRecipient(
        doc.id,
        type,
        subjectId,
    );
    if (!shouldSend) return [];
    const locale = resolvePushLocale(member);
    return pushTokens.map(({token, refs}) => ({
      memberId: doc.id,
      token,
      refs,
      type,
      subjectId,
      locale,
    }));
  }))).flat();

  if (!recipients.length) {
    // Either nobody opted in, everyone's token is gone, or the dedupe marker
    // already claimed this subject. Silence here reads identically to a
    // successful send, which is what made stale-token failures invisible.
    console.log("Push skipped: no eligible recipients", {
      type,
      subjectId,
      candidates: docs.length,
    });
    return [];
  }

  const baseData = {
    link: String(payload.link || "/"),
    type: String(type),
    subjectId: String(subjectId),
    tag: String(payload.tag ||
      `${type}-${subjectId || "default"}`),
  };

  // sendEachForMulticast carries one data payload for the whole batch, so
  // recipients are grouped by locale and each group sent with its own copy.
  const byLocale = new Map();
  recipients.forEach((recipient) => {
    const group = byLocale.get(recipient.locale) || [];
    group.push(recipient);
    byLocale.set(recipient.locale, group);
  });

  const results = [];
  for (const [locale, group] of byLocale) {
    const message = pickPushMessage(payload.messages, locale);
    const data = {
      ...baseData,
      title: String(message.title || payload.title || ""),
      body: String(message.body || payload.body || ""),
    };
    results.push(...await sendPushToRecipients(group, data));
  }
  return results;
}

/**
 * Sends browser push to opted-in admins (booking/event review, etc.).
 * @param {string} subjectId Stable subject identifier for dedupe markers
 * @param {Object} payload Push payload
 * @param {Array<FirebaseFirestore.QueryDocumentSnapshot>} [adminDocs]
 * Previously fetched admin documents
 * @return {Promise<Array>}
 */
async function notifyAdminsPush(subjectId, payload, adminDocs) {
  const admins = adminDocs || (await db.collection("members")
      .where("membershipType", "==", "admin").get()).docs;
  return sendPushToMembers(admins, {
    ...payload,
    subjectId,
  });
}

/**
 * Sends browser push to one opted-in member (booking/event status, etc.).
 * @param {string} memberId Member document id
 * @param {Object} payload Push payload
 * @param {FirebaseFirestore.DocumentSnapshot} [memberDocSnap] Optional
 *   pre-fetched members/{memberId} snap to avoid a second read
 * @return {Promise<Array>}
 */
async function notifyMemberPush(memberId, payload, memberDocSnap = null) {
  const memberDoc = memberDocSnap ||
      await db.collection("members").doc(memberId).get();
  if (!memberDoc.exists) return [];
  return sendPushToMembers([memberDoc], payload);
}

module.exports = {notifyAdminsPush, notifyMemberPush, sendPushToMembers};
