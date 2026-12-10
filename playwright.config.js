// Booking smoke test in a real browser (npm run test:e2e): the Vite dev
// server talks to the Auth, Firestore and Functions emulators on the fake
// demo-danang project, so it needs no secrets.
import { defineConfig, devices } from '@playwright/test'

const PORT = 5174

export default defineConfig({
  testDir: 'e2e',
  // CI runners are slow to start the dev server and emulators; one retry
  // absorbs a cold start without hiding a real failure.
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'en-US',
    trace: 'retain-on-failure'
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    env: {
      VITE_USE_EMULATORS: 'true',
      VITE_FIREBASE_API_KEY: 'demo-key',
      VITE_FIREBASE_AUTH_DOMAIN: 'demo-danang.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'demo-danang',
      VITE_FIREBASE_STORAGE_BUCKET: 'demo-danang.appspot.com',
      VITE_FIREBASE_MESSAGING_SENDER_ID: '0',
      VITE_FIREBASE_APP_ID: 'demo-app'
    }
  }
})
