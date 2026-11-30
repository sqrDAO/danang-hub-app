import test from 'node:test'
import assert from 'node:assert/strict'
import { getWhenText, EVENT_VIEWS, getVisibleFields, isWebLink, hasEventPage, getUnfamiliarLinkHost, getEventVenueId, getVenuePayload, getEventFormPayload, getImportedFormValues, getEndTimeOptions, getDurationLabel } from '../src/components/event/eventFields.js'

test('admin view shows every field, restricted ones included', () => {
  const fields = getVisibleFields('admin')
  for (const f of ['status', 'venue', 'revision', 'eventLink', 'organizer', 'attendees']) {
    assert.ok(fields.has(f), f)
  }
})

test('venue and revision show only in the admin view', () => {
  for (const field of ['venue', 'revision']) {
    const views = Object.keys(EVENT_VIEWS).filter(name => getVisibleFields(name).has(field))
    assert.deepEqual(views, ['admin'], field)
  }
})

test('hidden fields are not visible', () => {
  const fields = getVisibleFields('member')
  assert.ok(!fields.has('status'))
})

test('attendee counts only for admin and organizer', () => {
  const withAttendees = Object.keys(EVENT_VIEWS).filter(name => getVisibleFields(name).has('attendees'))
  assert.deepEqual(withAttendees.sort(), ['admin', 'organizer'])
})

test('isWebLink accepts only http(s)', () => {
  assert.equal(isWebLink('https://example.com'), true)
  assert.equal(isWebLink('HTTP://example.com'), true)
  assert.equal(isWebLink('javascript:alert(1)'), false)
  assert.equal(isWebLink(undefined), false)
})

test('hasEventPage only for an event with a web link', () => {
  assert.equal(hasEventPage({ eventLink: 'https://lu.ma/abc' }), true)
  assert.equal(hasEventPage({ eventLink: '' }), false)
  assert.equal(hasEventPage({ eventLink: 'javascript:alert(1)' }), false)
  assert.equal(hasEventPage({}), false)
  assert.equal(hasEventPage(undefined), false)
})

test('getEventVenueId reads only requestedAmenityId', () => {
  assert.equal(getEventVenueId({ requestedAmenityId: 'r', linkedAmenityId: 'l' }), 'r')
  assert.equal(getEventVenueId({ linkedAmenityId: 'l' }), '')
  assert.equal(getEventVenueId({ requestedAmenityId: '' }), '')
  assert.equal(getEventVenueId(null), '')
})

test('getVenuePayload clears both venue fields when unticked', () => {
  const form = new Map([['amenityId', 'hall'], ['amenityNote', 'mic']])
  assert.deepEqual(getVenuePayload(form, true), { requestedAmenityId: 'hall', amenityNote: 'mic' })
  assert.deepEqual(getVenuePayload(form, false), { requestedAmenityId: '', amenityNote: '' })
})

test('getEventFormPayload clears optional fields and clamps capacity', () => {
  const form = new Map([['title', 'T'], ['description', 'D'], ['capacity', '999'], ['duration', ''], ['hostingProjects', '  '], ['eventLink', '']])
  const payload = getEventFormPayload(form, new Date('2026-11-01T11:00:00.000Z'), false)
  assert.equal(payload.capacity, 50)
  assert.equal(payload.duration, 60)
  assert.equal(payload.hostingProjects, '')
  assert.equal(payload.eventLink, '')
  assert.equal('waitlist' in payload, false)
})

test('getImportedFormValues turns a draft into form input values in hub time', () => {
  assert.deepEqual(getImportedFormValues({
    title: 'Web3 Night',
    description: 'Talks and pizza.',
    date: '2026-12-01T11:30:00.000Z',
    duration: 165,
    eventLink: 'https://luma.com/web3night'
  }), {
    title: 'Web3 Night',
    description: 'Talks and pizza.',
    date: '2026-12-01T18:30',
    duration: 165,
    eventLink: 'https://luma.com/web3night'
  })
})

test('getImportedFormValues keeps a missing duration null', () => {
  const values = getImportedFormValues({ title: 'T', date: '2026-12-01T11:30:00.000Z', duration: null })
  assert.equal(values.duration, null)
  assert.equal(values.description, '')
})

test('linkCheck is admin-only', () => {
  const withCheck = Object.keys(EVENT_VIEWS).filter(name => getVisibleFields(name).has('linkCheck'))
  assert.deepEqual(withCheck, ['admin'])
})

test('known platforms and their subdomains raise no caution', () => {
  assert.equal(getUnfamiliarLinkHost('https://lu.ma/abc'), '')
  assert.equal(getUnfamiliarLinkHost('https://events.LU.MA/abc'), '')
  assert.equal(getUnfamiliarLinkHost('https://www.meetup.com/x'), '')
  assert.equal(getUnfamiliarLinkHost(''), '')
  assert.equal(getUnfamiliarLinkHost(undefined), '')
})

test('admin review recognizes the Eventbrite UK hosts supported by the importer', () => {
  const path = '/e/community-meetup-tickets-123456789'
  assert.equal(getUnfamiliarLinkHost(`https://www.eventbrite.co.uk${path}`), '')
  assert.equal(getUnfamiliarLinkHost(`https://eventbrite.co.uk${path}`), '')
  assert.equal(getUnfamiliarLinkHost(`https://other.eventbrite.co.uk${path}`), 'other.eventbrite.co.uk')
})

test('unfamiliar sites are flagged by the host the browser loads', () => {
  assert.equal(getUnfamiliarLinkHost('https://evil.xyz/event'), 'evil.xyz')
  assert.equal(getUnfamiliarLinkHost('https://lu.ma.evil.com/x'), 'lu.ma.evil.com')
  assert.equal(getUnfamiliarLinkHost('https://notlu.ma/x'), 'notlu.ma')
  assert.equal(getUnfamiliarLinkHost('https://lu.ma@evil.com/x'), 'evil.com')
})

test('a known forwarding host warns about its unfamiliar destination', () => {
  assert.equal(getUnfamiliarLinkHost('https://l.facebook.com/l.php?u=https%3A%2F%2Fevil.com'), 'evil.com')
  assert.equal(getUnfamiliarLinkHost('https://www.youtube.com/redirect?q=http://evil.com'), 'evil.com')
  assert.equal(getUnfamiliarLinkHost('https://lu.ma/x?next=//evil.com'), 'evil.com')
})

test('odd spellings of a forwarded link are flagged where the browser would go', () => {
  const fb = 'https://l.facebook.com/l.php?u='
  for (const value of ['/\\evil.com', '\\\\evil.com', 'https:\\\\evil.com', '%20https://evil.com', 'ht%09tps://evil.com', '/%09/evil.com']) {
    assert.equal(getUnfamiliarLinkHost(fb + value), 'evil.com', value)
  }
})

test('a forwarded link is followed through known hops', () => {
  const fb = 'https://l.facebook.com/l.php?u='
  assert.equal(getUnfamiliarLinkHost(fb + encodeURIComponent(fb + 'https://evil.com')), 'evil.com')
  assert.equal(getUnfamiliarLinkHost(fb + encodeURIComponent('https://lu.ma/x')), '')
})

test('nested forwarding through familiar platforms names the unfamiliar destination', () => {
  const target = 'https://www.youtube.com/redirect?q=https://destination.example/event'
  assert.equal(getUnfamiliarLinkHost('https://l.facebook.com/l.php?u=' + encodeURIComponent(target)), 'destination.example')
})

test('a sponsor URL on the unfamiliar event page cannot replace its host in the warning', () => {
  const eventPage = 'https://organizer.example/event?sponsor=https://sponsor.example'
  const forwarded = 'https://l.facebook.com/l.php?u=' + encodeURIComponent(eventPage)
  assert.equal(getUnfamiliarLinkHost(forwarded), 'organizer.example')
})

test('deep known forwarding chains stay conservatively flagged at the hop limit', () => {
  let target = 'https://lu.ma/event'
  for (let hop = 0; hop < 3; hop++) target = 'https://l.facebook.com/l.php?u=' + encodeURIComponent(target)
  assert.equal(getUnfamiliarLinkHost(target), '')
  target = 'https://l.facebook.com/l.php?u=' + encodeURIComponent(target)
  assert.equal(getUnfamiliarLinkHost(target), 'lu.ma')
})

test('a query linking to another known platform stays known', () => {
  assert.equal(getUnfamiliarLinkHost('https://lu.ma/x?next=https://luma.com/y'), '')
  assert.equal(getUnfamiliarLinkHost('https://docs.google.com/forms/d/x/viewform?entry.1=https://x.com/me'), '')
  assert.equal(getUnfamiliarLinkHost('https://www.facebook.com/events/1?ref=https%3A%2F%2Fm.facebook.com'), '')
})

test('a known host with an ordinary query stays known', () => {
  assert.equal(getUnfamiliarLinkHost('https://lu.ma/abc?utm_source=x&tk=123'), '')
  assert.equal(getUnfamiliarLinkHost('https://www.facebook.com/events/1?ref=newsfeed'), '')
  assert.equal(getUnfamiliarLinkHost('https://lu.ma/abc?time=18:30&lang=en&x=https:/y'), '')
  assert.equal(getUnfamiliarLinkHost('https://lu.ma/abc?next=//lu.ma/def&mail=mailto:a@b.co'), '')
})

test('a link with no web host is flagged as typed', () => {
  assert.equal(getUnfamiliarLinkHost('javascript:alert(1)'), 'javascript:alert(1)')
  assert.equal(getUnfamiliarLinkHost('https://'), 'https://')
})


test('event ranges localize both times and retain the Hub calendar date', () => {
  const event = { date: '2026-11-20T11:00:00Z', duration: 90 }
  assert.equal(getWhenText(event), '20/11/2026 · 6:00 PM – 7:30 PM')
  assert.equal(getWhenText(event, 'vi-VN'), '20/11/2026 · 18:00 – 19:30')
  assert.equal(getWhenText({ date: event.date }, 'vi-VN'), '20/11/2026 · 18:00')
})

test('getEndTimeOptions steps 15 minutes from the start and stops before midnight', () => {
  const options = getEndTimeOptions('2026-12-01T18:30', 60, 'vi-VN')
  assert.deepEqual(options[0], { value: 15, endTime: '18:45' })
  assert.deepEqual(options.find(option => option.value === 150), { value: 150, endTime: '21:00' })
  assert.deepEqual(options.at(-1), { value: 315, endTime: '23:45' })
})

test('getEndTimeOptions lists durations only, up to 12 h, without a start', () => {
  const options = getEndTimeOptions('', 60)
  assert.deepEqual(options[0], { value: 15, endTime: null })
  assert.equal(options.at(-1).value, 720)
  assert.ok(options.every(option => option.endTime === null))
})

test('getEndTimeOptions keeps an off-grid current duration in order', () => {
  const values = getEndTimeOptions('2026-12-01T18:00', 100).map(option => option.value)
  assert.deepEqual(values.slice(5, 8), [90, 100, 105])
})

test('getEndTimeOptions labels a kept duration past midnight without a time', () => {
  const options = getEndTimeOptions('2026-12-01T23:00', 120, 'vi-VN')
  assert.deepEqual(options.map(option => option.value), [15, 30, 45, 120])
  assert.equal(options[2].endTime, '23:45')
  assert.deepEqual(options.at(-1), { value: 120, endTime: null })
})

test('getEndTimeOptions formats end times for the app language', () => {
  const [first] = getEndTimeOptions('2026-12-01T18:30', 60, 'en-US')
  assert.match(first.endTime, /^6:45\sPM$/)
})

test('getDurationLabel splits hours and minutes', () => {
  const t = (key, params) => ({ key, params })
  assert.deepEqual(getDurationLabel(45, t), { key: 'eventDuration.minutes', params: { minutes: 45 } })
  assert.deepEqual(getDurationLabel(120, t), { key: 'eventDuration.hours', params: { hours: 2 } })
  assert.deepEqual(getDurationLabel(150, t), { key: 'eventDuration.hoursMinutes', params: { hours: 2, minutes: 30 } })
})
