// Maps a refusal from the updateEventRegistration callable to a toast key.
// The callable answers failed-precondition with details.reason; anything else
// (network, permission, unknown) keeps the action's own generic message.
const REASON_KEYS = {
  full: 'toast.eventFull',
  'not-full': 'toast.eventHasSpots',
  'not-approved': 'toast.eventNotAvailable',
  started: 'toast.eventNotAvailable',
  'already-registered': 'toast.alreadyRegistered'
}

const reasonKey = (error) => {
  const reason = error?.details?.reason
  return Object.hasOwn(REASON_KEYS, reason) ? REASON_KEYS[reason] : null
}

const isMissingEvent = (error) => error?.code === 'functions/not-found'

// True when the server looked at the event and said no, so what the member is
// looking at is stale and worth reloading.
export const isRegistrationRefusal = (error) =>
  error?.code === 'functions/failed-precondition' || isMissingEvent(error)

export const getRegistrationErrorKey = (error, fallbackKey) =>
  reasonKey(error) || (isMissingEvent(error) ? 'toast.eventNotFound' : fallbackKey)
