import { ensureSchema } from "./access.js";
// Protezione provvisoria di Desk con una password (variabile DESK_PASSWORD su Cloudflare),
// finché non c'è il dominio e Cloudflare Access. Il cookie è una firma della password:
// cambiando la password, tutti i dispositivi devono rientrare.
const COOKIE = "vd_auth";
const enc = new TextEncoder();

async function sign(secret) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode("verdemare-desk-v1"));
  return [...new Uint8Array(mac)].map(b => b.toString(16).padStart(2, "0")).join("");
}
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const readCookie = (req, name) => ((req.headers.get("Cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)")) || [])[1] || "";

export async function passwordOk(request, env) {
  const c = readCookie(request, COOKIE);
  return !!c && same(c, await sign(env.DESK_PASSWORD));
}

const page = (msg = "") => `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Verdemare Studio</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:#edf1f0;color:#16302f;padding:16px}form{background:#fff;padding:28px;border-radius:14px;width:100%;max-width:340px;display:grid;gap:12px;box-shadow:0 4px 20px rgba(0,0,0,.06)}h1{margin:0;font-size:22px}input,button{font:inherit;padding:12px;border-radius:10px;border:1px solid #c9d3d1}button{background:#0d6a70;color:#fff;border:0;font-weight:600}.e{color:#a2361b;margin:0}</style></head>
<body><form method="post" action="/desk/login"><h1>Verdemare Studio</h1>${msg ? `<p class="e">${msg}</p>` : ""}<input type="password" name="password" placeholder="Password" autocomplete="current-password" autofocus required><button>Entra</button></form></body></html>`;

// Log out: cancella l'accesso su questo dispositivo (solo POST, così un link qualsiasi non ti scollega)
export function logoutRoute(request) {
  if (request.method !== "POST") return new Response(null, { status: 303, headers: { Location: "/desk/", "cache-control": "no-store" } });
  return new Response(null, { status: 303, headers: { Location: "/desk/login", "Set-Cookie": `${COOKIE}=; Path=/desk; Max-Age=0; HttpOnly; Secure; SameSite=Strict`, "Clear-Site-Data": '"cache", "storage"', "cache-control": "no-store" } });
}

export async function loginRoute(request, env) {
  const html = (body, status = 200, extra = {}) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "X-Frame-Options": "DENY", "Content-Security-Policy": "frame-ancestors 'none'", ...extra } });
  if (request.method === "POST") {
    // contro chi prova password a raffica (anche in parallelo): oltre 20 errori in 15 minuti, stop per tutti per 15 minuti.
    // Tu resti dentro: il cookie di Studio dura 90 giorni.
    const db = env.DB, since = new Date(Date.now() - 15 * 60e3).toISOString();
    if (db) { try { await ensureSchema(db); const n = await db.prepare("SELECT COUNT(*) AS n FROM login_fail WHERE at > ?").bind(since).first(); if (n && n.n >= 20) return html(page("Troppi tentativi sbagliati. Riprova tra 15 minuti."), 429); } catch {} }
    const form = await request.formData();
    const pw = String(form.get("password") || "");
    if (pw && same(await sign(pw), await sign(env.DESK_PASSWORD))) {
      const cookie = `${COOKIE}=${await sign(env.DESK_PASSWORD)}; Path=/desk; Max-Age=${90 * 86400}; HttpOnly; Secure; SameSite=Strict`;
      return new Response(null, { status: 303, headers: { Location: "/desk/", "Set-Cookie": cookie, "cache-control": "no-store" } });
    }
    if (db) { try { await db.batch([db.prepare("INSERT INTO login_fail (at) VALUES (?)").bind(new Date().toISOString()), db.prepare("DELETE FROM login_fail WHERE at < ?").bind(new Date(Date.now() - 864e5).toISOString())]); } catch {} }
    await new Promise(r => setTimeout(r, 1500)); // rallenta chi prova password a caso
    return html(page("Password sbagliata."), 401);
  }
  return html(page());
}
