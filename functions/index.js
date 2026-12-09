const {setGlobalOptions} = require("firebase-functions/v2");
const {defineBoolean} = require("firebase-functions/params");

// Region for all deployed Cloud Functions. Pinned to us-central1 until the
// deploying service account is granted roles/cloudfunctions.admin (required
// to set the public invoker IAM policy in other regions).
const REGION = "us-central1";
// App Check on every callable (onRequest ignores it). Set in
// functions/.env.danang-hub-app; flip to true only once the App Check console
// shows nearly all callable traffic verified, or older clients break.
const ENFORCE_APP_CHECK = defineBoolean("ENFORCE_APP_CHECK", {default: false});
setGlobalOptions({region: REGION, enforceAppCheck: ENFORCE_APP_CHECK});

module.exports = {
  ...require("./callables"),
  ...require("./schedulers"),
  ...require("./triggers"),
  ...require("./walletAuth"),
  ...require("./mcpEndpoints"),
};
