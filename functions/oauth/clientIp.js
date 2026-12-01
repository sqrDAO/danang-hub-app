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
// 142.250.0.0/15 and 192.178.0.0/15; the IPv6 blocks are Google's front-end
// equivalents. If Hosting ever fetches from outside this list, its requests
// fall back to the proxy address: limits get stricter (members share a
// proxy's bucket) but are never bypassed. clientIp reports `googlePeer` for a
// "peer" request from a Google address (./googleRanges.json, from goog.json
// and cloud.json): "google" for Google's own non-Cloud ranges, the drift
// signal, and "cloud" for Google Cloud customer ranges, which any GCP host
// (an MCP client, or an attacker) uses. http.js logs both. Refresh
// googleRanges.json from those two lists if it gets old.
//
// Not airtight: Apps Script UrlFetchApp also connects from these ranges and
// lets a script set any header. register.js and authorize.js therefore also
// have global hourly caps, so no choice of IP makes writes unbounded.
const net = require("net");
const GOOGLE_RANGES = require("./googleRanges.json");

const HOSTING_PEER_RANGES = [
  "64.233.160.0/19", "66.102.0.0/20", "66.249.64.0/19", "72.14.192.0/18",
  "74.125.0.0/16", "108.177.0.0/17", "142.250.0.0/15", "172.217.0.0/16",
  "172.253.0.0/16", "173.194.0.0/16", "192.178.0.0/15", "209.85.128.0/17",
  "216.58.192.0/19", "216.239.32.0/19",
  "2001:4860::/32", "2404:6800::/32", "2607:f8b0::/32", "2800:3f0::/32",
  "2a00:1450::/32", "2c0f:fb50::/32",
];

const blockList = (ranges) => {
  const list = new net.BlockList();
  for (const range of ranges) {
    const [address, prefix] = range.split("/");
    list.addSubnet(address, Number(prefix),
        net.isIPv6(address) ? "ipv6" : "ipv4");
  }
  return list;
};
const hostingPeers = blockList(HOSTING_PEER_RANGES);
const googleAddresses =
  blockList([...GOOGLE_RANGES.ipv4, ...GOOGLE_RANGES.ipv6]);
const googleOwnAddresses =
  blockList([...GOOGLE_RANGES.nonCloudIpv4, ...GOOGLE_RANGES.nonCloudIpv6]);
const inList = (list, ip) => {
  const family = net.isIP(ip);
  return family !== 0 && list.check(ip, family === 6 ? "ipv6" : "ipv4");
};

// Accepts "1.2.3.4", "1.2.3.4:5678", "2001:db8::1", "[2001:db8::1]:443";
// "::ffff:1.2.3.4" (IPv4-mapped) compares as 1.2.3.4. Anything else is "".
const normalize = (value) => {
  let ip = String(value || "").trim();
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(ip);
  if (bracketed) ip = bracketed[1];
  else if (/^[\d.]+:\d+$/.test(ip)) ip = ip.slice(0, ip.lastIndexOf(":"));
  ip = ip.replace(/^::ffff:(?=\d+\.)/i, "");
  return net.isIP(ip) ? ip : "";
};

// The last X-Forwarded-For entry. When there is no header (emulator, tests)
// or that entry does not parse, the socket address: inside Cloud Run that is
// the shared internal proxy, so such requests share a bucket, which is
// stricter but never forgeable. req.ip is not a fallback: it is the
// caller's leftmost entry.
const peerIp = (req) => {
  const forwarded = req.headers && req.headers["x-forwarded-for"];
  const last = typeof forwarded === "string" ?
    normalize(forwarded.split(",").pop()) : "";
  return last || normalize(req.socket && req.socket.remoteAddress) ||
    (typeof forwarded === "string" ? "" : normalize(req.ip));
};

const isHostingPeer = (ip) => inList(hostingPeers, ip);
// "google" (Google's own ranges), "cloud" (Google Cloud customers) or false.
const googleKind = (ip) => {
  if (inList(googleOwnAddresses, ip)) return "google";
  return inList(googleAddresses, ip) ? "cloud" : false;
};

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

// One allocation (often a /48) holds thousands of /64s, so IPv6 limit keys
// also count against their /48. Returns that key, or null for IPv4 and
// embedded-IPv4 keys.
const networkKey = (key) => {
  const match = /^([0-9a-f]+):([0-9a-f]+):([0-9a-f]+):[0-9a-f]+::\/64$/
      .exec(String(key || ""));
  return match ? `${match[1]}:${match[2]}:${match[3]}::/48` : null;
};

// Returns {ip, source, googlePeer}: source "hosting" when Fastly-Client-IP
// was trusted, "peer" otherwise. ip is the per-IP limit key (IPv6 as its
// /64), and "" only for a request with no usable address. googlePeer is
// googleKind of a "peer" request's address (see above).
const clientIp = (req) => {
  const peer = peerIp(req);
  const fastly = normalize(req.headers && req.headers["fastly-client-ip"]);
  if (isHostingPeer(peer) && fastly) {
    return {ip: limitKey(fastly), source: "hosting", googlePeer: false};
  }
  return {ip: limitKey(peer), source: "peer",
    googlePeer: googleKind(peer)};
};

module.exports = {
  clientIp, peerIp, isHostingPeer, googleKind, limitKey, networkKey,
  normalize,
  HOSTING_PEER_RANGES,
};
