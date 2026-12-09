import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useInvalidateQueries } from '../../../hooks/useInvalidateQueries'
import { registerForEvent, unregisterFromEvent, addToWaitlist, removeFromWaitlist } from '../../../services/events'
import { getEventOrganizer } from '../../../services/functions'
import { showToast } from '../../../utils/toast'
import { isPendingFor } from '../../../utils/mutationTarget'
import { promptPushOptInAfterSuccess } from '../../../utils/pushOptInPrompt'
import { EVENT_LIST_KEYS, registerFromEventCard } from '../../../utils/eventRegistrationAction'
import { getRegistrationErrorKey, isRegistrationRefusal } from '../../../utils/eventRegistrationErrors'
import { clearActionParams } from './useMemberEventQueryActions'
import { DELETED_MEMBER_ID } from '../../../utils/deletedMember'

const withMember = (list, memberId) =>
  (list || []).includes(memberId) ? (list || []) : [...(list || []), memberId]

const withoutMember = (list, memberId) =>
  (list || []).filter(id => id !== memberId)

// Patch the one changed event in place rather than invalidating two queries
// that each re-download the whole approved-events set. `patch` receives the
// cached event and returns the fields to overwrite; new array/object
// references are required or React Query hands back an equal reference and
// nothing re-renders.
const patchEventInCaches = (queryClient, eventId, patch) => {
  EVENT_LIST_KEYS.forEach(key => {
    queryClient.setQueryData(key, events => {
      if (!Array.isArray(events)) return events
      let matched = false
      const next = events.map(event => {
        if (event.id !== eventId) return event
        matched = true
        return { ...event, ...patch(event) }
      })
      return matched ? next : events
    })
  })
}

const useEventActionMutations = ({
  t,
  currentUser,
  processedActionRef,
  searchParams,
  setSearchParams
}) => {
  const invalidate = useInvalidateQueries()
  // useInvalidateQueries deliberately exposes invalidation only, so the
  // client is taken separately rather than reached through the hook.
  const queryClient = useQueryClient()
  // Reset ref and clean up query params after a processed action settles
  const resetActionState = () => {
    processedActionRef.current = null
    clearActionParams(searchParams, setSearchParams)
  }

  // A refusal means the cached card is out of date (full, started, under
  // review), so reload the lists along with naming the reason.
  const handleActionError = (error, fallbackKey) => {
    if (isRegistrationRefusal(error)) invalidate('upcomingEvents', 'approvedEvents')
    showToast(t(getRegistrationErrorKey(error, fallbackKey)), 'error')
    resetActionState()
  }

  const registerMutation = useMutation({
    mutationFn: ({ eventId, memberId }) => registerForEvent(eventId, memberId),
    // myEvents is not invalidated: getMyEvents filters organizerId == uid,
    // which registering never changes.
    onSuccess: (_data, { eventId, memberId }) => {
      patchEventInCaches(queryClient, eventId, event => ({
        attendees: withMember(event.attendees, memberId)
      }))
      invalidate('memberStats')
      showToast(t('toast.eventRegisterSuccess'), 'success')
      promptPushOptInAfterSuccess(currentUser?.uid)
      resetActionState()
    },
    onError: (error) => {
      console.error('Registration error:', error)
      handleActionError(error, 'toast.eventRegisterFailed')
    }
  })

  const unregisterMutation = useMutation({
    mutationFn: ({ eventId, memberId }) => unregisterFromEvent(eventId, memberId),
    onSuccess: (_data, { eventId, memberId }) => {
      patchEventInCaches(queryClient, eventId, event => ({
        attendees: withoutMember(event.attendees, memberId)
      }))
      invalidate('memberStats')
      showToast(t('toast.eventUnregisterSuccess'), 'success')
      resetActionState()
    },
    onError: (error) => handleActionError(error, 'toast.eventUnregisterFailed')
  })

  const waitlistMutation = useMutation({
    mutationFn: ({ eventId, memberId }) => addToWaitlist(eventId, memberId),
    onSuccess: (_data, { eventId, memberId }) => {
      patchEventInCaches(queryClient, eventId, event => ({
        waitlist: withMember(event.waitlist, memberId)
      }))
      showToast(t('toast.waitlistJoined'), 'info')
      resetActionState()
    },
    onError: (error) => handleActionError(error, 'toast.waitlistJoinFailed')
  })

  const removeWaitlistMutation = useMutation({
    mutationFn: ({ eventId, memberId }) => removeFromWaitlist(eventId, memberId),
    onSuccess: (_data, { eventId, memberId }) => {
      patchEventInCaches(queryClient, eventId, event => ({
        waitlist: withoutMember(event.waitlist, memberId)
      }))
      showToast(t('toast.waitlistRemoved'), 'info')
      resetActionState()
    },
    onError: (error) => handleActionError(error, 'toast.waitlistRemoveFailed')
  })

  // Opens the event page too, before the await so the popup isn't blocked.
  // A full event with its own page still opens it; the Hub just records nothing.
  const handleRegister = async (event) => {
    if (isPendingFor(registerMutation, event.id)) return
    await registerFromEventCard(event, currentUser.uid, registerMutation.mutateAsync)
  }

  const handleUnregister = async (eventId) => {
    if (isPendingFor(unregisterMutation, eventId)) return
    if (window.confirm(t('memberEvents.confirmUnregister'))) {
      await unregisterMutation.mutateAsync({ eventId, memberId: currentUser.uid })
    }
  }

  const handleJoinWaitlist = async (eventId) => {
    if (isPendingFor(waitlistMutation, eventId)) return
    await waitlistMutation.mutateAsync({ eventId, memberId: currentUser.uid })
  }

  const handleLeaveWaitlist = async (eventId) => {
    if (isPendingFor(removeWaitlistMutation, eventId)) return
    await removeWaitlistMutation.mutateAsync({ eventId, memberId: currentUser.uid })
  }

  return {
    registerMutation,
    unregisterMutation,
    waitlistMutation,
    removeWaitlistMutation,
    handleRegister,
    handleUnregister,
    handleJoinWaitlist,
    handleLeaveWaitlist
  }
}

export const useMemberEventInteractions = ({
  t, currentUser, processedActionRef, searchParams, setSearchParams,
  deleteMutation
}) => {
  const [hostModalMember, setHostModalMember] = useState(null)
  // { event, view }: the modal shows the same view as the card it came from.
  const [detailEvent, setDetailEvent] = useState(null)
  const openDetails = (event, view) => setDetailEvent({ event, view })
  const actions = useEventActionMutations({
    t,
    currentUser,
    processedActionRef,
    searchParams,
    setSearchParams
  })

  const handleDeleteMyEvent = async (eventId) => {
    if (isPendingFor(deleteMutation, eventId)) return
    if (window.confirm(t('memberEvents.confirmDelete'))) {
      await deleteMutation.mutateAsync(eventId)
    }
  }

  // Organizers whose profile is gone (account deleted, #395): their name stays
  // on the event but is no longer a link. Members cannot list members, so this
  // is learned from the first click.
  const [goneOrganizerIds, setGoneOrganizerIds] = useState(() => new Set())

  const handleOpenHostModal = async (event) => {
    if (!event?.organizerId) return
    setHostModalMember(null)
    try {
      const member = await getEventOrganizer(event.id)
      if (member) setHostModalMember(member)
    } catch (error) {
      if (error?.code === 'functions/not-found') {
        setGoneOrganizerIds(ids => new Set(ids).add(event.organizerId))
        showToast(t('toast.hostAccountDeleted'), 'info')
        return
      }
      console.warn('Failed to load organizer profile:', error)
      showToast(t('toast.hostProfileFailed'), 'error')
    }
  }

  const hostLinkFor = (event) => {
    const gone = event.organizerId === DELETED_MEMBER_ID || goneOrganizerIds.has(event.organizerId)
    return gone ? undefined : handleOpenHostModal
  }

  return {
    ...actions, hostModalMember, setHostModalMember, detailEvent, setDetailEvent, openDetails,
    handleDeleteMyEvent, hostLinkFor
  }
}
