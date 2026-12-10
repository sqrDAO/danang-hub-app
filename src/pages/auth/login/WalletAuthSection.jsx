import { useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { EthereumIcon, SolanaIcon } from './LoginIcons'
import { useWalletErrorFocus } from './useWalletLogin'

// Always rendered: popover="auto" keeps it hidden until the wallet button
// shows it, and its toggle listeners must exist before the first open.
const EvmWalletPicker = ({ id, picker, onSelect }) => (
  <div id={id} ref={picker.pickerRef} popover="auto" className="wallet-picker">
    {picker.wallets.map((wallet) => (
      <button
        key={wallet.info.uuid}
        className="wallet-option"
        onClick={() => onSelect(wallet)}
      >
        <img src={wallet.info.icon} alt={wallet.info.name} width={24} height={24} />
        {wallet.info.name}
      </button>
    ))}
  </div>
)

const SolanaWalletPicker = ({ id, picker, onSelect }) => (
  <div id={id} ref={picker.pickerRef} popover="auto" className="wallet-picker">
    {picker.wallets.map((wallet) => (
      <button
        key={wallet.name}
        className="wallet-option"
        onClick={() => onSelect(wallet)}
      >
        {wallet.icon
          ? <img src={wallet.icon} alt={wallet.name} width={24} height={24} />
          : <SolanaIcon />
        }
        {wallet.name}
      </button>
    ))}
  </div>
)

const WalletError = ({ walletError, onDismissError }) => {
  const { t } = useTranslation()
  return (
    <div role="alert">
      <button
        type="button"
        className="wallet-error"
        onClick={onDismissError}
        title={t('auth.dismissWalletError')}
      >
        <span>{walletError}</span>
        <span className="wallet-error-close" aria-hidden="true">✕</span>
      </button>
    </div>
  )
}

// Stands in for the wallet buttons from wallet pick to sign-in, so the page
// does not look idle while the wallet and the server work (#418).
const WalletSigningIn = () => {
  const { t } = useTranslation()
  return (
    <div className="wallet-signing-in" role="status">
      <span className="spinner" aria-hidden="true" />
      {t('auth.walletSigningIn')}
    </div>
  )
}

// Wallet sign-in. Shown in both modes: a wallet auto-creates its profile on
// first use, so the same buttons sign in and sign up.
export const WalletAuthSection = ({
  disabled,
  evm,
  solana,
  walletButtonsRef,
  onEvmClick,
  onSolanaClick,
  onSelectEvm,
  onSelectSolana,
  walletError,
  walletSigningIn,
  onDismissError
}) => {
  const { t } = useTranslation()
  const pickerId = useId()
  const sectionRef = useRef(null)
  useWalletErrorFocus(walletError, sectionRef)

  return (
    <div ref={sectionRef}>
      <div className="auth-divider">
        <span>{t('auth.orContinueWithWallet')}</span>
      </div>

      {walletError && <WalletError walletError={walletError} onDismissError={onDismissError} />}
      {!walletError && walletSigningIn && <WalletSigningIn />}
      {!walletError && !walletSigningIn && (
        <div className="wallet-buttons" ref={walletButtonsRef}>
          <button
            className="btn login-button evm-wallet-button"
            onClick={onEvmClick}
            disabled={disabled}
            popovertarget={`${pickerId}-evm`}
            aria-expanded={evm.isOpen}
          >
            <EthereumIcon />
            {t('auth.ethereum')}
          </button>

          <button
            className="btn login-button solana-button"
            onClick={onSolanaClick}
            disabled={disabled}
            popovertarget={`${pickerId}-solana`}
            aria-expanded={solana.isOpen}
          >
            <SolanaIcon />
            {t('auth.solana')}
          </button>
        </div>
      )}

      <EvmWalletPicker id={`${pickerId}-evm`} picker={evm} onSelect={onSelectEvm} />
      <SolanaWalletPicker id={`${pickerId}-solana`} picker={solana} onSelect={onSelectSolana} />
    </div>
  )
}
