import { formatDateDDMMYYYY } from '../../../utils/timezone'
import { getTodayString } from './bookingDates'

export const FixedDeskModalContent = ({ fd, deskAmenities, handlers, t, isPending }) => (
  <>
    {fd.fdStep === 1 && (
      <div className="booking-step">
        <div className="form-group">
          <label className="form-label">{t('fixedDesk.selectDesk')}</label>
          <div className="fixed-desk-desk-grid">
            {deskAmenities.map(a => (
              <button
                key={a.id}
                type="button"
                className={`fixed-desk-desk-option${fd.fdAmenity?.id === a.id ? ' selected' : ''}`}
                onClick={() => fd.setFdAmenity(a)}
              >
                {a.name}
              </button>
            ))}
          </div>
        </div>
        <div className="form-group">
          <label className="form-label">{t('fixedDesk.period')}</label>
          <div className="recurring-frequency-options">
            <label className="form-checkbox">
              <input type="radio" checked={fd.fdPeriod === 'weekly'} onChange={() => fd.setFdPeriod('weekly')} />
              <span>{t('fixedDesk.weekly')}</span>
            </label>
            <label className="form-checkbox">
              <input type="radio" checked={fd.fdPeriod === 'monthly'} onChange={() => fd.setFdPeriod('monthly')} />
              <span>{t('fixedDesk.monthly')}</span>
            </label>
          </div>
        </div>
        <div className="form-group">
          <label className="form-label">{t('fixedDesk.startDate')}</label>
          <input
            type="date"
            className="form-field"
            min={getTodayString()}
            value={fd.fdStartDate}
            onChange={e => fd.setFdStartDate(e.target.value)}
          />
        </div>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={fd.resetFdForm}>
            {t('common.close')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => fd.setFdStep(2)}
            disabled={!fd.fdAmenity || !fd.fdStartDate}
          >
            {t('common.continue')}
          </button>
        </div>
      </div>
    )}

    {fd.fdStep === 2 && fd.fdAmenity && (
      <div className="booking-step">
        <div className="booking-summary">
          <h3>{t('fixedDesk.summaryTitle')}</h3>
          <div className="summary-item">
            <strong>{t('fixedDesk.summaryDesk')}</strong> {fd.fdAmenity.name}
          </div>
          <div className="summary-item">
            <strong>{t('fixedDesk.summaryPeriod')}</strong>{' '}
            {fd.fdPeriod === 'weekly' ? t('fixedDesk.weekly') : t('fixedDesk.monthly')}
          </div>
          <div className="summary-item">
            <strong>{t('fixedDesk.summaryStart')}</strong> {formatDateDDMMYYYY(fd.fdStartDate)}
          </div>
          <div className="summary-item">
            <strong>{t('fixedDesk.summaryHours')}</strong> {t('fixedDesk.workingHours')}
          </div>
          <p className="form-hint">{t('fixedDesk.summaryNote')}</p>
        </div>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={() => fd.setFdStep(1)}>
            {t('memberBookings.modal.back')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handlers.handleFdConfirm}
            disabled={isPending}
          >
            {isPending ? t('memberBookings.modal.creating') : t('fixedDesk.confirm')}
          </button>
        </div>
      </div>
    )}
  </>
)
