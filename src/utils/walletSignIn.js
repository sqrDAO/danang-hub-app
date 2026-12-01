// Login's wallet sign-in: close any open picker, then connect. Login passes
// the same closePickers it uses elsewhere, and it closes them through the
// guarded hidePopover, so a browser without the Popover API still reaches
// connect() (#326).
export const signInWithWallet = async ({ closePickers, connect, setSubmitting, setWalletError, errorMessage }) => {
  closePickers()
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
