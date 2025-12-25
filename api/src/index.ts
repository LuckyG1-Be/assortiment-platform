/* Assortiment Platform API (Cloudflare Worker)
 * - Cookie-based sessions (HttpOnly)
 * - Users: username/password (register only when no users exist)
 * - Tickets + Substeps + Audit log
 */
type Env = {
  DB: D1Database;
  SESSIONS: KVNamespace;
  ALLOWED_ORIGINS: string; // comma-separated
};

type Json = Record<string, any>;

const json = (data: any, init: ResponseInit = {}) =>
  new Response(JSON.stringify(data), {
    ...init,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...(init.headers || {}),
    },
  });

const uuid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();

function parseAllowedOrigins(env: Env): string[] {
  return (env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function corsHeaders(env: Env, req: Request): HeadersInit {
  const origin = req.headers.get("Origin") || "";
  const allowed = parseAllowedOrigins(env);
  const ok = allowed.includes(origin);
  return ok
    ? {
        "access-control-allow-origin": origin,
        "access-control-allow-credentials": "true",
        "access-control-allow-headers": "content-type, x-csrf",
        "access-control-allow-methods": "GET,POST,PATCH,OPTIONS",
        "vary": "Origin",
      }
    : {
        // no CORS for non-allowed origin
      };
}

function withCors(env: Env, req: Request, res: Response): Response {
  const h = new Headers(res.headers);
  const cors = corsHeaders(env, req);
  Object.entries(cors).forEach(([k, v]) => h.set(k, v as string));
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

async function readJson(req: Request): Promise<any> {
  const ct = req.headers.get("content-type") || "";
  if (!ct.includes("application/json")) return null;
  return await req.json();
}

function getCookie(req: Request, name: string): string | null {
  const cookie = req.headers.get("Cookie") || "";
  const m = cookie.match(new RegExp("(^|;\\s*)" + name + "=([^;]+)"));
  return m ? decodeURIComponent(m[2]) : null;
}

function setCookie(name: string, value: string, options: Record<string, string | number | boolean> = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  const defaults: Record<string, string | number | boolean> = {
    Path: "/",
    HttpOnly: true,
    SameSite: "Lax",
    Secure: true,
  };
  const opts = { ...defaults, ...options };
  for (const [k, v] of Object.entries(opts)) {
    if (v === true) parts.push(k);
    else if (v === false || v === undefined || v === null) continue;
    else parts.push(`${k}=${v}`);
  }
  return parts.join("; ");
}

/** Password hashing: PBKDF2-HMAC-SHA-256 with per-user salt (portable in Workers)
 * Format: pbkdf2$sha256$iters$saltB64$hashB64
 */
async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iters = 210_000;
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: iters },
    keyMaterial,
    256
  );
  const hash = new Uint8Array(bits);
  const b64 = (u8: Uint8Array) => btoa(String.fromCharCode(...u8));
  return `pbkdf2$sha256$${iters}$${b64(salt)}$${b64(hash)}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, hashName, itersStr, saltB64, hashB64] = stored.split("$");
  if (scheme !== "pbkdf2" || hashName !== "sha256") return false;
  const iters = Number(itersStr);
  const salt = Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0));
  const expected = Uint8Array.from(atob(hashB64), (c) => c.charCodeAt(0));

  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: iters },
    keyMaterial,
    256
  );
  const actual = new Uint8Array(bits);

  // constant-time compare
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}

// Request types (from your spec)
const REQUEST_TYPES = [
  "NIEUW_ARTIKEL",
  "WIJZIGING_PRODUCTINFO",
  "OFFLINE_HALEN",
  "LABEL_WIJZIGEN",
  "PACKSHOT_NIEUW",
  "REGIO_WIJZIGEN",
  "TIJDELIJK_ASSORTIMENT",
  "ANDERE",
] as const;

// Substep templates per request type
const SUBSTEP_TEMPLATES: Record<string, Array<"PRODUCTINFO" | "PACKSHOTS" | "LABELS" | "TAGS" | "LIVEGANG">> = {
  NIEUW_ARTIKEL: ["PRODUCTINFO", "PACKSHOTS", "LABELS", "TAGS", "LIVEGANG"],
  WIJZIGING_PRODUCTINFO: ["PRODUCTINFO", "LABELS", "TAGS", "LIVEGANG"],
  OFFLINE_HALEN: ["LIVEGANG"],
  LABEL_WIJZIGEN: ["LABELS", "TAGS", "LIVEGANG"],
  PACKSHOT_NIEUW: ["PACKSHOTS", "LABELS", "TAGS", "LIVEGANG"],
  REGIO_WIJZIGEN: ["PRODUCTINFO", "LABELS", "TAGS", "LIVEGANG"],
  TIJDELIJK_ASSORTIMENT: ["PRODUCTINFO", "PACKSHOTS", "LABELS", "TAGS", "LIVEGANG"],
  ANDERE: ["PRODUCTINFO", "PACKSHOTS", "LABELS", "TAGS", "LIVEGANG"],
};

function defaultDetailState(kind: string): { state: string; detail: string } {
  if (kind === "PRODUCTINFO") return { state: "WAITING_EXTERNAL", detail: "Gevraagd aan MB" };
  if (kind === "PACKSHOTS") return { state: "WAITING_EXTERNAL", detail: "In afwachting leverancier/Procurement" };
  // v1: only "Packshots beschikbaar?" is captured in ticket payload; workflow still uses packshot substep statuses.
  return { state: "TODO", detail: "TO DO" };
}

function deriveStateFromDetail(kind: string, detail: string): string {
  const d = detail.toLowerCase();
  if (kind === "PRODUCTINFO") {
    if (d.includes("gevraagd")) return "WAITING_EXTERNAL";
    if (d.includes("full ok")) return "OK";
    return "IN_PROGRESS";
  }
  if (kind === "PACKSHOTS") {
    if (d.includes("afwachting")) return "WAITING_EXTERNAL";
    if (d.includes("ok")) return "OK";
    return "IN_PROGRESS";
  }
  // LABELS/TAGS/LIVEGANG
  if (d.includes("ok")) return "OK";
  return "TODO";
}

async function audit(env: Env, ticketId: string, actorUserId: string, actionType: string, fromValue: any, toValue: any, meta: any = null) {
  await env.DB.prepare(
    "INSERT INTO audit_log (id, ticket_id, actor_user_id, action_type, from_value, to_value, meta, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  )
    .bind(uuid(), ticketId, actorUserId, actionType, fromValue ? JSON.stringify(fromValue) : null, toValue ? JSON.stringify(toValue) : null, meta ? JSON.stringify(meta) : null, nowIso())
    .run();
}

async function getUserBySession(env: Env, req: Request): Promise<{ id: string; username: string } | null> {
  const token = getCookie(req, "ap_session");
  if (!token) return null;
  const userId = await env.SESSIONS.get(token);
  if (!userId) return null;
  const row = await env.DB.prepare("SELECT id, username FROM users WHERE id = ?").bind(userId).first<any>();
  return row ? { id: row.id, username: row.username } : null;
}

function pathParts(url: string): string[] {
  const u = new URL(url);
  return u.pathname.split("/").filter(Boolean);
}

function isApi(req: Request) {
  return new URL(req.url).pathname.startsWith("/api/");
}

async function handleOptions(env: Env, req: Request) {
  return withCors(env, req, new Response(null, { status: 204, headers: corsHeaders(env, req) }));
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // CORS preflight
    if (req.method === "OPTIONS") return handleOptions(env, req);

    if (!isApi(req)) {
      return new Response("Not Found", { status: 404 });
    }

    const parts = pathParts(req.url); // e.g. ["api","tickets",":id"]
    const resource = parts[1] || "";

    try {
      // AUTH routes (no session required)
      if (resource === "auth") {
        const action = parts[2] || "";
        if (req.method === "POST" && action === "register") {
          const body = await readJson(req);
          const username = (body?.username || "").trim();
          const password = body?.password || "";
          if (!username || password.length < 8) return withCors(env, req, json({ error: "Username + password(>=8) required" }, { status: 400 }));
          // only allow if no users exist
          const countRow = await env.DB.prepare("SELECT COUNT(*) as c FROM users").first<any>();
          if ((countRow?.c ?? 0) > 0) return withCors(env, req, json({ error: "Registration disabled" }, { status: 403 }));

          const id = uuid();
          const password_hash = await hashPassword(password);
          await env.DB.prepare("INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)")
            .bind(id, username, password_hash, nowIso())
            .run();
          return withCors(env, req, json({ ok: true }));
        }

        if (req.method === "POST" && action === "login") {
          const body = await readJson(req);
          const username = (body?.username || "").trim();
          const password = body?.password || "";
          const row = await env.DB.prepare("SELECT id, username, password_hash FROM users WHERE username = ?").bind(username).first<any>();
          if (!row) return withCors(env, req, json({ error: "Invalid credentials" }, { status: 401 }));
          const ok = await verifyPassword(password, row.password_hash);
          if (!ok) return withCors(env, req, json({ error: "Invalid credentials" }, { status: 401 }));

          const token = uuid();
          // 7 days TTL
          await env.SESSIONS.put(token, row.id, { expirationTtl: 60 * 60 * 24 * 7 });
          const headers = new Headers({ "set-cookie": setCookie("ap_session", token, { "Max-Age": 60 * 60 * 24 * 7 }) });
          return withCors(env, req, json({ ok: true, user: { id: row.id, username: row.username } }, { headers }));
        }

        if (req.method === "POST" && action === "logout") {
          const token = getCookie(req, "ap_session");
          if (token) await env.SESSIONS.delete(token);
          const headers = new Headers({
            "set-cookie": setCookie("ap_session", "", { "Max-Age": 0 }),
          });
          return withCors(env, req, json({ ok: true }, { headers }));
        }

        if (req.method === "GET" && action === "me") {
          const user = await getUserBySession(env, req);
          if (!user) return withCors(env, req, json({ user: null }, { status: 200 }));
          return withCors(env, req, json({ user }, { status: 200 }));
        }

        return withCors(env, req, json({ error: "Not found" }, { status: 404 }));
      }

      // Everything below requires session
      const user = await getUserBySession(env, req);
      if (!user) return withCors(env, req, json({ error: "Unauthorized" }, { status: 401 }));

      // TICKETS
      if (resource === "tickets") {
        // GET /api/tickets
        if (req.method === "GET" && parts.length === 2) {
          const u = new URL(req.url);
          const status = u.searchParams.get("status");
          const requestType = u.searchParams.get("requestType");
          const owner = u.searchParams.get("owner");
          const blocked = u.searchParams.get("blocked"); // "true"

          // Basic query with filters
          let where = "1=1";
          const binds: any[] = [];
          if (status) { where += " AND status = ?"; binds.push(status); }
          if (requestType) { where += " AND request_type = ?"; binds.push(requestType); }
          if (owner) {
            where += " AND id IN (SELECT ticket_id FROM ticket_owners WHERE user_id = ?)";
            binds.push(owner);
          }
          // blocked filter via EXISTS in substeps
          if (blocked === "true") {
            where += " AND id IN (SELECT ticket_id FROM substeps WHERE state = 'WAITING_EXTERNAL')";
          }

          const tickets = await env.DB.prepare(
            `SELECT id, request_type, status, article_number, article_name, category, priority, created_at, updated_at
             FROM tickets
             WHERE ${where}
             ORDER BY created_at DESC
             LIMIT 500`
          ).bind(...binds).all<any>();

          // For board cards: add progress + blocker + owners (small)
          const ids = (tickets.results || []).map((t: any) => t.id);
          let substepsByTicket: Record<string, any[]> = {};
          let ownersByTicket: Record<string, any[]> = {};
          if (ids.length) {
            const placeholders = ids.map(() => "?").join(",");
            const subs = await env.DB.prepare(
              `SELECT ticket_id, kind, state, detail_state FROM substeps WHERE ticket_id IN (${placeholders})`
            ).bind(...ids).all<any>();
            for (const s of subs.results || []) {
              (substepsByTicket[s.ticket_id] ||= []).push(s);
            }
            const own = await env.DB.prepare(
              `SELECT o.ticket_id, u.id as user_id, u.username
               FROM ticket_owners o JOIN users u ON u.id=o.user_id
               WHERE o.ticket_id IN (${placeholders})`
            ).bind(...ids).all<any>();
            for (const o of own.results || []) {
              (ownersByTicket[o.ticket_id] ||= []).push({ id: o.user_id, username: o.username });
            }
          }

          const cards = (tickets.results || []).map((t: any) => {
            const subs = substepsByTicket[t.id] || [];
            const total = subs.length || 0;
            const ok = subs.filter((s: any) => s.state === "OK").length;
            const blocker = (subs.find((s: any) => s.state === "WAITING_EXTERNAL") || null);
            return {
              ...t,
              progress: { ok, total },
              blocker: blocker ? { kind: blocker.kind, detail_state: blocker.detail_state } : null,
              owners: ownersByTicket[t.id] || [],
            };
          });

          return withCors(env, req, json({ tickets: cards, me: user }));
        }

        // POST /api/tickets
        if (req.method === "POST" && parts.length === 2) {
          const body = await readJson(req);
          const request_type = (body?.requestType || "").trim();
          if (!SUBSTEP_TEMPLATES[request_type]) return withCors(env, req, json({ error: "Invalid requestType" }, { status: 400 }));

          const ticketId = uuid();
          const payload = body?.payload ? JSON.stringify(body.payload) : JSON.stringify({});
          const article_number = String(body?.articleNumber ?? "").trim();
          const article_name = String(body?.articleName ?? "").trim();
          const category = body?.category ? String(body.category) : null;
          const priority = body?.priority ? String(body.priority) : "NORMAL";
          if (!article_number || !article_name) return withCors(env, req, json({ error: "articleNumber and articleName are required" }, { status: 400 }));

          await env.DB.prepare(
            "INSERT INTO tickets (id, request_type, status, article_number, article_name, category, priority, payload, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
          ).bind(ticketId, request_type, "NIEUWE_AANVRAAG", article_number, article_name, category, priority, payload, user.id, nowIso()).run();

          // Owners: default creator as owner
          await env.DB.prepare("INSERT INTO ticket_owners (ticket_id, user_id) VALUES (?, ?)").bind(ticketId, user.id).run();

          // Create substeps
          for (const kind of SUBSTEP_TEMPLATES[request_type]) {
            const d = defaultDetailState(kind);
            await env.DB.prepare(
              "INSERT INTO substeps (id, ticket_id, kind, state, detail_state) VALUES (?, ?, ?, ?, ?)"
            ).bind(uuid(), ticketId, kind, d.state, d.detail).run();
          }

          await audit(env, ticketId, user.id, "TICKET_CREATED", null, { request_type, article_number, article_name });

          return withCors(env, req, json({ ok: true, id: ticketId }, { status: 201 }));
        }

        // GET /api/tickets/:id
        if (req.method === "GET" && parts.length === 3) {
          const id = parts[2];
          const ticket = await env.DB.prepare(
            "SELECT * FROM tickets WHERE id = ?"
          ).bind(id).first<any>();
          if (!ticket) return withCors(env, req, json({ error: "Not found" }, { status: 404 }));

          const substeps = await env.DB.prepare("SELECT * FROM substeps WHERE ticket_id = ? ORDER BY kind").bind(id).all<any>();
          const owners = await env.DB.prepare(
            "SELECT u.id, u.username FROM ticket_owners o JOIN users u ON u.id=o.user_id WHERE o.ticket_id = ? ORDER BY u.username"
          ).bind(id).all<any>();
          const auditRows = await env.DB.prepare(
            "SELECT * FROM audit_log WHERE ticket_id = ? ORDER BY created_at DESC LIMIT 200"
          ).bind(id).all<any>();

          return withCors(env, req, json({
            ticket,
            substeps: substeps.results || [],
            owners: owners.results || [],
            audit: auditRows.results || []
          }));
        }

        // PATCH /api/tickets/:id (start, owners, category, priority)
        if (req.method === "PATCH" && parts.length === 3) {
          const id = parts[2];
          const body = await readJson(req);
          const ticket = await env.DB.prepare("SELECT * FROM tickets WHERE id = ?").bind(id).first<any>();
          if (!ticket) return withCors(env, req, json({ error: "Not found" }, { status: 404 }));

          const updates: string[] = [];
          const binds: any[] = [];
          const from: any = {};
          const to: any = {};

          // "start" moves to INFORMATIE
          if (body?.start === true && ticket.status === "NIEUWE_AANVRAAG") {
            from.status = ticket.status;
            to.status = "INFORMATIE";
            updates.push("status = ?");
            binds.push("INFORMATIE");
          }

          if (body?.category !== undefined) {
            from.category = ticket.category;
            to.category = body.category;
            updates.push("category = ?");
            binds.push(body.category);
          }

          if (body?.priority !== undefined) {
            from.priority = ticket.priority;
            to.priority = body.priority;
            updates.push("priority = ?");
            binds.push(body.priority);
          }

          if (updates.length) {
            updates.push("updated_by = ?", "updated_at = ?");
            binds.push(user.id, nowIso());
            binds.push(id);
            await env.DB.prepare(`UPDATE tickets SET ${updates.join(", ")} WHERE id = ?`).bind(...binds).run();
            await audit(env, id, user.id, "TICKET_UPDATED", from, to);
          }

          // owners update (array of userIds)
          if (Array.isArray(body?.ownerIds)) {
            // Replace owners set
            const existing = await env.DB.prepare("SELECT user_id FROM ticket_owners WHERE ticket_id = ?").bind(id).all<any>();
            const oldIds = new Set((existing.results || []).map((r: any) => r.user_id));
            const newIds = new Set(body.ownerIds.map((x: any) => String(x)));

            // delete removed
            for (const uid of oldIds) {
              if (!newIds.has(uid)) await env.DB.prepare("DELETE FROM ticket_owners WHERE ticket_id = ? AND user_id = ?").bind(id, uid).run();
            }
            // add new
            for (const uid of newIds) {
              if (!oldIds.has(uid)) await env.DB.prepare("INSERT OR IGNORE INTO ticket_owners (ticket_id, user_id) VALUES (?, ?)").bind(id, uid).run();
            }
            await audit(env, id, user.id, "OWNERS_CHANGED", { ownerIds: Array.from(oldIds) }, { ownerIds: Array.from(newIds) });
          }

          return withCors(env, req, json({ ok: true }));
        }

        return withCors(env, req, json({ error: "Not found" }, { status: 404 }));
      }

      // SUBSTEPS
      if (resource === "substeps" && req.method === "PATCH" && parts.length === 3) {
        const sid = parts[2];
        const body = await readJson(req);
        const sub = await env.DB.prepare("SELECT * FROM substeps WHERE id = ?").bind(sid).first<any>();
        if (!sub) return withCors(env, req, json({ error: "Not found" }, { status: 404 }));

        const newDetail = String(body?.detailState ?? "").trim();
        if (!newDetail) return withCors(env, req, json({ error: "detailState required" }, { status: 400 }));

        const newState = deriveStateFromDetail(sub.kind, newDetail);

        await env.DB.prepare("UPDATE substeps SET detail_state = ?, state = ?, updated_by = ?, updated_at = ? WHERE id = ?")
          .bind(newDetail, newState, user.id, nowIso(), sid)
          .run();

        await audit(env, sub.ticket_id, user.id, "SUBSTEP_CHANGED",
          { id: sid, kind: sub.kind, state: sub.state, detail_state: sub.detail_state },
          { id: sid, kind: sub.kind, state: newState, detail_state: newDetail }
        );

        // Auto-done check
        const all = await env.DB.prepare("SELECT state FROM substeps WHERE ticket_id = ?").bind(sub.ticket_id).all<any>();
        const states = (all.results || []).map((r: any) => r.state);
        const allOk = states.length > 0 && states.every((s: any) => s === "OK");

        if (allOk) {
          const t = await env.DB.prepare("SELECT status FROM tickets WHERE id = ?").bind(sub.ticket_id).first<any>();
          if (t && t.status !== "VRIJGEGEVEN_DONE") {
            await env.DB.prepare("UPDATE tickets SET status = ?, closed_at = ?, updated_by = ?, updated_at = ? WHERE id = ?")
              .bind("VRIJGEGEVEN_DONE", nowIso(), user.id, nowIso(), sub.ticket_id)
              .run();
            await audit(env, sub.ticket_id, user.id, "STATUS_CHANGED", { status: t.status }, { status: "VRIJGEGEVEN_DONE" });
          }
        } else {
          // If already done but a step changed away from OK, reopen to INFORMATIE
          const t = await env.DB.prepare("SELECT status FROM tickets WHERE id = ?").bind(sub.ticket_id).first<any>();
          if (t && t.status === "VRIJGEGEVEN_DONE" && newState !== "OK") {
            await env.DB.prepare("UPDATE tickets SET status = ?, closed_at = NULL, updated_by = ?, updated_at = ? WHERE id = ?")
              .bind("INFORMATIE", user.id, nowIso(), sub.ticket_id)
              .run();
            await audit(env, sub.ticket_id, user.id, "STATUS_CHANGED", { status: "VRIJGEGEVEN_DONE" }, { status: "INFORMATIE" });
          }
        }

        return withCors(env, req, json({ ok: true, state: newState }));
      }

      // USERS (for owner picker)
      if (resource === "users" && req.method === "GET") {
        const rows = await env.DB.prepare("SELECT id, username FROM users ORDER BY username LIMIT 200").all<any>();
        return withCors(env, req, json({ users: rows.results || [] }));
      }

      return withCors(env, req, json({ error: "Not found" }, { status: 404 }));
    } catch (err: any) {
      return withCors(env, req, json({ error: "Server error", detail: String(err?.message || err) }, { status: 500 }));
    }
  },
};
