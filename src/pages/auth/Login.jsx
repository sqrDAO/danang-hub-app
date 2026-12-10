import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../hooks/useAuth'
import { useTheme } from '../../hooks/useTheme'
import { toSafeRedirectPath } from '../../utils/safeRedirect'
import { MAX_PASSWORD_LENGTH, validateLoginForm } from './login/loginValidation'
import { EmailAuthForm } from './login/EmailAuthForm'
import { useWalletLogin } from './login/useWalletLogin'
import { LoginHeader, AuthFooter } from './login/LoginHeader'
import { WalletAuthSection } from './login/WalletAuthSection'
import { ForgotPasswordView } from './login/ForgotPasswordView'
import './Login.css'

// Where to land after sign-in: the `?redirect=` path when it is a safe in-app
// path (plus the amenityId/eventId/action passthrough), else the role default.
const resolvePostLoginPath = (searchParams, isAdminUser) => {
  const redirectPath = toSafeRedirectPath(searchParams.get('redirect'))
  if (!redirectPath) return isAdminUser ? '/admin' : '/member'
  const params = new URLSearchParams()
  for (const key of ['amenityId', 'eventId', 'action']) {
    const value = searchParams.get(key)
    if (value) params.set(key, value)
  }
  const queryString = params.toString()
  return queryString ? `${redirectPath}?${queryString}` : redirectPath
}

const Login = () => {
  const { theme } = useTheme()
  const {
    currentUser,
    userProfile,
    signInWithGoogle,
    signUpWithEmail,
    signInWithEmail,
    signInWithEVMWallet,
    signInWithSolana,
    resetPassword,
    loading,
    isAdmin
  } = useAuth()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const [isSignUp, setIsSignUp] = useState(false)
  const [showForgotPassword, setShowForgotPassword] = useState(false)
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    confirmPassword: ''
  })
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const {
    evm,
    solana,
    walletButtonsRef,
    handleEVMWalletClick,
    handleSelectWallet,
    handleSolanaWalletClick,
    handleSelectSolanaWallet,
    closeWalletPickers,
    walletError,
    setWalletError,
    walletSigningIn
  } = useWalletLogin({ loading, submitting, setSubmitting, signInWithEVMWallet, signInWithSolana, t })

  // Check for signup query parameter on mount
  useEffect(() => {
    const signupParam = searchParams.get('signup')
    if (signupParam === 'true') {
      setIsSignUp(true)
    }
  }, [searchParams])

  useEffect(() => {
    if (currentUser && !loading && userProfile) {
      navigate(resolvePostLoginPath(searchParams, isAdmin()), { replace: true })
    }
  }, [currentUser, userProfile, loading, navigate, isAdmin, searchParams])

  const handleInputChange = (e) => {
    const { name, value } = e.target

    // Enforce maximum password length
    if ((name === 'password' || name === 'confirmPassword') && value.length > MAX_PASSWORD_LENGTH) {
      setError(t('auth.errors.passwordMaxLength', { max: MAX_PASSWORD_LENGTH }))
      return
    }

    setFormData(prev => ({ ...prev, [name]: value }))
    setError('')
  }

  const handleEmailAuth = async (e) => {
    e.preventDefault()

    // Prevent multiple simultaneous submissions
    if (submitting) return

    const validationError = validateLoginForm(formData, isSignUp, t)
    if (validationError) {
      setError(validationError)
      return
    }

    setSubmitting(true)
    setError('')

    try {
      if (isSignUp) {
        await signUpWithEmail(formData.email, formData.password)
      } else {
        await signInWithEmail(formData.email, formData.password)
      }
    } catch (error) {
      const errorMessages = {
        'auth/email-already-in-use': t('auth.errors.emailAlreadyInUse'),
        'auth/invalid-email': t('auth.errors.invalidEmailAddress'),
        'auth/operation-not-allowed': t('auth.errors.operationNotAllowed'),
        'auth/weak-password': t('auth.errors.weakPassword'),
        'auth/user-disabled': t('auth.errors.userDisabled'),
        'auth/user-not-found': t('auth.errors.userNotFound'),
        'auth/wrong-password': t('auth.errors.wrongPassword'),
        'auth/invalid-credential': t('auth.errors.invalidCredential'),
        'auth/too-many-requests': t('auth.errors.tooManyRequests'),
      }
      setError(errorMessages[error.code] || t('auth.errors.generic'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleGoogleSignIn = async () => {
    // Prevent multiple simultaneous submissions
    if (submitting || loading) return

    setSubmitting(true)
    setError('')

    try {
      await signInWithGoogle()
    } catch (error) {
      console.error('Sign in error:', error)
      setError(t('auth.errors.googleSignInFailed'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleForgotPassword = async (e) => {
    e.preventDefault()

    // Prevent multiple simultaneous submissions
    if (submitting) return

    if (!formData.email) {
      setError(t('auth.errors.passwordResetEmailRequired'))
      return
    }

    if (!formData.email.includes('@')) {
      setError(t('auth.errors.passwordResetInvalidEmail'))
      return
    }

    setSubmitting(true)
    setError('')

    try {
      await resetPassword(formData.email)
      setMessage(t('auth.resetEmailSent'))
    } catch (error) {
      const errorMessages = {
        'auth/user-not-found': t('auth.errors.resetUserNotFound'),
        'auth/invalid-email': t('auth.errors.resetInvalidEmail'),
        'auth/too-many-requests': t('auth.errors.resetTooManyRequests'),
      }
      setError(errorMessages[error.code] || t('auth.errors.resetGeneric'))
    } finally {
      setSubmitting(false)
    }
  }

  const toggleMode = () => {
    setIsSignUp(!isSignUp)
    closeWalletPickers()
    setWalletError('')
    setError('')
    setMessage('')
    setFormData({
      email: '',
      password: '',
      confirmPassword: ''
    })
  }

  const authButtonsDisabled = loading || submitting

  if (loading) {
    return (
      <div className="login-container">
        <div className="spinner"></div>
      </div>
    )
  }

  if (showForgotPassword) {
    return (
      <ForgotPasswordView
        theme={theme}
        error={error}
        message={message}
        formData={formData}
        submitting={submitting}
        onInputChange={handleInputChange}
        onSubmit={handleForgotPassword}
        onBack={() => {
          setShowForgotPassword(false)
          setError('')
          setMessage('')
        }}
      />
    )
  }

  return (
    <div className="login-container">
      <div className="login-card">
        <div className="login-logo">
          <img src={theme === 'light' ? '/assets/logo-dark.svg' : '/assets/logo.svg'} alt="Da Nang Blockchain Hub Portal" />
        </div>
        <LoginHeader isSignUp={isSignUp} />

        {error && <div className="auth-error">{error}</div>}
        {message && <div className="auth-success">{message}</div>}

        <button
          className="btn btn-primary login-button google-button"
          onClick={handleGoogleSignIn}
          disabled={authButtonsDisabled}
        >
          <svg width="20" height="20" viewBox="0 0 24 24">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
          </svg>
          {t('auth.continueWithGoogle')}
        </button>

        <WalletAuthSection
          disabled={authButtonsDisabled}
          evm={evm}
          solana={solana}
          walletButtonsRef={walletButtonsRef}
          onEvmClick={handleEVMWalletClick}
          onSolanaClick={handleSolanaWalletClick}
          onSelectEvm={handleSelectWallet}
          onSelectSolana={handleSelectSolanaWallet}
          walletError={walletError}
          walletSigningIn={walletSigningIn}
          onDismissError={() => setWalletError('')}
        />

        <div className="auth-divider">
          <span>{isSignUp ? t('auth.orSignUpWithEmail') : t('auth.orSignInWithEmail')}</span>
        </div>

        <EmailAuthForm
          isSignUp={isSignUp}
          formData={formData}
          submitting={submitting}
          onInputChange={handleInputChange}
          onSubmit={handleEmailAuth}
          onForgotPassword={() => setShowForgotPassword(true)}
        />

        <AuthFooter isSignUp={isSignUp} onToggleMode={toggleMode} />
      </div>
    </div>
  )
}

export default Login
