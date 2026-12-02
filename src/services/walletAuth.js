import { httpsCallable } from 'firebase/functions'
import { signInWithCustomToken } from 'firebase/auth'
import { auth, functions } from './firebase'

const generateWalletNonce = httpsCallable(functions, 'generateWalletNonce')
const verifyWalletSignature = httpsCallable(functions, 'verifyWalletSignature')

export function formatAddress(addr) {
  if (!addr) return ''
  return addr.slice(0, 6) + '...' + addr.slice(-4)
}

const buildSignInMessage = (nonce) =>
  `Sign in to Da Nang Blockchain Hub\nNonce: ${nonce}`

/**
 * Discovers all installed EVM wallets using EIP-6963.
 * Returns an array of { info: { name, icon, uuid, rdns }, provider } objects.
 */
export function discoverEIP6963Wallets() {
  return new Promise((resolve) => {
    const wallets = []
    const handler = (event) => wallets.push(event.detail)
    window.addEventListener('eip6963:announceProvider', handler)
    window.dispatchEvent(new Event('eip6963:requestProvider'))
    setTimeout(() => {
      window.removeEventListener('eip6963:announceProvider', handler)
      resolve(wallets)
    }, 100)
  })
}

/**
 * Signs in with an EVM wallet using the given EIP-6963 provider and address.
 */
export async function signInWithEVMWallet(provider, address) {
  const { data } = await generateWalletNonce({ address, chain: 'ethereum' })
  const message = buildSignInMessage(data.nonce)

  const signature = await provider.request({
    method: 'personal_sign',
    params: [message, address],
  })

  const { data: verifyData } = await verifyWalletSignature({ address, signature, chain: 'ethereum' })
  const credential = await signInWithCustomToken(auth, verifyData.token)
  return credential.user
}

let mwaRegistration = null

/**
 * Android only: registers the Solana Mobile Wallet Adapter as a Wallet Standard
 * wallet, so Seed Vault, Phantom and other installed mobile wallets join the
 * Solana picker (#324). registerMwa itself skips in-app WebViews; the Android
 * check just keeps desktop and iOS from downloading the chunk. Login calls it
 * on mount, so a tap on Solana is not left waiting on the download. If the
 * chunk fails to load, discovery goes on without MWA and the next call retries.
 */
export function registerMobileWalletAdapter() {
  if (!/android/i.test(navigator.userAgent)) return Promise.resolve()
  mwaRegistration ??= import('@solana-mobile/wallet-standard-mobile')
    .then(({ registerMwa }) => registerMwa({
      appIdentity: {
        name: 'Da Nang Blockchain Hub',
        uri: window.location.origin,
        icon: 'assets/favicon/android-chrome-192x192.png',
      },
      chains: ['solana:mainnet'],
    }))
    .catch((error) => {
      mwaRegistration = null
      console.warn('Mobile Wallet Adapter unavailable', error)
    })
  return mwaRegistration
}

/**
 * Discovers all installed Solana wallets using the Wallet Standard,
 * with a fallback to the legacy window.solana provider.
 * Returns an array of { name, icon, _wallet?, _legacy?, _provider? } objects.
 */
export async function discoverSolanaWallets() {
  await registerMobileWalletAdapter()
  return new Promise((resolve) => {
    const wallets = []

    const register = (wallet) => {
      if (
        wallet?.chains?.some((c) => c.startsWith('solana:')) &&
        wallet?.features?.['standard:connect'] &&
        wallet?.features?.['solana:signMessage']
      ) {
        wallets.push({ name: wallet.name, icon: wallet.icon, _wallet: wallet })
      }
    }

    const handleRegister = (event) => register(event.detail)
    window.addEventListener('wallet-standard:register-wallet', handleRegister)
    window.dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: { register } }))

    setTimeout(() => {
      window.removeEventListener('wallet-standard:register-wallet', handleRegister)

      // Fallback for legacy window.solana (older Phantom versions, etc.)
      if (wallets.length === 0 && window.solana) {
        wallets.push({
          name: window.solana.isPhantom ? 'Phantom' : 'Solana Wallet',
          icon: null,
          _legacy: true,
          _provider: window.solana,
        })
      }

      resolve(wallets)
    }, 100)
  })
}

/**
 * Signs in with a discovered Solana wallet entry.
 * Supports both Wallet Standard and legacy window.solana providers.
 * Returns { user, address }.
 */
export async function signInWithSolanaWallet(walletEntry) {
  let address, signatureHex

  if (walletEntry._legacy) {
    await walletEntry._provider.connect()
    address = walletEntry._provider.publicKey.toString()

    const { data } = await generateWalletNonce({ address, chain: 'solana' })
    const message = buildSignInMessage(data.nonce)
    const messageBytes = new TextEncoder().encode(message)
    const { signature } = await walletEntry._provider.signMessage(messageBytes, 'utf8')
    signatureHex = Array.from(signature).map((b) => b.toString(16).padStart(2, '0')).join('')
  } else {
    const wallet = walletEntry._wallet
    const { accounts } = await wallet.features['standard:connect'].connect()
    if (!accounts || accounts.length === 0) {
      throw new Error('No accounts returned from wallet connect')
    }
    const account = accounts[0]
    address = account.address

    const { data } = await generateWalletNonce({ address, chain: 'solana' })
    const message = buildSignInMessage(data.nonce)
    const messageBytes = new TextEncoder().encode(message)
    const [{ signature }] = await wallet.features['solana:signMessage'].signMessage({
      account,
      message: messageBytes,
    })
    signatureHex = Array.from(signature).map((b) => b.toString(16).padStart(2, '0')).join('')
  }

  const { data: verifyData } = await verifyWalletSignature({ address, signature: signatureHex, chain: 'solana' })
  const credential = await signInWithCustomToken(auth, verifyData.token)
  return { user: credential.user, address }
}
