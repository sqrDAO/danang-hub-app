import { useSyncExternalStore } from 'react'
import { disablePushNotifications, enablePushNotifications } from '../../../services/pushNotifications'
import { isDeviceOptedIn, isDevicePushOn, subscribeDeviceOptIn } from '../../../utils/pushDeviceOptIn'

const getPushPreferenceValue = (preferences) => preferences?.pushNotifications === true

export const getPushPreferenceHelp = (supported, permission, t) => {
  if (!supported) return t('profile.pushNotificationsUnsupported')
  if (permission === 'denied') return t('profile.pushNotificationsDenied')
  if (permission === 'granted') return t('profile.pushNotificationsGranted')
  return t('profile.pushNotificationsHelp')
}

export const currentNotificationPermission = () =>
  typeof Notification !== 'undefined' ? Notification.permission : 'default'

// On compares against a registered phone, not the switch: a phone the launch
// refresh hasn't adopted (or failed to) shows On but has no device doc, so
// saving On registers it.
export const syncPushPreference = async (uid, desiredPushNotifications, currentPushNotifications) => {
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
export const readDevicePushOn = (uid, preferences) => isDevicePushOn(uid, {
  preferenceEnabled: getPushPreferenceValue(preferences),
  permission: currentNotificationPermission()
})

export const useDevicePushOn = (uid, preferences) => useSyncExternalStore(
  subscribeDeviceOptIn,
  () => readDevicePushOn(uid, preferences)
)
