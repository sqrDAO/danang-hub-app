import { useState } from 'react'
import { bookingMemberName } from '../../../utils/deletedMember'

const PAGE_SIZE = 10

// Admin "view all" intent — fetch a generous ±365 day window rather than
// the entire bookings collection (which is unbounded over time).
export const getAdminBookingsWindow = () => {
  const start = new Date()
  start.setDate(start.getDate() - 365)
  start.setHours(0, 0, 0, 0)
  const end = new Date()
  end.setDate(end.getDate() + 365)
  end.setHours(23, 59, 59, 999)
  return { startDate: start, endDate: end }
}

export const getTodayStart = () => {
  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)
  return todayStart
}

const getAmenityCategory = (amenities, amenityId) => {
  const amenity = amenities.find(a => a.id === amenityId)
  return amenity?.type || null
}

const isBeforeTodayStart = (startTime, todayStart) => {
  const bookingStart = startTime instanceof Date ? startTime : new Date(startTime)
  const bookingDayStart = new Date(bookingStart)
  bookingDayStart.setHours(0, 0, 0, 0)
  return bookingDayStart < todayStart
}

export const matchesBookingFilters = (booking, filters) => {
  if (filters.statusFilter !== 'all' && booking.status !== filters.statusFilter) {
    return false
  }

  if (filters.categoryFilter !== 'all') {
    const category = getAmenityCategory(filters.amenities, booking.amenityId)
    if (category !== filters.categoryFilter) {
      return false
    }
  }

  if (filters.memberSearch) {
    const memberName = bookingMemberName(filters.members, booking.memberId, filters.deletedLabel).toLowerCase()
    if (!memberName.includes(filters.memberSearch)) {
      return false
    }
  }

  if (!filters.showPastBookings && booking.startTime && isBeforeTodayStart(booking.startTime, filters.todayStart)) {
    return false
  }

  return true
}

export const sortBookingsByStartTime = (bookings) => bookings.toSorted((a, b) => {
  const aStart = a.startTime ? (a.startTime instanceof Date ? a.startTime : new Date(a.startTime)) : null
  const bStart = b.startTime ? (b.startTime instanceof Date ? b.startTime : new Date(b.startTime)) : null

  if (!aStart && !bStart) return 0
  if (!aStart) return 1
  if (!bStart) return -1
  return aStart - bStart
})

export const paginateBookings = (sortedBookings, currentPage) => {
  const totalBookings = sortedBookings.length
  const totalPages = Math.max(1, Math.ceil(totalBookings / PAGE_SIZE))
  const safePage = Math.min(currentPage, totalPages)
  const startIndex = (safePage - 1) * PAGE_SIZE
  const endIndex = startIndex + PAGE_SIZE
  const paginatedBookings = sortedBookings.slice(startIndex, endIndex)
  return { totalBookings, totalPages, safePage, startIndex, endIndex, paginatedBookings }
}

export const useBookingFilters = () => {
  const [statusFilter, setStatusFilter] = useState('pending')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [memberSearch, setMemberSearch] = useState('')
  const [showPastBookings, setShowPastBookings] = useState(false)
  const [currentPage, setCurrentPage] = useState(1)

  const handleFilterChangeWrapper = (setter) => (value) => {
    setter(value)
    setCurrentPage(1)
  }

  return {
    statusFilter,
    categoryFilter,
    memberSearch,
    showPastBookings,
    currentPage,
    setStatusFilter,
    setCurrentPage,
    handleStatusFilterChange: handleFilterChangeWrapper(setStatusFilter),
    handleCategoryFilterChange: handleFilterChangeWrapper(setCategoryFilter),
    handleSearchChange: handleFilterChangeWrapper(setMemberSearch),
    handleShowPastChange: handleFilterChangeWrapper(setShowPastBookings),
  }
}
