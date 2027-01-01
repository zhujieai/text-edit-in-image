// The site's own Worker API.
//
//  - POST /api/inpaint and GET /api/usage: the backend contract's two routes.
//    The cloud fix lane needs the owner's Gemini key and a signed-in buyer;
//    while the site is free-first it answers the contract's honest states:
//    401 auth_required, then 503 gemini_not_connected, never a fake success.
//  - POST /api/_site/contact: the contact form's storage (D1), rate limited
//    per visitor. On a preview the limit keys on the x-shipsite-qa-visit
//    header when present, never on the address alone.
//  - POST /api/_site/events: the measurement kit's single-event ingestion.
//    Refuses the reserved funnel and trial names, marks probe events, and
//    answers 2xx or 4xx, never 404.
//  - GET /api/pay/plan and /api/pay/status: answer every caller with the
//    contract's real tier numbers and the dormant pay state even while the
//    site sells nothing. checkout / return / portal answer the disabled
//    state; the webhook answers without side effects.
//  - A visitor who opens one of these addresses in a browser gets a plain
//    human page, not a raw JSON error.

const JSON_TYPE = "application/json; charset=utf-8";
const RESERVED_EVENT_NAMES = new Set([
  "checkout_started", "checkout_completed", "purchase", "refund", "paid_task", "trial_task",
]);

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": JSON_TYPE, "Cache-Control": "no-store" },
  });
}

/** A browser navigation to an API address gets a page a person can read. */
function wantsHtml(request) {
  const mode = request.headers.get("sec-fetch-mode") ?? "";
  if (mode === "navigate" || mode === "nested-navigate") return true;
  const accept = request.headers.get("accept") ?? "";
  return accept.includes("text/html") && !accept.includes("application/json");
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function humanPage(title, message) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} | Text Edit in Image</title><style>body{font-family:system-ui,sans-serif;margin:0;background:#f6f4ef;color:#1d1c1a;display:grid;min-height:100vh;place-items:center;padding:24px}main{max-width:34rem}h1{font-size:1.5rem;margin:0 0 .75rem}p{line-height:1.6;margin:.5rem 0}a{color:#0f5132}</style></head><body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p><p><a href="/">Open the editor</a> &middot; <a href="/pricing/">See the plans</a></p></main></body></html>`;
  return new Response(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function hex(n) {
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");
}

// Per-isolate soft rate limits. A Worker isolate is ephemeral, so this is a
// brake, not a guarantee; the honest guarantees live in the contract.
const buckets = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const slot = buckets.get(key);
  if (!slot || slot.reset <= now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  slot.count += 1;
  return slot.count <= max;
}

function visitorKeyForContact(request, env) {
  const visit = request.headers.get("x-shipsite-qa-visit");
  if (visit) return "visit:" + visit.slice(0, 64);
  // On a preview the limit never keys on the address alone.
  if (env.SHIPSITE_ENVIRONMENT === "preview") return null;
  return "ip:" + (request.headers.get("cf-connecting-ip") ?? "unknown");
}

async function readSession(env, request) {
  try {
    if (!env.DB) return null;
    const cookie = request.headers.get("cookie") ?? "";
    const match = /(?:^|;\s*)shipsite_session=([A-Za-z0-9._-]{16,128})/.exec(cookie);
    if (!match) return null;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(match[1]));
    const tokenHash = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, "0")).join("");
    const row = await env.DB
      .prepare("SELECT user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ? AND expires_at > ?")
      .bind(tokenHash, new Date().toISOString())
      .first();
    return row ? { userSub: row.user_sub, email: row.user_email } : null;
  } catch {
    return null; // sessions arrive with the sign-in bridge; missing tables mean signed out
  }
}

function firstOfMonth() {
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  return start.toISOString();
}

async function sumUsed(db, userSub) {
  try {
    const row = await db.prepare("SELECT COALESCE(SUM(used),0) AS used FROM usage_counters WHERE user_sub = ? AND kind = 'cloud_inpaint'").bind(userSub).first();
    return row?.used ?? 0;
  } catch {
    return 0;
  }
}

async function remainingQuota(db, userSub, periodStart) {
  try {
    const row = await db
      .prepare("SELECT COALESCE(SUM(granted),0) - COALESCE(SUM(used),0) AS remaining FROM usage_counters WHERE user_sub = ? AND kind = 'cloud_inpaint' AND (period_start = ? OR (period_start = '' AND expires_at IS NULL))")
      .bind(userSub, periodStart)
      .first();
    return row?.remaining ?? 0;
  } catch {
    return 0;
  }
}

function toBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let at = 0; at < bytes.length; at += chunk) {
    binary += String.fromCharCode(...bytes.subarray(at, at + chunk));
  }
  return btoa(binary);
}

async function callGemini(apiKey, image, region, prompt) {
  const bytes = new Uint8Array(await image.arrayBuffer());
  const instruction =
    `Edit this image: ${prompt}. Apply the change only inside the rectangle ` +
    `x=${Math.round(region.x)}, y=${Math.round(region.y)}, width=${Math.round(region.width)}, height=${Math.round(region.height)}. ` +
    "Keep everything outside that rectangle exactly as it is and return the whole image at its original resolution.";
  const answer = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [{ parts: [{ text: instruction }, { inlineData: { mimeType: image.type, data: toBase64(bytes) } }] }],
    }),
  });
  if (!answer.ok) throw new Error("provider_status_" + answer.status);
  const data = await answer.json();
  const part = data?.candidates?.[0]?.content?.parts?.find((candidate) => candidate?.inlineData?.data);
  if (!part) throw new Error("provider_empty");
  return { b64: part.inlineData.data, mime: part.inlineData.mimeType ?? "image/png" };
}

async function recordUsed(db, userSub, periodStart) {
  try {
    await db
      .prepare("INSERT INTO usage_counters (user_sub, kind, period_start, used, granted, expires_at) VALUES (?, 'cloud_inpaint', ?, 1, 0, NULL) ON CONFLICT (user_sub, kind, period_start) DO UPDATE SET used = used + 1")
      .bind(userSub, periodStart)
      .run();
  } catch { /* a lost usage row must never lose the visitor's result */ }
}

/** The metered lane's settlement once per terminal task, incl. failures. */
async function settleTrialTask(env, request, task) {
  try {
    const { recordTrialTask } = await import("./trial-task.mjs");
    await recordTrialTask(env.DB, {
      projectId: env.SHIPSITE_PROJECT_ID ?? "",
      production: env.SHIPSITE_ENVIRONMENT === "production",
      realVisitor: true,
      analyticsAllowed: request.headers.get("x-shipsite-probe") !== "1" && !request.headers.get("x-shipsite-qa-visit"),
      access: "paid",
      ...task,
    });
  } catch { /* settlement never breaks the answer */ }
}

async function handleContact(request, env) {
  if (request.method !== "POST") {
    return wantsHtml(request)
      ? humanPage("Message form", "This address stores messages sent from the site's contact form. To write to us, open the contact page and use the form there.")
      : json({ error: "method_not_allowed" }, 405);
  }
  if (!env.DB) return json({ error: "contact_unavailable" }, 503);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  const path = typeof body?.path === "string" && body.path.startsWith("/") ? body.path.slice(0, 512) : "/";
  const emailOk = email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  if (!emailOk || !message || message.length > 5000) return json({ error: "invalid_message" }, 400);
  const visitorKey = visitorKeyForContact(request, env);
  if (visitorKey && !rateLimit("contact:" + visitorKey, 5, 3600e3)) return json({ error: "too_many_messages" }, 429);
  const id = "msg_" + hex(8);
  await env.DB
    .prepare("INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)")
    .bind(id, path, JSON.stringify({ email, message }), new Date().toISOString())
    .run();
  return json({ ok: true });
}

async function handleEvents(request, env, ctx) {
  if (request.method !== "POST") {
    return wantsHtml(request)
      ? humanPage("Site statistics", "This address receives anonymous usage counts from the site's own pages. There is nothing to read here.")
      : json({ error: "method_not_allowed" }, 405);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const name = typeof body?.name === "string" ? body.name : "";
  if (!/^[a-z][a-z0-9_]{0,63}$/.test(name)) return json({ error: "bad_name" }, 400);
  // A payment the page claims is no payment: the reserved names belong to the
  // Worker's own verified settlements, so the browser never gets to store one.
  if (RESERVED_EVENT_NAMES.has(name)) return json({ error: "reserved_name" }, 400);
  const path = typeof body?.path === "string" && body.path.startsWith("/") ? body.path.slice(0, 512) : "/";
  let props = body?.props && typeof body.props === "object" && !Array.isArray(body.props) ? { ...body.props } : {};
  if (request.headers.get("x-shipsite-probe") === "1" || request.headers.get("x-shipsite-qa-visit")) props.probe = 1;
  if (env.SHIPSITE_EVENT_VERSION) props.site_version_id = String(env.SHIPSITE_EVENT_VERSION).slice(0, 128);
  const sid = typeof body?.sid === "string" ? body.sid.slice(0, 128) : "";
  const id = "evs_" + hex(8);
  if (env.DB) {
    const store = env.DB
      .prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, name, path, JSON.stringify(props).slice(0, 4000), new Date().toISOString(), sid)
      .run()
      .catch(() => {});
    if (ctx?.waitUntil) ctx.waitUntil(store);
  }
  return new Response(null, { status: 204 });
}

async function handleUsage(request, env) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const session = await readSession(env, request);
  if (!session) {
    return json({ signed_in: false, tier: "free", kind: "cloud_inpaint", remaining: 0, period_start: null });
  }
  const periodStart = firstOfMonth();
  const remaining = await remainingQuota(env.DB, session.userSub, periodStart);
  return json({
    signed_in: true,
    tier: "free",
    kind: "cloud_inpaint",
    remaining,
    period_start: periodStart,
    email: session.email ?? undefined,
  });
}

async function handleInpaint(request, env, ctx) {
  if (request.method !== "POST") {
    return wantsHtml(request)
      ? humanPage("Cloud fixes", "Cloud AI background fixes belong to the paid plans and run for signed-in buyers. The free editor on this site edits text in your browser, with nothing uploaded.")
      : json({ error: "method_not_allowed" }, 405);
  }
  const session = await readSession(env, request);
  if (!session) return json({ error: "auth_required" }, 401);
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    return json({ error: "gemini_not_connected", detail: "The cloud fix lane is not connected yet. The browser editor keeps working fully." }, 503);
  }
  if (!rateLimit("inpaint:" + session.userSub, 5, 60e3)) {
    return json({ error: "too_many_requests", detail: "Cloud fixes are limited to 5 a minute per account." }, 429);
  }
  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const image = form.get("image");
  if (!(image instanceof File)) return json({ error: "bad_request", detail: "An image file is required." }, 400);
  if (image.size > 20 * 1024 * 1024) return json({ error: "file_too_large", detail: "Images up to 20 MB." }, 413);
  if (!["image/jpeg", "image/png", "image/webp"].includes(image.type)) {
    return json({ error: "unsupported_file_type", detail: "JPEG, PNG or WebP." }, 415);
  }
  let region;
  try {
    region = JSON.parse(String(form.get("region") ?? ""));
  } catch {
    return json({ error: "bad_request", detail: "A region is required." }, 400);
  }
  const prompt = String(form.get("prompt") ?? "").trim();
  if (!prompt || prompt.length > 500) return json({ error: "bad_request", detail: "A replacement instruction up to 500 characters is required." }, 400);
  const regionOk = [region?.x, region?.y, region?.width, region?.height].every((n) => Number.isFinite(n) && n >= 0) && region.width > 0 && region.height > 0;
  if (!regionOk) return json({ error: "bad_request", detail: "The region needs x, y, width and height." }, 400);
  const periodStart = firstOfMonth();
  const remaining = await remainingQuota(env.DB, session.userSub, periodStart);
  if (remaining <= 0) {
    return json({ error: "quota_exhausted", remaining: 0, detail: "Cloud fixes are part of the paid plans. The free editor runs entirely in your browser." }, 402);
  }
  const startedAt = Date.now();
  try {
    const result = await callGemini(apiKey, image, region, prompt);
    const used = await sumUsed(env.DB, session.userSub);
    const left = Math.max(0, remaining - 1);
    ctx?.waitUntil(Promise.all([
      recordUsed(env.DB, session.userSub, periodStart),
      settleTrialTask(env, request, {
        jobId: "inpaint_" + hex(8),
        completedAt: new Date().toISOString(),
        outcome: "ok",
        originalEntitlement: "paid",
        costMicros: 40000,
        usableResult: true,
        freeAllowancePer30d: 0,
        firstHit: false,
        elapsedMs: Date.now() - startedAt,
        usedAfter: used + 1,
        remaining: left,
      }),
    ]));
    return json({ image_b64: result.b64, mime_type: result.mime, remaining: left });
  } catch (error) {
    console.warn("inpaint_failed:" + (error?.message ?? error));
    ctx?.waitUntil(settleTrialTask(env, request, {
      jobId: "inpaint_" + hex(8),
      completedAt: new Date().toISOString(),
      outcome: "error",
      originalEntitlement: "paid",
      costMicros: 0,
      usableResult: false,
      freeAllowancePer30d: 0,
      firstHit: false,
      elapsedMs: Date.now() - startedAt,
    }));
    return json({ error: "inpaint_failed", detail: "The cloud fix failed this time. Nothing was charged or spent." }, 502);
  }
}

const TIER_LIMITS = {
  free: { editor: "full", watermark: false, cloud_inpaint: 0, batch_max_images: 1 },
  pro: { cloud_inpaint_per_month: 30, batch_max_images: 10, priority_queue: true },
  studio: { cloud_inpaint_per_month: 150, batch_max_images: 50, priority_queue: true },
  cloud_pack: { cloud_inpaint_total: 20, expires: false },
};

function planDocument() {
  return {
    currency: "usd",
    paid: false,
    plan: "free",
    limits: TIER_LIMITS.free,
    used: { cloud_inpaint: 0 },
    plans: {
      free: { name: "Free", price_usd: 0, period: null, limits: TIER_LIMITS.free },
      pro: { name: "Pro", price_usd: { monthly: 7, yearly: 70 }, first_month_usd: 2, first_month_note: "first month, new customers once", limits: TIER_LIMITS.pro },
      studio: { name: "Studio", price_usd: { monthly: 19, yearly: 190 }, limits: TIER_LIMITS.studio },
      cloud_pack: { name: "Cloud Pack", price_usd: { one_time: 6 }, limits: TIER_LIMITS.cloud_pack },
    },
  };
}

function payNotConnected() {
  return json({ error: "payments_not_connected", detail: "Payments are not open on this site yet. The editor is free." }, 503);
}

export async function handleSiteApi(request, env, ctx) {
  let pathname = "/";
  try {
    pathname = new URL(request.url).pathname;
  } catch {
    return null;
  }
  if (!pathname.startsWith("/api/")) return null;
  switch (pathname) {
    case "/api/_site/contact":
      return handleContact(request, env);
    case "/api/_site/events":
      return handleEvents(request, env, ctx);
    case "/api/inpaint":
      return handleInpaint(request, env, ctx);
    case "/api/usage":
      return wantsHtml(request)
        ? humanPage("Usage", "This address reports an account's cloud-fix allowance. There are no cloud fixes to report for a browser-only visit.")
        : handleUsage(request, env);
    case "/api/pay/plan":
      return wantsHtml(request)
        ? humanPage("Plans", "The plans and their allowances are listed on the pricing page.")
        : json(planDocument());
    case "/api/pay/status":
      return wantsHtml(request)
        ? humanPage("Payments", "Payments are not open on this site yet. Everything in the editor is free.")
        : json({ keysBound: false, mode: "setup", project: env.SHIPSITE_PROJECT_ID ?? "", products: {} });
    case "/api/pay/checkout":
    case "/api/pay/return":
    case "/api/pay/portal":
      return wantsHtml(request)
        ? humanPage("Payments are not open yet", "This site's editor is free and needs no account. When paid plans open, checkout lives at this address.")
        : payNotConnected();
    case "/api/pay/webhook":
      return request.method === "POST"
        ? json({ error: "payments_not_connected" }, 503)
        : wantsHtml(request)
          ? humanPage("Payments", "Payments are not open on this site yet.")
          : json({ error: "method_not_allowed" }, 405);
    default:
      return null; // unknown /api/* falls through to the asset layer's 404 page
  }
}
