// Sconto "torna in acqua": chi ha pagato le foto ha X€ di sconto se prenota una sessione privata entro N giorni.
// Valori in data/site.yaml → returning (euro, days = giorni). 0 = spento.
// Il "biglietto" (back) è il link della sua gallery: privata/sceglie lui = id; open session = id.ordine.codice.
// Il server ricontrolla tutto: gallery pagata, giorni non scaduti, sconto non già usato (prenotazione non annullata).
import { getGallery, getOrder, lastOrder } from "./gallery.js";

export const rule = site => { const r = (site && site.returning) || {}; return { off: Math.max(0, Math.round(+r.euro || 0)), days: Math.max(0, Math.round(+r.days || 0)) }; };

async function start(env, g, order) {
  if (g.kind === "open") return order && order.status === "paid" ? order.paid || null : null;
  if (!g.paid || g.share) return null;
  if (g.paid_at) return g.paid_at;
  const e = await env.DB.prepare("SELECT MIN(at) AS at FROM events WHERE gallery = ? AND kind = 'g_paid'").bind(g.id).first().catch(() => null);
  return (e && e.at) || null;
}

// offerta per la pagina della gallery (g e order già caricati)
export async function offer(env, site, g, order) {
  const { off, days } = rule(site); if (!off || !days) return null;
  const s = await start(env, g, order); if (!s) return null;
  const until = new Date(new Date(s).getTime() + days * 864e5);
  if (!(until > new Date())) return null;
  const token = g.kind === "open" && !g.pick ? `${g.id}.${order.id}.${order.k}` : g.id;
  const used = await env.DB.prepare("SELECT 1 FROM bookings WHERE back = ? AND status != 'cancelled' LIMIT 1").bind(backKey(token)).first().catch(() => null);
  if (used) return null;
  return { off, until: until.toISOString(), token };
}
// chiave salvata nella prenotazione: senza il codice segreto
const backKey = token => token.split(".").slice(0, 2).join(".");

// controllo al momento della prenotazione
export async function check(env, site, token) {
  if (typeof token !== "string" || token.length > 120) return null;
  const [gid, o, k] = token.split(".");
  const g = await getGallery(env, gid); if (!g) return null;
  let order = null;
  if (g.kind === "open") order = g.pick ? await lastOrder(env, g.id) : await getOrder(env, g.id, o, k);
  const of = await offer(env, site, g, order);
  return of ? { ...of, key: backKey(of.token), client: g.client } : null;
}
