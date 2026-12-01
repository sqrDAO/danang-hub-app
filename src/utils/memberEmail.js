// Proof is bound to an address: changing a contact email cannot reuse it.
// It also needs verifiedEmailAt, which only proof written under the current
// rules carries: older docs could hold a verifiedEmail nobody proved (#339).
export const isMemberEmailVerified = (member) =>
  Boolean(member?.email && member.verifiedEmail === member.email && member.verifiedEmailAt)

export const memberEmailFields = (user, profile = {}) => ({
  email: user.email || profile.email || '',
  verifiedEmail: user.email && user.emailVerified === true ? user.email : ''
})

// True when the stored profile differs from the Auth sync, including proof
// that lacks its marker (re-asserted) or a marker left without proof.
export const needsMemberEmailSync = (profile, fields) =>
  profile.email !== fields.email ||
  profile.verifiedEmail !== fields.verifiedEmail ||
  Boolean(fields.verifiedEmail) !== Boolean(profile.verifiedEmailAt)
