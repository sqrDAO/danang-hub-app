import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import PushInstallHelp from '../../../components/PushInstallHelp'
import { getPushInstallHint } from '../../../services/pushNotifications'
import { GENDER_OPTIONS, genderSelectValue } from '../../../utils/profileFields'
import { DEFAULT_PHONE_COUNTRY, PHONE_COUNTRIES, splitPhone } from '../../../utils/phone'
import { WalletAddressEditField } from './WalletAddress'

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

export const ProfileEditForm = ({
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
