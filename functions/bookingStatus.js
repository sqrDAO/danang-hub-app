// A create trigger can run after a member cancels or an admin reviews a
// booking. Apply its decision only while the booking is still pending.
const updatePendingBooking = (db, bookingRef, changes) =>
  db.runTransaction(async (tx) => {
    const current = await tx.get(bookingRef);
    if (current.exists && current.data().status === "pending") {
      tx.update(bookingRef, changes);
    }
  });

// Approves a booking only while it is still pending and `isFree` says its
// slot has room. `isFree(tx)` must do its reads through the transaction, so
// the count it relies on and the approval commit together: of two bookings
// racing for the last seat, the second is re-run and sees the first.
// Resolves "approved", "full", or "skipped" (no longer pending).
const approvePendingIfFree = (db, bookingRef, isFree) =>
  db.runTransaction(async (tx) => {
    const current = await tx.get(bookingRef);
    if (!current.exists || current.data().status !== "pending") {
      return "skipped";
    }
    if (!(await isFree(tx))) return "full";
    tx.update(bookingRef, {
      status: "approved",
      updatedAt: new Date().toISOString(),
    });
    return "approved";
  });

module.exports = {approvePendingIfFree, updatePendingBooking};
