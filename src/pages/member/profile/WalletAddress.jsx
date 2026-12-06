import { useTranslation } from 'react-i18next'

const walletChainLabel = (address) =>
  address?.startsWith('0x') ? 'auth.ethereumWallet' : 'auth.solanaWallet'

const CopyIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
)

export const WalletAddressEditField = ({ address, copiedAddress, onCopy }) => {
  const { t } = useTranslation()
  return (
    <div className="form-group">
      <label className="form-label">{t(walletChainLabel(address))}</label>
      <div className="wallet-address-field">
        <input
          type="text"
          className="form-field wallet-address-input"
          value={address}
          readOnly
        />
        <button
          type="button"
          className="wallet-copy-btn"
          onClick={() => onCopy(address)}
          title={t('profile.copyAddress')}
        >
          {copiedAddress ? t('profile.copied') : <CopyIcon />}
        </button>
      </div>
    </div>
  )
}

export const ProfileWalletDetail = ({ address, copiedAddress, onCopy }) => {
  const { t } = useTranslation()
  return (
    <div className="profile-detail-item profile-detail-wallet">
      <span className="detail-label">{t(walletChainLabel(address))}</span>
      <span className="detail-value wallet-address-display">
        <span className="wallet-address-text">{address}</span>
        <button
          className="wallet-copy-btn"
          onClick={() => onCopy(address)}
          title={t('profile.copyAddress')}
        >
          {copiedAddress ? t('profile.copied') : <CopyIcon />}
        </button>
      </span>
    </div>
  )
}
