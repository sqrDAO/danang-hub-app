import { useTranslation } from 'react-i18next'
import { MailIcon, LockIcon } from './LoginIcons'
import { MAX_PASSWORD_LENGTH } from './loginValidation'

export const EmailAuthForm = ({ isSignUp, formData, submitting, onInputChange, onSubmit, onForgotPassword }) => {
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
