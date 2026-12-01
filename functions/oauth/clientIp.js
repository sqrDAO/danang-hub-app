// The caller address that per-IP OAuth limits key on (issue #327).
//
// The `oauth` function is public at its raw cloudfunctions.net / run.app URL
// as well as behind Firebase Hosting, so a raw caller can send any
// Fastly-Client-IP or X-Forwarded-For value. req.ip does not help: the
// Functions Framework sets Express `trust proxy`, which makes req.ip the
// leftmost X-Forwarded-For entry, the one the caller wrote.
//
// What the caller cannot forge is the last X-Forwarded-For entry: Google's
// front end appends the address the connection came from (Cloud Run request
// logs show the same value as remoteIp). For a Hosting rewrite that address
// is one of Hosting's origin fetchers, in Google's own (non-Cloud) ranges,
// and the member's address is in Fastly-Client-IP. So Fastly-Client-IP is
// trusted only when the peer is in those ranges; any other request is keyed
// on the peer itself.
//
// HOSTING_PEER_RANGES are Google production blocks from
// https://www.gstatic.com/ipranges/goog.json that do not overlap Google
// Cloud customer ranges (cloud.json). Observed Hosting peers (Nov 2026) fall
// in 64.233.160.0/19, 66.102.0.0/20, 66.249.64.0/19, 74.125.0.0/16,
// 142.250.0.0/15 and 192.178.0.0/15. If Hosting ever fetches from outside
// this list, its requests fall back to the proxy address: limits get
// stricter (members share a proxy's bucket) but are never bypassed. The
// `source` that clientIp returns is logged so that shows up.
//
// Not airtight: Apps Script UrlFetchApp also connects from these ranges and
// lets a script set any header. register.js therefore also caps loopback DCR
// globally, so no choice of IP can fill the unused-client ceiling.
const net = require("net");

const HOSTING_PEER_RANGES = [
  "64.233.160.0/19", "66.102.0.0/20", "66.249.64.0/19", "72.14.192.0/18",
  "74.125.0.0/16", "108.177.0.0/17", "142.250.0.0/15", "172.217.0.0/16",
  "172.253.0.0/16", "173.194.0.0/16", "192.178.0.0/15", "209.85.128.0/17",
  "216.58.192.0/19", "216.239.32.0/19",
];
const hostingPeers = new net.BlockList();
for (const range of HOSTING_PEER_RANGES) {
  const [address, prefix] = range.split("/");
  hostingPeers.addSubnet(address, Number(prefix), "ipv4");
}

// "::ffff:1.2.3.4" (IPv4-mapped) compares as 1.2.3.4.
const normalize = (value) => {
  const ip = String(value || "").trim().replace(/^::ffff:(?=\d+\.)/i, "");
  return net.isIP(ip) ? ip : "";
};

// Last X-Forwarded-For entry; req.ip only when the header is missing
// (emulator, tests), where nothing in front of the function could add it.
const peerIp = (req) => {
  const forwarded = req.headers && req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return normalize(forwarded.split(",").pop());
  }
  return normalize(req.ip);
};

const isHostingPeer = (ip) =>
  net.isIPv4(ip) && hostingPeers.check(ip, "ipv4");

// An IPv6 host usually controls a whole /64 and can pick any source address
// in it, so IPv6 addresses are keyed on their /64 prefix.
const limitKey = (ip) => {
  if (!net.isIPv6(ip)) return ip;
  const socket = new net.SocketAddress({address: ip, family: "ipv6"});
  const groups = socket.address.split("::");
  const head = groups[0] ? groups[0].split(":") : [];
  const tail = groups.length > 1 && groups[1] ? groups[1].split(":") : [];
  const full = groups.length > 1 ?
    [...head, ...Array(8 - head.length - tail.length).fill("0"), ...tail] :
    head;
  const prefix = full.slice(0, 4).map((g) => parseInt(g, 16).toString(16));
  // An all-zero prefix is an embedded IPv4 form (::ffff:a.b.c.d, ::1):
  // keep the whole address rather than lumping them together.
  return prefix.every((g) => g === "0") ? socket.address :
    prefix.join(":") + "::/64";
};

// Returns {ip, source}: source "hosting" when Fastly-Client-IP was trusted,
// "peer" otherwise. ip is the per-IP limit key (IPv6 as its /64), and "" only
// for a request with no usable address.
const clientIp = (req) => {
  const peer = peerIp(req);
  const fastly = normalize(req.headers && req.headers["fastly-client-ip"]);
  return isHostingPeer(peer) && fastly ?
    {ip: limitKey(fastly), source: "hosting"} :
    {ip: limitKey(peer), source: "peer"};
};

module.exports = {
  clientIp, peerIp, isHostingPeer, limitKey, HOSTING_PEER_RANGES,
};
