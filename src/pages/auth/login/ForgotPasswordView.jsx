import { useTranslation } from 'react-i18next'
import { MailIcon } from './LoginIcons'

// Forgot Password View
export const ForgotPasswordView = ({ theme, error, message, formData, submitting, onInputChange, onSubmit, onBack }) => {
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
