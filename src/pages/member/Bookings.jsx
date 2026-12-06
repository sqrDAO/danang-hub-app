import { useState, useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import Layout from '../../components/Layout'
import Modal from '../../components/Modal'
import HubClosureNotice from '../../components/HubClosureNotice'
import AmenityPhotoLightbox from '../../components/AmenityPhotoLightbox'
import BookingPass from '../../components/BookingPass'
import { deduplicateBookings, splitBookings } from '../../utils/bookingPass'
import useHubNow from '../../hooks/useHubNow'
import usePassBooking from '../../hooks/usePassBooking'
import { PARTNER_DESK, buildDeskPlans, deskPlanCopyPrefix, deskPlanTypeFor, isAmenityOpenTo } from '../../utils/deskPlans'
import { getMember } from '../../services/members'
import { getPartners } from '../../services/partners'
import { getBookings } from '../../services/bookings'
import { getAmenities } from '../../services/amenities'
import { warmAmenityBookingRanges, warmBookingConflictCheck } from '../../services/functions'
import { pendingTargetId } from '../../utils/mutationTarget'
import { bookingGridAmenities } from '../../utils/bookingDeepLink'
import { useTranslation } from 'react-i18next'
import { appLocale } from '../../utils/appLocale'
import { useMobileViewport } from './bookings/useMobileViewport'
import { getMemberBookingsWindow } from './bookings/bookingDates'
import { useBookingForm, useFixedDeskForm } from './bookings/useBookingForm'
import { useBookingMutations } from './bookings/useBookingMutations'
import { useMonthlyLimit, useBookingHandlers } from './bookings/useBookingHandlers'
import { AmenitiesSection } from './bookings/AmenitiesSection'
import { BookingsListSection, TodaySection } from './bookings/BookingsListSection'
import { FixedDeskPlansSection } from './bookings/FixedDeskPlansSection'
import { BookingRangeStatus, BookingModalContent } from './bookings/BookingModalContent'
import { FixedDeskModalContent } from './bookings/FixedDeskModalContent'
import './Bookings.css'

// The AuthContext profile loads once at sign-in, so read partnerId fresh: an
// admin may attach or detach the member, or remove the partner, mid-session.
// partnerId also decides which partner-reserved desks the member may book.
const useDeskPlanType = (uid, userProfile, amenities) => {
  const { data: member } = useQuery({
    queryKey: ['members', uid],
    queryFn: () => getMember(uid),
    enabled: !!uid,
    refetchOnWindowFocus: false,
    retry: 1
  })
  const { data: partners = [] } = useQuery({
    queryKey: ['partners'],
    queryFn: getPartners,
    refetchOnWindowFocus: false,
    retry: 1
  })
  const profile = member ?? userProfile
  return { deskPlanType: deskPlanTypeFor(profile, partners, amenities), partnerId: profile?.partnerId ?? null }
}

const MemberBookings = () => {
  const { t, i18n } = useTranslation()
  const { currentUser, userProfile } = useAuth()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [lightboxAmenity, setLightboxAmenity] = useState(null)
  const locale = appLocale(i18n.language)
  const isMobile = useMobileViewport()
  const memberBookingsWindow = getMemberBookingsWindow()

  useEffect(() => {
    warmAmenityBookingRanges()
    warmBookingConflictCheck()
  }, [])

  const { data: myBookings = [] } = useQuery({
    // Scoped key: /member/dashboard reads a narrower window for the same uid.
    queryKey: ['bookings', currentUser?.uid, 'list'],
    queryFn: () => getBookings({ memberId: currentUser?.uid, ...memberBookingsWindow }),
    enabled: !!currentUser?.uid
  })

  const { data: remoteAmenities = [], isLoading: amenitiesLoading } = useQuery({
    queryKey: ['amenities'],
    queryFn: getAmenities,
    refetchOnWindowFocus: false,
    retry: 1
  })
  const amenities = remoteAmenities
  const { deskPlanType, partnerId } = useDeskPlanType(currentUser?.uid, userProfile, amenities)
  const planPrefix = deskPlanCopyPrefix(deskPlanType)
  // Another partner's desk is neither listed nor deep-linkable; bookings
  // already on it still resolve their names through `amenities`.
  const bookableAmenities = useMemo(
    () => amenities.filter(a => a.isAvailable !== false && isAmenityOpenTo(a, partnerId)),
    [amenities, partnerId]
  )

  const form = useBookingForm(bookableAmenities, searchParams, setSearchParams, navigate)
  const fd = useFixedDeskForm()
  const mutations = useBookingMutations(form, fd, currentUser?.uid)
  const { limit, deskHoursUsed } = useMonthlyLimit(userProfile, myBookings, amenities)
  const handlers = useBookingHandlers({ currentUser, form, fd, mutations, t, limit })

  const deskAmenities = bookableAmenities.filter(a => a.type === 'desk')
  const gridAmenities = useMemo(() => bookingGridAmenities(bookableAmenities), [bookableAmenities])

  const now = useHubNow()
  const uniqueBookings = useMemo(() => deduplicateBookings(myBookings), [myBookings])
  const { today: todayBookings, upcoming: upcomingBookings, past: pastBookings } = splitBookings(uniqueBookings, now)
  const [passBooking, setPassBookingId] = usePassBooking(uniqueBookings, now)

  // Raw bookings, not the de-duplicated list: a rejected renewal and its
  // re-request share amenity and times, and de-duplication could hide either.
  const fixedDeskPlans = useMemo(() => buildDeskPlans(myBookings), [myBookings])

  return (
    <Layout hideChatbot={form.isModalOpen || !!passBooking}>
      <div className="container member-bookings-page">
        <div className="page-header page-header-stacked">
          <h1 className="page-title">{t('memberBookings.title')}</h1>
          <HubClosureNotice />
        </div>

        <TodaySection
          title={t('calendar.today')}
          bookings={todayBookings}
          amenities={amenities}
          t={t}
          showActions
          onCancel={handlers.handleCancel}
          onDelete={handlers.handleDelete}
          cancellingId={pendingTargetId(mutations.updateMutation)}
          deletingId={pendingTargetId(mutations.deleteMutation)}
          onShowPass={(booking) => setPassBookingId(booking.id)}
          now={now}
        />

        <BookingPass booking={passBooking} onClose={() => setPassBookingId(null)} />

        <AmenitiesSection
          t={t}
          deskHoursUsed={deskHoursUsed}
          amenitiesLoading={amenitiesLoading}
          availableAmenities={gridAmenities}
          showEventHallHint={gridAmenities.length < bookableAmenities.length}
          onBook={handlers.handleBookAmenity}
          onShowPhotos={setLightboxAmenity}
          onRegisterFixedDesk={deskPlanType === PARTNER_DESK ? null : fd.openForAmenity}
        />

        <BookingsListSection
          title={t('memberBookings.upcomingBookings')}
          emptyText={t('memberBookings.noUpcomingBookings')}
          bookings={upcomingBookings}
          amenities={amenities}
          t={t}
          showActions
          onCancel={handlers.handleCancel}
          onDelete={handlers.handleDelete}
          cancellingId={pendingTargetId(mutations.updateMutation)}
          deletingId={pendingTargetId(mutations.deleteMutation)}
          now={now}
        />

        <FixedDeskPlansSection
          plans={fixedDeskPlans}
          amenities={amenities}
          partnerId={partnerId}
          t={t}
          planPrefix={planPrefix}
          bookings={myBookings}
          onCancelPlan={handlers.handleCancelPlan}
          cancellingId={pendingTargetId(mutations.cancelPlanMutation)}
          onRenew={plan => mutations.renewMutation.mutate({ plan })}
          renewingId={mutations.renewMutation.isPending ? mutations.renewMutation.variables?.plan.planGroupId : null}
        />

        <BookingsListSection
          title={t('memberBookings.pastBookings')}
          emptyText={t('memberBookings.noPastBookings')}
          bookings={pastBookings}
          amenities={amenities}
          t={t}
          now={now}
        />

        <Modal
          isOpen={form.isModalOpen}
          onClose={form.resetBookingForm}
          className="booking-modal"
          title={
            form.selectedAmenity
              ? t('memberBookings.modal.titleWithAmenity', { name: form.selectedAmenity.name })
              : t('memberBookings.modal.titleFallback')
          }
          footer={form.bookingStep === 1 && (!isMobile || form.mobileCalendarStage === 'time') ? (
            <BookingRangeStatus form={form} handlers={handlers} t={t} locale={locale} />
          ) : null}
        >
          <BookingModalContent form={form} handlers={handlers} mutations={mutations} t={t} locale={locale} isMobile={isMobile} />
        </Modal>

        {/* Fixed Desk Registration Modal */}
        <Modal
          isOpen={fd.fdModalOpen}
          onClose={fd.resetFdForm}
          title={t('fixedDesk.modalTitle')}
        >
          <FixedDeskModalContent
            fd={fd}
            deskAmenities={deskAmenities}
            handlers={handlers}
            t={t}
            isPending={mutations.fixedDeskMutation.isPending}
          />
        </Modal>

        <AmenityPhotoLightbox
          isOpen={!!lightboxAmenity}
          onClose={() => setLightboxAmenity(null)}
          photos={lightboxAmenity?.photos || []}
          alt={lightboxAmenity?.name || ''}
        />
      </div>
    </Layout>
  )
}

export default MemberBookings
