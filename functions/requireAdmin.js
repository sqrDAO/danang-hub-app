const {HttpsError} = require("firebase-functions/v2/https");
const {db} = require("./firebaseAdmin");

const requireAdmin = async (uid) => {
  const member = await db.collection("members").doc(uid).get();
  if (!member.exists || member.data().membershipType !== "admin") {
    throw new HttpsError("permission-denied", "Admin access is required.");
  }
};

module.exports = {requireAdmin};
