import { useQuery } from '@tanstack/react-query'
import { getApprovedEvents, getUpcomingEvents, getMyEvents } from '../../../services/events'
import { getAmenities } from '../../../services/amenities'

// One array while venues load: a new `[]` each render would make the event
// form re-check its times on every render.
const NO_AMENITIES = []

export const useEventsQueries = (currentUser) => {
  // Live events only. Own pending/rejected requests use the separate myEvents
  // query below and never become registerable cards.
  // (fuzzy, exact: false) refreshes both. setQueryData is not fuzzy, so
  // patchEventInCaches must name this key in full. See EVENT_LIST_KEYS.
  const { data: upcomingEventsData = [], isLoading: isLoadingEvents, error: eventsError } = useQuery({
    queryKey: ['upcomingEvents'],
    queryFn: () => getUpcomingEvents(),
    refetchOnWindowFocus: true,
    refetchOnMount: true
  })

  // Also keep approved events for registration logic
  const { data: approvedEvents = [] } = useQuery({
    queryKey: ['approvedEvents'],
    queryFn: getApprovedEvents
  })

  // Fetch my created events (all statuses)
  const { data: myEvents = [] } = useQuery({
    queryKey: ['myEvents', currentUser?.uid],
    queryFn: () => getMyEvents(currentUser?.uid),
    enabled: !!currentUser?.uid
  })

  const { data: amenities = NO_AMENITIES, isLoading: isLoadingAmenities } = useQuery({
    queryKey: ['amenities'],
    queryFn: getAmenities
  })

  if (eventsError) {
    console.error('Error loading upcoming events:', eventsError)
  }

  return { upcomingEventsData, isLoadingEvents, eventsError, approvedEvents, myEvents, amenities, isLoadingAmenities }
}
