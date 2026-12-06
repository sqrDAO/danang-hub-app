import { useTranslation } from 'react-i18next'
import { formatMemberSinceDetail } from '../../../utils/memberSince'
import { genderLabelKey } from '../../../utils/profileFields'
import { formatPhone } from '../../../utils/phone'
import { VerifyEmailLink } from './VerifyEmailLink'
import { ProfileWalletDetail } from './WalletAddress'

const ProfileProfessionalSection = ({ userProfile }) => {
  const { t } = useTranslation()
  return (
    <section className="profile-section">
      <h3 className="profile-section-title">{t('profile.professional')}</h3>
      <div className="profile-detail-item">
        <span className="detail-label">{t('profile.company')}</span>
        <span className="detail-value">{userProfile.company || '—'}</span>
      </div>
      <div className="profile-detail-item">
        <span className="detail-label">{t('profile.role')}</span>
        <span className="detail-value">{userProfile.jobTitle || '—'}</span>
      </div>
      <div className="profile-detail-item">
        <span className="detail-label">{t('profile.linkedIn')}</span>
        <span className="detail-value">
          {userProfile.linkedIn ? (
            <a href={userProfile.linkedIn} target="_blank" rel="noopener noreferrer" className="profile-link">
              {userProfile.linkedIn}
            </a>
          ) : '—'}
        </span>
      </div>
      <div className="profile-detail-item">
        <span className="detail-label">{t('profile.website')}</span>
        <span className="detail-value">
          {userProfile.website ? (
            <a href={userProfile.website} target="_blank" rel="noopener noreferrer" className="profile-link">
              {userProfile.website}
            </a>
          ) : '—'}
        </span>
      </div>
    </section>
  )
}

const ProfilePreferencesSection = ({ preferences, mobilePushEligible, devicePushOn }) => {
  const { t } = useTranslation()
  return (
    <section className="profile-section">
      <h3 className="profile-section-title">{t('profile.preferences')}</h3>
      <div className="profile-detail-item">
        <span className="detail-label">{t('profile.eventReminders')}</span>
        <span className="detail-value">{preferences.eventReminders !== false ? t('common.on') : t('common.off')}</span>
      </div>
      {mobilePushEligible && (
        <div className="profile-detail-item">
          <span className="detail-label">{t('profile.pushNotifications')}</span>
          <span className="detail-value">{devicePushOn ? t('common.on') : t('common.off')}</span>
        </div>
      )}
    </section>
  )
}

const ProfileActivitySection = ({ userProfile, stats, statsLoading }) => {
  const { t } = useTranslation()
  return (
    <section className="profile-section profile-section-activity">
      <h3 className="profile-section-title">{t('profile.activity')}</h3>
      {statsLoading ? (
        <div className="profile-stats-loading">{t('common.loading')}</div>
      ) : stats ? (
        <div className="profile-stats">
          <div className="profile-stat">
            <span className="profile-stat-value">{stats.totalBookings}</span>
            <span className="profile-stat-label">{t('profile.bookings')}</span>
          </div>
          <div className="profile-stat">
            <span className="profile-stat-value">{stats.eventsAttended}</span>
            <span className="profile-stat-label">{t('profile.eventsAttended')}</span>
          </div>
          <div className="profile-stat">
            <span className="profile-stat-value">{stats.eventsOrganized}</span>
            <span className="profile-stat-label">{t('profile.eventsOrganized')}</span>
          </div>
        </div>
      ) : null}
      <div className="profile-detail-item">
        <span className="detail-label">{t('profile.memberSince')}</span>
        <span className="detail-value">
          {formatMemberSinceDetail(userProfile.createdAt, t)}
        </span>
      </div>
    </section>
  )
}

export const ProfileDetails = ({ userProfile, preferences, stats, statsLoading, copiedAddress, onCopyAddress, onEdit, mobilePushEligible, devicePushOn, emailStatus }) => {
  const { t } = useTranslation()
  return (
    <>
      <section className="profile-section">
        <h3 className="profile-section-title">{t('profile.basicInfo')}</h3>
        <div className="profile-detail-item">
          <span className="detail-label">{t('profile.displayName')}</span>
          <span className="detail-value">{userProfile.displayName || '—'}</span>
        </div>
        <div className="profile-detail-item profile-detail-email">
          <span className="detail-label">{t('profile.email')}</span>
          <span className="detail-value">
            <span>{userProfile.email || '—'}</span>
            {/* No link in the edit form: leaving it would drop unsaved edits. */}
            {emailStatus === 'unverified' && <VerifyEmailLink />}
          </span>
        </div>
        <div className="profile-detail-item">
          <span className="detail-label">{t('profile.phone')}</span>
          <span className="detail-value">{formatPhone(userProfile.phone) || '—'}</span>
        </div>
        <div className="profile-detail-item">
          <span className="detail-label">{t('profile.gender')}</span>
          <span className="detail-value">{genderLabelKey(userProfile.gender) ? t(genderLabelKey(userProfile.gender)) : '—'}</span>
        </div>
        {userProfile.walletAddress && (
          <ProfileWalletDetail
            address={userProfile.walletAddress}
            copiedAddress={copiedAddress}
            onCopy={onCopyAddress}
          />
        )}
      </section>

      <ProfileProfessionalSection userProfile={userProfile} />

      <section className="profile-section">
        <h3 className="profile-section-title">{t('profile.about')}</h3>
        <div className="profile-detail-item profile-detail-bio">
          <span className="detail-label">{t('profile.bio')}</span>
          <span className="detail-value">{userProfile.bio || '—'}</span>
        </div>
      </section>

      <ProfilePreferencesSection
        preferences={preferences}
        mobilePushEligible={mobilePushEligible}
        devicePushOn={devicePushOn}
      />

      <ProfileActivitySection userProfile={userProfile} stats={stats} statsLoading={statsLoading} />

      <div className="profile-actions">
        <button className="btn btn-primary" onClick={onEdit}>
          {t('profile.editProfile')}
        </button>
      </div>
    </>
  )
}
