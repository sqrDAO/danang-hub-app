import { useQuery } from '@tanstack/react-query'
import { getEvents, getPendingEvents } from '../../../services/events'
import { getMembers } from '../../../services/members'
import { getAmenities } from '../../../services/amenities'

// Admin event management ("view all" intent): ±365 day window.
const getAdminEventsWindow = () => {
  const start = new Date()
  start.setDate(start.getDate() - 365)
  start.setHours(0, 0, 0, 0)
  const end = new Date()
  end.setDate(end.getDate() + 365)
  end.setHours(23, 59, 59, 999)
  return { startDate: start, endDate: end }
}

// One array while venues load: a new `[]` each render would make the event
// form re-check its times on every render.
const NO_AMENITIES = []

export const useAdminEventsData = () => {
  const { data: allEvents = [], isLoading } = useQuery({
    queryKey: ['events', 'admin-list'],
    queryFn: () => getEvents(getAdminEventsWindow())
  })

  const { data: pendingEvents = [] } = useQuery({
    queryKey: ['pendingEvents'],
    queryFn: getPendingEvents
  })

  const { data: members = [], isLoading: membersLoading, isError: membersError } = useQuery({
    queryKey: ['members'],
    queryFn: getMembers
  })

  const { data: amenities = NO_AMENITIES } = useQuery({
    queryKey: ['amenities'],
    queryFn: getAmenities
  })

  return { allEvents, pendingEvents, members, membersLoading, membersError, amenities, isLoading }
}
