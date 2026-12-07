import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { useInvalidateQueries } from '../../hooks/useInvalidateQueries'
import Layout from '../../components/Layout'
import { showToast } from '../../utils/toast'
import { isPendingFor } from '../../utils/mutationTarget'
import { deleteField } from 'firebase/firestore'
import { useAuth } from '../../hooks/useAuth'
import { getBookings, updateBooking } from '../../services/bookings'
import { getMembers } from '../../services/members'
import { getAmenities } from '../../services/amenities'
import { appLocale } from '../../utils/appLocale'
import { rangeOverlapsClosure } from '../../utils/hubClosures'
import { isPendingRenewal } from '../../utils/renewals'
import RenewalsPanel from './RenewalsPanel'
import HubClosureNotice from '../../components/HubClosureNotice'
import {
  getAdminBookingsWindow,
  getTodayStart,
  matchesBookingFilters,
  sortBookingsByStartTime,
  paginateBookings,
  useBookingFilters
} from './bookings/useBookingFilters'
import { useBookingMutations } from './bookings/useBookingMutations'
import { AssignBookingModal } from './bookings/AssignBookingModal'
import { BookingResults } from './bookings/BookingResults'
import './Bookings.css'

// "Approve all" skips renewal days: they are approved per plan, with a seat
// re-check, from the Renewals panel.
const isApprovableInBulk = (b) => b.status === 'pending' && !isPendingRenewal(b)

const AdminBookings = () => {
  const { t, i18n } = useTranslation()
  const { currentUser } = useAuth()
  const locale = appLocale(i18n.language)
  const {
    statusFilter,
    categoryFilter,
    memberSearch,
    showPastBookings,
    currentPage,
    setStatusFilter,
    setCurrentPage,
    handleStatusFilterChange,
    handleCategoryFilterChange,
    handleSearchChange,
    handleShowPastChange,
  } = useBookingFilters()
  const invalidate = useInvalidateQueries()

  const adminBookingsWindow = getAdminBookingsWindow()

  const { data: bookings = [], isLoading } = useQuery({
    // Scoped key: /admin/dashboard reads a narrower window under the same
    // 'bookings' prefix, and React Query keys on queryKey alone.
    queryKey: ['bookings', 'admin-list'],
    queryFn: () => getBookings(adminBookingsWindow)
  })

  const { data: members = [] } = useQuery({
    queryKey: ['members'],
    queryFn: getMembers
  })

  const { data: amenities = [] } = useQuery({
    queryKey: ['amenities'],
    queryFn: getAmenities
  })

  const { updateMutation, deleteMutation, checkInMutation, checkOutMutation } = useBookingMutations()
  const rowPending = (id) => ({
    statusPending: isPendingFor(updateMutation, id),
    checkInPending: isPendingFor(checkInMutation, id),
    checkOutPending: isPendingFor(checkOutMutation, id),
    deletePending: isPendingFor(deleteMutation, id),
  })

  // `cancelledReason` tells notifyBookingApproval that the member did not do
  // this to themselves, and selects the closure wording. Null means "stay
  // silent": an admin cancelling their own booking does not need telling.
  const getCancellationReason = (booking) => {
    if (booking.memberId === currentUser?.uid) return null
    const closure = rangeOverlapsClosure(booking.startTime, booking.endTime)
    return closure ? `hub-closure-${closure.id}` : 'admin'
  }

  // Cleared on every other transition. A cancel-then-reapprove would otherwise
  // leave the marker behind, and the member's own later cancellation would tell
  // them someone else did it.
  const handleStatusChange = async (booking, newStatus) => {
    if (isPendingFor(updateMutation, booking.id)) return
    const reason = newStatus === 'cancelled' ? getCancellationReason(booking) : null
    await updateMutation.mutateAsync({
      id: booking.id,
      data: { status: newStatus, cancelledReason: reason ?? deleteField() },
    })
  }

  const handleCheckIn = async (id) => {
    if (isPendingFor(checkInMutation, id)) return
    try {
      await checkInMutation.mutateAsync(id)
      showToast(t('toast.bookingCheckedIn'), 'success')
    } catch (err) {
      showToast(err.message || t('toast.bookingCheckInFailed'), 'error')
    }
  }

  const handleCheckOut = async (id) => {
    if (isPendingFor(checkOutMutation, id)) return
    try {
      await checkOutMutation.mutateAsync(id)
      showToast(t('toast.bookingCheckedOut'), 'success')
    } catch (err) {
      showToast(err.message || t('toast.bookingCheckOutFailed'), 'error')
    }
  }

  const handleDelete = async (id) => {
    if (isPendingFor(deleteMutation, id)) return
    if (window.confirm(t('adminBookings.confirmDelete'))) {
      await deleteMutation.mutateAsync(id)
    }
  }

  const normalizedMemberSearch = memberSearch.trim().toLowerCase()
  const todayStart = getTodayStart()

  const filteredBookings = bookings.filter((booking) => matchesBookingFilters(booking, {
    statusFilter,
    categoryFilter,
    memberSearch: normalizedMemberSearch,
    deletedLabel: t('common.deletedAccount'),
    showPastBookings,
    todayStart,
    members,
    amenities,
  }))

  const sortedBookings = sortBookingsByStartTime(filteredBookings)
  const { totalBookings, totalPages, safePage, startIndex, endIndex, paginatedBookings } = paginateBookings(sortedBookings, currentPage)

  const handlePageChange = (direction) => {
    setCurrentPage((prev) => {
      if (direction === 'prev') {
        return Math.max(1, prev - 1)
      }
      if (direction === 'next') {
        return Math.min(totalPages, prev + 1)
      }
      return prev
    })
  }

  const [isApprovingAll, setIsApprovingAll] = useState(false)

  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false)

  const handleAssigned = () => {
    invalidate('bookings', 'memberStats')
    setIsAssignModalOpen(false)
    setStatusFilter('all')
    setCurrentPage(1)
  }

  const handleApproveAll = async () => {
    const pendingBookings = filteredBookings.filter(isApprovableInBulk)
    if (pendingBookings.length === 0) return
    if (!window.confirm(t('adminBookings.confirmApproveAll', { count: pendingBookings.length }))) return

    setIsApprovingAll(true)
    try {
      const results = await Promise.allSettled(
        pendingBookings.map(b => updateBooking(b.id, { status: 'approved' }))
      )
      const succeeded = results.filter(r => r.status === 'fulfilled').length
      const failed = results.length - succeeded
      invalidate('bookings', 'memberStats')
      if (failed === 0) {
        showToast(t('toast.bookingsApprovedAll', { count: succeeded }), 'success')
      } else {
        showToast(t('toast.bookingsApprovedPartial', { succeeded, failed }), 'error')
      }
    } finally {
      setIsApprovingAll(false)
    }
  }

  const amenityCategories = Array.from(
    new Set(amenities.map((amenity) => amenity.type).filter(Boolean))
  )

  if (isLoading) {
    return (
      <Layout isAdmin>
        <div className="container admin-bookings-page">
          <div className="spinner"></div>
        </div>
      </Layout>
    )
  }

  return (
    <Layout isAdmin>
      <div className="container admin-bookings-page">
        <div className="page-header page-header-stacked">
          <h1 className="page-title">{t('adminBookings.title')}</h1>
          <div className="page-header-toolbar">
            <HubClosureNotice hintKey="closures.adminHint" />
            <div className="page-actions">
              <button
                className="btn btn-primary"
                onClick={() => setIsAssignModalOpen(true)}
              >
                {t('adminBookings.assignBooking')}
              </button>
              {filteredBookings.some(isApprovableInBulk) && (
                <button
                  className="btn btn-primary"
                  onClick={handleApproveAll}
                  disabled={isApprovingAll}
                >
                  {isApprovingAll ? t('adminBookings.approvingAll') : t('adminBookings.approveAll', { count: filteredBookings.filter(isApprovableInBulk).length })}
                </button>
              )}
            </div>
          </div>
          <div className="page-filters">
            <select
              className="form-field filter-select"
              value={statusFilter}
              onChange={(e) => handleStatusFilterChange(e.target.value)}
            >
              <option value="all">{t('adminBookings.allStatus')}</option>
              <option value="pending">{t('adminBookings.pending')}</option>
              <option value="approved">{t('adminBookings.approved')}</option>
              <option value="checked-in">{t('adminBookings.checkedIn')}</option>
              <option value="completed">{t('adminBookings.completed')}</option>
              <option value="cancelled">{t('adminBookings.cancelled')}</option>
            </select>

            <select
              className="form-field filter-select"
              value={categoryFilter}
              onChange={(e) => handleCategoryFilterChange(e.target.value)}
            >
              <option value="all">{t('adminBookings.allCategories')}</option>
              {amenityCategories.map((category) => (
                <option key={category} value={category}>
                  {t(`amenityTypes.${category}`)}
                </option>
              ))}
            </select>

            <input
              type="text"
              className="form-field filter-input"
              placeholder={t('adminBookings.searchByMember')}
              value={memberSearch}
              onChange={(e) => handleSearchChange(e.target.value)}
            />
            <label className="form-checkbox show-past-toggle">
              <input
                type="checkbox"
                checked={showPastBookings}
                onChange={(e) => handleShowPastChange(e.target.checked)}
              />
              <span>{t('adminBookings.showPast')}</span>
            </label>
          </div>
        </div>

        <RenewalsPanel bookings={bookings} members={members} amenities={amenities} t={t} />

        <div className="bookings-table-container glass">
          <BookingResults
            paginatedBookings={paginatedBookings}
            members={members}
            amenities={amenities}
            locale={locale}
            t={t}
            handleStatusChange={handleStatusChange}
            handleCheckIn={handleCheckIn}
            handleCheckOut={handleCheckOut}
            handleDelete={handleDelete}
            rowPending={rowPending}
          />

          {paginatedBookings.length === 0 && (
            <p className="empty-state">{t('adminBookings.noBookings')}</p>
          )}

          {totalPages > 1 && (
            <div className="bookings-pagination">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handlePageChange('prev')}
                disabled={safePage === 1}
              >
                {t('adminBookings.prevPage')}
              </button>
              <div className="pagination-info">
                <span className="pagination-page">
                  {t('adminBookings.pageOf', { current: safePage, total: totalPages })}
                </span>
                <span className="pagination-range">
                  {t('adminBookings.showingRange', {
                    from: totalBookings === 0 ? 0 : startIndex + 1,
                    to: Math.min(endIndex, totalBookings),
                    total: totalBookings
                  })}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handlePageChange('next')}
                disabled={safePage === totalPages}
              >
                {t('adminBookings.nextPage')}
              </button>
            </div>
          )}
        </div>

        <AssignBookingModal
          isOpen={isAssignModalOpen}
          onClose={() => setIsAssignModalOpen(false)}
          members={members}
          amenities={amenities}
          onAssigned={handleAssigned}
        />
      </div>
    </Layout>
  )
}

export default AdminBookings
