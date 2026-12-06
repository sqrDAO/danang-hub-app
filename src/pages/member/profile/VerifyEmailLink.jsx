import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router-dom'

// Admins verify inside the admin layout, members inside theirs.
const verifyEmailPath = (pathname) =>
  pathname.startsWith('/admin') ? '/admin/verify-email' : '/member/verify-email'

export const VerifyEmailLink = () => {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  return <Link to={verifyEmailPath(pathname)} className="profile-link">{t('profile.verifyEmailTitle')}</Link>
}
