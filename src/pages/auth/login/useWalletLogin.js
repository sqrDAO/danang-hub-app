import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { discoverEIP6963Wallets, discoverSolanaWallets, registerMobileWalletAdapter, warmWalletSignIn } from '../../../services/walletAuth'
import useAnchoredPopover from '../../../hooks/useAnchoredPopover'
import { hidePopover, showPopover } from '../../../utils/popover'
import { signInWithWallet } from '../../../utils/walletSignIn'

const walletErrorMessage = (error, t) => (
  error.code === 4001 ? t('auth.errors.walletRejected') : t('auth.errors.walletConnectFailed')
)

// Discovery result -> error, direct sign-in, or a picker to choose from.
const openWalletChoice = async ({ discover, errors, pick, picker, source, setWalletError }) => {
  let wallets
  try {
    wallets = await discover()
  } catch {
    setWalletError(errors.detect)
    return
  }
  if (wallets.length === 0) {
    setWalletError(errors.none)
    return
  }
  if (wallets.length === 1) {
    await pick(wallets[0])
    return
  }
  // render the options before the popover's first frame
  flushSync(() => picker.setWallets(wallets))
  // opens after async discovery, so the handler shows it, not popovertarget
  showPopover(picker.pickerRef.current, source)
}

const useWalletPicker = (anchorRef) => {
  const pickerRef = useRef(null)
  const isOpen = useAnchoredPopover(anchorRef, pickerRef)
  const [wallets, setWallets] = useState([])
  return { pickerRef, isOpen, wallets, setWallets }
}

export const useWalletLogin = ({ loading, submitting, setSubmitting, signInWithEVMWallet, signInWithSolana, t }) => {
  // The wallet row anchors both pickers. popover="auto" gives light dismiss,
  // Esc, and opening one picker closes the other.
  const walletButtonsRef = useRef(null)
  const evm = useWalletPicker(walletButtonsRef)
  const solana = useWalletPicker(walletButtonsRef)
  // shown in place of the wallet buttons, so it sits where the user clicked
  const [walletError, setWalletError] = useState('')
  // a wallet sign-in is running: the buttons give way to a status row
  const [walletSigningIn, setWalletSigningIn] = useState(false)
  useEscapeClearsWalletError(walletError, setWalletError)
  // Android: load the Mobile Wallet Adapter now, not on the Solana tap (#324)
  useEffect(() => { registerMobileWalletAdapter() }, [])

  const closeWalletPickers = () => {
    hidePopover(evm.pickerRef.current)
    hidePopover(solana.pickerRef.current)
  }

  const signIn = async (connect) => {
    if (submitting || loading) return
    await signInWithWallet({
      closePickers: closeWalletPickers,
      connect,
      setSubmitting: (busy) => {
        setSubmitting(busy)
        setWalletSigningIn(busy)
      },
      setWalletError,
      errorMessage: (error) => walletErrorMessage(error, t)
    })
  }

  const handleSelectWallet = (wallet) => signIn(async () => {
    const accounts = await wallet.provider.request({ method: 'eth_requestAccounts' })
    await signInWithEVMWallet(wallet.provider, accounts[0])
  })

  const handleSelectSolanaWallet = (wallet) => signIn(() => signInWithSolana(wallet))

  const handleWalletClick = async (event, picker, choice) => {
    // popovertarget only exempts the button from light dismiss; opening waits
    // for discovery, so the native toggle is cancelled
    event.preventDefault()
    if (submitting || loading) return
    setWalletError('')
    // second click on the same button closes the picker
    if (picker.isOpen) {
      hidePopover(picker.pickerRef.current)
      return
    }
    warmWalletSignIn()
    await openWalletChoice({ ...choice, picker, source: event.currentTarget, setWalletError })
  }

  const handleEVMWalletClick = (event) => handleWalletClick(event, evm, {
    discover: discoverEIP6963Wallets,
    errors: { detect: t('auth.errors.evmDetectFailed'), none: t('auth.errors.noEvmWallet') },
    pick: handleSelectWallet
  })

  const handleSolanaWalletClick = (event) => handleWalletClick(event, solana, {
    discover: discoverSolanaWallets,
    errors: { detect: t('auth.errors.solanaDetectFailed'), none: t('auth.errors.noSolanaWallet') },
    pick: handleSelectSolanaWallet
  })

  return {
    evm,
    solana,
    walletButtonsRef,
    handleEVMWalletClick,
    handleSelectWallet,
    handleSolanaWalletClick,
    handleSelectSolanaWallet,
    closeWalletPickers,
    walletError,
    setWalletError,
    walletSigningIn
  }
}

// The error is not a popover, so Esc anywhere on the page still dismisses it.
const useEscapeClearsWalletError = (walletError, setWalletError) => {
  useEffect(() => {
    if (!walletError) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setWalletError('')
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [walletError, setWalletError])
}

// The error replaces the wallet buttons, so a focused button disappears with
// it. Move lost focus to the error and back to the wallet row when it clears.
export const useWalletErrorFocus = (walletError, sectionRef) => {
  const errorShown = useRef(false)
  useEffect(() => {
    if (!walletError && !errorShown.current) return
    errorShown.current = Boolean(walletError)
    const focused = document.activeElement
    if (focused && focused !== document.body) return
    sectionRef.current?.querySelector(walletError ? '.wallet-error' : '.wallet-buttons button')?.focus()
  }, [walletError, sectionRef])
}
