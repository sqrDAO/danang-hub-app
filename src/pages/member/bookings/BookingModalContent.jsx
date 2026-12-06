import BookingCalendar from '../../../components/BookingCalendar'
import { formatDateDDMMYYYY } from '../../../utils/timezone'
import { formatBookingDuration, formatDateTimeForDisplay, getMinRecurringEndDate } from './bookingDates'

export const BookingRangeStatus = ({ form, handlers, t, locale }) => {
  const start = form.selectedStartTime
  const end = form.selectedEndTime

  if (!start || !end) {
    return (
      <div className="booking-range-status is-empty">
        <strong>{t('memberBookings.modal.selectStartTitle')}</strong>
        <p>{t('memberBookings.modal.selectStartHint')}</p>
      </div>
    )
  }

  return (
    <div className="booking-range-status is-complete">
      <div>
        <strong>{t('memberBookings.modal.selectedRange', {
          start: formatDateTimeForDisplay(start, locale, t),
          end: formatDateTimeForDisplay(end, locale, t)
        })}</strong>
        <p>{formatBookingDuration(start, end, t)}</p>
      </div>
      <div className="booking-range-actions">
        <button type="button" className="btn btn-secondary btn-sm" onClick={handlers.handleClearRange}>
          {t('memberBookings.modal.clearRange')}
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={handlers.handleContinueToConfirm}
          disabled={form.isCheckingConflict}
        >
          {form.isCheckingConflict ? t('memberBookings.modal.checking') : t('memberBookings.modal.continue')}
        </button>
      </div>
    </div>
  )
}

const BookingStepCalendar = ({ form, handlers, isMobile }) => (
  <div className="booking-step booking-range-step">
    <BookingCalendar
      className="booking-calendar--compact"
      amenity={form.selectedAmenity}
      onRangeChange={handlers.handleRangeChange}
      selectedStartTime={form.selectedStartTime}
      selectedEndTime={form.selectedEndTime}
      selectedDate={form.selectedBookingDate}
      onSelectedDateChange={form.setSelectedBookingDate}
      mobileMode={isMobile}
      mobileStage={form.mobileCalendarStage}
      onMobileStageChange={form.setMobileCalendarStage}
      viewMode="week"
      disabled={form.isCheckingConflict}
    />

    {form.conflictError && (
      <div className="conflict-error" role="alert">
        <p className="error-message">{form.conflictError}</p>
      </div>
    )}
  </div>
)

const BookingSummary = ({ form, t, locale }) => (
  <div className="booking-summary">
    <h3>{t('memberBookings.modal.summaryTitle')}</h3>
    <div className="summary-item">
      <strong>{t('memberBookings.modal.summaryAmenity')}</strong> {form.selectedAmenity.name}
    </div>
    <div className="summary-item">
      <strong>{t('memberBookings.modal.summaryStart')}</strong>{' '}
      {form.selectedStartTime ? formatDateTimeForDisplay(form.selectedStartTime, locale, t) : t('common.na')}
    </div>
    <div className="summary-item">
      <strong>{t('memberBookings.modal.summaryEnd')}</strong>{' '}
      {form.selectedEndTime ? formatDateTimeForDisplay(form.selectedEndTime, locale, t) : t('common.na')}
    </div>
    <div className="summary-item">
      <strong>{t('memberBookings.modal.summaryDuration')}</strong>{' '}
      {formatBookingDuration(form.selectedStartTime, form.selectedEndTime, t)}
    </div>
  </div>
)

const BookingStepConfirm = ({ form, handlers, mutations, t, locale }) => {
  const isSaving = form.isSubmittingBooking || mutations.createMutation.isPending || mutations.recurringMutation.isPending
  return (
    <div className="booking-step">
      <BookingSummary form={form} t={t} locale={locale} />

      <div className="form-group">
        <label className="form-checkbox">
          <input
            type="checkbox"
            checked={!!form.recurrence}
            onChange={handlers.handleRecurringToggle}
          />
          <span>{t('memberBookings.modal.recurringLabel')}</span>
        </label>
        {form.recurrence && (
          <div className="recurrence-info">
            <p>
              {t('memberBookings.modal.recurringSummary', {
                frequency: form.recurrence.frequency
              })}
            </p>
            {form.recurrence.endDate && (
              <p>
                {t('memberBookings.modal.recurringUntil', {
                  date: formatDateDDMMYYYY(form.recurrence.endDate)
                })}
              </p>
            )}
            {form.recurrence.occurrences && (
              <p>
                {t('memberBookings.modal.recurringOccurrences', {
                  count: form.recurrence.occurrences
                })}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="form-actions">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => form.setBookingStep(1)}
        >
          {t('memberBookings.modal.back')}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={handlers.handleConfirmBooking}
          disabled={isSaving}
        >
          {isSaving
            ? t('memberBookings.modal.creating')
            : t('memberBookings.modal.confirm')}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={form.resetBookingForm}
        >
          {t('common.close')}
        </button>
      </div>
    </div>
  )
}

const BookingStepRecurring = ({ form, handlers, t }) => {
  const recurringBaseDate = form.selectedBookingDate || form.selectedStartTime
  const minEndDate = getMinRecurringEndDate(recurringBaseDate)

  return (
    <div className="booking-step">
    <h3>{t('memberBookings.modal.recurringOptionsTitle')}</h3>
    <form onSubmit={handlers.handleRecurringSubmit}>
      <div className="form-group">
        <label className="form-label">
          {t('memberBookings.modal.frequency')}
        </label>
        <div className="recurring-frequency-options">
          <label className="form-checkbox">
            <input
              type="radio"
              name="frequency"
              value="daily"
              required
            />
            <span>{t('memberBookings.modal.frequencyDaily')}</span>
          </label>
          <label className="form-checkbox">
            <input
              type="radio"
              name="frequency"
              value="weekly"
            />
            <span>{t('memberBookings.modal.frequencyWeekly')}</span>
          </label>
          <label className="form-checkbox">
            <input
              type="radio"
              name="frequency"
              value="monthly"
            />
            <span>{t('memberBookings.modal.frequencyMonthly')}</span>
          </label>
        </div>
      </div>
      <div className="form-group">
        <label className="form-label">
          {t('memberBookings.modal.endDateOptional')}
        </label>
        <input
          type="date"
          name="endDate"
          className="form-field"
          min={minEndDate}
        />
      </div>
      <div className="form-group">
        <label className="form-label">
          {t('memberBookings.modal.occurrencesOptional')}
        </label>
        <input
          type="number"
          name="occurrences"
          className="form-field"
          min="2"
          max="52"
        />
        <small className="form-hint">
          {t('memberBookings.modal.occurrencesHint')}
        </small>
      </div>
      <div className="form-actions">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => form.setBookingStep(2)}
        >
          {t('memberBookings.modal.back')}
        </button>
        <button type="submit" className="btn btn-primary">
          {t('memberBookings.modal.setRecurrence')}
        </button>
      </div>
    </form>
    </div>
  )
}

export const BookingModalContent = ({ form, handlers, mutations, t, locale, isMobile }) => {
  if (!form.selectedAmenity) return null
  return (
    <>
      {form.bookingStep === 1 && (
        <BookingStepCalendar form={form} handlers={handlers} isMobile={isMobile} />
      )}
      {form.bookingStep === 2 && (
        <BookingStepConfirm form={form} handlers={handlers} mutations={mutations} t={t} locale={locale} />
      )}
      {form.bookingStep === 3 && (
        <BookingStepRecurring form={form} handlers={handlers} t={t} />
      )}
    </>
  )
}
