import { isWebLink } from './event/eventFields'

// Member-typed URL: a link only when it is http(s), so a stored
// `javascript:` value shows as text instead of running.
const ProfileLink = ({ url }) => (isWebLink(url)
  ? <a href={url} target="_blank" rel="noopener noreferrer" className="profile-link">{url}</a>
  : url)

export default ProfileLink
