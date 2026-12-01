import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { deepMerge, withDefaults, type PublicVideo, type Variant } from "../../player/src/config";
import { pickWinner, type ArmStats } from "./bandit";

type Env = {
  DB: D1Database;
  BUCKET: R2Bucket;
  ASSETS: Fetcher;
  ADMIN_TOKEN: string;
  /** Signs media URLs. Falls back to ADMIN_TOKEN. */
  SIGNING_SECRET?: string;
  /** Secret in the webhook URL for payment platforms. Falls back to ADMIN_TOKEN. */
  WEBHOOK_KEY?: string;
};
type C = Context<{ Bindings: Env }>;

type VideoRow = {
  id: string;
  title: string;
  status: string;
  duration: number;
  width: number;
  height: number;
  config: string;
  security: string;
  error: string | null;
  created_at: number;
};

type ExperimentRow = {
  id: string;
  video_id: string;
  name: string;
  type: string;
  metric: "play_rate" | "pitch" | "cta" | "conversion";
  variants: string;
  status: "running" | "paused" | "done";
  winner: string | null;
  auto_apply: number;
  min_samples: number;
  created_at: number;
  ended_at: number | null;
};

export type Security = { domains: string[]; blockVpn: boolean };

const app = new Hono<{ Bindings: Env }>();

const ID_RE = /^[a-z0-9]{6,32}$/;
const TOKEN_TTL = 12 * 3600;

function newId(len = 10) {
  const abc = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => abc[b % abc.length]).join("");
}

function security(row: { security?: string }): Security {
  const s = JSON.parse(row.security || "{}");
  return { domains: Array.isArray(s.domains) ? s.domains : [], blockVpn: !!s.blockVpn };
}

function toApi(row: VideoRow) {
  return { ...row, config: withDefaults(JSON.parse(row.config || "{}")), security: security(row) };
}

const CONTENT_TYPES: Record<string, string> = {
  m3u8: "application/vnd.apple.mpegurl",
  ts: "video/mp2t",
  m4s: "video/iso.segment",
  mp4: "video/mp4",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  bin: "application/octet-stream",
};

// ---------- signing ----------

const b64url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function hmac(secret: string, data: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));
}

async function signToken(env: Env, videoId: string) {
  const exp = Math.floor(Date.now() / 1000) + TOKEN_TTL;
  return `${exp}.${await hmac(env.SIGNING_SECRET ?? env.ADMIN_TOKEN, `${videoId}.${exp}`)}`;
}

async function checkToken(env: Env, videoId: string, token: string | undefined) {
  if (!token) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  return sig === (await hmac(env.SIGNING_SECRET ?? env.ADMIN_TOKEN, `${videoId}.${exp}`));
}

// ---------- traffic quality ----------

const BOT_RE = /bot|crawler|spider|crawling|facebookexternalhit|headless|lighthouse|preview|slurp|bingpreview/i;
const DATACENTER_RE =
  /amazon|aws|google cloud|google llc|microsoft|azure|digitalocean|ovh|hetzner|linode|akamai|vultr|choopa|contabo|leaseweb|m247|datacamp|cdn77|oracle|alibaba|tencent|scaleway|hostinger|ionos|nordvpn|expressvpn|surfshark|mullvad|proton|private internet access|cloudflare warp|zenlayer|psychz|quadranet|colocrossing|hostwinds|kamatera|clouvider|g-core|gcore/i;

function isVpn(c: C) {
  const org = (c.req.raw.cf?.asOrganization as string | undefined) ?? "";
  return DATACENTER_RE.test(org);
}

function originAllowed(c: C, sec: Security) {
  if (!sec.domains.length) return true;
  const src = c.req.header("Origin") ?? c.req.header("Referer");
  if (!src) return false;
  let host: string;
  try {
    host = new URL(src).hostname;
  } catch {
    return false;
  }
  if (host === new URL(c.req.url).hostname || host === "localhost" || host === "127.0.0.1") return true;
  return sec.domains.some((d) => {
    const dom = d.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    return dom && (host === dom || host.endsWith(`.${dom}`));
  });
}

// ---------- experiments ----------

type Arms = Record<string, ArmStats>;

async function experimentStats(db: D1Database, exp: ExperimentRow, pitchAt: number): Promise<Arms> {
  const [sessions, conversions] = await db.batch([
    db
      .prepare(
        `SELECT variant_id AS v, COUNT(*) AS loads, SUM(played) AS plays, SUM(cta_clicked) AS clicks,
         SUM(CASE WHEN played = 1 AND max_t >= ? THEN 1 ELSE 0 END) AS pitch, AVG(CASE WHEN played = 1 THEN max_t END) AS avg_watch
         FROM sessions WHERE experiment_id = ? AND vpn = 0 GROUP BY variant_id`,
      )
      .bind(pitchAt, exp.id),
    db
      .prepare(`SELECT variant_id AS v, COUNT(DISTINCT session_id) AS n, SUM(amount) AS revenue FROM conversions WHERE experiment_id = ? GROUP BY variant_id`)
      .bind(exp.id),
  ]);
  const arms: Arms = {};
  const variants = JSON.parse(exp.variants) as Variant[];
  for (const v of variants) arms[v.id] = { loads: 0, plays: 0, clicks: 0, pitch: 0, conversions: 0, revenue: 0, avgWatch: 0 };
  for (const r of sessions.results as { v: string; loads: number; plays: number; clicks: number; pitch: number; avg_watch: number | null }[]) {
    if (!arms[r.v]) continue;
    Object.assign(arms[r.v], { loads: r.loads, plays: r.plays, clicks: r.clicks, pitch: r.pitch, avgWatch: r.avg_watch ?? 0 });
  }
  for (const r of conversions.results as { v: string; n: number; revenue: number }[]) {
    if (!arms[r.v]) continue;
    arms[r.v].conversions = r.n;
    arms[r.v].revenue = r.revenue ?? 0;
  }
  return arms;
}

const weightCache = new Map<string, { at: number; weights: Record<string, number> }>();

/** Returns the traffic split for a running experiment, closing it when a winner is clear. */
async function experimentWeights(env: Env, exp: ExperimentRow, video: VideoRow) {
  const cached = weightCache.get(exp.id);
  if (cached && Date.now() - cached.at < 60_000) return cached.weights;
  const base = withDefaults(JSON.parse(video.config || "{}"));
  const arms = await experimentStats(env.DB, exp, base.pitchAt);
  const result = pickWinner(arms, exp.metric, exp.min_samples);
  if (result.winner && exp.auto_apply) {
    await applyWinner(env, exp, video, result.winner);
    return null;
  }
  weightCache.set(exp.id, { at: Date.now(), weights: result.weights });
  return result.weights;
}

async function applyWinner(env: Env, exp: ExperimentRow, video: VideoRow, winnerId: string) {
  const variants = JSON.parse(exp.variants) as Variant[];
  const winner = variants.find((v) => v.id === winnerId);
  if (!winner) return;
  const stmts = [
    env.DB.prepare("UPDATE experiments SET status = 'done', winner = ?, ended_at = ? WHERE id = ? AND status = 'running'").bind(winnerId, Date.now(), exp.id),
  ];
  // A video winner keeps being served through the experiment; a settings winner becomes the base config.
  if (!winner.videoId) {
    const merged = withDefaults(deepMerge(JSON.parse(video.config || "{}"), winner.patch));
    stmts.push(env.DB.prepare("UPDATE videos SET config = ? WHERE id = ?").bind(JSON.stringify(merged), video.id));
  }
  await env.DB.batch(stmts);
  weightCache.delete(exp.id);
}

// ---------- public: player data ----------

app.use("/v/*", cors({ origin: "*" }));
app.use("/e", cors({ origin: "*" }));
app.use("/c", cors({ origin: "*" }));

app.get("/v/:id/config.json", async (c) => {
  const db = c.env.DB;
  let row = await db.prepare("SELECT * FROM videos WHERE id = ? AND status = 'ready'").bind(c.req.param("id")).first<VideoRow>();
  if (!row) return c.json({ error: "not_found" }, 404);
  const sec = security(row);
  if (!originAllowed(c, sec)) return c.json({ error: "domain_not_allowed" }, 403);
  if (sec.blockVpn && isVpn(c)) return c.json({ error: "blocked" }, 403);

  const media: PublicVideo["media"] = {};
  let experiment: PublicVideo["experiment"] = null;
  const findExperiment = (videoId: string) =>
    db
      .prepare("SELECT * FROM experiments WHERE video_id = ? AND (status = 'running' OR (status = 'done' AND winner IS NOT NULL)) ORDER BY created_at DESC LIMIT 1")
      .bind(videoId)
      .first<ExperimentRow>();
  let exp = await findExperiment(row.id);
  let running = exp?.status === "running" ? await experimentWeights(c.env, exp, row) : null;
  if (exp?.status === "running" && !running) {
    // This request closed the test: serve the updated config and experiment state.
    row = (await db.prepare("SELECT * FROM videos WHERE id = ?").bind(row.id).first<VideoRow>())!;
    exp = await findExperiment(row.id);
    running = null;
  }
  if (exp) {
    const variants = JSON.parse(exp.variants) as Variant[];
    const weights: Record<string, number> =
      exp.status === "running" && running ? running : Object.fromEntries(variants.map((v) => [v.id, v.id === exp!.winner ? 1 : 0]));
    // A finished settings test was merged into the base config: nothing left to serve.
    const winner = variants.find((v) => v.id === exp.winner);
    if ((exp.status === "running" && running) || winner?.videoId) {
      experiment = { id: exp.id, variants: variants.map((v) => ({ ...v, weight: weights[v.id] ?? 0 })) };
      const others = [...new Set(variants.map((v) => v.videoId).filter((v): v is string => !!v && v !== row.id))];
      for (const vid of others) {
        const m = await db.prepare("SELECT id, duration, width, height FROM videos WHERE id = ? AND status = 'ready'").bind(vid).first<VideoRow>();
        if (m) media[m.id] = { duration: m.duration, width: m.width, height: m.height, token: await signToken(c.env, m.id) };
      }
    }
  }

  const body: PublicVideo = {
    id: row.id,
    title: row.title,
    duration: row.duration,
    width: row.width,
    height: row.height,
    config: withDefaults(JSON.parse(row.config || "{}")),
    token: await signToken(c.env, row.id),
    experiment,
    media,
  };
  return c.json(body, 200, { "Cache-Control": "private, no-store" });
});

// Key for AES-128 encrypted HLS. Needs a valid token and an allowed page.
app.get("/v/:id/key", async (c) => {
  const id = c.req.param("id");
  if (!(await checkToken(c.env, id, c.req.query("t")))) return c.body(null, 403);
  const row = await c.env.DB.prepare("SELECT security FROM videos WHERE id = ?").bind(id).first<{ security: string }>();
  if (row && !originAllowed(c, security(row))) return c.body(null, 403);
  const obj = await c.env.BUCKET.get(`v/${id}/key.bin`);
  if (!obj) return c.notFound();
  return new Response(obj.body, {
    headers: { "Content-Type": "application/octet-stream", "Cache-Control": "private, no-store", "Access-Control-Allow-Origin": "*" },
  });
});

app.get("/v/:id/*", async (c) => {
  const id = c.req.param("id");
  const rest = c.req.path.slice(`/v/${id}/`.length);
  if (!ID_RE.test(id) || rest.includes("..") || rest === "key.bin") return c.notFound();
  const ext = rest.split(".").pop() ?? "";
  const isPublic = rest === "poster.jpg" || rest.startsWith("assets/");
  const token = c.req.query("t");
  if (!isPublic && !(await checkToken(c.env, id, token))) return c.body("Forbidden", 403);

  const obj = await c.env.BUCKET.get(`v/${id}/${rest}`);
  if (!obj) return c.notFound();
  const headers = {
    "Content-Type": CONTENT_TYPES[ext] ?? "application/octet-stream",
    "Access-Control-Allow-Origin": "*",
  };

  if (ext === "m3u8") {
    // Carry the token to every segment and key URI so they stay protected.
    const text = await obj.text();
    const signed = text
      .split("\n")
      .map((line) => {
        const l = line.trim();
        if (!l) return line;
        if (l.startsWith("#EXT-X-KEY") || l.startsWith("#EXT-X-MAP")) return line.replace(/URI="([^"]+)"/, (_, u) => `URI="${u}${u.includes("?") ? "&" : "?"}t=${token}"`);
        if (l.startsWith("#")) return line;
        return `${l}${l.includes("?") ? "&" : "?"}t=${token}`;
      })
      .join("\n");
    return new Response(signed, { headers: { ...headers, "Cache-Control": "private, max-age=60" } });
  }
  // Each upload gets a new id, so media never changes. The token in the URL varies, so
  // browser caching still works per token; edge caching would need a custom cache key.
  return new Response(obj.body, { headers: { ...headers, "Cache-Control": "public, max-age=31536000, immutable" } });
});

// Standalone test landing: /p/:id
app.get("/p/:id", async (c) => {
  const id = c.req.param("id");
  if (!ID_RE.test(id)) return c.notFound();
  const row = await c.env.DB.prepare("SELECT title FROM videos WHERE id = ?").bind(id).first<{ title: string }>();
  if (!row) return c.notFound();
  const title = row.title.replace(/[<>&"]/g, "");
  return c.html(`<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{margin:0;background:#f4f4f5;color:#111;font:16px/1.5 system-ui,sans-serif}
main{max-width:860px;margin:0 auto;padding:24px 16px}h1{font-size:clamp(20px,4vw,30px);text-align:center;margin:8px 0 20px}
.oferta{display:none;margin-top:32px;padding:24px;border-radius:12px;background:#fff;text-align:center}
.filler{height:120vh}</style>
</head><body><main><h1>${title}</h1>
<vsl-player video="${id}"></vsl-player>
<section class="oferta" id="oferta"><h2>Sección oculta de la oferta</h2><p>Se muestra con un CTA "Mostrar elementos" usando el selector <code>.oferta</code>.</p></section>
<div class="filler"></div>
<script src="/player.js" async></script></main></body></html>`);
});

// ---------- public: event collector ----------

type EventBody = { v: string; s: string; u: string; e: string; t?: number; x?: string; va?: string };

function device(ua: string) {
  if (/iPad|Tablet/i.test(ua)) return "tablet";
  if (/Mobi|Android|iPhone/i.test(ua)) return "mobile";
  return "desktop";
}

function browser(ua: string) {
  if (/Instagram/i.test(ua)) return "Instagram";
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return "Facebook";
  if (/TikTok|musical_ly|BytedanceWebview/i.test(ua)) return "TikTok";
  if (/Edg\//i.test(ua)) return "Edge";
  if (/OPR\//i.test(ua)) return "Opera";
  if (/SamsungBrowser/i.test(ua)) return "Samsung";
  if (/CriOS|Chrome\//i.test(ua)) return "Chrome";
  if (/FxiOS|Firefox\//i.test(ua)) return "Firefox";
  if (/Safari\//i.test(ua)) return "Safari";
  return "Otro";
}

const OPT_ID = /^[a-z0-9]{1,32}$/;

app.post("/e", async (c) => {
  let b: EventBody;
  try {
    // sendBeacon posts text/plain to avoid a CORS preflight.
    b = JSON.parse(await c.req.text());
  } catch {
    return c.body(null, 400);
  }
  if (!ID_RE.test(b.v ?? "") || !ID_RE.test(b.s ?? "") || !ID_RE.test(b.u ?? "")) return c.body(null, 400);
  const ua = c.req.header("User-Agent") ?? "";
  if (BOT_RE.test(ua)) return c.body(null, 204);
  const t = Math.max(0, Math.min(Number(b.t) || 0, 86400));
  const db = c.env.DB;

  switch (b.e) {
    case "load": {
      const country = (c.req.raw.cf?.country as string | undefined) ?? "??";
      const x = b.x && OPT_ID.test(b.x) ? b.x : null;
      const va = b.va && OPT_ID.test(b.va) ? b.va : null;
      await db
        .prepare(
          "INSERT OR IGNORE INTO sessions (id, video_id, visitor_id, created_at, country, device, browser, experiment_id, variant_id, vpn) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(b.s, b.v, b.u, Date.now(), country, device(ua), browser(ua), x, va, isVpn(c) ? 1 : 0)
        .run();
      break;
    }
    case "play":
      await db.prepare("UPDATE sessions SET played = 1, max_t = MAX(max_t, ?) WHERE id = ? AND video_id = ?").bind(t, b.s, b.v).run();
      break;
    case "hb":
      await db.prepare("UPDATE sessions SET max_t = MAX(max_t, ?) WHERE id = ? AND video_id = ? AND played = 1").bind(t, b.s, b.v).run();
      break;
    case "cta":
      await db.prepare("UPDATE sessions SET cta_clicked = 1 WHERE id = ? AND video_id = ?").bind(b.s, b.v).run();
      break;
    case "end":
      await db.prepare("UPDATE sessions SET ended = 1, max_t = MAX(max_t, ?) WHERE id = ? AND video_id = ? AND played = 1").bind(t, b.s, b.v).run();
      break;
    default:
      return c.body(null, 400);
  }
  return c.body(null, 204);
});

// ---------- conversions ----------

type SessionRef = { id: string; video_id: string; visitor_id: string; experiment_id: string | null; variant_id: string | null };

async function recordConversion(
  db: D1Database,
  platform: string,
  order: string,
  sessionId: string | null,
  amount: number,
  currency: string,
  fallback?: { video?: string; visitor?: string },
) {
  let s: SessionRef | null = null;
  if (sessionId && ID_RE.test(sessionId)) {
    s = await db.prepare("SELECT id, video_id, visitor_id, experiment_id, variant_id FROM sessions WHERE id = ?").bind(sessionId).first<SessionRef>();
  }
  await db
    .prepare(
      "INSERT OR IGNORE INTO conversions (id, video_id, session_id, visitor_id, experiment_id, variant_id, amount, currency, platform, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      `${platform}:${order}`.slice(0, 200),
      s?.video_id ?? fallback?.video ?? null,
      s?.id ?? null,
      s?.visitor_id ?? fallback?.visitor ?? null,
      s?.experiment_id ?? null,
      s?.variant_id ?? null,
      Number.isFinite(amount) ? amount : 0,
      (currency || "USD").toUpperCase().slice(0, 8),
      platform,
      Date.now(),
    )
    .run();
  return !!s;
}

// Thank-you page pixel (window.vslConversion in player.js).
app.post("/c", async (c) => {
  let b: { s?: string; v?: string; u?: string; amount?: number; currency?: string; order?: string };
  try {
    b = JSON.parse(await c.req.text());
  } catch {
    return c.body(null, 400);
  }
  if (!b.s || !ID_RE.test(b.s)) return c.body(null, 400);
  const order = b.order ? String(b.order).slice(0, 100) : `${b.s}`;
  await recordConversion(c.env.DB, "pixel", order, b.s, Number(b.amount) || 0, b.currency ?? "USD", { video: b.v, visitor: b.u });
  return c.body(null, 204);
});

function get(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), obj);
}

function sessionFromRef(ref: unknown) {
  const s = typeof ref === "string" ? ref : "";
  const m = /vsl_([a-z0-9]{6,32})/.exec(s);
  return m ? m[1] : ID_RE.test(s) ? s : null;
}

// Payment platform webhooks: POST /hooks/<platform>?key=<WEBHOOK_KEY>
app.post("/hooks/:platform", async (c) => {
  if (c.req.query("key") !== (c.env.WEBHOOK_KEY ?? c.env.ADMIN_TOKEN)) return c.json({ error: "unauthorized" }, 401);
  const platform = c.req.param("platform");
  const raw = await c.req.text();
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    body = Object.fromEntries(new URLSearchParams(raw));
  }

  let paid = false;
  let ref: unknown;
  let amount = 0;
  let currency = "USD";
  let order = "";

  switch (platform) {
    case "hotmart": {
      const event = String(get(body, "event") ?? "");
      paid = ["PURCHASE_APPROVED", "PURCHASE_COMPLETE"].includes(event);
      ref = get(body, "data.purchase.origin.sck") ?? get(body, "data.purchase.origin.src");
      amount = Number(get(body, "data.purchase.price.value") ?? get(body, "data.purchase.full_price.value") ?? 0);
      currency = String(get(body, "data.purchase.price.currency_value") ?? "BRL");
      order = String(get(body, "data.purchase.transaction") ?? "");
      break;
    }
    case "kiwify": {
      paid = String(get(body, "order_status") ?? "").toLowerCase() === "paid";
      ref = get(body, "TrackingParameters.sck") ?? get(body, "TrackingParameters.src") ?? get(body, "TrackingParameters.utm_content");
      const cents = Number(get(body, "Commissions.charge_amount") ?? get(body, "Commissions.product_base_price") ?? 0);
      amount = cents / 100;
      currency = String(get(body, "Commissions.currency") ?? get(body, "Commissions.product_base_price_currency") ?? "BRL");
      order = String(get(body, "order_id") ?? get(body, "order_ref") ?? "");
      break;
    }
    case "stripe": {
      paid = get(body, "type") === "checkout.session.completed" && get(body, "data.object.payment_status") !== "unpaid";
      ref = get(body, "data.object.client_reference_id");
      amount = Number(get(body, "data.object.amount_total") ?? 0) / 100;
      currency = String(get(body, "data.object.currency") ?? "usd");
      order = String(get(body, "data.object.id") ?? "");
      break;
    }
    default: {
      // Generic: { session | sck, amount, currency, order_id, status? }
      const status = String(get(body, "status") ?? "paid").toLowerCase();
      paid = ["paid", "approved", "complete", "completed"].includes(status);
      ref = get(body, "session") ?? get(body, "sck") ?? get(body, "vsl");
      amount = Number(get(body, "amount") ?? 0);
      currency = String(get(body, "currency") ?? "USD");
      order = String(get(body, "order_id") ?? get(body, "order") ?? "");
    }
  }

  if (!paid) return c.json({ ok: true, ignored: true });
  if (!order) order = crypto.randomUUID();
  const matched = await recordConversion(c.env.DB, platform, order, sessionFromRef(ref), amount, currency);
  return c.json({ ok: true, matched });
});

// ---------- admin API (used by the local panel and the mobile app) ----------

app.use("/api/*", async (c, next) => {
  if (c.req.header("Authorization") !== `Bearer ${c.env.ADMIN_TOKEN}`) return c.json({ error: "unauthorized" }, 401);
  await next();
});

app.get("/api/videos", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT * FROM videos ORDER BY created_at DESC").all<VideoRow>();
  return c.json(results.map(toApi));
});

app.post("/api/videos", async (c) => {
  const { title } = await c.req.json<{ title?: string }>();
  const id = newId();
  await c.env.DB.prepare("INSERT INTO videos (id, title, created_at) VALUES (?, ?, ?)").bind(id, (title || "Sin título").slice(0, 200), Date.now()).run();
  return c.json({ id }, 201);
});

app.get("/api/videos/:id", async (c) => {
  const row = await c.env.DB.prepare("SELECT * FROM videos WHERE id = ?").bind(c.req.param("id")).first<VideoRow>();
  return row ? c.json(toApi(row)) : c.json({ error: "not_found" }, 404);
});

const EDITABLE = ["title", "status", "duration", "width", "height", "error", "config", "security"] as const;

app.patch("/api/videos/:id", async (c) => {
  const body = await c.req.json<Record<string, unknown>>();
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const key of EDITABLE) {
    if (!(key in body)) continue;
    sets.push(`${key} = ?`);
    if (key === "config") values.push(JSON.stringify(withDefaults(body.config)));
    else if (key === "security") values.push(JSON.stringify(security({ security: JSON.stringify(body.security ?? {}) })));
    else values.push(body[key]);
  }
  if (!sets.length) return c.json({ error: "nothing_to_update" }, 400);
  await c.env.DB.prepare(`UPDATE videos SET ${sets.join(", ")} WHERE id = ?`).bind(...values, c.req.param("id")).run();
  return c.json({ ok: true });
});

app.delete("/api/videos/:id", async (c) => {
  const id = c.req.param("id");
  if (!ID_RE.test(id)) return c.notFound();
  let cursor: string | undefined;
  do {
    const list = await c.env.BUCKET.list({ prefix: `v/${id}/`, cursor });
    if (list.objects.length) await c.env.BUCKET.delete(list.objects.map((o) => o.key));
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM sessions WHERE video_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM experiments WHERE video_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM videos WHERE id = ?").bind(id),
  ]);
  return c.json({ ok: true });
});

app.put("/api/videos/:id/files/*", async (c) => {
  const id = c.req.param("id");
  const rest = c.req.path.slice(`/api/videos/${id}/files/`.length);
  if (!ID_RE.test(id) || !rest || rest.includes("..")) return c.json({ error: "bad_path" }, 400);
  const ext = rest.split(".").pop()?.toLowerCase() ?? "";
  if (rest.startsWith("assets/") && !["jpg", "jpeg", "png", "gif", "webp"].includes(ext)) return c.json({ error: "bad_type" }, 400);
  await c.env.BUCKET.put(`v/${id}/${rest}`, c.req.raw.body, {
    httpMetadata: { contentType: CONTENT_TYPES[ext] ?? "application/octet-stream" },
  });
  return c.json({ ok: true, url: `${new URL(c.req.url).origin}/v/${id}/${rest}` });
});

// ---- stats ----

function filtersSql(q: Record<string, string>, prefix = "") {
  let where = "";
  const args: unknown[] = [];
  for (const key of ["country", "device", "browser", "experiment_id", "variant_id"] as const) {
    if (q[key]) {
      where += ` AND ${prefix}${key} = ?`;
      args.push(q[key]);
    }
  }
  if (q.vpn !== "1") where += ` AND ${prefix}vpn = 0`;
  return { where, args };
}

app.get("/api/videos/:id/stats", async (c) => {
  const id = c.req.param("id");
  const q = c.req.query();
  const now = Date.now();
  const from = Number(q.from) || now - 30 * 86400_000;
  const to = Number(q.to) || now;

  const video = await c.env.DB.prepare("SELECT duration, config FROM videos WHERE id = ?").bind(id).first<{ duration: number; config: string }>();
  if (!video) return c.json({ error: "not_found" }, 404);
  const duration = Math.max(1, Math.round(video.duration));
  const pitchAt = withDefaults(JSON.parse(video.config || "{}")).pitchAt;

  const f = filtersSql(q);
  const where = `video_id = ? AND created_at BETWEEN ? AND ?${f.where}`;
  const args: unknown[] = [id, from, to, ...f.args];
  // Conversions are joined to their session so the same filters apply.
  const DIMS = ["country", "device", "browser", "experiment_id", "variant_id"] as const;
  let convWhere = "cv.video_id = ? AND cv.created_at BETWEEN ? AND ?";
  const convArgs: unknown[] = [id, from, to];
  if (DIMS.some((k) => q[k])) {
    convWhere += " AND s.id IS NOT NULL";
    for (const k of DIMS) if (q[k]) (convWhere += ` AND s.${k} = ?`), convArgs.push(q[k]);
  }
  if (q.vpn !== "1") convWhere += " AND COALESCE(s.vpn, 0) = 0";

  const db = c.env.DB;
  const [summary, buckets, countries, devices, browsers, daily, conv, convDaily] = await db.batch([
    db
      .prepare(
        `SELECT COUNT(*) AS loads, COALESCE(SUM(played),0) AS plays, COALESCE(SUM(cta_clicked),0) AS clicks,
         COALESCE(SUM(ended),0) AS ends, COUNT(DISTINCT visitor_id) AS visitors,
         COALESCE(SUM(CASE WHEN played = 1 AND max_t >= ? THEN 1 ELSE 0 END),0) AS pitch,
         AVG(CASE WHEN played = 1 THEN MIN(max_t, ?) END) AS avg_watch
         FROM sessions WHERE ${where}`,
      )
      .bind(pitchAt, duration, ...args),
    db.prepare(`SELECT CAST(MIN(max_t, ?) AS INTEGER) AS s, COUNT(*) AS n FROM sessions WHERE ${where} AND played = 1 GROUP BY s`).bind(duration, ...args),
    db.prepare(breakdown("country", where)).bind(...args),
    db.prepare(breakdown("device", where)).bind(...args),
    db.prepare(breakdown("browser", where)).bind(...args),
    db
      .prepare(`SELECT date(created_at / 1000, 'unixepoch') AS day, COUNT(*) AS loads, SUM(played) AS plays FROM sessions WHERE ${where} GROUP BY day ORDER BY day`)
      .bind(...args),
    db
      .prepare(
        `SELECT COUNT(*) AS conversions, COALESCE(SUM(cv.amount),0) AS revenue, MAX(cv.currency) AS currency
         FROM conversions cv LEFT JOIN sessions s ON s.id = cv.session_id WHERE ${convWhere}`,
      )
      .bind(...convArgs),
    db
      .prepare(
        `SELECT date(cv.created_at / 1000, 'unixepoch') AS day, COUNT(*) AS conversions, SUM(cv.amount) AS revenue
         FROM conversions cv LEFT JOIN sessions s ON s.id = cv.session_id WHERE ${convWhere} GROUP BY day`,
      )
      .bind(...convArgs),
  ]);

  // Retention: share of plays that reached second s (cumulative from the end).
  const counts = new Array<number>(duration + 1).fill(0);
  for (const r of buckets.results as { s: number; n: number }[]) counts[Math.min(r.s, duration)] += r.n;
  const plays = (summary.results[0] as { plays: number }).plays;
  const reached = new Array<number>(duration + 1).fill(0);
  let acc = 0;
  for (let s = duration; s >= 0; s--) {
    acc += counts[s];
    reached[s] = acc;
  }
  const step = Math.max(1, Math.ceil(duration / 600));
  const retention: { t: number; pct: number }[] = [];
  for (let s = 0; s <= duration; s += step) retention.push({ t: s, pct: plays ? reached[s] / plays : 0 });

  // Biggest drop-offs over 5% windows of the video: where to place hooks.
  const win = Math.max(2, Math.round(duration * 0.05));
  const drops: { t: number; drop: number }[] = [];
  if (plays) {
    for (let s = Math.max(3, Math.round(duration * 0.02)); s + win <= duration; s += Math.max(1, Math.floor(win / 2))) {
      drops.push({ t: s, drop: (reached[s] - reached[s + win]) / plays });
    }
    drops.sort((a, b) => b.drop - a.drop);
  }
  const topDrops: typeof drops = [];
  for (const d of drops) {
    if (topDrops.length >= 3 || d.drop < 0.01) break;
    if (topDrops.every((x) => Math.abs(x.t - d.t) > win)) topDrops.push(d);
  }

  const convByDay = new Map((convDaily.results as { day: string; conversions: number; revenue: number }[]).map((r) => [r.day, r]));
  return c.json({
    duration,
    pitchAt,
    from,
    to,
    summary: { ...(summary.results[0] as object), ...(conv.results[0] as object) },
    retention,
    drops: topDrops.sort((a, b) => a.t - b.t),
    countries: countries.results,
    devices: devices.results,
    browsers: browsers.results,
    daily: (daily.results as { day: string; loads: number; plays: number }[]).map((d) => ({
      ...d,
      conversions: convByDay.get(d.day)?.conversions ?? 0,
      revenue: convByDay.get(d.day)?.revenue ?? 0,
    })),
  });
});

function breakdown(col: string, where: string) {
  return `SELECT ${col} AS key, COUNT(*) AS loads, SUM(played) AS plays, SUM(cta_clicked) AS clicks
          FROM sessions WHERE ${where} GROUP BY ${col} ORDER BY loads DESC LIMIT 25`;
}

// Ranking of all videos over a period.
app.get("/api/overview", async (c) => {
  const q = c.req.query();
  const now = Date.now();
  const from = Number(q.from) || now - 7 * 86400_000;
  const to = Number(q.to) || now;
  const db = c.env.DB;
  const [s, cv] = await db.batch([
    db
      .prepare(
        `SELECT video_id AS id, COUNT(*) AS loads, SUM(played) AS plays, SUM(cta_clicked) AS clicks
         FROM sessions WHERE created_at BETWEEN ? AND ? AND vpn = 0 GROUP BY video_id`,
      )
      .bind(from, to),
    db
      .prepare(`SELECT video_id AS id, COUNT(*) AS conversions, SUM(amount) AS revenue, MAX(currency) AS currency FROM conversions WHERE created_at BETWEEN ? AND ? GROUP BY video_id`)
      .bind(from, to),
  ]);
  const out: Record<string, Record<string, unknown>> = {};
  for (const r of s.results as { id: string }[]) out[r.id] = { ...r, conversions: 0, revenue: 0 };
  for (const r of cv.results as { id: string }[]) out[r.id] = { loads: 0, plays: 0, clicks: 0, ...out[r.id], ...r };
  return c.json({ from, to, videos: out });
});

// ---- experiments ----

app.get("/api/videos/:id/experiments", async (c) => {
  const id = c.req.param("id");
  const video = await c.env.DB.prepare("SELECT * FROM videos WHERE id = ?").bind(id).first<VideoRow>();
  if (!video) return c.json({ error: "not_found" }, 404);
  const { results } = await c.env.DB.prepare("SELECT * FROM experiments WHERE video_id = ? ORDER BY created_at DESC").bind(id).all<ExperimentRow>();
  const pitchAt = withDefaults(JSON.parse(video.config || "{}")).pitchAt;
  const out = [];
  for (const e of results) {
    const arms = await experimentStats(c.env.DB, e, pitchAt);
    const result = pickWinner(arms, e.metric, e.min_samples);
    out.push({ ...e, variants: JSON.parse(e.variants), auto_apply: !!e.auto_apply, arms, probabilities: result.probabilities, leader: result.leader });
  }
  return c.json(out);
});

app.post("/api/videos/:id/experiments", async (c) => {
  const id = c.req.param("id");
  const b = await c.req.json<{ name: string; type: string; metric: string; variants: Variant[]; auto_apply?: boolean; min_samples?: number }>();
  if (!Array.isArray(b.variants) || b.variants.length < 2) return c.json({ error: "Se necesitan al menos 2 variantes" }, 400);
  if (!["play_rate", "pitch", "cta", "conversion"].includes(b.metric)) return c.json({ error: "Métrica inválida" }, 400);
  const variants = b.variants.map((v, i) => ({ id: OPT_ID.test(v.id ?? "") ? v.id : `v${i}`, name: String(v.name || `Variante ${i + 1}`).slice(0, 80), patch: v.patch ?? {}, videoId: v.videoId || undefined }));
  // Only one experiment runs per video at a time.
  await c.env.DB.prepare("UPDATE experiments SET status = 'done', ended_at = ? WHERE video_id = ? AND status IN ('running','paused')").bind(Date.now(), id).run();
  const expId = newId(8);
  await c.env.DB.prepare(
    "INSERT INTO experiments (id, video_id, name, type, metric, variants, auto_apply, min_samples, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(expId, id, (b.name || "Experimento").slice(0, 120), b.type || "custom", b.metric, JSON.stringify(variants), b.auto_apply === false ? 0 : 1, Math.max(50, Math.min(100000, b.min_samples ?? 300)), Date.now())
    .run();
  return c.json({ id: expId }, 201);
});

// Stop, or pick a winner by hand.
app.patch("/api/experiments/:id", async (c) => {
  const b = await c.req.json<{ action: "stop" | "winner"; winner?: string }>();
  const exp = await c.env.DB.prepare("SELECT * FROM experiments WHERE id = ?").bind(c.req.param("id")).first<ExperimentRow>();
  if (!exp) return c.json({ error: "not_found" }, 404);
  if (b.action === "winner" && b.winner) {
    const video = await c.env.DB.prepare("SELECT * FROM videos WHERE id = ?").bind(exp.video_id).first<VideoRow>();
    if (!video) return c.json({ error: "not_found" }, 404);
    await c.env.DB.prepare("UPDATE experiments SET status = 'running' WHERE id = ?").bind(exp.id).run();
    await applyWinner(c.env, { ...exp, status: "running" }, video, b.winner);
  } else {
    await c.env.DB.prepare("UPDATE experiments SET status = 'done', ended_at = ? WHERE id = ?").bind(Date.now(), exp.id).run();
  }
  weightCache.delete(exp.id);
  return c.json({ ok: true });
});

app.delete("/api/experiments/:id", async (c) => {
  await c.env.DB.prepare("DELETE FROM experiments WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});

app.get("/api/videos/:id/conversions", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT * FROM conversions WHERE video_id = ? ORDER BY created_at DESC LIMIT 100").bind(c.req.param("id")).all();
  return c.json(results);
});

export default app;
