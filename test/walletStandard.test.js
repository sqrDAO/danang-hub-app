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

test('wallets without Solana chains, connect or signMessage are left out', async () => {
  const target = new EventTarget()
  const pending = collectSolanaWallets(target)
  registerLate(target, { ...solanaWallet('EvmOnly'), chains: ['eip155:1'] })
  registerLate(target, { ...solanaWallet('NoSign'), features: { 'standard:connect': {} } })
  registerLate(target, { ...solanaWallet('NoConnect'), features: { 'solana:signMessage': {} } })
  assert.deepEqual(await pending, [])
})

test('a register-wallet event whose detail is not a function is ignored', async () => {
  const target = new EventTarget()
  const pending = collectSolanaWallets(target)
  target.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', { detail: solanaWallet('Bad') }))
  registerLate(target, solanaWallet('Good'))
  assert.deepEqual((await pending).map((w) => w.name), ['Good'])
})

test('a wallet callback that throws does not stop other wallets', async () => {
  const target = new EventTarget()
  const pending = collectSolanaWallets(target)
  target.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', {
    detail: () => { throw new Error('boom') },
  }))
  registerLate(target, solanaWallet('Good'))
  assert.deepEqual((await pending).map((w) => w.name), ['Good'])
})

test('register takes several wallets and returns an unregister function', async () => {
  const target = new EventTarget()
  const pending = collectSolanaWallets(target)
  let unregister
  target.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', {
    detail: ({ register }) => { unregister = register(solanaWallet('A'), solanaWallet('B')) },
  }))
  assert.equal(typeof unregister, 'function')
  assert.deepEqual((await pending).map((w) => w.name), ['A', 'B'])
})

test('a wallet registered twice is listed once', async () => {
  const target = new EventTarget()
  const wallet = solanaWallet('Twice')
  target.addEventListener('wallet-standard:app-ready', ({ detail }) => detail.register(wallet))
  const pending = collectSolanaWallets(target)
  registerLate(target, wallet)
  assert.deepEqual((await pending).map((w) => w.name), ['Twice'])
})
