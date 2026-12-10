// Shared setup for test/*.emulator.test.js: the real Cloud Functions running
// in the Functions emulator, with Auth, Firestore and Storage emulators
// (npm run test:emulators). Tests seed data with the admin SDK, which skips
// security rules, then watch what the triggers and callables do.
import { createRequire } from 'node:module'

// firebase-admin is a Functions dependency, not an app one.
const require = createRequire(new URL('../../functions/package.json', import.meta.url))
const { initializeApp } = require('firebase-admin/app')
const { getAuth } = require('firebase-admin/auth')
const { getFirestore, Timestamp } = require('firebase-admin/firestore')
const { getStorage } = require('firebase-admin/storage')

const hub = process.env.FIREBASE_EMULATOR_HUB
const projectId = process.env.GCLOUD_PROJECT || 'demo-danang'
const REGION = 'us-central1'

/**
 * The running emulators, or null when this is not an emulators:exec run
 * with the Functions emulator (npm test then skips the file).
 * @returns {Promise<Object|null>} name -> {host, port}
 */
export const findEmulators = async () => {
  if (!hub) return null
  const res = await fetch(`http://${hub}/emulators`)
  const emulators = await res.json()
  return emulators.functions ? emulators : null
}

export const connect = (emulators) => {
  const app = initializeApp({ projectId, storageBucket: `${projectId}.appspot.com` })
  const db = getFirestore(app)
  const auth = getAuth(app)
  const bucket = getStorage(app).bucket()
  const functionsOrigin = `http://${emulators.functions.host}:${emulators.functions.port}`
  const authOrigin = `http://${emulators.auth.host}:${emulators.auth.port}`

  // An Auth emulator user with a password, and its ID token.
  const signIn = async (uid) => {
    const email = `${uid}@test.local`
    await auth.createUser({ uid, email, password: 'password' }).catch((error) => {
      if (error.code !== 'auth/uid-already-exists') throw error
    })
    const res = await fetch(
      `${authOrigin}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'password', returnSecureToken: true })
      }
    )
    return (await res.json()).idToken
  }

  // The callable protocol over HTTP: {data} in, {result} or {error} out.
  const call = async (name, data, idToken) => {
    const headers = { 'Content-Type': 'application/json' }
    if (idToken) headers.Authorization = `Bearer ${idToken}`
    const res = await fetch(`${functionsOrigin}/${projectId}/${REGION}/${name}`, {
      method: 'POST', headers, body: JSON.stringify({ data })
    })
    return res.json()
  }

  return { db, auth, bucket, signIn, call }
}

// Triggers run in the background: poll until check() returns a value.
export const waitFor = async (check, { timeout = 20000, interval = 200 } = {}) => {
  const deadline = Date.now() + timeout
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > deadline) throw new Error('Timed out waiting for the emulator')
    await new Promise((resolve) => setTimeout(resolve, interval))
  }
}

// A hub-time (UTC+7) instant as a Firestore Timestamp: hubTime('2030-03-04', 9).
export const hubTime = (day, hour) =>
  Timestamp.fromDate(new Date(`${day}T${String(hour).padStart(2, '0')}:00:00+07:00`))

// A test-unique id, so one test's triggers never act on another's documents.
export const uniqueId = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`
