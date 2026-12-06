import { useMutation } from '@tanstack/react-query'
import { useInvalidateQueries } from '../../../hooks/useInvalidateQueries'
import { getEventFormPayload, getUnfamiliarLinkHost } from '../../../components/event/eventFields'
import { createEvent, updateEvent, deleteEvent, promoteFromWaitlist } from '../../../services/events'
import { reviewEvent } from '../../../services/functions'
import { uploadEventBanner } from '../../../services/storage'
import { showToast } from '../../../utils/toast'

// On create, pre-fill denormalized organizer fields from the already-loaded
// members list so createEvent doesn't need to round-trip Firestore. On
// update, leave them off — updateEvent re-fetches when organizerId changes.
const applyOrganizerDenorm = (data, members) => {
  const organizer = members.find(m => m.id === data.organizerId)
  if (!organizer) return
  data.organizerDisplayName = organizer.displayName || null
  data.organizerPhotoURL = organizer.photoURL || null
}

export const buildEventData = ({ formData, eventDate, isCreateMode, members, linkAmenity }) => {
  const data = { ...getEventFormPayload(formData, eventDate, linkAmenity), organizerId: formData.get('organizerId') }
  if (isCreateMode) {
    data.waitlist = []
    applyOrganizerDenorm(data, members)
  }
  return data
}

export const submitCreateEvent = async (data, ctx) => {
  const bannerFile = ctx.bannerInputRef.current?.files?.[0]
  if (!bannerFile) {
    showToast(ctx.t('toast.eventBannerRequired'), 'error')
    ctx.setIsSubmitting(false)
    return
  }
  try {
    data.bannerUrl = await uploadEventBanner(bannerFile)
  } catch (err) {
    showToast(err.message || ctx.t('toast.eventBannerUploadFailed'), 'error')
    ctx.setIsSubmitting(false)
    return
  }
  ctx.createMutation.mutate(data)
}

export const submitUpdateEvent = async (data, ctx) => {
  const bannerFile = ctx.bannerInputRef.current?.files?.[0]
  if (bannerFile) {
    try {
      data.bannerUrl = await uploadEventBanner(bannerFile)
    } catch (err) {
      showToast(err.message || ctx.t('toast.eventBannerUploadFailed'), 'error')
      ctx.setIsSubmitting(false)
      return
    }
  } else if (ctx.selectedEvent?.bannerUrl) {
    data.bannerUrl = ctx.selectedEvent.bannerUrl
  }
  ctx.updateMutation.mutate({ id: ctx.selectedEvent.id, data })
}

// A link off the known event platforms puts a note naming its host above the
// usual confirm, so it doesn't read as the routine prompt but still says that
// OK approves.
export const getApproveMessage = (event, t) => {
  const host = getUnfamiliarLinkHost(event.eventLink)
  const confirm = t('adminEvents.confirmApprove')
  return host ? `${t('adminEvents.unfamiliarLinkNote', { host })}\n\n${confirm}` : confirm
}

export const useAdminEventMutations = ({ t, setIsModalOpen, resetForm, setIsSubmitting }) => {
  const invalidate = useInvalidateQueries()

  const closeFormWithToast = (toastKey) => {
    setIsModalOpen(false)
    resetForm()
    setIsSubmitting(false)
    showToast(t(toastKey), 'success')
  }

  const failSubmitWithToast = (toastKey) => {
    setIsSubmitting(false)
    showToast(t(toastKey), 'error')
  }

  const createMutation = useMutation({
    mutationFn: (data) => createEvent({ ...data, status: 'approved' }),
    onSuccess: () => {
      invalidate('events', 'pendingEvents', 'approvedEvents', 'upcomingEvents', 'myEvents')
      closeFormWithToast('toast.eventCreated')
    },
    onError: () => failSubmitWithToast('toast.eventCreateFailed')
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => updateEvent(id, data),
    onSuccess: () => {
      invalidate('events', 'pendingEvents', 'upcomingEvents', 'approvedEvents')
      closeFormWithToast('toast.eventUpdated')
    },
    onError: () => failSubmitWithToast('toast.eventUpdateFailed')
  })

  const approveMutation = useMutation({
    mutationFn: (payload) => reviewEvent({ ...payload, action: 'approved' }),
    onSuccess: () => {
      invalidate('events', 'pendingEvents', 'approvedEvents', 'myEvents', 'upcomingEvents')
      showToast(t('toast.eventApproved'), 'success')
    },
    onError: () => {
      showToast(t('toast.eventApproveFailed'), 'error')
    }
  })

  const rejectMutation = useMutation({
    mutationFn: (payload) => reviewEvent({ ...payload, action: 'rejected' }),
    onSuccess: () => {
      invalidate('events', 'pendingEvents', 'approvedEvents', 'myEvents', 'upcomingEvents')
      showToast(t('toast.eventRejected'), 'info')
    },
    onError: () => {
      showToast(t('toast.eventRejectFailed'), 'error')
    }
  })

  const promoteWaitlistMutation = useMutation({
    mutationFn: ({ eventId, count }) => promoteFromWaitlist(eventId, count),
    onSuccess: (result) => {
      invalidate('events', 'upcomingEvents', 'approvedEvents')
      showToast(t('toast.waitlistPromoted', { count: result.promoted }), 'success')
    },
    onError: () => {
      showToast(t('toast.waitlistPromoteFailed'), 'error')
    }
  })

  const deleteMutation = useMutation({
    mutationFn: deleteEvent,
    onSuccess: () => {
      invalidate('events', 'pendingEvents', 'upcomingEvents', 'approvedEvents')
      showToast(t('toast.eventDeleted'), 'success')
    }
  })

  return { createMutation, updateMutation, approveMutation, rejectMutation, promoteWaitlistMutation, deleteMutation }
}
