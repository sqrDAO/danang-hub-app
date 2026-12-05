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

  const register = (wallet) => {
    if (isSolanaSigner(wallet)) {
      wallets.push({ name: wallet.name, icon: wallet.icon, _wallet: wallet })
    }
  }

  const handleRegister = (event) => event.detail?.({ register })
  target.addEventListener('wallet-standard:register-wallet', handleRegister)
  target.dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: { register } }))

  setTimeout(() => {
    target.removeEventListener('wallet-standard:register-wallet', handleRegister)
    resolve(wallets)
  }, 100)
})
