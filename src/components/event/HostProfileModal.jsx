import MemberEmail from '../MemberEmail'
import Modal from '../Modal'
import Avatar from '../Avatar'
import { useTranslation } from 'react-i18next'
import { formatPhone, phoneHref } from '../../utils/phone'

const HostProfileHeader = ({ member }) => {
  const { t } = useTranslation()
  return (
    <div className="profile-header">
      <div className="profile-avatar-wrap">
        <Avatar src={member.photoURL} name={member.displayName} size="xl" />
      </div>
      <div className="profile-info">
        <h2 className="profile-name">{member.displayName || '—'}</h2>
        {(member.jobTitle || member.company) && (
          <p className="profile-email">
            {[member.jobTitle, member.company].filter(Boolean).join(' · ')}
          </p>
        )}
        <span className={`membership-badge ${member.membershipType || 'member'}`}>
          {member.membershipType === 'admin' ? t('adminMembers.adminOption') : t('adminMembers.memberOption')}
        </span>
      </div>
    </div>
  )
}

const HostProfessionalSection = ({ member }) => {
  const { t } = useTranslation()
  return (
    <section className="profile-section">
      <h3 className="profile-section-title">{t('profile.professional')}</h3>
      <div className="profile-detail-item">
        <span className="detail-label">{t('profile.company')}</span>
        <span className="detail-value">{member.company || '—'}</span>
      </div>
      <div className="profile-detail-item">
        <span className="detail-label">{t('profile.role')}</span>
        <span className="detail-value">{member.jobTitle || '—'}</span>
      </div>
      {member.linkedIn && (
        <div className="profile-detail-item">
          <span className="detail-label">{t('profile.linkedIn')}</span>
          <span className="detail-value">
            <a href={member.linkedIn} target="_blank" rel="noopener noreferrer" className="profile-link">
              {member.linkedIn}
            </a>
          </span>
        </div>
      )}
      {member.website && (
        <div className="profile-detail-item">
          <span className="detail-label">{t('profile.website')}</span>
          <span className="detail-value">
            <a href={member.website} target="_blank" rel="noopener noreferrer" className="profile-link">
              {member.website}
            </a>
          </span>
        </div>
      )}
    </section>
  )
}

const HostContactSection = ({ member }) => {
  const { t } = useTranslation()
  return (
    <section className="profile-section">
      <h3 className="profile-section-title">{t('profile.contact')}</h3>
      {member.email && (
        <div className="profile-detail-item">
          <span className="detail-label">{t('profile.email')}</span>
          <span className="detail-value">
            <MemberEmail member={member} link className="profile-link" />
          </span>
        </div>
      )}
      {member.phone && (
        <div className="profile-detail-item">
          <span className="detail-label">{t('profile.phone')}</span>
          <span className="detail-value">
            <a href={phoneHref(member.phone)} className="profile-link">
              {formatPhone(member.phone)}
            </a>
          </span>
        </div>
      )}
      {!member.email && !member.phone && (
        <div className="profile-detail-item">
          <span className="detail-value">—</span>
        </div>
      )}
    </section>
  )
}

export const HostProfileModal = ({ member, onClose, fallbackTitle }) => {
  const { t } = useTranslation()
  return (
    <Modal
      isOpen={!!member}
      onClose={onClose}
      title={member?.displayName || fallbackTitle}
    >
      {member && (
        <div className="profile-modal-content">
          <HostProfileHeader member={member} />
          <HostProfessionalSection member={member} />
          <HostContactSection member={member} />
          <section className="profile-section">
            <h3 className="profile-section-title">{t('profile.about')}</h3>
            <div className="profile-detail-item profile-detail-bio">
              <span className="detail-value">{member.bio || '—'}</span>
            </div>
          </section>
        </div>
      )}
    </Modal>
  )
}
