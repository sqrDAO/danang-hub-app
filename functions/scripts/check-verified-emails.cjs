// One-off audit (#339): members.verifiedEmail is now guarded by
// firestore.rules, and proof written under that rule carries verifiedEmailAt.
// Docs written before the rule could hold a verifiedEmail nobody proved, and
// the app now shows any unmarked proof as unverified. This checks every
// profile holding a verifiedEmail against Firebase Auth:
//   - confirmed: the Auth user is verified for that exact address. Unmarked
//     proof gets verifiedEmailAt, so the label comes back.
//   - suspect: no Auth user, Auth unverified, or a different Auth email.
//     verifiedEmail and verifiedEmailAt are cleared; the owner's next sign-in
//     restores them if Auth does verify the address later.
//
// Prints counts only: no addresses or uids (personal data). Idempotent. A
// profile that changes between read and write is skipped, not overwritten.
//
// Usage (from the repo root, with Application Default Credentials for the
// project; deploy firestore.rules from the same PR first):
//   node functions/scripts/check-verified-emails.cjs          # dry run
//   node functions/scripts/check-verified-emails.cjs --apply
// GCLOUD_PROJECT overrides the project (e.g. a demo- project on emulators).

const PROJECT_ID = process.env.GCLOUD_PROJECT || "danang-hub-app";
const NOT_FOUND = 5;
const FAILED_PRECONDITION = 9;

// Firestore and Auth must both be emulated or both real: an emulated (empty)
// Auth against real Firestore would classify every profile as "clear".
const emulatorTarget = (env, projectId) => {
  const firestore = Boolean(env.FIRESTORE_EMULATOR_HOST);
  const auth = Boolean(env.FIREBASE_AUTH_EMULATOR_HOST);
  if (firestore !== auth) {
    throw new Error("Set both FIRESTORE_EMULATOR_HOST and " +
      "FIREBASE_AUTH_EMULATOR_HOST, or neither.");
  }
  if (firestore && !projectId.startsWith("demo-")) {
    throw new Error("On emulators, set GCLOUD_PROJECT to a demo- project.");
  }
  return firestore;
};

// What to do with one member, given its Auth user (null when none exists).
const classifyMember = (data, authUser) => {
  const verifiedEmail = data.verifiedEmail || "";
  if (!verifiedEmail) return "no-proof";
  const confirmed = Boolean(authUser && authUser.emailVerified === true &&
    authUser.email === verifiedEmail);
  if (!confirmed) return "clear";
  return data.verifiedEmailAt ? "ok" : "mark";
};

const tally = (classes) => {
  const counts = {"no-proof": 0, "ok": 0, "mark": 0, "clear": 0};
  for (const c of classes) counts[c] += 1;
  return counts;
};

const listAuthUsers = async (auth) => {
  const users = new Map();
  let pageToken;
  do {
    const page = await auth.listUsers(1000, pageToken);
    for (const user of page.users) users.set(user.uid, user);
    pageToken = page.pageToken;
  } while (pageToken);
  return users;
};

const fixFor = (action, FieldValue) => {
  const updatedAt = new Date().toISOString();
  if (action === "mark") {
    return {verifiedEmailAt: FieldValue.serverTimestamp(), updatedAt};
  }
  return {verifiedEmail: "", verifiedEmailAt: null, updatedAt};
};

// One write per doc, guarded by its update time, so a profile the owner
// synced after the read is skipped rather than overwritten.
const applyFixes = async (planned, FieldValue) => {
  const result = {written: 0, skipped: 0};
  for (const {doc, action} of planned) {
    try {
      await doc.ref.update(fixFor(action, FieldValue),
          {lastUpdateTime: doc.updateTime});
      result.written += 1;
    } catch (error) {
      // Changed or deleted since the read: skip, recheck on a re-run.
      if (error.code !== FAILED_PRECONDITION && error.code !== NOT_FOUND) {
        throw error;
      }
      result.skipped += 1;
    }
  }
  return result;
};

const main = async () => {
  const {initializeApp, applicationDefault} = require("firebase-admin/app");
  const {getAuth} = require("firebase-admin/auth");
  const {getFirestore, FieldValue} = require("firebase-admin/firestore");
  const apply = process.argv.includes("--apply");
  const emulated = emulatorTarget(process.env, PROJECT_ID);
  initializeApp(emulated ? {projectId: PROJECT_ID} :
    {credential: applicationDefault(), projectId: PROJECT_ID});

  const users = await listAuthUsers(getAuth());
  const members = await getFirestore().collection("members").get();
  const planned = members.docs.map((doc) => ({
    doc, action: classifyMember(doc.data(), users.get(doc.id) || null),
  }));
  const counts = tally(planned.map((p) => p.action));

  console.log(`${apply ? "APPLY" : "DRY RUN"} on ${PROJECT_ID}` +
    `${emulated ? " (emulator)" : ""}: ${members.size} profile(s)`);
  console.log(`  without verifiedEmail:             ${counts["no-proof"]}`);
  console.log(`  confirmed by Auth, already marked: ${counts.ok}`);
  console.log(`  confirmed by Auth, to mark:        ${counts.mark}`);
  console.log(`  not confirmed by Auth, to clear:   ${counts.clear}`);

  const fixes = planned.filter((p) => p.action === "mark" ||
    p.action === "clear");
  if (!apply) {
    if (fixes.length) console.log("\nre-run with --apply to write");
    return;
  }
  const {written, skipped} = await applyFixes(fixes, FieldValue);
  console.log(`\nupdated ${written} profile(s); ` +
    `skipped ${skipped} changed or deleted since read (re-run to recheck)`);
};

if (require.main === module) {
  // Only the code and message: a full Firestore error can name members/<uid>.
  main().catch((error) => {
    console.error(`failed: ${error.code || ""} ${error.message || error}`
        .replace(/members\/[^\s/]+/g, "members/<uid>"));
    process.exitCode = 1;
  });
}

module.exports = {classifyMember, tally, emulatorTarget};
