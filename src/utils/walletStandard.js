// Wallet Standard discovery. A wallet that is already loaded answers the
// app-ready event with { register }; one that loads later dispatches
// register-wallet whose detail is a callback taking { register }, not the
// wallet itself (#351).
const isSolanaSigner = (wallet) =>
  wallet?.chains?.some((c) => c.startsWith('solana:')) &&
  wallet?.features?.['standard:connect'] &&
  wallet?.features?.['solana:signMessage']

export const collectSolanaWallets = (target) => new Promise((resolve) => {
  const wallets = []
  const seen = new Set()

  // Wallet Standard signature: register(...wallets) returns an unregister
  // function. Nothing is listed after discovery, so unregister has no work.
  const register = (...candidates) => {
    for (const wallet of candidates) {
      if (seen.has(wallet) || !isSolanaSigner(wallet)) continue
      seen.add(wallet)
      wallets.push({ name: wallet.name, icon: wallet.icon, _wallet: wallet })
    }
    return () => {}
  }

  // A non-spec detail, or a wallet callback that throws, must not throw out of
  // the listener or stop other wallets from registering.
  const handleRegister = (event) => {
    if (typeof event.detail !== 'function') return
    try {
      event.detail({ register })
    } catch (error) {
      console.warn('A wallet failed to register:', error)
    }
  }
  target.addEventListener('wallet-standard:register-wallet', handleRegister)
  target.dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: { register } }))

  setTimeout(() => {
    target.removeEventListener('wallet-standard:register-wallet', handleRegister)
    resolve(wallets)
  }, 100)
})
