import { httpsCallable } from 'firebase/functions'
import { signInWithCustomToken } from 'firebase/auth'
import { auth, functions } from './firebase'

const generateWalletNonce = httpsCallable(functions, 'generateWalletNonce')
const verifyWalletSignature = httpsCallable(functions, 'verifyWalletSignature')

export function formatAddress(addr) {
  if (!addr) return ''
  return addr.slice(0, 6) + '...' + addr.slice(-4)
}

// The server writes the sign-in message (domain, address, chain, nonce,
// expiry) and verifies the signature over its own copy: sign data.message
// exactly as returned and never build or edit the text here.
const requestSignIn = async (address, chain) => {
  const { data } = await generateWalletNonce({ address, chain })
  return data
}

const redeemSignIn = async ({ nonceId, address, signature, chain }) => {
  const { data } = await verifyWalletSignature({ nonceId, address, signature, chain })
  return signInWithCustomToken(auth, data.token)
}

const toHex = (bytes) =>
  Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('')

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
  const { nonceId, message } = await requestSignIn(address, 'ethereum')

  const signature = await provider.request({
    method: 'personal_sign',
    params: [message, address],
  })

  const credential = await redeemSignIn({ nonceId, address, signature, chain: 'ethereum' })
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

// The Solana wallet last used to connect, so sign-out can reach its state.
let solanaWalletInUse = null

/**
 * Android only: forgets the Mobile Wallet Adapter's cached wallet account
 * (#352). The library keeps it in localStorage and inside its wallet object and
 * reuses it on the next connect() without asking the wallet, so after a
 * sign-out the next person would start from the previous person's account.
 * Disconnecting the wallet used in this page load resets both; clearing the
 * cache covers a reload between sign-in and sign-out. Other Solana wallets
 * are left connected.
 */
// The library's localStorage key (createDefaultAuthorizationCache), checked
// here so sign-out loads the solana-mwa chunk only when there is state to clear.
const MWA_AUTHORIZATION_CACHE_KEY = 'SolanaMobileWalletAdapterDefaultAuthorizationCache'

const hasCachedMobileWalletAuthorization = () => {
  try {
    return window.localStorage.getItem(MWA_AUTHORIZATION_CACHE_KEY) !== null
  } catch {
    return false
  }
}

export async function clearMobileWalletAuthorization() {
  if (!/android/i.test(navigator.userAgent)) return
  if (!solanaWalletInUse && !hasCachedMobileWalletAuthorization()) return
  const { SolanaMobileWalletAdapterWalletName, createDefaultAuthorizationCache } =
    await import('@solana-mobile/wallet-standard-mobile')
  if (solanaWalletInUse?.name === SolanaMobileWalletAdapterWalletName) {
    await solanaWalletInUse.features['standard:disconnect'].disconnect()
  }
  await createDefaultAuthorizationCache().clear()
  solanaWalletInUse = null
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

// Connects and returns the address plus a signMessage bound to that account.
const connectSolanaWallet = async (walletEntry) => {
  if (walletEntry._legacy) {
    const provider = walletEntry._provider
    await provider.connect()
    return {
      address: provider.publicKey.toString(),
      sign: async (bytes) => (await provider.signMessage(bytes, 'utf8')).signature,
    }
  }
  const wallet = walletEntry._wallet
  solanaWalletInUse = wallet
  const { accounts } = await wallet.features['standard:connect'].connect()
  if (!accounts || accounts.length === 0) {
    throw new Error('No accounts returned from wallet connect')
  }
  const account = accounts[0]
  return {
    address: account.address,
    sign: async (bytes) => {
      const [{ signature }] = await wallet.features['solana:signMessage'].signMessage({ account, message: bytes })
      return signature
    },
  }
}

/**
 * Signs in with a discovered Solana wallet entry.
 * Supports both Wallet Standard and legacy window.solana providers.
 * Returns { user, address }.
 */
export async function signInWithSolanaWallet(walletEntry) {
  try {
    const { address, sign } = await connectSolanaWallet(walletEntry)
    const { nonceId, message } = await requestSignIn(address, 'solana')
    const signature = toHex(await sign(new TextEncoder().encode(message)))
    const credential = await redeemSignIn({ nonceId, address, signature, chain: 'solana' })
    return { user: credential.user, address }
  } catch (error) {
    // Nobody signed in, so no sign-out will clear what connect() cached (#352).
    clearMobileWalletAuthorization().catch((clearError) =>
      console.warn('Unable to clear the mobile wallet authorization after a failed sign-in:', clearError))
    throw error
  }
}
