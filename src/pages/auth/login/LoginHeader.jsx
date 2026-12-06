import { useTranslation } from 'react-i18next'
import { PRIVACY_URL, TERMS_URL } from '../../../utils/legalLinks'

export const LoginHeader = ({ isSignUp }) => {
  const { t } = useTranslation()
  return (
    <div className="login-header">
      <h1 className="gradient-text">
        {isSignUp ? t('auth.createAccountTitle') : t('auth.welcomeBack')}
      </h1>
    </div>
  )
}

export const AuthFooter = ({ isSignUp, onToggleMode }) => {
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
