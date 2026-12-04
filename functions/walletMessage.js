// Wallet sign-in message: the server builds it, the wallet signs exactly that
// text, and the server verifies the signature over the copy it stored. The
// text binds the app's domain and URI, the wallet address, the chain, a
// single-use nonce and a 5-minute window. EVM uses the EIP-4361 (Sign-In with
// Ethereum) layout so wallets recognise it and can warn about a foreign
// domain; Solana uses the same layout with its own account line.
// Pure: no Firestore, no request objects. ethers, tweetnacl and bs58 are
// required where they are used so other functions do not pay for them.

const NONCE_TTL_MS = 5 * 60 * 1000;
const STATEMENT = "Sign in to Da Nang Blockchain Hub";
const CANONICAL_ORIGIN = "https://app.danangblockchainhub.com";

// Exact hosts only. Hosting preview channels
// (danang-hub-app--<channel>.web.app) are left out on purpose: they serve
// unmerged code against the production functions.
const ALLOWED_DOMAINS = [
  "app.danangblockchainhub.com",
  "danang-hub-app.web.app",
  "danang-hub-app.firebaseapp.com",
];
const EMULATOR_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

const CHAINS = {
  ethereum: {account: "Ethereum", chainId: "1", prefix: "eth_"},
  solana: {account: "Solana", chainId: "mainnet", prefix: "sol_"},
};

const NONCE_ID_PATTERN = /^[0-9a-f]{32}$/;

const isNonceId = (value) =>
  typeof value === "string" && NONCE_ID_PATTERN.test(value);

const toOrigin = (value) => {
  try {
    const url = new URL(value);
    return {origin: url.origin, domain: url.host};
  } catch (error) {
    return null;
  }
};

const isAllowedOrigin = (value, emulator) => {
  const parsed = toOrigin(value);
  if (!parsed || parsed.origin !== value) return false;
  if (emulator && EMULATOR_ORIGIN.test(value)) return true;
  return value.startsWith("https://") &&
    ALLOWED_DOMAINS.includes(parsed.domain);
};

/**
 * Picks the domain and URI the message will name. The caller's Origin header
 * is only ever matched against the allowlist, never copied in unchecked.
 * @param {*} originHeader The request's Origin header, if any
 * @param {{emulator: (boolean|undefined), appUrl: (string|undefined)}} env
 *     emulator: running in the Functions emulator, which also allows
 *     localhost; appUrl: APP_URL, used when the request has no Origin
 * @return {?{domain: string, uri: string}} null when the origin is not allowed
 */
function resolveSignInOrigin(originHeader, {emulator = false, appUrl} = {}) {
  if (originHeader === undefined || originHeader === null ||
      originHeader === "") {
    // No Origin: not a browser page. Name the canonical app.
    const fallback = isAllowedOrigin(appUrl, false) ?
      appUrl : CANONICAL_ORIGIN;
    return {domain: toOrigin(fallback).domain, uri: fallback};
  }
  if (typeof originHeader !== "string" ||
      !isAllowedOrigin(originHeader, emulator)) {
    return null;
  }
  return {domain: toOrigin(originHeader).domain, uri: originHeader};
}

/**
 * The address as the message and the uid write it: EIP-55 checksum form in
 * the EVM message, as given for Solana (base58 is case-sensitive).
 * @param {string} address A validated wallet address
 * @param {string} chain ethereum or solana
 * @return {{display: string, uid: string}}
 */
function walletIdentity(address, chain) {
  if (chain === "ethereum") {
    const {ethers} = require("ethers");
    return {
      display: ethers.getAddress(address.toLowerCase()),
      uid: `${CHAINS.ethereum.prefix}${address.toLowerCase()}`,
    };
  }
  return {display: address, uid: `${CHAINS.solana.prefix}${address}`};
}

/**
 * Builds the text the wallet signs.
 * @param {{domain: string, uri: string, address: string, chain: string,
 *     nonce: string, issuedAt: string, expirationTime: string}} fields
 *     address as walletIdentity().display; times as ISO 8601 strings
 * @return {string}
 */
function buildWalletMessage(fields) {
  const {domain, uri, address, chain, nonce, issuedAt, expirationTime} = fields;
  const {account, chainId} = CHAINS[chain];
  return [
    `${domain} wants you to sign in with your ${account} account:`,
    address,
    "",
    STATEMENT,
    "",
    `URI: ${uri}`,
    "Version: 1",
    `Chain ID: ${chainId}`,
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt}`,
    `Expiration Time: ${expirationTime}`,
  ].join("\n");
}

const MESSAGE_PATTERN = new RegExp([
  "^(\\S+) wants you to sign in with your (Ethereum|Solana) account:",
  "(\\S+)",
  "",
  "([^\\n]+)",
  "",
  "URI: (\\S+)",
  "Version: 1",
  "Chain ID: (\\S+)",
  "Nonce: ([0-9a-zA-Z]{8,})",
  "Issued At: (\\S+)",
  "Expiration Time: (\\S+)$",
].join("\\n"));

/**
 * Reads a message back into its fields.
 * @param {*} message Text in the buildWalletMessage layout
 * @return {?Object} The fields, or null when the text has another shape
 */
function parseWalletMessage(message) {
  const match = typeof message === "string" && MESSAGE_PATTERN.exec(message);
  if (!match) return null;
  const [, domain, account, address, statement, uri, chainId, nonce,
    issuedAt, expirationTime] = match;
  const chain = Object.keys(CHAINS)
      .find((key) => CHAINS[key].account === account);
  if (CHAINS[chain].chainId !== chainId || statement !== STATEMENT) {
    return null;
  }
  return {domain, uri, address, chain, nonce, issuedAt, expirationTime};
}

/**
 * Everything generateWalletNonce stores for one sign-in attempt.
 * @param {{address: string, chain: string, origin: {domain: string,
 *     uri: string}, nonce: string, now: number}} input
 * @return {{address: string, chain: string, uid: string, nonce: string,
 *     domain: string, message: string, createdAt: number, expiresAtMs: number}}
 */
function createSignInRecord({address, chain, origin, nonce, now}) {
  const {display, uid} = walletIdentity(address, chain);
  const expiresAtMs = now + NONCE_TTL_MS;
  const message = buildWalletMessage({
    domain: origin.domain,
    uri: origin.uri,
    address: display,
    chain,
    nonce,
    issuedAt: new Date(now).toISOString(),
    expirationTime: new Date(expiresAtMs).toISOString(),
  });
  return {
    address: display, chain, uid, nonce, domain: origin.domain, message,
    createdAt: now, expiresAtMs,
  };
}

const failure = (code, message) => ({code, message});

const messageMatchesRecord = (record, emulator) => {
  const parsed = parseWalletMessage(record.message);
  return Boolean(parsed) &&
    buildWalletMessage(parsed) === record.message &&
    parsed.address === record.address &&
    parsed.chain === record.chain &&
    parsed.nonce === record.nonce &&
    Date.parse(parsed.expirationTime) === record.expiresAtMs &&
    isAllowedOrigin(parsed.uri, emulator) &&
    toOrigin(parsed.uri).domain === parsed.domain;
};

/**
 * Decides whether a stored nonce may be redeemed by this request, before any
 * signature work.
 * @param {?Object} record The stored record (expiresAtMs as epoch ms), or
 *     null when the nonce id is unknown or already used
 * @param {{address: string, chain: string, now: number,
 *     emulator: (boolean|undefined)}} claim The verify request
 * @return {?{code: string, message: string}} null when it may go on
 */
function checkSignInRecord(record, {address, chain, now, emulator = false}) {
  if (!record) {
    return failure("not-found", "Nonce not found. Please try again.");
  }
  if (!(now < record.expiresAtMs)) {
    return failure("deadline-exceeded", "Nonce expired. Please try again.");
  }
  if (record.chain !== chain ||
      record.uid !== walletIdentity(address, chain).uid) {
    return failure("permission-denied", "Signature verification failed");
  }
  if (!messageMatchesRecord(record, emulator)) {
    return failure("failed-precondition",
        "Sign-in request is not valid. Please try again.");
  }
  return null;
}

const verifyEthereum = (message, signature, address) => {
  const {ethers} = require("ethers");
  const recovered = ethers.verifyMessage(message, signature);
  return recovered.toLowerCase() === address.toLowerCase();
};

const verifySolana = (message, signature, address) => {
  if (!/^[0-9a-fA-F]{128}$/.test(signature)) return false;
  const nacl = require("tweetnacl");
  const bs58 = require("bs58");
  return nacl.sign.detached.verify(
      Buffer.from(message, "utf8"),
      Buffer.from(signature, "hex"),
      bs58.decode(address),
  );
};

/**
 * Checks a signature over the stored message.
 * @param {{chain: string, message: string, address: string}} record
 * @param {*} signature 0x-hex (EVM personal_sign) or hex (Solana ed25519)
 * @return {boolean} false for a wrong signer and for unreadable input
 */
function isValidWalletSignature({chain, message, address}, signature) {
  if (typeof signature !== "string") return false;
  try {
    return chain === "ethereum" ?
      verifyEthereum(message, signature, address) :
      verifySolana(message, signature, address);
  } catch (error) {
    return false;
  }
}

module.exports = {
  NONCE_TTL_MS, ALLOWED_DOMAINS, CANONICAL_ORIGIN,
  isNonceId, resolveSignInOrigin, walletIdentity, buildWalletMessage,
  parseWalletMessage, createSignInRecord, checkSignInRecord,
  isValidWalletSignature,
};
