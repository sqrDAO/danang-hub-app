import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useInvalidateQueries } from '../../../hooks/useInvalidateQueries'
import { deskPlanCopyPrefix } from '../../../utils/deskPlans'
import {
  createBooking,
  updateBooking,
  deleteBooking,
  createRecurringBooking,
  createFixedDeskPlan,
  cancelFixedDeskPlan,
  renewFixedDeskPlan,
  waitForBookingsSettled
} from '../../../services/bookings'
import { checkBookingConflicts } from '../../../services/functions'
import { showToast } from '../../../utils/toast'
import { seriesErrorKey } from '../../../utils/conflictCheck'
import { promptPushOptInAfterSuccess } from '../../../utils/pushOptInPrompt'
import { useTranslation } from 'react-i18next'

export const useBookingMutations = (form, fd, uid) => {
  const queryClient = useQueryClient()
  const { t } = useTranslation()
  const invalidate = useInvalidateQueries()

  // Desk ad-hoc bookings may auto-approve after create; re-fetch once settled.
  // Nothing to do when none of them flipped — the list already shows pending.
  const resyncAfterPossibleAutoApprove = (bookingIds) => {
    if (!bookingIds?.length) return
    waitForBookingsSettled(bookingIds)
      .then(({ anySettled }) => { if (anySettled) invalidate('bookings') })
      .catch((err) => console.warn('Post-create booking resync failed:', err))
  }

  const createMutation = useMutation({
    mutationFn: createBooking,
    onSuccess: (id) => {
      const isDesk = form.selectedAmenity?.type === 'desk'
      invalidate('bookings', 'memberStats')
      showToast(t('toast.bookingCreated'), 'success')
      form.resetBookingForm()
      if (isDesk) resyncAfterPossibleAutoApprove([id])
      promptPushOptInAfterSuccess(uid)
    },
    onError: (error) => {
      showToast(t('toast.bookingCreateFailed'), 'error')
      console.error('Booking creation error:', error)
    }
  })

  const recurringMutation = useMutation({
    mutationFn: ({ baseBooking, recurrence }) =>
      createRecurringBooking(
        baseBooking,
        recurrence,
        checkBookingConflicts,
        { allowedWeekdays: form.selectedAmenity?.availableDays }
      ),
    onSuccess: (result) => {
      const isDesk = form.selectedAmenity?.type === 'desk'
      invalidate('bookings', 'memberStats')
      showToast(t('toast.recurringBookingsCreated', { count: result.totalCreated }), 'success')
      form.resetBookingForm()
      if (isDesk) resyncAfterPossibleAutoApprove(result?.createdIds)
      promptPushOptInAfterSuccess(uid)
    },
    onError: (error) => {
      showToast(t(seriesErrorKey(error, 'toast.recurringBookingsFailed')), 'error')
      console.error('Recurring booking error:', error)
    }
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => updateBooking(id, data),
    onSuccess: () => {
      invalidate('bookings', 'memberStats')
      showToast(t('toast.bookingUpdated'), 'success')
    }
  })

  const deleteMutation = useMutation({
    mutationFn: deleteBooking,
    onSuccess: () => {
      invalidate('bookings', 'memberStats')
      showToast(t('toast.bookingDeleted'), 'success')
    }
  })

  const fixedDeskMutation = useMutation({
    mutationFn: ({ memberId, amenityId, period, startDate }) =>
      createFixedDeskPlan({ memberId, amenityId, period, startDate, checkConflictsFn: checkBookingConflicts }),
    onSuccess: (result) => {
      invalidate('bookings', 'memberStats')
      showToast(t('toast.fixedDeskCreated', { count: result.totalCreated }), 'success')
      fd.resetFdForm()
      promptPushOptInAfterSuccess(uid)
    },
    onError: (error) => {
      showToast(t(seriesErrorKey(error, 'toast.fixedDeskFailed')), 'error')
    }
  })

  const cancelPlanMutation = useMutation({
    mutationFn: ({ id }) => cancelFixedDeskPlan(id),
    onSuccess: (_, { planType }) => {
      invalidate('bookings', 'memberStats')
      showToast(t(`toast.${deskPlanCopyPrefix(planType)}Cancelled`), 'success')
    }
  })

  const renewMutation = useMutation({
    mutationFn: ({ plan }) => renewFixedDeskPlan({ plan, memberId: uid, checkConflictsFn: checkBookingConflicts }),
    // Returning the refetch keeps the mutation pending until the renewal days
    // are on the page, so Renew cannot be pressed a second time in between.
    onSuccess: (result) => {
      if (result.totalCreated === 0) showToast(t('toast.renewalNone'), 'error')
      else showToast(t('toast.renewalRequested', { count: result.totalCreated }), 'success')
      invalidate('memberStats')
      return queryClient.invalidateQueries({ queryKey: ['bookings'] })
    },
    onError: (error) => showToast(t(seriesErrorKey(error, 'toast.renewalFailed')), 'error')
  })

  return {
    createMutation,
    recurringMutation,
    updateMutation,
    deleteMutation,
    fixedDeskMutation,
    cancelPlanMutation,
    renewMutation,
  }
}
