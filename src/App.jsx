import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { LocalDevAuthProvider } from './contexts/LocalDevAuthProvider'
import { ThemeProvider } from './contexts/ThemeContext'
import ProtectedRoute from './components/ProtectedRoute'
import ToastContainer from './components/Toast'
import PushOptInBanner from './components/PushOptInBanner'
import WhatsAppFloat from './components/WhatsAppFloat'
import Home from './pages/Home'

// Lazy-loaded routes — these are not the landing path and benefit from code splitting
const Login = lazy(() => import('./pages/auth/Login'))
const AdminDashboard = lazy(() => import('./pages/admin/Dashboard'))
const MemberDashboard = lazy(() => import('./pages/member/Dashboard'))
const AdminMembers = lazy(() => import('./pages/admin/Members'))
const AdminAmenities = lazy(() => import('./pages/admin/Amenities'))
const AdminBookings = lazy(() => import('./pages/admin/Bookings'))
const AdminEvents = lazy(() => import('./pages/admin/Events'))
const MemberBookings = lazy(() => import('./pages/member/Bookings'))
const MemberEvents = lazy(() => import('./pages/member/Events'))
const MemberProfile = lazy(() => import('./pages/member/Profile'))
const VerifyEmail = lazy(() => import('./pages/member/VerifyEmail'))
const OauthConsent = lazy(() => import('./pages/oauth/Consent'))
const LegalPage = lazy(() => import('./pages/legal/LegalPage'))

const RouteFallback = () => (
  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100dvh' }}>
    <div className="spinner"></div>
  </div>
)

// Inline env checks so production builds dead-code the stub provider.
const AppAuthProvider = (
  import.meta.env.DEV && import.meta.env.VITE_SKIP_AUTH === 'true'
) ? LocalDevAuthProvider : AuthProvider

function App() {
  const memberBookingsRoute = (
    <ProtectedRoute requireProfileComplete>
      <MemberBookings />
    </ProtectedRoute>
  )

  return (
    <ThemeProvider>
      <AppAuthProvider>
        <Suspense fallback={<RouteFallback />}>
        <Routes>
        {/* Public Routes */}
        <Route path="/" element={<Home />} />
        <Route
          path="/login"
          element={(
            <>
              <Login />
              <WhatsAppFloat solo />
            </>
          )}
        />
        {/* MCP OAuth consent: outside ProtectedRoute, it checks sign-in itself
            and keeps ?request= across login and email verification */}
        <Route path="/oauth/consent" element={<OauthConsent />} />
        {/* Privacy policy and terms: public, app stores link to them (#323, #324) */}
        <Route path="/privacy" element={<LegalPage doc="privacy" />} />
        <Route path="/terms" element={<LegalPage doc="terms" />} />
        
        {/* Admin Routes (require Company + Role for profile completion) */}
        <Route
          path="/admin"
          element={
            <ProtectedRoute requireAdmin requireProfileComplete>
              <AdminDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/members"
          element={
            <ProtectedRoute requireAdmin requireProfileComplete>
              <AdminMembers />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/amenities"
          element={
            <ProtectedRoute requireAdmin requireProfileComplete>
              <AdminAmenities />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/bookings"
          element={
            <ProtectedRoute requireAdmin requireProfileComplete>
              <AdminBookings />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/events"
          element={
            <ProtectedRoute requireAdmin requireProfileComplete>
              <AdminEvents />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/profile"
          element={
            <ProtectedRoute requireAdmin>
              <MemberProfile />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/verify-email"
          element={
            <ProtectedRoute requireAdmin>
              <VerifyEmail />
            </ProtectedRoute>
          }
        />
        
        {/* Member Routes (require Company + Role for first-time users) */}
        <Route
          path="/member"
          element={
            <ProtectedRoute requireProfileComplete>
              <MemberDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/member/bookings"
          element={memberBookingsRoute}
        />
        <Route
          path="/member/events"
          element={
            <ProtectedRoute requireProfileComplete>
              <MemberEvents />
            </ProtectedRoute>
          }
        />
        <Route
          path="/member/profile"
          element={
            <ProtectedRoute>
              <MemberProfile />
            </ProtectedRoute>
          }
        />
        <Route
          path="/member/verify-email"
          element={
            <ProtectedRoute>
              <VerifyEmail />
            </ProtectedRoute>
          }
        />
        
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
        </Suspense>
        <ToastContainer />
        <PushOptInBanner />
      </AppAuthProvider>
    </ThemeProvider>
  )
}

export default App
