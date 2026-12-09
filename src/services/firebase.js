import { initializeApp } from 'firebase/app'
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check'
import { getAuth, GoogleAuthProvider, connectAuthEmulator } from 'firebase/auth'
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore'
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions'
import { getStorage, connectStorageEmulator } from 'firebase/storage'
import { firebaseConfig } from './firebaseConfig'

// Initialize Firebase
const app = initializeApp(firebaseConfig)

// App Check: attach a token to every Firebase request so Cloud Functions can
// refuse callers that are not this app (ENFORCE_APP_CHECK in functions/.env.*).
// Off without a site key or on emulators. In dev, a registered debug token
// stands in for reCAPTCHA.
const appCheckSiteKey = import.meta.env.VITE_APPCHECK_SITE_KEY
if (appCheckSiteKey && import.meta.env.VITE_USE_EMULATORS !== 'true') {
  if (import.meta.env.DEV && import.meta.env.VITE_APPCHECK_DEBUG_TOKEN) {
    globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN
  }
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
    isTokenAutoRefreshEnabled: true
  })
}

// Initialize services
export const auth = getAuth(app)
export const db = getFirestore(app)
// Region pinned to us-central1 to match where the Functions are actually
// deployed; an attempted move to asia-southeast1 was rolled back due to an
// IAM permission gap on the deploying account.
export const functions = getFunctions(app, 'us-central1')
export const storage = getStorage(app)

// Connect to local emulators when VITE_USE_EMULATORS=true.
// Guarded against HMR double-connects via a window flag.
// Ports must match the `emulators` block in firebase.json.
if (import.meta.env.VITE_USE_EMULATORS === 'true' && !globalThis.__FIREBASE_EMULATORS_CONNECTED__) {
  const host = import.meta.env.VITE_EMULATOR_HOST || 'localhost'
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true })
  connectFirestoreEmulator(db, host, 8080)
  connectFunctionsEmulator(functions, host, 5001)
  connectStorageEmulator(storage, host, 9199)
  globalThis.__FIREBASE_EMULATORS_CONNECTED__ = true
  console.info('[firebase] Connected to local emulators on', host)
}

// Auth providers
export const googleProvider = new GoogleAuthProvider()
googleProvider.setCustomParameters({
  prompt: 'select_account'
})

export default app
