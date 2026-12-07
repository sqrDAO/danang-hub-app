const {setGlobalOptions} = require("firebase-functions/v2");

// Region for all deployed Cloud Functions. Pinned to us-central1 until the
// deploying service account is granted roles/cloudfunctions.admin (required
// to set the public invoker IAM policy in other regions).
const REGION = "us-central1";
setGlobalOptions({region: REGION});

module.exports = {
  ...require("./callables"),
  ...require("./schedulers"),
  ...require("./triggers"),
  ...require("./walletAuth"),
  ...require("./mcpEndpoints"),
};
