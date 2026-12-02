import { useState, useRef, useEffect, useSyncExternalStore } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { profileErrorMessage } from '../../utils/pushErrors'
import { settleProfilePushSync } from '../../utils/profilePushSync'
import { Link, useLocation } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useInvalidateQueries } from '../../hooks/useInvalidateQueries'
import { useAuth } from '../../hooks/useAuth'
import { formatDateDDMMYYYY } from '../../utils/timezone'
import Layout from '../../components/Layout'
import McpTokens from '../../components/McpTokens'
import Avatar from '../../components/Avatar'
import PushInstallHelp from '../../components/PushInstallHelp'
import { updateMember, updateMemberPreferences, getMemberStats } from '../../services/members'
import {
  disablePushNotifications,
  enablePushNotifications,
  getPushInstallHint,
  isMobilePushEligible,
  isPushSupported
} from '../../services/pushNotifications'
import { isDeviceOptedIn, isDevicePushOn, subscribeDeviceOptIn } from '../../utils/pushDeviceOptIn'
import { uploadMemberAvatar } from '../../services/storage'
import useEmailStatus from '../../hooks/useEmailStatus'
import { showToast } from '../../utils/toast'
import { GENDER_OPTIONS, genderLabelKey, genderSelectValue, missingProfileFields } from '../../utils/profileFields'
import { DEFAULT_PHONE_COUNTRY, PHONE_COUNTRIES, formatPhone, phoneForSave, splitPhone } from '../../utils/phone'
import './Profile.css'

const URL_PATTERN = /^https?:\/\/.+\..+/

const walletChainLabel = (address) =>
  address?.startsWith('0x') ? 'auth.ethereumWallet' : 'auth.solanaWallet'

const CopyIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
)

const validateRequiredFields = (data, t) => {
  const [firstMissing] = missingProfileFields(data)
  return firstMissing ? t(firstMissing.error) : null
}

const isInvalidOptionalField = (value, pattern) =>
  Boolean(value && value.trim() && !pattern.test(value.trim()))

const getPushPreferenceValue = (preferences) => preferences?.pushNotifications === true

const getPushPreferenceHelp = (supported, permission, t) => {
  if (!supported) return t('profile.pushNotificationsUnsupported')
  if (permission === 'denied') return t('profile.pushNotificationsDenied')
  if (permission === 'granted') return t('profile.pushNotificationsGranted')
  return t('profile.pushNotificationsHelp')
}

// Untouched phone inputs keep the stored value, even an older free-text one.
const readPhone = (formData, storedPhone) =>
  phoneForSave(formData.get('phoneCountry'), formData.get('phone'), storedPhone)

// Left out when the select still shows what it opened with, so a value the
// select can't show (admin-written) isn't erased by an unrelated save.
const readGenderUpdate = (formData, storedGender) => {
  const gender = formData.get('gender') || ''
  return gender === genderSelectValue(storedGender) ? {} : { gender }
}

const buildProfileUpdateData = (formData, userProfile) => ({
  displayName: formData.get('displayName')?.trim() || '',
  // Only a wallet account's email input is enabled; a disabled one isn't submitted.
  ...(formData.has('email') && { email: formData.get('email').trim() }),
  phone: readPhone(formData, userProfile?.phone).value,
  ...readGenderUpdate(formData, userProfile?.gender),
  bio: formData.get('bio')?.trim() || '',
  company: formData.get('company')?.trim() || '',
  jobTitle: formData.get('jobTitle')?.trim() || '',
  linkedIn: formData.get('linkedIn')?.trim() || '',
  website: formData.get('website')?.trim() || '',
})

// pushNotifications is left out on purpose: the switch is per phone, and only
// enablePushNotifications writes it (true). A stale save must not write it.
const buildPreferenceUpdate = (formData) => ({
  eventReminders: formData.get('eventReminders') === 'on',
})

// Admins verify inside the admin layout, members inside theirs.
const verifyEmailPath = (pathname) =>
  pathname.startsWith('/admin') ? '/admin/verify-email' : '/member/verify-email'

const VerifyEmailLink = () => {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  return <Link to={verifyEmailPath(pathname)} className="profile-link">{t('profile.verifyEmailTitle')}</Link>
}

const currentNotificationPermission = () =>
  typeof Notification !== 'undefined' ? Notification.permission : 'default'

// On compares against a registered phone, not the switch: a phone the launch
// refresh hasn't adopted (or failed to) shows On but has no device doc, so
// saving On registers it.
const syncPushPreference = async (uid, desiredPushNotifications, currentPushNotifications) => {
  if (desiredPushNotifications && !isDeviceOptedIn(uid)) {
    await enablePushNotifications(uid)
  } else if (!desiredPushNotifications && currentPushNotifications) {
    await disablePushNotifications(uid)
  } else {
    return
  }
}

// On/off is per phone, so the switch reflects this phone's marker, not the
// account preference. Subscribed, not read once: the launch refresh can adopt
// or opt out this phone after Profile mounts.
const readDevicePushOn = (uid, preferences) => isDevicePushOn(uid, {
  preferenceEnabled: getPushPreferenceValue(preferences),
  permission: currentNotificationPermission()
})

const useDevicePushOn = (uid, preferences) => useSyncExternalStore(
  subscribeDeviceOptIn,
  () => readDevicePushOn(uid, preferences)
)

const validateProfileForm = (data, requireFields, t, phoneValid) => {
  if (requireFields) {
    const requiredError = validateRequiredFields(data, t)
    if (requiredError) return requiredError
  }
  if (isInvalidOptionalField(data.linkedIn, URL_PATTERN)) {
    return t('profile.validation.invalidLinkedIn')
  }
  if (isInvalidOptionalField(data.website, URL_PATTERN)) {
    return t('profile.validation.invalidWebsite')
  }
  if (!phoneValid) {
    return t('profile.validation.invalidPhone')
  }
  return null
}

const formatMemberSince = (createdAt, t) => {
  if (!createdAt) return null
  const date = new Date(createdAt)
  const now = new Date()
  const months = Math.floor((now - date) / (1000 * 60 * 60 * 24 * 30))
  if (months < 1) return t('profile.memberSinceRelative.lessThanMonth')
  if (months === 1) return t('profile.memberSinceRelative.oneMonth')
  if (months < 12) return t('profile.memberSinceRelative.months', { count: months })
  const years = Math.floor(months / 12)
  return years === 1 ? t('profile.memberSinceRelative.oneYear') : t('profile.memberSinceRelative.years', { count: years })
}

const ProfileHeader = ({ userProfile, isAvatarUploading, avatarInputRef, onAvatarChange }) => {
  const { t } = useTranslation()
  return (
    <div className="profile-header">
      <div className="profile-avatar-wrap">
        <Avatar
          src={userProfile.photoURL}
          name={userProfile.displayName}
          size="xl"
          className="profile-avatar"
        />
        {isAvatarUploading && <div className="profile-avatar-overlay"><span className="spinner"></span></div>}
        <label className="profile-avatar-upload">
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/jpeg,image/jpg,image/png,image/webp"
            onChange={onAvatarChange}
            disabled={isAvatarUploading}
            aria-label={t('profile.changePhoto')}
          />
          <span>{t('profile.changePhoto')}</span>
        </label>
      </div>
      <div className="profile-info">
        <h2 className="profile-name">{userProfile.displayName || 'N/A'}</h2>
        {userProfile.email && <p className="profile-email">{userProfile.email}</p>}
        <span className={`membership-badge ${userProfile.membershipType}`}>
          {userProfile.membershipType || 'member'}
        </span>
      </div>
    </div>
  )
}

const WalletAddressEditField = ({ address, copiedAddress, onCopy }) => {
  const { t } = useTranslation()
  return (
    <div className="form-group">
      <label className="form-label">{t(walletChainLabel(address))}</label>
      <div className="wallet-address-field">
        <input
          type="text"
          className="form-field wallet-address-input"
          value={address}
          readOnly
        />
        <button
          type="button"
          className="wallet-copy-btn"
          onClick={() => onCopy(address)}
          title={t('profile.copyAddress')}
        >
          {copiedAddress ? t('profile.copied') : <CopyIcon />}
        </button>
      </div>
    </div>
  )
}

const PushNotificationPreferenceField = ({
  devicePushOn,
  mobilePushEligible,
  pushSupported,
  pushPreferenceHelp
}) => {
  const { t } = useTranslation()
  // null until the member touches the box: until then it follows this phone,
  // which a launch refresh can change while the form is open.
  const [pushChoice, setPushChoice] = useState(null)
  // An iPhone tab or in-app browser can't push yet: show how to get there.
  const installHint = pushSupported ? null : getPushInstallHint()
  if (mobilePushEligible) {
    return (
      <div className="form-group form-group-checkbox">
        <label className="form-label form-label-checkbox">
          <input
            type="checkbox"
            name="pushNotifications"
            checked={pushChoice ?? devicePushOn}
            onChange={(e) => setPushChoice(e.target.checked)}
            data-touched={pushChoice !== null}
            disabled={!pushSupported}
          />
          <span>{t('profile.pushNotifications')}</span>
        </label>
        {installHint
          ? <PushInstallHelp hint={installHint} className="form-field-note" />
          : <p className="form-field-note">{pushPreferenceHelp}</p>}
      </div>
    )
  }
  return (
    <div className="form-group">
      <p className="form-field-note">{t('profile.pushNotificationsManagedPerPhone')}</p>
    </div>
  )
}

// Locked to the sign-in email, except for a wallet account, which has none
// and may type its own contact address. Nothing is ever sent to that one.
const EmailFormField = ({ emailStatus, userProfile }) => {
  const { t } = useTranslation()
  const isWallet = emailStatus === 'none'
  return (
    <div className="form-group">
      <label className="form-label" htmlFor="profile-email">{t('profile.email')}</label>
      <input
        id="profile-email"
        type="email"
        name="email"
        className="form-field"
        defaultValue={userProfile.email}
        placeholder={isWallet ? t('profile.optional') : undefined}
        disabled={!isWallet}
      />
      {isWallet && <p className="form-field-note form-field-note--flush">{t('profile.walletEmailHelp')}</p>}
    </div>
  )
}

// Localized region names, Vietnam first, the rest alphabetical by name.
// Region names from Intl.DisplayNames, or the region code where it's missing
// (Safari before 14.1) or rejects the locale.
const regionNamer = (language) => {
  try {
    const names = new Intl.DisplayNames([language, 'en'].filter(Boolean), { type: 'region' })
    return (region) => names.of(region) || region
  } catch {
    return (region) => region
  }
}

const usePhoneCountryOptions = () => {
  const { i18n } = useTranslation()
  const nameOf = regionNamer(i18n.language)
  // Dial code first, so a narrow select still shows it.
  const options = PHONE_COUNTRIES.map(({ region, dialCode }) => {
    const name = nameOf(region)
    return { region, name, label: `+${dialCode} ${name}` }
  })
  const [first] = options.filter(({ region }) => region === DEFAULT_PHONE_COUNTRY)
  const rest = options
    .filter(({ region }) => region !== DEFAULT_PHONE_COUNTRY)
    .sort((a, b) => a.name.localeCompare(b.name, i18n.language))
  return [first, ...rest]
}

// Dial-code picker + national number; saved as E.164 (utils/phone.js). An older
// free-text number opens split into the two, and is normalized on save.
const PhoneFormField = ({ phone }) => {
  const { t } = useTranslation()
  const options = usePhoneCountryOptions()
  const { region, national } = splitPhone(phone)
  return (
    <div className="form-group">
      <label className="form-label" htmlFor="profile-phone">{t('profile.phone')}</label>
      <div className="phone-field">
        <select
          name="phoneCountry"
          className="form-field phone-country-select"
          defaultValue={region}
          autoComplete="tel-country-code"
          aria-label={t('profile.phoneCountry')}
        >
          {options.map((option) => (
            <option key={option.region} value={option.region}>{option.label}</option>
          ))}
        </select>
        <input
          id="profile-phone"
          type="tel"
          name="phone"
          inputMode="tel"
          autoComplete="tel-national"
          className="form-field phone-number-input"
          defaultValue={national}
          placeholder={t('profile.phonePlaceholder')}
        />
      </div>
      <p className="form-field-note form-field-note--flush">{t('profile.phoneHelp')}</p>
    </div>
  )
}

const GenderFormField = ({ gender }) => {
  const { t } = useTranslation()
  return (
    <div className="form-group">
      <label className="form-label" htmlFor="profile-gender">{t('profile.gender')}</label>
      <select id="profile-gender" name="gender" className="form-field" defaultValue={genderSelectValue(gender)}>
        <option value="">{t('profile.genderUnset')}</option>
        {GENDER_OPTIONS.map((option) => (
          <option key={option} value={option}>{t(`profile.genderOptions.${option}`)}</option>
        ))}
      </select>
      <p className="form-field-note form-field-note--flush">{t('profile.genderHelp')}</p>
    </div>
  )
}

const ProfileEditForm = ({
  userProfile,
  profileComplete,
  preferences,
  isUpdating,
  copiedAddress,
  onCopyAddress,
  onSubmit,
  onFormChange,
  onCancel,
  mobilePushEligible,
  pushSupported,
  pushPreferenceHelp,
  devicePushOn,
  emailStatus,
}) => {
  const { t } = useTranslation()
  return (
    <form onSubmit={onSubmit} className="profile-form" onChange={onFormChange}>
      <section className="profile-section">
        <h3 className="profile-section-title">{t('profile.basicInfo')}</h3>
        <div className="form-group">
          <label className="form-label">{t('profile.name')} {!profileComplete && <span className="form-required">*</span>}</label>
          <input
            type="text"
            name="displayName"
            className="form-field"
            defaultValue={userProfile.displayName}
            placeholder="Your full name"
            required
          />
        </div>
        <EmailFormField emailStatus={emailStatus} userProfile={userProfile} />
        <PhoneFormField phone={userProfile.phone} />
        <GenderFormField gender={userProfile.gender} />
        {userProfile.walletAddress && (
          <WalletAddressEditField
            address={userProfile.walletAddress}
            copiedAddress={copiedAddress}
            onCopy={onCopyAddress}
          />
        )}
      </section>

      <section className="profile-section">
        <h3 className="profile-section-title">{t('profile.professional')}</h3>
        <div className="form-group">
          <label className="form-label">{t('profile.company')} {!profileComplete && <span className="form-required">*</span>}</label>
          <input
            type="text"
            name="company"
            className="form-field"
            defaultValue={userProfile.company}
            placeholder={profileComplete ? t('profile.optional') : 'Your company or organization'}
            required={!profileComplete}
          />
        </div>
        <div className="form-group">
          <label className="form-label">{t('profile.role')} {!profileComplete && <span className="form-required">*</span>}</label>
          <input
            type="text"
            name="jobTitle"
            className="form-field"
            defaultValue={userProfile.jobTitle}
            placeholder={profileComplete ? t('profile.optional') : 'Your job title or role'}
            required={!profileComplete}
          />
        </div>
        <div className="form-group">
          <label className="form-label">{t('profile.linkedIn')}</label>
          <input
            type="url"
            name="linkedIn"
            className="form-field"
            defaultValue={userProfile.linkedIn}
            placeholder="https://linkedin.com/in/..."
          />
        </div>
        <div className="form-group">
          <label className="form-label">{t('profile.website')}</label>
          <input
            type="url"
            name="website"
            className="form-field"
            defaultValue={userProfile.website}
            placeholder="https://..."
          />
        </div>
      </section>

      <section className="profile-section">
        <h3 className="profile-section-title">{t('profile.about')}</h3>
        <div className="form-group">
          <label className="form-label">{t('profile.bio')}</label>
          <textarea
            name="bio"
            className="form-field form-field-textarea"
            defaultValue={userProfile.bio}
            placeholder="A short bio about you"
            rows={4}
          />
        </div>
      </section>

      <section className="profile-section">
        <h3 className="profile-section-title">{t('profile.preferences')}</h3>
        <div className="form-group form-group-checkbox">
          <label className="form-label form-label-checkbox">
            <input
              type="checkbox"
              name="eventReminders"
              defaultChecked={preferences.eventReminders !== false}
            />
            <span>{t('profile.eventReminders')}</span>
          </label>
        </div>
        <PushNotificationPreferenceField
          devicePushOn={devicePushOn}
          mobilePushEligible={mobilePushEligible}
          pushSupported={pushSupported}
          pushPreferenceHelp={pushPreferenceHelp}
        />
      </section>

      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={isUpdating}>
          {isUpdating ? t('profile.saving') : t('common.save')}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onCancel}
          disabled={isUpdating}
        >
          {t('common.cancel')}
        </button>
      </div>
    </form>
  )
}

const ProfileWalletDetail = ({ address, copiedAddress, onCopy }) => {
  const { t } = useTranslation()
  return (
    <div className="profile-detail-item profile-detail-wallet">
      <span className="detail-label">{t(walletChainLabel(address))}</span>
      <span className="detail-value wallet-address-display">
        <span className="wallet-address-text">{address}</span>
        <button
          className="wallet-copy-btn"
          onClick={() => onCopy(address)}
          title={t('profile.copyAddress')}
        >
          {copiedAddress ? t('profile.copied') : <CopyIcon />}
        </button>
      </span>
    </div>
  )
}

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
          {userProfile.createdAt
            ? `${formatDateDDMMYYYY(userProfile.createdAt)} (${formatMemberSince(userProfile.createdAt, t)})`
            : t('common.na')}
        </span>
      </div>
    </section>
  )
}

const ProfileDetails = ({ userProfile, preferences, stats, statsLoading, copiedAddress, onCopyAddress, onEdit, mobilePushEligible, devicePushOn, emailStatus }) => {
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

// Names only what is still missing; the field labels come from the locale files.
const ProfileCompleteBanner = ({ userProfile }) => {
  const { t, i18n } = useTranslation()
  const missing = missingProfileFields(userProfile).map(({ label }) => t(label))
  if (missing.length === 0) return null
  const fields = new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(missing)
  return (
    <div className="profile-complete-banner glass" role="alert">
      <p className="profile-complete-banner-text">
        <Trans i18nKey="profile.completeBanner" values={{ fields }} components={{ strong: <strong /> }} />
      </p>
    </div>
  )
}

// An incomplete profile opens straight into the edit form.
const useEditMode = (profileComplete, userProfile) => {
  const [isEditing, setIsEditing] = useState(false)
  useEffect(() => {
    if (!profileComplete && userProfile) {
      setIsEditing(true)
    }
  }, [profileComplete, userProfile])
  return [isEditing, setIsEditing]
}

const MemberProfile = () => {
  const { t } = useTranslation()
  const { userProfile, currentUser, refreshUserProfile, isProfileComplete } = useAuth()
  const isAdminRoute = useLocation().pathname.startsWith('/admin')
  const invalidate = useInvalidateQueries()
  const profileComplete = isProfileComplete()
  const [isEditing, setIsEditing] = useEditMode(profileComplete, userProfile)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [copiedAddress, setCopiedAddress] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [pushSupported, setPushSupported] = useState(true)
  const [mobilePushEligible, setMobilePushEligible] = useState(isMobilePushEligible)
  const [pushPermission, setPushPermission] = useState(currentNotificationPermission)
  const avatarInputRef = useRef(null)
  const devicePushOn = useDevicePushOn(currentUser?.uid, userProfile?.preferences)
  const [emailStatus] = useEmailStatus(currentUser)

  const copyAddress = async (addr) => {
    try {
      await navigator.clipboard.writeText(addr)
      setCopiedAddress(true)
      setTimeout(() => setCopiedAddress(false), 2000)
    } catch {
      showToast(t('profile.copyFailed'), 'error')
    }
  }

  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['memberStats', currentUser?.uid],
    queryFn: () => getMemberStats(currentUser.uid),
    enabled: !!currentUser?.uid
  })

  const avatarMutation = useMutation({
    mutationFn: async ({ uid, file }) => {
      const photoURL = await uploadMemberAvatar(uid, file)
      await updateMember(uid, { photoURL })
      return photoURL
    },
    onSuccess: async () => {
      if (typeof refreshUserProfile === 'function') {
        await refreshUserProfile()
      }
      invalidate('members')
      showToast(t('toast.photoUpdated'), 'success')
    },
    onError: (error) => {
      showToast(error.message || t('toast.photoUpdateFailed'), 'error')
    }
  })

  useEffect(() => {
    let isActive = true

    const checkPushSupport = async () => {
      const mobileEligible = isMobilePushEligible()
      const supported = await isPushSupported()
      if (!isActive) return
      setMobilePushEligible(mobileEligible)
      setPushSupported(supported)
      setPushPermission(currentNotificationPermission())
    }

    checkPushSupport()

    return () => {
      isActive = false
    }
  }, [])

  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (hasUnsavedChanges && isEditing) {
        e.preventDefault()
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [hasUnsavedChanges, isEditing])

  const handleSubmit = async (e) => {
    e.preventDefault()
    const formData = new FormData(e.target)
    const pushInput = e.target.elements.namedItem('pushNotifications')
    // Read now, not from render: a launch refresh may have changed the marker
    // while the form was open.
    const currentPushOn = readDevicePushOn(currentUser.uid, userProfile?.preferences)
    // Only a switch the member touched changes this phone.
    const pushTouched = pushInput?.dataset.touched === 'true' && !pushInput.disabled
    const desiredPushNotifications = pushTouched ? pushInput.checked : currentPushOn
    const data = buildProfileUpdateData(formData, userProfile)
    const phoneValid = readPhone(formData, userProfile.phone).valid
    const validationError = validateProfileForm(data, !profileComplete, t, phoneValid)
    if (validationError) {
      showToast(validationError, 'error')
      return
    }

    setIsSaving(true)
    try {
      const pushSync = syncPushPreference(
        currentUser.uid,
        desiredPushNotifications,
        currentPushOn
      )
      // Untouched, the sync can only register a phone that shows On; that is
      // best effort, so a failure must not lose the member's profile edits.
      await settleProfilePushSync({
        sync: pushSync, touched: pushTouched,
        onWarning: () => showToast(t('toast.pushCleanupWarning'), 'warning'),
        onPermissionChange: setPushPermission, readPermission: currentNotificationPermission
      })
      await updateMemberPreferences(currentUser.uid, buildPreferenceUpdate(formData), data)

      if (typeof refreshUserProfile === 'function') {
        await refreshUserProfile()
      }
      invalidate('members')
      setIsEditing(false)
      setHasUnsavedChanges(false)
      showToast(t('toast.profileUpdated'), 'success')
    } catch (error) {
      showToast(profileErrorMessage(error, t), 'error')
    } finally {
      setIsSaving(false)
    }
  }

  const handleAvatarChange = (e) => {
    const file = e.target.files?.[0]
    if (file && currentUser?.uid) {
      avatarMutation.mutate({ uid: currentUser.uid, file })
    }
    e.target.value = ''
  }

  const handleFormChange = () => {
    setHasUnsavedChanges(true)
  }

  if (!userProfile) {
    return (
      <Layout>
        <div className="container">
          <div className="spinner"></div>
        </div>
      </Layout>
    )
  }

  const preferences = userProfile.preferences || {}
  const isAvatarUploading = avatarMutation.isPending
  const pushPreferenceHelp = getPushPreferenceHelp(pushSupported, pushPermission, t)

  return (
    <Layout isAdmin={isAdminRoute}>
      <div className="container">
        <h1 className="page-title">{t('profile.title')}</h1>

        {!profileComplete && <ProfileCompleteBanner userProfile={userProfile} />}

        <div className="profile-card glass">
          <ProfileHeader
            userProfile={userProfile}
            isAvatarUploading={isAvatarUploading}
            avatarInputRef={avatarInputRef}
            onAvatarChange={handleAvatarChange}
          />

          {isEditing ? (
            <ProfileEditForm
              userProfile={userProfile}
              profileComplete={profileComplete}
              preferences={preferences}
              isUpdating={isSaving}
              copiedAddress={copiedAddress}
              onCopyAddress={copyAddress}
              onSubmit={handleSubmit}
              onFormChange={handleFormChange}
              onCancel={() => {
                setIsEditing(false)
                setHasUnsavedChanges(false)
              }}
              mobilePushEligible={mobilePushEligible}
              pushSupported={pushSupported}
              pushPreferenceHelp={pushPreferenceHelp}
              devicePushOn={devicePushOn}
              emailStatus={emailStatus}
            />
          ) : (
            <ProfileDetails
              userProfile={userProfile}
              preferences={preferences}
              stats={stats}
              statsLoading={statsLoading}
              copiedAddress={copiedAddress}
              onCopyAddress={copyAddress}
              onEdit={() => setIsEditing(true)}
              mobilePushEligible={mobilePushEligible}
              devicePushOn={devicePushOn}
              emailStatus={emailStatus}
            />
          )}
        </div>
        <McpTokens />
      </div>
    </Layout>
  )
}

export default MemberProfile
