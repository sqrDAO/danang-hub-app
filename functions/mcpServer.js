const {McpServer} = require("@modelcontextprotocol/sdk/server/mcp.js");
const {StreamableHTTPServerTransport} =
  require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const {z} = require("zod");
const {HttpsError} = require("firebase-functions/v2/https");
const logger = require("firebase-functions/logger");
const {isHostedRequest, challenge} = require("./oauth/resource");
const {MCP_OPEN_PENDING_LIMIT, MCP_DAILY_CREATE_LIMIT} =
  require("./mcpQuota");

const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const time = z.string().datetime({offset: true})
    .describe("ISO-8601 with offset, e.g. 2026-12-01T09:00:00+07:00.");
const amenityId = id.describe("Amenity ID from list_amenities.");
const slot = {amenityId, startTime: time, endTime: time};
const pagination = {
  limit: z.number().int().min(1).max(50).default(20)
      .describe("Max items per page, 1-50 (default 20). Pages can be " +
          "short or empty while nextCursor is set."),
  cursor: id.optional().describe("nextCursor from the previous page."),
};
const instructions = "Da Nang Blockchain Hub booking for the member who " +
  "owns this token. To book: list_amenities for IDs and hours, " +
  "check_availability for the slot, confirm amenity and time with the " +
  "member, then create_booking with a new requestId (reuse it only to " +
  "retry the same slot). For desks, call get_my_hours_left first: the " +
  "monthly ad-hoc desk allowance is enforced after creation and can " +
  "reject the booking. New bookings are pending until the Hub approves " +
  "them, so never report pending as confirmed; list_my_bookings shows the " +
  "current status. Hub time is Asia/Ho_Chi_Minh: send times with an " +
  "explicit offset such as +07:00. Amenity and booking lists page by ID, " +
  "not date. On every list tool, follow nextCursor until it is null, " +
  "even after a short or empty page. " +
  "cancel_booking only cancels the member's own " +
  "pending individual bookings; event spaces, desk plans and admin " +
  "actions stay in the Hub portal. list_upcoming_events lists approved " +
  "Hub events that have not started, nearest first. Registering is not " +
  "a tool: when the member wants to register, give them the event's " +
  "registerUrl (its own page for signUp event-page; for signUp hub, " +
  "opening it registers them at once, so never share it just as a " +
  "details link). Limit: 60 requests per minute per member, across " +
  "all their tokens and apps; one JSON-RPC message per request. On a " +
  "rate-limit error wait a minute instead of retrying. Through this " +
  `server a member can hold at most ${MCP_OPEN_PENDING_LIMIT} pending ` +
  `non-desk bookings and make at most ${MCP_DAILY_CREATE_LIMIT} bookings ` +
  "per Hub day; when refused, tell the member instead of retrying.";
// [name, title, description, input schema, readOnly]
const toolDefinitions = [
  ["list_amenities", "List Hub amenities", "List bookable amenities with " +
    "IDs, type, capacity and opening hours. Event spaces and other " +
    "partners' reserved desks are omitted.",
  z.object(pagination).strict(), true],
  ["check_availability", "Check a slot", "Check one slot; returns " +
    "availability and anonymous busy ranges. A check does not reserve " +
    "the slot.",
  z.object(slot).strict(), true],
  ["get_my_hours_left", "My desk hours left", "Your used and remaining " +
    "monthly ad-hoc desk hours; desk plans are excluded. Admins get " +
    "exempt: true and no limit.",
  z.object({month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .describe("Month as YYYY-MM, in Asia/Ho_Chi_Minh time.")})
      .strict(), true],
  ["list_my_bookings", "List my bookings", "List only your bookings, " +
    "paginated by ID (not date). Returns IDs, times, status and source.",
  z.object(pagination).strict(), true],
  ["create_booking", "Book a slot", "Create your pending individual " +
    "booking after checking availability. Ask the member to confirm the " +
    "slot first. Reuse requestId on retries; approval/monthly limits run " +
    `afterwards. Refused beyond ${MCP_OPEN_PENDING_LIMIT} pending ` +
    `non-desk bookings or ${MCP_DAILY_CREATE_LIMIT} bookings per Hub day.`,
  z.object({...slot, requestId: id.describe(
      "Unique key you choose; reuse only to retry this exact slot.")})
      .strict(), false],
  ["cancel_booking", "Cancel my booking", "Cancel only your own pending " +
    "individual booking. Approved bookings, desk plans and event-space " +
    "bookings cannot be cancelled here; event spaces are cancelled from " +
    "Events in the Hub portal.",
  z.object({bookingId: id.describe("Booking ID from list_my_bookings.")})
      .strict(), false],
  ["list_upcoming_events", "List upcoming Hub events", "List approved " +
    "Hub events that have not started yet, nearest first: time, " +
    "organizer, whether a Hub sign-up is full, whether you are registered " +
    "or waitlisted, and where to register (registerUrl). For signUp hub, " +
    "opening registerUrl registers you immediately. Paginated by " +
    "nextCursor.",
  z.object(pagination).strict(), true],
];

const createServer = (principal, handlers) => {
  const server = new McpServer({
    name: "danang-hub-mcp-server", version: "1.2.0",
  }, {instructions});
  for (const [name, title, description, schema, readOnly] of
    toolDefinitions) {
    server.registerTool(name, {
      title, description, inputSchema: schema,
      annotations: {readOnlyHint: readOnly,
        destructiveHint: name === "cancel_booking",
        idempotentHint: readOnly || name === "create_booking",
        openWorldHint: false},
    }, async (args) => {
      try {
        const result = await handlers[name](principal, schema.parse(args));
        return {content: [{type: "text", text: JSON.stringify(result)}],
          structuredContent: result};
      } catch (error) {
        const message = error instanceof HttpsError ? error.message :
          "Unable to complete this operation. Retry later or contact the Hub.";
        return {isError: true, content: [{type: "text", text: message}]};
      }
    });
  }
  return server;
};

// One structured line per 401: why, and the header's shape. Never the token,
// any part of it past the scheme word, or its hash.
const authFailureLog = (req, error) => {
  const header = req.headers.authorization;
  const present = typeof header === "string" && header.length > 0;
  const word = present ? header.split(" ")[0] : "";
  const scheme = !present ? "none" : word === "Bearer" ? "Bearer" :
    word.toLowerCase() === "bearer" ? "bearer-case" : "other";
  const reason = (error.details && error.details.reason) ||
    (error.code === "auth/user-not-found" ? "user-not-found" : "other");
  return {
    message: "MCP request refused with 401",
    reason,
    userAgent: String(req.headers["user-agent"] || "").slice(0, 200),
    authorizationPresent: present,
    authorizationLength: present ? header.length : 0,
    authorizationScheme: scheme,
    hosted: isHostedRequest(req),
  };
};

const createHttpHandler = (authenticate, handlers, origins, log = logger) =>
  async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const origin = req.headers.origin;
    if (origin && !origins.includes(origin)) {
      res.status(403).json({error: "Origin not allowed"});
      return;
    }
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      res.status(405).end();
      return;
    }
    if ((req.rawBody && req.rawBody.length > 16384) ||
      JSON.stringify(req.body || {}).length > 16384) {
      res.status(413).end();
      return;
    }
    // JSON-RPC batches would fit many tool calls in one counted request.
    if (Array.isArray(req.body)) {
      res.status(400).json({error: "Batch requests are not supported"});
      return;
    }
    let server;
    // Through Hosting on the canonical origin, OAuth (dha_) is accepted and
    // the 401 points at the protected-resource metadata (oauth/resource.js).
    const hosted = isHostedRequest(req);
    try {
      const principal = await authenticate(req.headers.authorization,
          {hosted});
      server = createServer(principal, handlers);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined, enableJsonResponse: true,
      });
      res.on("close", () => {
        server.close().catch(() => {});
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      if (res.headersSent) return;
      const limited = error.code === "resource-exhausted";
      const denied = error.code === "unauthenticated" ||
      error.code === "auth/user-not-found";
      const status = limited ? 429 : denied ? 401 : 503;
      if (limited) res.setHeader("Retry-After", "60");
      if (denied) {
        log.warn(authFailureLog(req, error));
        res.setHeader("WWW-Authenticate", challenge(hosted));
      }
      res.status(status).json({error: limited ? "Rate limit exceeded" :
      denied ? "Invalid or expired token" : "Service unavailable"});
    }
  };

module.exports = {createServer, createHttpHandler, authFailureLog,
  toolDefinitions, instructions};
