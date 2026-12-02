import { useEffect, useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../hooks/useAuth'
import { useTheme } from '../../hooks/useTheme'
import { discoverEIP6963Wallets, discoverSolanaWallets, registerMobileWalletAdapter } from '../../services/walletAuth'
import { toSafeRedirectPath } from '../../utils/safeRedirect'
import useAnchoredPopover from '../../hooks/useAnchoredPopover'
import { hidePopover, showPopover } from '../../utils/popover'
import { signInWithWallet } from '../../utils/walletSignIn'
import { PRIVACY_URL, TERMS_URL } from '../../utils/legalLinks'
import './Login.css'

// Icon components
const MailIcon = () => (
  <svg className="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="4" width="20" height="16" rx="2" />
    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
  </svg>
)

const LockIcon = () => (
  <svg className="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
)

const EthereumIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M10 2L4 10.2L10 13.5L16 10.2Z" fill="#627eea"/>
    <path d="M10 2L16 10.2L10 13.5Z" fill="#8ea4f1"/>
    <path d="M4 11.5L10 18L16 11.5L10 14.8Z" fill="#627eea"/>
    <path d="M10 14.8L16 11.5L10 18Z" fill="#8ea4f1"/>
  </svg>
)

const SolanaIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M3 14.5h11.5l2.5-2.5H5.5z" fill="#14f195" />
    <path d="M3 10.5h11.5l2.5-2.5H5.5z" fill="#9945ff" opacity="0.85" />
    <path d="M3 6.5h11.5l2.5-2.5H5.5z" fill="#9945ff" />
  </svg>
)

// Maximum password length constant
const MAX_PASSWORD_LENGTH = 128

const validateSignUpFields = (formData, t) => {
  if (formData.confirmPassword.length > MAX_PASSWORD_LENGTH) {
    return t('auth.errors.passwordMaxLength', { max: MAX_PASSWORD_LENGTH })
  }
  if (formData.password !== formData.confirmPassword) {
    return t('auth.errors.passwordMismatch')
  }
  return null
}

const validateLoginForm = (formData, isSignUp, t) => {
  if (!formData.email || !formData.password) {
    return t('auth.errors.emailAndPasswordRequired')
  }

  if (!formData.email.includes('@')) {
    return t('auth.errors.invalidEmail')
  }

  if (formData.password.length < 6) {
    return t('auth.errors.passwordMinLength')
  }

  if (formData.password.length > MAX_PASSWORD_LENGTH) {
    return t('auth.errors.passwordMaxLength', { max: MAX_PASSWORD_LENGTH })
  }

  if (isSignUp) {
    return validateSignUpFields(formData, t)
  }

  return null
}

const walletErrorMessage = (error, t) => (
  error.code === 4001 ? t('auth.errors.walletRejected') : t('auth.errors.walletConnectFailed')
)

// Discovery result -> error, direct sign-in, or a picker to choose from.
const openWalletChoice = async ({ discover, errors, pick, picker, source, setWalletError }) => {
  let wallets
  try {
    wallets = await discover()
  } catch {
    setWalletError(errors.detect)
    return
  }
  if (wallets.length === 0) {
    setWalletError(errors.none)
    return
  }
  if (wallets.length === 1) {
    await pick(wallets[0])
    return
  }
  // render the options before the popover's first frame
  flushSync(() => picker.setWallets(wallets))
  // opens after async discovery, so the handler shows it, not popovertarget
  showPopover(picker.pickerRef.current, source)
}

const useWalletPicker = (anchorRef) => {
  const pickerRef = useRef(null)
  const isOpen = useAnchoredPopover(anchorRef, pickerRef)
  const [wallets, setWallets] = useState([])
  return { pickerRef, isOpen, wallets, setWallets }
}

const useWalletLogin = ({ loading, submitting, setSubmitting, signInWithEVMWallet, signInWithSolana, t }) => {
  // The wallet row anchors both pickers. popover="auto" gives light dismiss,
  // Esc, and opening one picker closes the other.
  const walletButtonsRef = useRef(null)
  const evm = useWalletPicker(walletButtonsRef)
  const solana = useWalletPicker(walletButtonsRef)
  // shown in place of the wallet buttons, so it sits where the user clicked
  const [walletError, setWalletError] = useState('')
  useEscapeClearsWalletError(walletError, setWalletError)
  // Android: load the Mobile Wallet Adapter now, not on the Solana tap (#324)
  useEffect(() => { registerMobileWalletAdapter() }, [])

  const closeWalletPickers = () => {
    hidePopover(evm.pickerRef.current)
    hidePopover(solana.pickerRef.current)
  }

  const signIn = async (connect) => {
    if (submitting || loading) return
    await signInWithWallet({
      closePickers: closeWalletPickers,
      connect,
      setSubmitting,
      setWalletError,
      errorMessage: (error) => walletErrorMessage(error, t)
    })
  }

  const handleSelectWallet = (wallet) => signIn(async () => {
    const accounts = await wallet.provider.request({ method: 'eth_requestAccounts' })
    await signInWithEVMWallet(wallet.provider, accounts[0])
  })

  const handleSelectSolanaWallet = (wallet) => signIn(() => signInWithSolana(wallet))

  const handleWalletClick = async (event, picker, choice) => {
    // popovertarget only exempts the button from light dismiss; opening waits
    // for discovery, so the native toggle is cancelled
    event.preventDefault()
    if (submitting || loading) return
    setWalletError('')
    // second click on the same button closes the picker
    if (picker.isOpen) {
      hidePopover(picker.pickerRef.current)
      return
    }
    await openWalletChoice({ ...choice, picker, source: event.currentTarget, setWalletError })
  }

  const handleEVMWalletClick = (event) => handleWalletClick(event, evm, {
    discover: discoverEIP6963Wallets,
    errors: { detect: t('auth.errors.evmDetectFailed'), none: t('auth.errors.noEvmWallet') },
    pick: handleSelectWallet
  })

  const handleSolanaWalletClick = (event) => handleWalletClick(event, solana, {
    discover: discoverSolanaWallets,
    errors: { detect: t('auth.errors.solanaDetectFailed'), none: t('auth.errors.noSolanaWallet') },
    pick: handleSelectSolanaWallet
  })

  return {
    evm,
    solana,
    walletButtonsRef,
    handleEVMWalletClick,
    handleSelectWallet,
    handleSolanaWalletClick,
    handleSelectSolanaWallet,
    closeWalletPickers,
    walletError,
    setWalletError
  }
}

// The error is not a popover, so Esc anywhere on the page still dismisses it.
const useEscapeClearsWalletError = (walletError, setWalletError) => {
  useEffect(() => {
    if (!walletError) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setWalletError('')
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [walletError, setWalletError])
}

// The error replaces the wallet buttons, so a focused button disappears with
// it. Move lost focus to the error and back to the wallet row when it clears.
const useWalletErrorFocus = (walletError, sectionRef) => {
  const errorShown = useRef(false)
  useEffect(() => {
    if (!walletError && !errorShown.current) return
    errorShown.current = Boolean(walletError)
    const focused = document.activeElement
    if (focused && focused !== document.body) return
    sectionRef.current?.querySelector(walletError ? '.wallet-error' : '.wallet-buttons button')?.focus()
  }, [walletError, sectionRef])
}

const LoginHeader = ({ isSignUp }) => {
  const { t } = useTranslation()
  return (
    <div className="login-header">
      <h1 className="gradient-text">
        {isSignUp ? t('auth.createAccountTitle') : t('auth.welcomeBack')}
      </h1>
    </div>
  )
}

// Always rendered: popover="auto" keeps it hidden until the wallet button
// shows it, and its toggle listeners must exist before the first open.
const EvmWalletPicker = ({ id, picker, onSelect }) => (
  <div id={id} ref={picker.pickerRef} popover="auto" className="wallet-picker">
    {picker.wallets.map((wallet) => (
      <button
        key={wallet.info.uuid}
        className="wallet-option"
        onClick={() => onSelect(wallet)}
      >
        <img src={wallet.info.icon} alt={wallet.info.name} width={24} height={24} />
        {wallet.info.name}
      </button>
    ))}
  </div>
)

const SolanaWalletPicker = ({ id, picker, onSelect }) => (
  <div id={id} ref={picker.pickerRef} popover="auto" className="wallet-picker">
    {picker.wallets.map((wallet) => (
      <button
        key={wallet.name}
        className="wallet-option"
        onClick={() => onSelect(wallet)}
      >
        {wallet.icon
          ? <img src={wallet.icon} alt={wallet.name} width={24} height={24} />
          : <SolanaIcon />
        }
        {wallet.name}
      </button>
    ))}
  </div>
)

const EmailAuthForm = ({ isSignUp, formData, submitting, onInputChange, onSubmit, onForgotPassword }) => {
  const { t } = useTranslation()
  return (
    <form className="login-form" onSubmit={onSubmit}>
      <div className="form-group">
        <label htmlFor="email">{t('auth.email')}</label>
        <div className="input-wrapper">
          <input
            type="email"
            id="email"
            name="email"
            value={formData.email}
            onChange={onInputChange}
            placeholder={t('auth.emailPlaceholder')}
            autoComplete="email"
          />
          <MailIcon />
        </div>
      </div>

      <div className={isSignUp ? 'password-row' : undefined}>
        <div className="form-group">
          <label htmlFor="password">{t('auth.password')}</label>
          <div className="input-wrapper">
            <input
              type="password"
              id="password"
              name="password"
              value={formData.password}
              onChange={onInputChange}
              placeholder="••••••••"
              autoComplete={isSignUp ? 'new-password' : 'current-password'}
              maxLength={MAX_PASSWORD_LENGTH}
            />
            <LockIcon />
          </div>
        </div>

        {isSignUp && (
          <div className="form-group">
            <label htmlFor="confirmPassword">{t('auth.confirmPassword')}</label>
            <div className="input-wrapper">
              <input
                type="password"
                id="confirmPassword"
                name="confirmPassword"
                value={formData.confirmPassword}
                onChange={onInputChange}
                placeholder="••••••••"
                autoComplete="new-password"
                maxLength={MAX_PASSWORD_LENGTH}
              />
              <LockIcon />
            </div>
          </div>
        )}
      </div>

      {!isSignUp && (
        <div className="forgot-password-link">
          <button
            type="button"
            className="auth-link"
            onClick={onForgotPassword}
          >
            {t('auth.forgotPassword')}
          </button>
        </div>
      )}

      <button
        type="submit"
        className="btn login-button email-submit-button"
        disabled={submitting}
      >
        {submitting ? t('auth.pleaseWait') : (isSignUp ? t('auth.createAccountTitle') : t('auth.signIn'))}
      </button>
    </form>
  )
}

const WalletError = ({ walletError, onDismissError }) => {
  const { t } = useTranslation()
  return (
    <div role="alert">
      <button
        type="button"
        className="wallet-error"
        onClick={onDismissError}
        title={t('auth.dismissWalletError')}
      >
        <span>{walletError}</span>
        <span className="wallet-error-close" aria-hidden="true">✕</span>
      </button>
    </div>
  )
}

// Wallet sign-in. Shown in both modes: a wallet auto-creates its profile on
// first use, so the same buttons sign in and sign up.
const WalletAuthSection = ({
  disabled,
  evm,
  solana,
  walletButtonsRef,
  onEvmClick,
  onSolanaClick,
  onSelectEvm,
  onSelectSolana,
  walletError,
  onDismissError
}) => {
  const { t } = useTranslation()
  const pickerId = useId()
  const sectionRef = useRef(null)
  useWalletErrorFocus(walletError, sectionRef)

  return (
    <div ref={sectionRef}>
      <div className="auth-divider">
        <span>{t('auth.orContinueWithWallet')}</span>
      </div>

      {walletError ? (
        <WalletError walletError={walletError} onDismissError={onDismissError} />
      ) : (
        <div className="wallet-buttons" ref={walletButtonsRef}>
          <button
            className="btn login-button evm-wallet-button"
            onClick={onEvmClick}
            disabled={disabled}
            popovertarget={`${pickerId}-evm`}
            aria-expanded={evm.isOpen}
          >
            <EthereumIcon />
            {t('auth.ethereum')}
          </button>

          <button
            className="btn login-button solana-button"
            onClick={onSolanaClick}
            disabled={disabled}
            popovertarget={`${pickerId}-solana`}
            aria-expanded={solana.isOpen}
          >
            <SolanaIcon />
            {t('auth.solana')}
          </button>
        </div>
      )}

      <EvmWalletPicker id={`${pickerId}-evm`} picker={evm} onSelect={onSelectEvm} />
      <SolanaWalletPicker id={`${pickerId}-solana`} picker={solana} onSelect={onSelectSolana} />
    </div>
  )
}

const AuthFooter = ({ isSignUp, onToggleMode }) => {
  const { t } = useTranslation()
  return (
    <div className="auth-footer">
      <p>
        {isSignUp ? t('auth.alreadyHaveAccount') : t('auth.dontHaveAccount')}
        {' '}
        <button className="auth-link" onClick={onToggleMode}>
          {isSignUp ? t('auth.signIn') : t('auth.signUp')}
        </button>
      </p>
      <p className="auth-legal">
        <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">{t('auth.privacy')}</a>
        {' · '}
        <a href={TERMS_URL} target="_blank" rel="noopener noreferrer">{t('auth.terms')}</a>
      </p>
    </div>
  )
}

// Forgot Password View
const ForgotPasswordView = ({ theme, error, message, formData, submitting, onInputChange, onSubmit, onBack }) => {
  const { t } = useTranslation()
  return (
    <div className="login-container">
      <div className="login-card">
      <div className="login-logo">
        <img src={theme === 'light' ? '/assets/logo-dark.svg' : '/assets/logo.svg'} alt="Da Nang Blockchain Hub Portal" />
      </div>
      <div className="login-header">
        <h1 className="gradient-text">{t('auth.resetPasswordTitle')}</h1>
          <p className="login-subtitle">{t('auth.resetPasswordSubtitle')}</p>
        </div>

        <form className="login-form" onSubmit={onSubmit}>
          {error && <div className="auth-error">{error}</div>}
          {message && <div className="auth-success">{message}</div>}

          <div className="form-group">
            <label htmlFor="email">{t('auth.email')}</label>
            <div className="input-wrapper">
              <input
                type="email"
                id="email"
                name="email"
                value={formData.email}
                onChange={onInputChange}
                placeholder={t('auth.emailPlaceholder')}
                autoComplete="email"
              />
              <MailIcon />
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary login-button"
            disabled={submitting}
          >
            {submitting ? t('auth.sending') : t('auth.sendResetLink')}
          </button>
        </form>

        <div className="auth-footer">
          <button
            className="auth-link"
            onClick={onBack}
          >
            {t('auth.backToSignIn')}
          </button>
        </div>
      </div>
    </div>
  )
}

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
    setWalletError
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
