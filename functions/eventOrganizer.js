const {HttpsError} = require("firebase-functions/v2/https");

// An event organizer's profile for the member host modal (#328). Members may
// not read members/{id} (firestore.rules), so this is the one read path, and it
// goes through an event: a profile is reachable only as the host of an approved
// event (or by its organizer or an admin), never by member ID.
// The owner chose to show every field the host modal shows, contact included.
const PROFILE_FIELDS = ["displayName", "photoURL", "membershipType",
  "jobTitle", "company", "bio", "linkedIn", "website", "email", "phone"];

// A Firestore Timestamp would reach the client as {_seconds, _nanoseconds}.
const toIso = (value) =>
  typeof value?.toDate === "function" ? value.toDate().toISOString() : value;

const profileView = (id, member) => {
  const view = {id};
  for (const field of PROFILE_FIELDS) view[field] = member[field] ?? null;
  // Proof only for the current address, so an old one never leaks, and only
  // when marked: unmarked legacy proof is not trusted (#339, #394).
  const proven = member.email && member.verifiedEmail === member.email &&
    member.verifiedEmailAt;
  view.verifiedEmail = proven ? member.email : null;
  view.verifiedEmailAt = proven ? toIso(member.verifiedEmailAt) : null;
  return view;
};

const getEventOrganizerProfile = async (db, uid, eventId) => {
  if (!uid) {
    throw new HttpsError("unauthenticated", "User must be authenticated.");
  }
  if (typeof eventId !== "string" || !eventId) {
    throw new HttpsError("invalid-argument", "eventId is required.");
  }
  const [caller, event] = await Promise.all([
    db.collection("members").doc(uid).get(),
    db.collection("events").doc(eventId).get(),
  ]);
  if (!caller.exists) {
    throw new HttpsError("permission-denied", "Members only.");
  }
  if (!event.exists) throw new HttpsError("not-found", "Event not found.");
  const {status, organizerId} = event.data();
  const allowed = status === "approved" || organizerId === uid ||
    caller.data().membershipType === "admin";
  if (!allowed) {
    throw new HttpsError("permission-denied", "This event is not public.");
  }
  if (typeof organizerId !== "string" || !organizerId) {
    throw new HttpsError("not-found", "Organizer not found.");
  }
  const organizer = await db.collection("members").doc(organizerId).get();
  if (!organizer.exists) {
    throw new HttpsError("not-found", "Organizer not found.");
  }
  return profileView(organizer.id, organizer.data());
};

module.exports = {getEventOrganizerProfile, PROFILE_FIELDS};
