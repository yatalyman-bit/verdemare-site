import { json, siteData, needBindings, newId } from "../../../../lib/gallery.js";
import { ensureSchema } from "../../../../lib/access.js";
import { openTotal } from "../../../../lib/openprice.js";

// Ordini delle open session (solo da Studio).
export async function onRequestGet({ env }) {
  if (!env.DB) return json({ error: "Database non collegato." }, 503);
  await ensureSchema(env.DB);
  const { results } = await env.DB.prepare("SELECT o.id, o.gallery, o.k, o.created, o.photos, o.removed, o.total, o.name, o.contact, o.note, o.status, o.paid, o.claimed, o.claimed_how, o.verified, o.gifts, g.client AS gclient, g.title AS gtitle FROM open_orders o LEFT JOIN galleries g ON g.id = o.gallery ORDER BY o.created DESC LIMIT 500").all();
  return json((results || []).map(r => ({ ...r, photos: JSON.parse(r.photos || "[]"), removed: JSON.parse(r.removed || "[]"), gifts: JSON.parse(r.gifts || "[]") })));
}

// PATCH {id, status?: new|paid|cancelled, remove?: [foto], restore?: true, total?: €, gift?: [file]} — togliere/rimettere foto ricalcola il prezzo.
// gift: foto o video regalati, si aggiungono all'ordine senza cambiare il prezzo.
// POST {gallery, total, photos?} — Flavio sblocca a mano (es. ha pagato senza mandare l'ordine): crea un ordine già pagato.
// Senza photos: tutte le foto e i video della gallery. Poi si possono togliere o regalare foto come negli altri ordini.
export async function onRequestPost({ env, request }) {
  const miss = needBindings(env); if (miss) return miss;
  await ensureSchema(env.DB);
  const b = await request.json().catch(() => ({}));
  const g = await env.DB.prepare("SELECT id, client, kind, pick, files FROM galleries WHERE id = ?").bind(String(b.gallery || "")).first();
  if (!g || g.kind !== "open") return json({ error: "Gallery non trovata (serve una open session o una \"sceglie lui\")." }, 404);
  const names = JSON.parse(g.files || "[]").map(f => f.n), photos = Array.isArray(b.photos) ? b.photos.map(String).filter(n => names.includes(n)) : names;
  if (!photos.length) return json({ error: "Nessuna foto." }, 400);
  const id = newId(8), now = new Date().toISOString(), total = Math.max(0, Math.round(+b.total || 0));
  await env.DB.prepare("INSERT INTO open_orders (id, gallery, k, created, photos, total, name, contact, note, status, paid, verified) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind(id, g.id, newId(24), now, JSON.stringify(photos), total, String(b.name || g.client).slice(0, 120), "—", "sbloccato da Studio", "paid", now, now).run();
  if (g.pick) await env.DB.prepare("UPDATE open_orders SET status = 'cancelled', note = ? WHERE gallery = ? AND status = 'new' AND id != ?").bind(`replaced by ${id}`, g.id, id).run();
  return json({ ok: true, id, clean: g.pick === 2 });
}

export async function onRequestPatch({ env, request }) {
  if (!env.DB) return json({ error: "Database non collegato." }, 503);
  let b; try { b = await request.json(); } catch { return json({ error: "JSON non valido." }, 400); }
  const o = await env.DB.prepare("SELECT * FROM open_orders WHERE id = ?").bind(String(b.id || "")).first();
  if (!o) return json({ error: "Ordine non trovato." }, 404);
  let photos = JSON.parse(o.photos || "[]"), removed = JSON.parse(o.removed || "[]"), gifts = JSON.parse(o.gifts || "[]"), total = o.total, status = o.status, paid = o.paid;
  const reprice = async () => { const site = await siteData(env, request.url), paidFor = photos.filter(n => !gifts.includes(n)), nv = paidFor.filter(n => /\.(mp4|mov|m4v)$/i.test(n)).length; total = openTotal(paidFor.length - nv, nv, site.open || {}); };
  if (Array.isArray(b.gift) && b.gift.length) {
    const g = await env.DB.prepare("SELECT files FROM galleries WHERE id = ?").bind(o.gallery).first();
    const names = new Set(JSON.parse((g && g.files) || "[]").map(f => f.n)), add = b.gift.map(String).filter(n => names.has(n) && !photos.includes(n));
    photos = [...photos, ...add]; gifts = [...new Set([...gifts, ...add])];
  }
  if (Array.isArray(b.remove) && b.remove.length) {
    removed = [...new Set([...removed, ...photos.filter(n => b.remove.includes(n))])];
    photos = photos.filter(n => !b.remove.includes(n)); gifts = gifts.filter(n => photos.includes(n));
    await reprice();
  }
  if (b.restore) {   // rimette le foto tolte per sbaglio
    photos = [...photos, ...removed.filter(n => !photos.includes(n))]; removed = [];
    await reprice();
  }
  if ("total" in b) {   // prezzo deciso a mano (sconto, accordo): vale finché non togli o rimetti foto
    const t = Math.round(+b.total);
    if (!(t >= 0 && t <= 100000)) return json({ error: "Prezzo non valido." }, 400);
    total = t;
  }
  if (b.status) {
    if (!["new", "paid", "cancelled"].includes(b.status)) return json({ error: "Stato non valido." }, 400);
    status = b.status; paid = status === "paid" ? (paid || new Date().toISOString()) : null;
  }
  await env.DB.prepare("UPDATE open_orders SET photos = ?, removed = ?, total = ?, status = ?, paid = ?, gifts = ? WHERE id = ?").bind(JSON.stringify(photos), JSON.stringify(removed), total, status, paid, JSON.stringify(gifts), o.id).run();
  return json({ ok: true, photos, removed, total, status, gifts });
}

// DELETE ?id=…  oppure ?cancelled=all — cancella solo ordini ANNULLATI (sono solo righe nel database:
// le foto restano nella gallery, non si tocca niente su R2). Gli ordini pagati non si cancellano mai: sono lo storico dei soldi.
export async function onRequestDelete({ env, request }) {
  if (!env.DB) return json({ error: "Database non collegato." }, 503);
  const u = new URL(request.url), id = u.searchParams.get("id");
  if (u.searchParams.get("cancelled") === "all") {
    const r = await env.DB.prepare("DELETE FROM open_orders WHERE status = 'cancelled'").run();
    return json({ ok: true, deleted: (r.meta && r.meta.changes) || 0 });
  }
  const o = await env.DB.prepare("SELECT status FROM open_orders WHERE id = ?").bind(String(id || "")).first();
  if (!o) return json({ error: "Ordine non trovato." }, 404);
  if (o.status !== "cancelled") return json({ error: "Si possono eliminare solo gli ordini annullati." }, 400);
  await env.DB.prepare("DELETE FROM open_orders WHERE id = ? AND status = 'cancelled'").bind(String(id)).run();
  return json({ ok: true, deleted: 1 });
}
