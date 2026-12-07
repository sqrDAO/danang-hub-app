import { genderSelectValue, missingProfileFields } from '../../../utils/profileFields'
import { phoneForSave } from '../../../utils/phone'

const URL_PATTERN = /^https?:\/\/.+\..+/

const validateRequiredFields = (data, t) => {
  const [firstMissing] = missingProfileFields(data)
  return firstMissing ? t(firstMissing.error) : null
}

const isInvalidOptionalField = (value, pattern) =>
  Boolean(value && value.trim() && !pattern.test(value.trim()))

// Untouched phone inputs keep the stored value, even an older free-text one.
export const readPhone = (formData, storedPhone) =>
  phoneForSave(formData.get('phoneCountry'), formData.get('phone'), storedPhone)

// Left out when the select still shows what it opened with, so a value the
// select can't show (admin-written) isn't erased by an unrelated save.
const readGenderUpdate = (formData, storedGender) => {
  const gender = formData.get('gender') || ''
  return gender === genderSelectValue(storedGender) ? {} : { gender }
}

export const buildProfileUpdateData = (formData, userProfile) => ({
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
export const buildPreferenceUpdate = (formData) => ({
  eventReminders: formData.get('eventReminders') === 'on',
})

export const validateProfileForm = (data, requireFields, t, phoneValid) => {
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
