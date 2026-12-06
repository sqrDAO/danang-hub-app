import { useState, useRef } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useInvalidateQueries } from '../../../hooks/useInvalidateQueries'
import { getEventVenueId, getEventFormPayload, readEventTime, getFormDuration } from '../../../components/event/eventFields'
import { useEventHallCheck } from '../../../components/event/useEventHallCheck'
import { createEvent, deleteEvent } from '../../../services/events'
import { uploadEventBanner } from '../../../services/storage'
import { editOwnEvent } from '../../../services/functions'
import { showToast } from '../../../utils/toast'
import { promptPushOptInAfterSuccess } from '../../../utils/pushOptInPrompt'
import { parseHubDateTime } from '../../../utils/timezone'
import { isFutureEvent } from './eventLists'

const buildEventData = ({ formData, eventDate, currentUser, userProfile, bannerUrl, linkAmenity }) => ({
  ...getEventFormPayload(formData, eventDate, linkAmenity),
  organizerId: currentUser.uid,
  // Denormalize organizer fields from the in-memory profile so createEvent
  // doesn't need a Firestore round-trip to look the member up.
  organizerDisplayName: userProfile?.displayName ?? currentUser.displayName ?? null,
  organizerPhotoURL: userProfile?.photoURL ?? currentUser.photoURL ?? null,
  status: 'pending',
  waitlist: [],
  bannerUrl
})

const buildEditableEventData = ({ formData, eventDate, bannerUrl, linkAmenity }) => ({
  ...getEventFormPayload(formData, eventDate, linkAmenity),
  bannerUrl
})

const useEventFormMutations = ({ t, setIsModalOpen, setIsSubmitting, uid }) => {
  const invalidate = useInvalidateQueries()
  const createMutation = useMutation({
    mutationFn: createEvent,
    onSuccess: () => {
      invalidate('myEvents', 'approvedEvents', 'pendingEvents', 'upcomingEvents')
      setIsModalOpen(false)
      setIsSubmitting(false)
      showToast(t('toast.eventSubmittedForApproval'), 'success')
      promptPushOptInAfterSuccess(uid)
    },
    onError: () => {
      setIsSubmitting(false)
      showToast(t('toast.eventCreateFailed'), 'error')
    }
  })

  const deleteMutation = useMutation({
    mutationFn: deleteEvent,
    onSuccess: () => {
      invalidate('myEvents', 'pendingEvents', 'upcomingEvents')
      showToast(t('toast.eventRequestDeleted'), 'success')
    },
    onError: () => {
      showToast(t('toast.eventCreateFailed'), 'error')
    }
  })

  const editMutation = useMutation({
    mutationFn: editOwnEvent,
    onSuccess: (result) => {
      invalidate('myEvents', 'approvedEvents', 'pendingEvents', 'upcomingEvents', 'notifications')
      setIsModalOpen(false)
      setIsSubmitting(false)
      showToast(t(result.resubmitted ? 'toast.eventResubmitted' : 'toast.eventUpdated'), 'success')
    },
    onError: (error) => {
      setIsSubmitting(false)
      showToast(getEventEditErrorMessage(error, t), 'error')
    }
  })

  return { createMutation, deleteMutation, editMutation }
}

const uploadMemberEventBanner = async (file, currentBannerUrl, t) => {
  if (!file && currentBannerUrl) return currentBannerUrl
  if (!file) throw new Error(t('toast.eventBannerRequired'))
  return uploadEventBanner(file)
}

const EVENT_EDIT_ERROR_KEYS = {
  'functions/aborted': 'toast.eventEditStale',
  'functions/failed-precondition': 'toast.eventEditUnavailable',
  'functions/permission-denied': 'toast.eventEditPermissionDenied',
  'functions/not-found': 'toast.eventEditNotFound',
  'functions/invalid-argument': 'toast.eventEditInvalid',
  aborted: 'toast.eventEditStale',
  'failed-precondition': 'toast.eventEditUnavailable',
  'permission-denied': 'toast.eventEditPermissionDenied',
  'not-found': 'toast.eventEditNotFound',
  'invalid-argument': 'toast.eventEditInvalid'
}

const getEventEditErrorMessage = (error, t) => {
  const key = EVENT_EDIT_ERROR_KEYS[error?.code]
  return t(key || 'toast.eventUpdateFailed')
}

const submitMemberEventForm = async ({
  event,
  form,
  linkAmenity,
  currentUser,
  userProfile,
  createMutation,
  editMutation,
  setIsSubmitting,
  validate,
  bannerInputRef,
  t
}) => {
  const formData = new FormData(form)
  if (!validate(form)) {
    setIsSubmitting(false)
    return
  }
  try {
    if (event?.status === 'approved' && !window.confirm(t('memberEvents.confirmEditApproved'))) {
      setIsSubmitting(false)
      return
    }
    const bannerUrl = await uploadMemberEventBanner(
      bannerInputRef.current?.files?.[0], event?.bannerUrl, t
    )
    const eventDate = parseHubDateTime(readEventTime(formData).start)
    if (event) {
      editMutation.mutate({
        eventId: event.id,
        expectedRevision: event.revision || 1,
        data: buildEditableEventData({ formData, eventDate, bannerUrl, linkAmenity })
      })
      return
    }
    createMutation.mutate(buildEventData({ formData, eventDate, currentUser, userProfile, bannerUrl, linkAmenity }))
  } catch (error) {
    showToast(error.message || t('toast.eventBannerUploadFailed'), 'error')
    setIsSubmitting(false)
  }
}

export const useMemberEventModal = ({ t, currentUser, userProfile, amenities }) => {
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingEvent, setEditingEvent] = useState(null)
  const [hasAcceptedGuidelines, setHasAcceptedGuidelines] = useState(false)
  const [prefillAmenityId, setPrefillAmenityId] = useState(null)
  const {
    linkAmenity, dateError, dateWarning,
    checkEventHall, setEventHallRequest, changeEventTime, fillEventTime, resetEventHallCheck
  } = useEventHallCheck(t, amenities)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const bannerInputRef = useRef(null)
  const { createMutation, deleteMutation, editMutation } = useEventFormMutations({
    t,
    setIsModalOpen,
    setIsSubmitting,
    uid: currentUser?.uid
  })

  const resetEventModal = () => {
    setIsModalOpen(false)
    setEditingEvent(null)
    setHasAcceptedGuidelines(false)
    resetEventHallCheck()
    setPrefillAmenityId(null)
    if (bannerInputRef.current) bannerInputRef.current.value = ''
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    if (isSubmitting) return
    setIsSubmitting(true)
    submitMemberEventForm({
      event: editingEvent,
      form: event.target,
      linkAmenity,
      currentUser,
      userProfile,
      createMutation,
      editMutation,
      setIsSubmitting,
      validate: checkEventHall,
      bannerInputRef,
      t
    })
  }

  const handleOpenCreateModal = () => {
    resetEventHallCheck(true)
    setPrefillAmenityId(null)
    setEditingEvent(null)
    setIsModalOpen(true)
  }

  const openCreateForAmenity = (amenityId) => {
    resetEventHallCheck(true)
    setPrefillAmenityId(amenityId)
    setEditingEvent(null)
    setIsModalOpen(true)
  }

  const handleEditMyEvent = (event) => {
    if (!isFutureEvent(event)) return
    const venueId = getEventVenueId(event)
    setEditingEvent(event)
    resetEventHallCheck(Boolean(venueId), getFormDuration(event))
    setPrefillAmenityId(venueId || null)
    setIsModalOpen(true)
  }

  return {
    isModalOpen, editingEvent, hasAcceptedGuidelines, linkAmenity, prefillAmenityId,
    dateError, dateWarning, isSubmitting, setHasAcceptedGuidelines, setEventHallRequest,
    changeEventTime, fillEventTime, checkEventHall, resetEventModal, handleSubmit,
    handleOpenCreateModal, openCreateForAmenity, handleEditMyEvent, bannerInputRef,
    deleteMutation
  }
}
