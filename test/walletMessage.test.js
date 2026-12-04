import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  NONCE_TTL_MS, isNonceId, resolveSignInOrigin, walletIdentity, buildWalletMessage,
  parseWalletMessage, createSignInRecord, checkSignInRecord, isValidWalletSignature,
} = require('../functions/walletMessage.js')
const functionsRequire = createRequire(new URL('../functions/index.js', import.meta.url))
const { ethers } = functionsRequire('ethers')
const nacl = functionsRequire('tweetnacl')
const bs58 = functionsRequire('bs58')

const NOW = Date.parse('2030-01-01T00:00:00.000Z')
const APP = { domain: 'app.danangblockchainhub.com', uri: 'https://app.danangblockchainhub.com' }
const NONCE = '0123456789abcdef0123456789abcdef'
const evmWallet = new ethers.Wallet(`0x${'11'.repeat(32)}`)
const otherEvmWallet = new ethers.Wallet(`0x${'22'.repeat(32)}`)
const solKeys = nacl.sign.keyPair.fromSeed(new Uint8Array(32).fill(7))
const solAddress = bs58.encode(solKeys.publicKey)
const solSign = (message, keys = solKeys) =>
  Buffer.from(nacl.sign.detached(Buffer.from(message, 'utf8'), keys.secretKey)).toString('hex')

const evmRecord = (overrides = {}) => createSignInRecord({
  address: evmWallet.address.toLowerCase(), chain: 'ethereum', origin: APP, nonce: NONCE, now: NOW, ...overrides,
})
const solRecord = () => createSignInRecord({
  address: solAddress, chain: 'solana', origin: APP, nonce: NONCE, now: NOW,
})
const evmClaim = (overrides = {}) => ({
  address: evmWallet.address, chain: 'ethereum', now: NOW + 1000, ...overrides,
})

test('the EVM message is EIP-4361 text binding domain, URI, address, chain, nonce and expiry', () => {
  assert.equal(evmRecord().message, [
    'app.danangblockchainhub.com wants you to sign in with your Ethereum account:',
    evmWallet.address,
    '',
    'Sign in to Da Nang Blockchain Hub',
    '',
    'URI: https://app.danangblockchainhub.com',
    'Version: 1',
    'Chain ID: 1',
    `Nonce: ${NONCE}`,
    'Issued At: 2030-01-01T00:00:00.000Z',
    'Expiration Time: 2030-01-01T00:05:00.000Z',
  ].join('\n'))
})

test('the Solana message uses the same layout with its own account line and chain', () => {
  const lines = solRecord().message.split('\n')
  assert.equal(lines[0], 'app.danangblockchainhub.com wants you to sign in with your Solana account:')
  assert.equal(lines[1], solAddress)
  assert.equal(lines[7], 'Chain ID: mainnet')
  assert.equal(lines.length, 11)
})

test('the record keeps the uid derivation and a 5-minute lifetime', () => {
  const record = evmRecord()
  assert.equal(record.uid, `eth_${evmWallet.address.toLowerCase()}`)
  assert.equal(record.address, evmWallet.address)
  assert.equal(record.expiresAtMs - record.createdAt, NONCE_TTL_MS)
  assert.equal(NONCE_TTL_MS, 5 * 60 * 1000)
  assert.equal(solRecord().uid, `sol_${solAddress}`)
  assert.deepEqual(walletIdentity(solAddress, 'solana'), { display: solAddress, uid: `sol_${solAddress}` })
})

test('a message parses back into the fields it was built from', () => {
  const fields = {
    domain: APP.domain, uri: APP.uri, address: solAddress, chain: 'solana', nonce: NONCE,
    issuedAt: '2030-01-01T00:00:00.000Z', expirationTime: '2030-01-01T00:05:00.000Z',
  }
  assert.deepEqual(parseWalletMessage(buildWalletMessage(fields)), fields)
  assert.equal(parseWalletMessage(`Sign in to Da Nang Blockchain Hub\nNonce: ${NONCE}`), null)
  assert.equal(parseWalletMessage(undefined), null)
})

test('only allowlisted origins name the domain', () => {
  for (const domain of ['app.danangblockchainhub.com', 'danang-hub-app.web.app', 'danang-hub-app.firebaseapp.com']) {
    assert.deepEqual(resolveSignInOrigin(`https://${domain}`), { domain, uri: `https://${domain}` })
  }
  for (const origin of [
    'https://evil.example',
    'https://app.danangblockchainhub.com.evil.example',
    'https://evil.example/app.danangblockchainhub.com',
    'https://app.danangblockchainhub.com@evil.example',
    'http://app.danangblockchainhub.com',
    'https://app.danangblockchainhub.com:8443',
    'https://APP.danangblockchainhub.com',
    'https://danang-hub-app--pr-12-abc123.web.app',
    'http://localhost:3000',
    'null',
    ['https://app.danangblockchainhub.com'],
  ]) {
    assert.equal(resolveSignInOrigin(origin), null, String(origin))
  }
})

test('localhost is allowed only in the emulator', () => {
  assert.deepEqual(resolveSignInOrigin('http://localhost:3000', { emulator: true }),
    { domain: 'localhost:3000', uri: 'http://localhost:3000' })
  assert.deepEqual(resolveSignInOrigin('http://127.0.0.1:5000', { emulator: true }),
    { domain: '127.0.0.1:5000', uri: 'http://127.0.0.1:5000' })
  assert.equal(resolveSignInOrigin('http://localhost.evil.example', { emulator: true }), null)
  assert.equal(resolveSignInOrigin('https://evil.example', { emulator: true }), null)
})

test('a request without an Origin names the canonical app, never a foreign APP_URL', () => {
  assert.deepEqual(resolveSignInOrigin(undefined), APP)
  assert.deepEqual(resolveSignInOrigin('', { appUrl: 'https://danang-hub-app.web.app' }),
    { domain: 'danang-hub-app.web.app', uri: 'https://danang-hub-app.web.app' })
  assert.deepEqual(resolveSignInOrigin(undefined, { appUrl: 'https://evil.example' }), APP)
})

test('a live record is redeemable by its own wallet, in any address case', () => {
  assert.equal(checkSignInRecord(evmRecord(), evmClaim()), null)
  assert.equal(checkSignInRecord(evmRecord(), evmClaim({ address: evmWallet.address.toLowerCase() })), null)
  assert.equal(checkSignInRecord(solRecord(), { address: solAddress, chain: 'solana', now: NOW }), null)
})

test('an unknown or already used nonce is refused', () => {
  assert.equal(checkSignInRecord(null, evmClaim()).code, 'not-found')
})

test('an expired nonce is refused', () => {
  const record = evmRecord()
  assert.equal(checkSignInRecord(record, evmClaim({ now: record.expiresAtMs - 1 })), null)
  assert.equal(checkSignInRecord(record, evmClaim({ now: record.expiresAtMs })).code, 'deadline-exceeded')
  assert.equal(checkSignInRecord({ ...record, expiresAtMs: undefined }, evmClaim()).code, 'deadline-exceeded')
})

test('a nonce issued for another address or chain is refused', () => {
  assert.equal(checkSignInRecord(evmRecord(), evmClaim({ address: otherEvmWallet.address })).code, 'permission-denied')
  assert.equal(checkSignInRecord(solRecord(), evmClaim()).code, 'permission-denied')
})

test('a stored message that no longer matches its record is refused', () => {
  const record = evmRecord()
  const tampered = [
    { message: record.message.replace(APP.domain, 'evil.example') },
    { message: record.message.replaceAll(APP.domain, 'evil.example') },
    { message: record.message.replace(evmWallet.address, otherEvmWallet.address) },
    { message: record.message.replace('00:05:00', '09:05:00') },
    { message: `${record.message}\nResources:\n- https://evil.example` },
    { message: `Sign in to Da Nang Blockchain Hub\nNonce: ${NONCE}` },
    { nonce: 'ffffffffffffffffffffffffffffffff' },
  ]
  for (const change of tampered) {
    assert.equal(checkSignInRecord({ ...record, ...change }, evmClaim()).code, 'failed-precondition')
  }
  const local = evmRecord({ origin: { domain: 'localhost:3000', uri: 'http://localhost:3000' } })
  assert.equal(checkSignInRecord(local, evmClaim()).code, 'failed-precondition')
  assert.equal(checkSignInRecord(local, evmClaim({ emulator: true })), null)
})

test('a real EVM signature over the stored message verifies', async () => {
  const record = evmRecord()
  const signature = await evmWallet.signMessage(record.message)
  assert.equal(isValidWalletSignature(record, signature), true)
})

test('an EVM signature by another key, or over other text, does not verify', async () => {
  const record = evmRecord()
  assert.equal(isValidWalletSignature(record, await otherEvmWallet.signMessage(record.message)), false)
  const oldText = await evmWallet.signMessage(`Sign in to Da Nang Blockchain Hub\nNonce: ${NONCE}`)
  assert.equal(isValidWalletSignature(record, oldText), false)
  const otherDomain = await evmWallet.signMessage(record.message.replace(APP.domain, 'evil.example'))
  assert.equal(isValidWalletSignature(record, otherDomain), false)
  const otherNonce = evmRecord({ nonce: 'ffffffffffffffffffffffffffffffff' })
  assert.equal(isValidWalletSignature(otherNonce, await evmWallet.signMessage(record.message)), false)
})

test('a real Solana signature over the stored message verifies', () => {
  const record = solRecord()
  assert.equal(isValidWalletSignature(record, solSign(record.message)), true)
})

test('a Solana signature by another key, or over other text, does not verify', () => {
  const record = solRecord()
  const otherKeys = nacl.sign.keyPair.fromSeed(new Uint8Array(32).fill(9))
  assert.equal(isValidWalletSignature(record, solSign(record.message, otherKeys)), false)
  assert.equal(isValidWalletSignature(record, solSign(record.message.replace(APP.domain, 'evil.example'))), false)
})

test('unreadable signatures are refused, not thrown', () => {
  for (const signature of ['', 'zz', '0x1234', `0x${'11'.repeat(65)}`, 'ab'.repeat(63), undefined, 42, {}]) {
    assert.equal(isValidWalletSignature(evmRecord(), signature), false)
    assert.equal(isValidWalletSignature(solRecord(), signature), false)
  }
})

test('nonce ids are 32 hex characters, safe as a document id', () => {
  assert.equal(isNonceId(NONCE), true)
  for (const value of ['', 'a/b', '../members/x', NONCE.toUpperCase(), `${NONCE}0`, undefined, 7]) {
    assert.equal(isNonceId(value), false)
  }
})
