import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation } from '@tanstack/react-query'
import Modal from '../../../components/Modal'
import MemberCombobox from '../../../components/MemberCombobox'
import BookingCalendar from '../../../components/BookingCalendar'
import { showToast } from '../../../utils/toast'
import { createBooking, createFixedDeskPlan } from '../../../services/bookings'
import { checkBookingConflicts } from '../../../services/functions'

const EMPTY_ASSIGN_FORM = {
  memberId: '',
  amenityId: '',
  bookingType: 'standard',
  selectedStartTime: null,
  selectedEndTime: null,
  selectedDate: null,
  fdPeriod: 'weekly',
  fdStartDate: '',
}

const createAssignError = (code, message) => {
  const error = new Error(message)
  error.code = code
  return error
}

const checkAssignAvailability = async (form) => {
  try {
    return await checkBookingConflicts(
      form.amenityId,
      form.selectedStartTime,
      form.selectedEndTime
    )
  } catch {
    throw createAssignError('booking-conflict-check-failed', 'Booking conflict check failed')
  }
}

const submitAssignForm = async (form) => {
  if (form.bookingType === 'fixed-desk') {
    return createFixedDeskPlan({
      memberId: form.memberId,
      amenityId: form.amenityId,
      period: form.fdPeriod,
      startDate: form.fdStartDate,
      createdByAdmin: true,
    })
  }
  const conflictCheck = await checkAssignAvailability(form)
  if (conflictCheck.hasConflicts) {
    throw createAssignError('booking-conflict', 'Booking slot is no longer available')
  }
  return createBooking({
    memberId: form.memberId,
    amenityId: form.amenityId,
    startTime: form.selectedStartTime.toISOString(),
    endTime: form.selectedEndTime.toISOString(),
    status: 'approved',
  })
}

const isAssignFormIncomplete = (form) => (
  !form.memberId ||
  !form.amenityId ||
  (form.bookingType === 'standard' && (!form.selectedStartTime || !form.selectedEndTime)) ||
  (form.bookingType === 'fixed-desk' && !form.fdStartDate)
)

const AssignStandardCalendar = ({ form, amenities, onRangeChange, onSelectedDateChange, disabled, conflictError, t }) => {
  const amenity = amenities.find(item => item.id === form.amenityId)
  const hasPrerequisites = Boolean(form.memberId && amenity)

  return (
    <div className="booking-range-step">
      {hasPrerequisites ? (
        <BookingCalendar
          className="booking-calendar--compact"
          amenity={amenity}
          onRangeChange={onRangeChange}
          selectedStartTime={form.selectedStartTime}
          selectedEndTime={form.selectedEndTime}
          selectedDate={form.selectedDate}
          onSelectedDateChange={onSelectedDateChange}
          viewMode="week"
          disabled={disabled}
        />
      ) : (
        <p className="form-hint">{t('adminBookings.calendarPrerequisite')}</p>
      )}
      {conflictError && (
        <div className="conflict-error" role="alert">
          <p className="error-message">{conflictError}</p>
        </div>
      )}
    </div>
  )
}

export const AssignBookingModal = ({ isOpen, onClose, members, amenities, onAssigned }) => {
  const { t } = useTranslation()
  const [assignForm, setAssignForm] = useState(EMPTY_ASSIGN_FORM)
  const [assignConflictError, setAssignConflictError] = useState(null)

  const resetAssignForm = () => {
    setAssignForm(EMPTY_ASSIGN_FORM)
    setAssignConflictError(null)
  }

  const clearStandardRange = (form) => ({
    ...form,
    selectedStartTime: null,
    selectedEndTime: null,
    selectedDate: null,
  })

  // A fixed desk plan silently skips weekends and Hub closures, so the number
  // of bookings is not derivable from the range the admin picked. Report the
  // count they actually got, and treat "nothing created" as a failure.
  const showAssignResultToast = (result) => {
    if (typeof result?.totalCreated !== 'number') {
      showToast(t('toast.bookingAssigned'), 'success')
      return
    }
    if (result.totalCreated === 0) {
      showToast(t('toast.fixedDeskAssignedNone'), 'error')
      return
    }
    showToast(t('toast.fixedDeskAssigned', { count: result.totalCreated }), 'success')
  }

  const assignMutation = useMutation({
    mutationFn: submitAssignForm,
    onSuccess: (result) => {
      onAssigned()
      resetAssignForm()
      showAssignResultToast(result)
    },
    onError: (error) => {
      if (error?.code === 'booking-conflict') {
        setAssignConflictError(t('adminBookings.assignConflict'))
        return
      }
      const errorMessage = error?.code === 'booking-conflict-check-failed'
        ? t('adminBookings.assignConflictCheckFailed')
        : t('adminBookings.assignCreateFailed')
      setAssignConflictError(errorMessage)
      showToast(t('toast.bookingAssignFailed'), 'error')
    }
  })

  const handleClose = () => {
    if (assignMutation.isPending) return
    onClose()
    resetAssignForm()
  }

  const handleRangeChange = ({ startTime, endTime }) => {
    const start = startTime ? new Date(startTime) : null
    const end = endTime ? new Date(endTime) : null
    setAssignForm(form => ({
      ...form,
      selectedStartTime: start,
      selectedEndTime: end,
      selectedDate: start || form.selectedDate,
    }))
    setAssignConflictError(null)
  }

  const handleBookingTypeChange = (bookingType) => {
    setAssignForm(form => {
      const next = clearStandardRange({ ...form, bookingType })
      const selectedAmenity = amenities.find(a => a.id === next.amenityId)
      return bookingType === 'fixed-desk' && selectedAmenity?.type !== 'desk'
        ? { ...next, amenityId: '' }
        : next
    })
    setAssignConflictError(null)
  }

  const availableAmenities = assignForm.bookingType === 'fixed-desk'
    ? amenities.filter(amenity => amenity.isAvailable !== false && amenity.type === 'desk')
    : amenities.filter(amenity => amenity.isAvailable !== false)

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={t('adminBookings.assignBooking')}
    >
      <div className="booking-step">
        <MemberCombobox
          members={members} memberId={assignForm.memberId} disabled={assignMutation.isPending}
          label={t('adminBookings.assignMember')} placeholder={t('adminBookings.searchMember')}
          onChange={memberId => {
            setAssignForm(form => clearStandardRange({ ...form, memberId }))
            setAssignConflictError(null)
          }}
        />
        <div className="form-group">
          <label className="form-label">{t('adminBookings.assignAmenity')}</label>
          <select
            className="form-field"
            value={assignForm.amenityId}
            disabled={assignMutation.isPending}
            onChange={e => {
              setAssignForm(f => clearStandardRange({ ...f, amenityId: e.target.value }))
              setAssignConflictError(null)
            }}
          >
            <option value="">{t('adminBookings.selectAmenity')}</option>
            {availableAmenities.map(a => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label className="form-label">{t('adminBookings.bookingType')}</label>
          <div className="recurring-frequency-options">
            <label className="form-checkbox">
              <input
                type="radio"
                checked={assignForm.bookingType === 'standard'}
                disabled={assignMutation.isPending}
                onChange={() => handleBookingTypeChange('standard')}
              />
              <span>{t('adminBookings.typeStandard')}</span>
            </label>
            <label className="form-checkbox">
              <input
                type="radio"
                checked={assignForm.bookingType === 'fixed-desk'}
                disabled={assignMutation.isPending}
                onChange={() => handleBookingTypeChange('fixed-desk')}
              />
              <span>{t('adminBookings.typeFixedDesk')}</span>
            </label>
          </div>
        </div>

        {assignForm.bookingType === 'standard' && (
          <AssignStandardCalendar
            form={assignForm}
            amenities={amenities}
            onRangeChange={handleRangeChange}
            onSelectedDateChange={date => setAssignForm(form => ({ ...form, selectedDate: date }))}
            disabled={assignMutation.isPending}
            conflictError={assignConflictError}
            t={t}
          />
        )}

        {assignForm.bookingType === 'fixed-desk' && (
          <>
            <div className="form-group">
              <label className="form-label">{t('fixedDesk.period')}</label>
              <div className="recurring-frequency-options">
                <label className="form-checkbox">
                  <input
                    type="radio"
                    checked={assignForm.fdPeriod === 'weekly'}
                    disabled={assignMutation.isPending}
                    onChange={() => setAssignForm(f => ({ ...f, fdPeriod: 'weekly' }))}
                  />
                  <span>{t('fixedDesk.weekly')}</span>
                </label>
                <label className="form-checkbox">
                  <input
                    type="radio"
                    checked={assignForm.fdPeriod === 'monthly'}
                    disabled={assignMutation.isPending}
                    onChange={() => setAssignForm(f => ({ ...f, fdPeriod: 'monthly' }))}
                  />
                  <span>{t('fixedDesk.monthly')}</span>
                </label>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">{t('fixedDesk.startDate')}</label>
              <input
                type="date"
                className="form-field"
                value={assignForm.fdStartDate}
                disabled={assignMutation.isPending}
                onChange={e => setAssignForm(f => ({ ...f, fdStartDate: e.target.value }))}
              />
            </div>
            <p className="form-hint">{t('fixedDesk.adminAssignNote')}</p>
          </>
        )}

        <div className="form-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleClose}
            disabled={assignMutation.isPending}
          >
            {t('common.close')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={assignMutation.isPending || isAssignFormIncomplete(assignForm)}
            onClick={() => assignMutation.mutate(assignForm)}
          >
            {assignMutation.isPending ? t('memberBookings.modal.creating') : t('adminBookings.assignAndApprove')}
          </button>
        </div>
      </div>
    </Modal>
  )
}
