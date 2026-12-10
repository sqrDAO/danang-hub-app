import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp
} from 'firebase/firestore'
import { db } from './firebase'
import { getBookings } from './bookings'
import { deleteMemberAccount } from './functions'
import { LOCAL_DEV_MODE } from '../utils/localDevMode'
import { getLocalMember, listLocalMembers, updateLocalMember } from './localDevStore'
import { getEvents } from './events'
import { compareMembersCreatedAt } from '../utils/memberSort'
import { memberEmailFields, needsMemberEmailSync } from '../utils/memberEmail'

const MEMBERS_COLLECTION = 'members'

export const SUPPORTED_LOCALES = ['en', 'vi']

export const getMembers = async () => {
  if (LOCAL_DEV_MODE) return listLocalMembers()
  const membersRef = collection(db, MEMBERS_COLLECTION)
  // Sorted here, not with orderBy: Firestore's orderBy drops docs missing the
  // field, and a missing member reads as "Deleted account" in the registrants list.
  const snapshot = await getDocs(membersRef)
  return snapshot.docs
    .map(doc => ({ id: doc.id, ...doc.data() }))
    .sort(compareMembersCreatedAt)
}

export const getMember = async (uid) => {
  if (LOCAL_DEV_MODE) return getLocalMember(uid)
  const memberRef = doc(db, MEMBERS_COLLECTION, uid)
  const snapshot = await getDoc(memberRef)
  if (snapshot.exists()) {
    return { id: snapshot.id, ...snapshot.data() }
  }
  return null
}

// Raw profile access for AuthContext (never runs in local-dev mode): the doc's
// data without an id, or null when the profile does not exist yet.
export const readMemberProfile = async (uid) => {
  const snapshot = await getDoc(doc(db, MEMBERS_COLLECTION, uid))
  return snapshot.exists() ? snapshot.data() : null
}

export const createMemberProfile = (uid, profile) =>
  setDoc(doc(db, MEMBERS_COLLECTION, uid), profile)

export const setMemberWalletAddress = (uid, walletAddress) =>
  updateDoc(doc(db, MEMBERS_COLLECTION, uid), { walletAddress })

export const updateMember = async (uid, data) => {
  if (LOCAL_DEV_MODE) return updateLocalMember(uid, data)
  const memberRef = doc(db, MEMBERS_COLLECTION, uid)
  await updateDoc(memberRef, {
    ...data,
    updatedAt: new Date().toISOString()
  })
}

// The fields an Auth sync writes. Rules accept verifiedEmailAt only as the
// server time of a write carrying fresh proof, so it marks proof as current.
export const memberEmailWrite = (user, profile = {}) => {
  const fields = memberEmailFields(user, profile)
  return { ...fields, verifiedEmailAt: fields.verifiedEmail ? serverTimestamp() : null }
}

// Do not hold sign-in on an offline Firestore write. Refresh the ID token so
// rules see current Auth proof; other viewers stay conservative until it saves.
export const syncMemberEmail = (user, profile) => {
  if (!needsMemberEmailSync(profile, memberEmailFields(user, profile))) return profile
  const fields = memberEmailWrite(user, profile)
  user.getIdToken(true)
    .then(() => updateMember(user.uid, fields))
    .catch((error) => console.warn('Unable to sync profile email verification:', error))
  return { ...profile, ...fields }
}

// Writes each preference as its own field path, so a save never puts back a
// preference it didn't set (e.g. a stale page overwriting push).
export const updateMemberPreferences = async (uid, preferences, extraFields = {}) => {
  if (LOCAL_DEV_MODE) {
    const current = getLocalMember(uid)?.preferences
    return updateLocalMember(uid, { ...extraFields, preferences: { ...current, ...preferences } })
  }
  const memberRef = doc(db, MEMBERS_COLLECTION, uid)
  const preferenceUpdates = Object.fromEntries(
    Object.entries(preferences).map(([key, value]) => [`preferences.${key}`, value])
  )
  await updateDoc(memberRef, {
    ...preferenceUpdates,
    ...extraFields,
    updatedAt: new Date().toISOString()
  })
}

// Cloud Functions can't read the browser's localStorage, so the chosen UI
// language is mirrored onto the member doc for push notification copy.
// Best-effort: a failed write must never block the language switch.
export const updateMemberLocale = async (uid, locale) => {
  if (!uid || !SUPPORTED_LOCALES.includes(locale)) return
  try {
    const memberRef = doc(db, MEMBERS_COLLECTION, uid)
    await updateDoc(memberRef, {
      locale,
      updatedAt: new Date().toISOString()
    })
  } catch (error) {
    console.warn('Failed to persist member locale:', error)
  }
}

// Deletion runs server-side so it also removes the member's Auth account,
// files, tokens and notifications and anonymizes their bookings (#356).
// Local dev mode has no functions, so it drops only the profile doc.
export const deleteMember = async (uid) => {
  if (!LOCAL_DEV_MODE) return deleteMemberAccount(uid)
  const memberRef = doc(db, MEMBERS_COLLECTION, uid)
  await deleteDoc(memberRef)
}

/**
 * Get aggregated activity stats for a member
 * @param {string} uid - Member's user ID
 * @returns {Promise<{ totalBookings: number, eventsAttended: number, eventsOrganized: number }>}
 */
export const getMemberStats = async (uid) => {
  // Member profile stats look at lifetime-ish activity. Use a generous
  // 2-year-back / 1-year-forward window rather than scanning the full
  // collection on every profile open.
  const start = new Date()
  start.setDate(start.getDate() - 730)
  start.setHours(0, 0, 0, 0)
  const end = new Date()
  end.setDate(end.getDate() + 365)
  end.setHours(23, 59, 59, 999)
  const window = { startDate: start, endDate: end }

  const [bookings, events] = await Promise.all([
    getBookings({ memberId: uid, ...window }),
    getEvents(window)
  ])

  return {
    totalBookings: bookings.length,
    eventsAttended: events.filter(e => e.attendees?.includes(uid)).length,
    eventsOrganized: events.filter(e => e.organizerId === uid).length
  }
}
