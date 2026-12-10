import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { getEvent } from '../../../services/events'
import { showToast } from '../../../utils/toast'
import { runFreshRegistration } from '../../../utils/eventRegistrationAction'
import { consumeCreateAction } from '../../../utils/consumeCreateAction'

export const clearActionParams = (searchParams, setSearchParams) => {
  const newParams = new URLSearchParams(searchParams)
  newParams.delete('action')
  newParams.delete('eventId')
  setSearchParams(newParams, { replace: true })
}

// Try to find event in loaded data; flag as missing when data is loaded but
// the event doesn't exist.
const resolveRedirectEvent = (eventId, upcomingEventsData, approvedEvents) => {
  const event = upcomingEventsData.find(e => e.id === eventId) || approvedEvents.find(e => e.id === eventId)
  const missing = !event && (upcomingEventsData.length > 0 || approvedEvents.length > 0)
  return { event, missing }
}

// Home already opened the external page synchronously. Bypass both React Query
// and Firestore's offline cache before recording a redirect registration.
// A link from outside the app asks first; only Home's in-app navigate() can
// set `registerFromApp`, so a shared link can't skip the prompt.
const runRegisterAction = async (eventId, ctx, isActive) => {
  const { currentUser, t, searchParams, setSearchParams } = ctx
  const outcome = await runFreshRegistration({
    eventId, memberId: currentUser.uid, queryClient: ctx.queryClient,
    loadEvent: id => getEvent(id, { source: 'server' }),
    isActive,
    confirm: ctx.registerFromApp
      ? undefined
      : event => window.confirm(t('memberEvents.confirmRegister', { title: event.title })),
    register: payload => ctx.actions.registerMutation.mutate(payload)
  })
  if (!isActive() || outcome === 'registered') return
  const message = {
    missing: 'toast.eventNotFound', unavailable: 'toast.eventNotAvailable',
    full: 'toast.eventFull', alreadyRegistered: 'toast.alreadyRegistered',
    failed: 'toast.eventRegisterFailed'
  }[outcome]
  if (message) showToast(t(message), outcome === 'failed' ? 'error' : 'info')
  clearActionParams(searchParams, setSearchParams)
}

const useRegisterRedirect = (ctx) => {
  const queryClient = useQueryClient()
  const registerFromApp = useLocation().state?.registerFromApp === true
  const latest = useRef()
  latest.current = { ...ctx, queryClient, registerFromApp }
  const action = ctx.searchParams.get('action')
  const eventId = ctx.searchParams.get('eventId')
  const uid = ctx.currentUser?.uid
  useEffect(() => {
    if (action !== 'register' || !eventId || !uid) return undefined
    let active = true
    void runRegisterAction(eventId, latest.current, () => active)
    // Reads cannot be aborted by Firestore; ignore late results on navigation,
    // account changes and StrictMode's setup/cleanup replay.
    return () => { active = false }
  }, [action, eventId, uid])
}

const runRedirectAction = (action, event, ctx) => {
  const { currentUser, t, searchParams, setSearchParams, processedActionRef } = ctx
  if (event.status !== 'approved') {
    showToast(t('toast.eventNotAvailable'), 'info')
    clearActionParams(searchParams, setSearchParams)
    return
  }
  const payload = { eventId: event.id, memberId: currentUser.uid }
  if (action === 'unregister') {
    if (window.confirm(t('memberEvents.confirmUnregister'))) {
      ctx.unregisterMutation.mutate(payload)
    } else {
      // User cancelled, reset ref and remove params
      processedActionRef.current = null
      clearActionParams(searchParams, setSearchParams)
    }
    return
  }
  if (action === 'joinWaitlist') {
    if (!event.waitlist?.includes(currentUser.uid)) {
      ctx.waitlistMutation.mutate(payload)
    } else {
      showToast(t('toast.alreadyOnWaitlist'), 'info')
      clearActionParams(searchParams, setSearchParams)
    }
    return
  }
  if (action === 'leaveWaitlist') {
    ctx.removeWaitlistMutation.mutate(payload)
    return
  }
  // Unknown action, remove params
  clearActionParams(searchParams, setSearchParams)
}

export const useMemberEventQueryActions = ({
  currentUser, searchParams, setSearchParams, openCreateForAmenity, handleOpenCreateModal, t,
  isLoadingEvents, isLoadingAmenities, upcomingEventsData, approvedEvents, processedActionRef, actions
}) => {
  useRegisterRedirect({ currentUser, searchParams, setSearchParams, t, actions })
  useEffect(() => {
    consumeCreateAction({
      searchParams, currentUser, openCreateForAmenity, handleOpenCreateModal, setSearchParams,
      isLoadingAmenities
    })
  }, [searchParams, currentUser, setSearchParams, openCreateForAmenity, handleOpenCreateModal, isLoadingAmenities])

  useEffect(() => {
    const action = searchParams.get('action')
    const eventId = searchParams.get('eventId')
    if (!action || !eventId || !currentUser || action === 'create' || action === 'register') {
      processedActionRef.current = null
      return
    }
    const actionKey = `${action}-${eventId}`
    if (processedActionRef.current === actionKey || isLoadingEvents) return
    const { event, missing } = resolveRedirectEvent(eventId, upcomingEventsData, approvedEvents)
    if (missing) {
      processedActionRef.current = actionKey
      showToast(t('toast.eventNotFound'), 'error')
      clearActionParams(searchParams, setSearchParams)
      return
    }
    if (!event) return
    processedActionRef.current = actionKey
    runRedirectAction(action, event, {
      currentUser, t, searchParams, setSearchParams, processedActionRef,
      registerMutation: actions.registerMutation,
      unregisterMutation: actions.unregisterMutation,
      waitlistMutation: actions.waitlistMutation,
      removeWaitlistMutation: actions.removeWaitlistMutation
    })
  }, [
    actions.registerMutation,
    actions.removeWaitlistMutation,
    actions.unregisterMutation,
    actions.waitlistMutation,
    approvedEvents,
    currentUser,
    isLoadingEvents,
    processedActionRef,
    searchParams,
    setSearchParams,
    t,
    upcomingEventsData
  ])
}
