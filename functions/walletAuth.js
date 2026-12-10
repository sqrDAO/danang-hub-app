const crypto = require("crypto");
const {getAuth} = require("firebase-admin/auth");
const {Timestamp} = require("firebase-admin/firestore");
const {HttpsError, onCall} = require("firebase-functions/v2/https");
const {db} = require("./firebaseAdmin");

// Wallet sign-in. walletMessage.js holds the pure half: message text, domain
// allowlist, record checks and signature verification.
const {
  isNonceId, resolveSignInOrigin, walletIdentity, createSignInRecord,
  checkSignInRecord, isValidWalletSignature,
} = require("./walletMessage");

// Wallet address shapes, by chain — validate before any read or write.
const WALLET_ADDRESS_RULES = {
  ethereum: {
    pattern: /^0x[0-9a-fA-F]{40}$/,
    message: "Invalid Ethereum address format",
  },
  solana: {
    pattern: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/,
    message: "Invalid Solana address format",
  },
};

const WALLET_CHAINS = Object.keys(WALLET_ADDRESS_RULES);

/**
 * Rejects unknown chains and malformed addresses before the caller touches
 * Firestore or builds a sign-in message.
 * @param {*} address Claimed wallet address
 * @param {*} chain Claimed chain, one of WALLET_CHAINS
 * @throws {HttpsError} invalid-argument when either value is unusable
 */
function assertValidWalletInput(address, chain) {
  if (!address || typeof address !== "string") {
    throw new HttpsError(
        "invalid-argument",
        "Address is required",
    );
  }
  if (!chain || !WALLET_CHAINS.includes(chain)) {
    throw new HttpsError(
        "invalid-argument",
        "Chain must be ethereum or solana",
    );
  }
  const {pattern, message} = WALLET_ADDRESS_RULES[chain];
  if (!pattern.test(address)) {
    throw new HttpsError("invalid-argument", message);
  }
}

const walletEmulator = () => process.env.FUNCTIONS_EMULATOR === "true";

// Expired sign-in docs of one wallet read per cleanup pass.
const WALLET_NONCE_SWEEP = 20;

/**
 * Best effort: drops the wallet's own expired nonces when it asks for a new
 * one. Live nonces are never touched, so nobody else's request can cancel a
 * sign-in in progress. The Firestore TTL policy on `expireAt` removes the rest.
 * @param {string} uid eth_<addr> or sol_<addr>
 * @param {number} now Epoch ms
 */
async function sweepExpiredWalletNonces(uid, now) {
  try {
    const snapshot = await db.collection("nonces")
        .where("uid", "==", uid).limit(WALLET_NONCE_SWEEP).get();
    const expired = snapshot.docs.filter((doc) => {
      const {expireAt} = doc.data();
      return !expireAt || expireAt.toMillis() <= now;
    });
    await Promise.all(expired.map((doc) => doc.ref.delete()));
  } catch (error) {
    console.error("Wallet nonce cleanup failed:", error);
  }
}

// The client pings both functions with {warmup: true} when a wallet button is
// tapped, so the cold start overlaps the wallet approvals (#418). Such a call
// touches nothing and returns nothing.
const isWarmup = (data) => Boolean(data && data.warmup === true);

const readWalletNonce = (snapshot) => {
  if (!snapshot.exists) return null;
  const {expireAt, ...record} = snapshot.data();
  return {...record, expiresAtMs: expireAt ? expireAt.toMillis() : 0};
};

// Issue the message a wallet has to sign. It is built here, never by the
// client, and stored under a random id that only this caller learns.
exports.generateWalletNonce = onCall(
    async (request) => {
      if (isWarmup(request.data)) return {};
      const {address, chain} = request.data || {};

      assertValidWalletInput(address, chain);

      const origin = resolveSignInOrigin(
          request.rawRequest && request.rawRequest.headers.origin,
          {emulator: walletEmulator(), appUrl: process.env.APP_URL},
      );
      if (!origin) {
        throw new HttpsError(
            "permission-denied",
            "Wallet sign-in is not available from this site.",
        );
      }

      const now = Date.now();
      const {expiresAtMs, ...record} = createSignInRecord({
        address, chain, origin, now,
        nonce: crypto.randomBytes(16).toString("hex"),
      });
      await sweepExpiredWalletNonces(record.uid, now);

      const nonceId = crypto.randomBytes(16).toString("hex");
      // create(), not set(): an existing doc is never replaced.
      await db.collection("nonces").doc(nonceId).create({
        ...record,
        expireAt: Timestamp.fromMillis(expiresAtMs),
      });

      return {nonceId, message: record.message};
    },
);

// Verify the signature over the stored message and return a custom token
exports.verifyWalletSignature = onCall(
    async (request) => {
      if (isWarmup(request.data)) return {};
      const {nonceId, address, signature, chain} = request.data || {};

      if (!nonceId || !address || !signature || !chain) {
        throw new HttpsError(
            "invalid-argument",
            "nonceId, address, signature, and chain are required",
        );
      }

      assertValidWalletInput(address, chain);
      if (!isNonceId(nonceId)) {
        throw new HttpsError("invalid-argument", "Invalid nonce id");
      }

      const nonceRef = db.collection("nonces").doc(nonceId);
      const claim = {address, chain, emulator: walletEmulator()};
      const assertRedeemable = (snapshot) => {
        const record = readWalletNonce(snapshot);
        const refused = checkSignInRecord(record, {...claim, now: Date.now()});
        if (refused) throw new HttpsError(refused.code, refused.message);
        return record;
      };

      // The signature is checked before the nonce is spent, so a failed
      // attempt leaves it usable for the wallet that can really sign it.
      const record = assertRedeemable(await nonceRef.get());
      if (!isValidWalletSignature(record, signature)) {
        throw new HttpsError(
            "permission-denied",
            "Signature verification failed",
        );
      }

      // Atomically consume the nonce to prevent replay attacks
      await db.runTransaction(async (tx) => {
        assertRedeemable(await tx.get(nonceRef));
        tx.delete(nonceRef);
      });

      const {uid} = walletIdentity(address, chain);
      const token = await getAuth().createCustomToken(uid);
      return {token};
    },
);
