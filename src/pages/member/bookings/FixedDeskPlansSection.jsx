import { deskPlanBadgeKey, deskPlanCopyPrefix, isAmenityOpenTo, isSyncedPartnerPlan } from '../../../utils/deskPlans'
import { canRenewPlan, renewalStateFor } from '../../../utils/renewals'
import { formatDateDDMMYYYY } from '../../../utils/timezone'

const PlanPeriod = ({ plan, t }) => {
  if (isSyncedPartnerPlan(plan)) return t('partnerDesk.ongoing')
  return plan.planPeriod === 'weekly' ? t('fixedDesk.weekly') : t('fixedDesk.monthly')
}

// The synced Partner Desk runs while the member is attached, so it has no
// Cancel Plan button; single days are skipped from the bookings list.
// Renew button, or where the plan's renewal stands. Renewal days wait for an
// admin and do not hold the desk meanwhile, which the hint says.
const PlanRenewal = ({ plan, renewal, t }) => {
  if (renewal.state) {
    return <p className="form-hint">{t(`fixedDesk.renewal.${renewal.state}`)}</p>
  }
  if (!renewal.canRenew) return null
  return (
    <div className="fixed-desk-plan-renew">
      <button className="btn btn-primary btn-sm" onClick={() => renewal.onRenew(plan)} disabled={renewal.pending}>
        {renewal.pending ? t('fixedDesk.renewal.renewing') : t('fixedDesk.renewal.renew')}
      </button>
      <p className="form-hint">{t('fixedDesk.renewal.hint')}</p>
    </div>
  )
}

const PlanCount = ({ plan, t }) => (
  plan.ended
    ? t('fixedDesk.ended')
    : t('fixedDesk.workingDays', { count: plan.count })
)

const FixedDeskPlanCard = ({ plan, amenity, t, onCancelPlan, cancelPending, renewal }) => (
  <div className="fixed-desk-plan-card">
    <div className="fixed-desk-plan-band" />
    <div className="fixed-desk-plan-body">
      <div className="fixed-desk-plan-top">
        <span className="fixed-desk-plan-name">{amenity?.name || plan.amenityId}</span>
        <div className="fixed-desk-plan-badges">
          <span className="fixed-desk-badge">{t(deskPlanBadgeKey(plan.planType))}</span>
          {plan.renewalOf && <span className="fixed-desk-badge">{t('fixedDesk.renewal.badge')}</span>}
          <span className={`status-badge ${plan.status}`}>{plan.status}</span>
        </div>
      </div>
      <div className="fixed-desk-plan-meta">
        <span className="fixed-desk-plan-period">
          <PlanPeriod plan={plan} t={t} />
        </span>
        <span className="fixed-desk-plan-dates">
          {formatDateDDMMYYYY(plan.startDate)} – {formatDateDDMMYYYY(plan.endDate)}
        </span>
        <span className="fixed-desk-plan-count">
          <PlanCount plan={plan} t={t} />
        </span>
      </div>
      <PlanRenewal plan={plan} renewal={renewal} t={t} />
      {!isSyncedPartnerPlan(plan) && plan.count > 0 && (
        <button
          className="btn btn-danger btn-sm"
          onClick={() => onCancelPlan(plan)}
          disabled={cancelPending}
        >
          {t('fixedDesk.cancelPlan')}
        </button>
      )}
    </div>
  </div>
)

// Heading follows the plans listed; a mix of fixed and partner plans (e.g.
// fixed plans left to expire after joining a partner) uses the viewer's type.
const plansSectionPrefix = (plans, viewerPrefix) => {
  const prefixes = new Set(plans.map(plan => deskPlanCopyPrefix(plan.planType)))
  return prefixes.size === 1 ? [...prefixes][0] : viewerPrefix
}

// A desk reserved for a partner after the plan began cannot be renewed by
// anyone else (firestore.rules), so say so instead of offering Renew.
const planRenewal = (plan, bookings, handlers) => {
  const state = renewalStateFor(plan.planGroupId, bookings)
  const renewable = canRenewPlan(plan, state)
  const blocked = renewable && !handlers.deskOpen
  return { ...handlers, state: blocked ? 'deskReserved' : state, canRenew: renewable && !blocked }
}

export const FixedDeskPlansSection = ({ plans, bookings, amenities, partnerId, t, planPrefix: viewerPrefix, onCancelPlan, cancellingId, onRenew, renewingId }) => {
  if (plans.length === 0) return null
  const planPrefix = plansSectionPrefix(plans, viewerPrefix)
  return (
    <div className="bookings-section glass">
      <div className="section-header">
        <h2 className="section-title">{t(`${planPrefix}.title`)}</h2>
        <p className="section-description">{t(`${planPrefix}.description`)}</p>
      </div>
      <div className="fixed-desk-plans-list">
        {plans.map(plan => {
          const amenity = amenities.find(a => a.id === plan.amenityId)
          return (
            <FixedDeskPlanCard
              key={plan.planGroupId}
              plan={plan}
              amenity={amenity}
              t={t}
              onCancelPlan={onCancelPlan}
              cancelPending={cancellingId === plan.planGroupId}
              renewal={planRenewal(plan, bookings, {
                onRenew,
                pending: renewingId === plan.planGroupId,
                deskOpen: isAmenityOpenTo(amenity, partnerId)
              })}
            />
          )
        })}
      </div>
    </div>
  )
}
