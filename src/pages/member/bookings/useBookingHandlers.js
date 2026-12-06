import { deskPlanCopyPrefix } from '../../../utils/deskPlans'
import { planRecurringRanges } from '../../../services/bookings'
import { MONTHLY_DESK_HOURS, hoursUsedThisMonth, monthOverLimit } from '../../../utils/monthlyHours'
import { checkBookingConflicts } from '../../../services/functions'
import { showToast } from '../../../utils/toast'
import { conflictCheckErrorKey } from '../../../utils/conflictCheck'
import { isPendingFor } from '../../../utils/mutationTarget'
import { rangeOverlapsClosure } from '../../../utils/hubClosures'

// What a booking about to be confirmed would add: one range, or every
// occurrence of the series it starts.
const pendingRanges = (form) => {
  const base = { amenityId: form.selectedAmenity.id, startTime: form.selectedStartTime, endTime: form.selectedEndTime }
  if (!form.recurrence) return [base]
  return planRecurringRanges(base, form.recurrence, { allowedWeekdays: form.selectedAmenity?.availableDays })
    .map(({ start, end }) => ({ amenityId: base.amenityId, startTime: start, endTime: end }))
}

// The 40h monthly desk limit, checked before anything is written. The server
// (autoApproveDeskBooking) enforces it too; this saves the member a booking
// that would only be cancelled. `limit` is null for exempt members (admins).
const blockedByMonthlyHours = (form, limit, t) => {
  if (!limit) return false
  const over = monthOverLimit(pendingRanges(form), limit.bookings, limit.amenities)
  if (!over) return false
  const [year, month] = over.month.split('-')
  showToast(t('monthlyHours.blocked', {
    limit: MONTHLY_DESK_HOURS,
    month: `${month}/${year}`,
    left: Math.round(over.hoursLeft * 10) / 10
  }), 'error')
  return true
}

// Checks before a booking is confirmed; each failure has already told the
// member why.
const canConfirmBooking = (form, limit, t) => {
  if (!form.selectedStartTime || !form.selectedEndTime || !form.selectedAmenity) return false
  if (rangeOverlapsClosure(form.selectedStartTime, form.selectedEndTime)) {
    showToast(t('memberBookings.hubClosedError'), 'error')
    form.setBookingStep(1)
    return false
  }
  if (form.isSubmittingRef.current) return false
  return !blockedByMonthlyHours(form, limit, t)
}

// The monthly desk-hours limit for this member: null when exempt (admins).
export const useMonthlyLimit = (userProfile, bookings, amenities) => {
  const limit = userProfile?.membershipType === 'admin' ? null : { bookings, amenities }
  return { limit, deskHoursUsed: limit ? hoursUsedThisMonth(bookings, amenities) : null }
}

export const useBookingHandlers = ({ currentUser, form, fd, mutations, t, limit }) => {
  const handleBookAmenity = (amenity) => {
    form.openForAmenity(amenity)
  }

  // Normalize to Date here so the rest of the flow — conflict checks, the
  // summary, the mutation payload — can rely on `.toISOString()` existing. A
  // string slipping through would otherwise surface as `conflictCheckFailed`,
  // blaming the service for a type error.
  const handleRangeChange = ({ startTime, endTime }) => {
    const start = startTime ? new Date(startTime) : null
    const end = endTime ? new Date(endTime) : null
    form.setSelectedStartTime(start)
    form.setSelectedEndTime(end)
    if (start) form.setSelectedBookingDate(start)
    form.setConflictError(null)
  }

  const handleClearRange = () => {
    handleRangeChange({ startTime: null, endTime: null })
  }

  const handleContinueToConfirm = async () => {
    if (!form.selectedStartTime || !form.selectedEndTime || !form.selectedAmenity) return
    // Checked here first so a closure gets its own message and no round trip;
    // the callable would only reject it as a generic invalid-argument.
    if (rangeOverlapsClosure(form.selectedStartTime, form.selectedEndTime)) {
      form.setConflictError(t('memberBookings.hubClosedError'))
      return
    }
    form.setIsCheckingConflict(true)

    try {
      const conflictCheck = await checkBookingConflicts(
        form.selectedAmenity.id,
        form.selectedStartTime.toISOString(),
        form.selectedEndTime.toISOString()
      )
      if (conflictCheck.hasConflicts) {
        form.setConflictError(t('memberBookings.conflictError'))
      } else {
        form.setBookingStep(2)
      }
    } catch (error) {
      console.warn('Could not check conflicts:', error)
      form.setConflictError(t(conflictCheckErrorKey(error)))
    } finally {
      form.setIsCheckingConflict(false)
    }
  }

  const finishSubmitting = () => {
    form.isSubmittingRef.current = false
    form.setIsSubmittingBooking(false)
  }

  const handleConfirmBooking = async () => {
    if (!canConfirmBooking(form, limit, t)) return
    form.isSubmittingRef.current = true
    form.setIsSubmittingBooking(true)

    // Final conflict check
    try {
      const conflictCheck = await checkBookingConflicts(
        form.selectedAmenity.id,
        form.selectedStartTime.toISOString(),
        form.selectedEndTime.toISOString()
      )

      if (conflictCheck.hasConflicts) {
        showToast(t('toast.slotNoLongerAvailable'), 'error')
        form.setBookingStep(1)
        finishSubmitting()
        return
      }
    } catch (error) {
      console.warn('Could not check conflicts:', error)
      showToast(t(conflictCheckErrorKey(error)), 'error')
      finishSubmitting()
      return
    }

    const baseBooking = {
      memberId: currentUser.uid,
      amenityId: form.selectedAmenity.id,
      startTime: form.selectedStartTime.toISOString(),
      endTime: form.selectedEndTime.toISOString()
    }

    try {
      if (form.recurrence) {
        // Create recurring bookings
        await mutations.recurringMutation.mutateAsync({ baseBooking, recurrence: form.recurrence })
      } else {
        // Create single booking
        await mutations.createMutation.mutateAsync(baseBooking)
      }
    } catch (error) {
      // Errors are already surfaced via mutation onError/toast
      console.error('Booking submission error:', error)
    } finally {
      finishSubmitting()
    }
  }

  const handleRecurringToggle = () => {
    if (form.recurrence) {
      form.setRecurrence(null)
    } else {
      form.setBookingStep(3)
    }
  }

  const handleRecurringSubmit = (e) => {
    e.preventDefault()
    const formData = new FormData(e.target)
    form.setRecurrence({
      frequency: formData.get('frequency'),
      endDate: formData.get('endDate') || null,
      occurrences: formData.get('occurrences') ? parseInt(formData.get('occurrences')) : null
    })
    form.setBookingStep(2)
  }

  const handleCancel = async (id) => {
    if (isPendingFor(mutations.updateMutation, id)) return
    if (window.confirm(t('memberBookings.confirmCancel'))) {
      await mutations.updateMutation.mutateAsync({ id, data: { status: 'cancelled' } })
    }
  }

  const handleDelete = async (id) => {
    if (isPendingFor(mutations.deleteMutation, id)) return
    if (window.confirm(t('memberBookings.confirmDelete'))) {
      await mutations.deleteMutation.mutateAsync(id)
    }
  }

  const handleFdConfirm = () => {
    if (!fd.fdAmenity || !fd.fdStartDate) return
    mutations.fixedDeskMutation.mutate({
      memberId: currentUser.uid,
      amenityId: fd.fdAmenity.id,
      period: fd.fdPeriod,
      startDate: fd.fdStartDate,
    })
  }

  // Only Fixed Desk plans and partner plans registered by hand (#115) reach
  // here; the synced Partner Desk has no Cancel Plan button.
  const handleCancelPlan = async ({ planGroupId, planType }) => {
    if (isPendingFor(mutations.cancelPlanMutation, planGroupId)) return
    if (window.confirm(t(`${deskPlanCopyPrefix(planType)}.confirmCancel`))) {
      await mutations.cancelPlanMutation.mutateAsync({ id: planGroupId, planType })
    }
  }

  return {
    handleBookAmenity,
    handleRangeChange,
    handleClearRange,
    handleContinueToConfirm,
    handleConfirmBooking,
    handleRecurringToggle,
    handleRecurringSubmit,
    handleCancel,
    handleDelete,
    handleFdConfirm,
    handleCancelPlan,
  }
}
