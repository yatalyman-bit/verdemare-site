import { SITE_KINDS, GALLERY_KINDS, isBot, device } from "../../lib/events.js";
import { needBindings } from "../../lib/gallery.js";

// Le pagine (sito e gallery) mandano qui cosa succede, a gruppi: { sid, g?, page?, ref?, via?, ev: [{ k, n? }] }.
// Niente IP salvati: solo tipo di dispositivo e paese (da Cloudflare). I browser automatici non contano.
const gal = new Map();
async function galleryOk(env, id) {
  const m = gal.get(id); if (m && m.t > Date.now()) return m.ok;
  const ok = !!(await env.DB.prepare("SELECT 1 FROM galleries WHERE id = ?").bind(id).first());
  gal.set(id, { ok, t: Date.now() + 60e3 }); if (gal.size > 500) gal.delete(gal.keys().next().value);
  return ok;
}
export async function onRequestPost({ env, request, waitUntil }) {
  const miss = needBindings(env); if (miss) return miss;
  const ua = request.headers.get("user-agent") || "";
  const res = new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  if (isBot(ua)) return res;
  let b; try { const t = await request.text(); if (t.length > 8000) return res; b = JSON.parse(t); } catch { return res; }
  const g = typeof b.g === "string" && /^[A-Za-z0-9]{8,32}$/.test(b.g) ? b.g : null;
  const kinds = g ? GALLERY_KINDS : SITE_KINDS;
  const ev = (Array.isArray(b.ev) ? b.ev : []).slice(0, 60).filter(e => e && kinds.includes(e.k));
  if (!ev.length) return res;
  const work = (async () => {
    if (g && !(await galleryOk(env, g))) return;
    const base = Date.now() - ev.length, dev = device(ua), country = request.cf ? String(request.cf.country || "").slice(0, 2) : null;
    const s = v => v == null ? null : String(v);
    const page = s(b.page) && s(b.page).slice(0, 120), ref = s(b.ref) && s(b.ref).replace(/^https?:\/\//, "").split("/")[0].slice(0, 80);
    const stmt = env.DB.prepare("INSERT INTO events (at, sid, gallery, kind, page, name, dev, country, ref, via) VALUES (?,?,?,?,?,?,?,?,?,?)");
    // un millisecondo di differenza tra gli eventi dello stesso gruppo: nello storico restano nell'ordine in cui sono successi
    await env.DB.batch(ev.map((e, i) => stmt.bind(new Date(base + i).toISOString(), s(b.sid) && s(b.sid).slice(0, 24), g, e.k, s(e.p) ? s(e.p).slice(0, 120) : page, s(e.n) && s(e.n).slice(0, 120), dev, country, ref || null, s(b.via) && s(b.via).slice(0, 80))));
  })().catch(() => {});
  if (waitUntil) waitUntil(work); else await work;
  return res;
}
