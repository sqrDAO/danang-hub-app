import test from 'node:test'
import assert from 'node:assert/strict'
import { collectSolanaWallets } from '../src/utils/walletStandard.js'

const solanaWallet = (name) => ({
  name,
  icon: `${name}.svg`,
  chains: ['solana:mainnet'],
  features: { 'standard:connect': {}, 'solana:signMessage': {} },
})

// What @wallet-standard/wallet's registerWallet does for a wallet that loads
// after the app has already asked: dispatch register-wallet with a callback.
const registerLate = (target, wallet) =>
  target.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', {
    detail: ({ register }) => register(wallet),
  }))

test('a wallet that registers after app-ready appears in the list', async () => {
  const target = new EventTarget()
  const pending = collectSolanaWallets(target)
  registerLate(target, solanaWallet('Late'))
  const wallets = await pending
  assert.deepEqual(wallets.map((w) => w.name), ['Late'])
  assert.equal(wallets[0]._wallet.name, 'Late')
})

test('a wallet that answers app-ready appears in the list', async () => {
  const target = new EventTarget()
  const early = solanaWallet('Early')
  target.addEventListener('wallet-standard:app-ready', ({ detail }) => detail.register(early))
  const wallets = await collectSolanaWallets(target)
  assert.deepEqual(wallets.map((w) => w.name), ['Early'])
})

test('wallets without Solana chains or signMessage are left out', async () => {
  const target = new EventTarget()
  const pending = collectSolanaWallets(target)
  registerLate(target, { ...solanaWallet('EvmOnly'), chains: ['eip155:1'] })
  registerLate(target, { ...solanaWallet('NoSign'), features: { 'standard:connect': {} } })
  assert.deepEqual(await pending, [])
})
