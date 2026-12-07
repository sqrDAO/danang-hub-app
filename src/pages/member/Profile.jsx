import { useState, useRef, useEffect } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { profileErrorMessage } from '../../utils/pushErrors'
import { settleProfilePushSync } from '../../utils/profilePushSync'
import { useLocation } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useInvalidateQueries } from '../../hooks/useInvalidateQueries'
import { useAuth } from '../../hooks/useAuth'
import Layout from '../../components/Layout'
import McpTokens from '../../components/McpTokens'
import Avatar from '../../components/Avatar'
import { updateMember, updateMemberPreferences, getMemberStats } from '../../services/members'
import { isMobilePushEligible, isPushSupported } from '../../services/pushNotifications'
import { uploadMemberAvatar } from '../../services/storage'
import useEmailStatus from '../../hooks/useEmailStatus'
import { showToast } from '../../utils/toast'
import { missingProfileFields } from '../../utils/profileFields'
import {
  getPushPreferenceHelp,
  currentNotificationPermission,
  syncPushPreference,
  readDevicePushOn,
  useDevicePushOn
} from './profile/pushPreference'
import { readPhone, buildProfileUpdateData, buildPreferenceUpdate, validateProfileForm } from './profile/profileForm'
import { ProfileEditForm } from './profile/ProfileEditForm'
import { ProfileDetails } from './profile/ProfileDetails'
import './Profile.css'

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
