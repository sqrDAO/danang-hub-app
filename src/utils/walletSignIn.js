import { hidePopover } from './popover.js'

// Login's wallet sign-in: close any open picker, then connect. The pickers
// close through the guarded hidePopover, so a browser without the Popover API
// still reaches connect() (#326).
export const signInWithWallet = async ({ pickers, connect, setSubmitting, setWalletError, errorMessage }) => {
  pickers.forEach(hidePopover)
  setSubmitting(true)
  setWalletError('')
  try {
    await connect()
  } catch (error) {
    setWalletError(errorMessage(error))
  } finally {
    setSubmitting(false)
  }
}
