// Partner (hotel, surf house, planner): chi ti manda clienti prende una percentuale.
// Per non doversi fidare sulla parola, ogni cosa che li riguarda finisce in un REGISTRO che si può solo
// aggiungere (partner_log): nuova prenotazione, sessione fatta, cancellazione, pagamento della commissione.
// Il primo avviso parte DA SOLO nel momento in cui l'ospite prenota (prima che Flavio possa toccare niente),
// per email all'hotel; tutto il registro è anche sulla loro pagina privata /p/<id>/<chiave>.
import { newId } from "./gallery.js";
import { notify } from "./notify.js";

const ACTIVE = ["attivo", "ricorrente"];
const SITE = env => env.SITE_URL || "https://verdemare-site.pages.dev";
const clip = (s, n) => String(s || "").trim().slice(0, n);

export async function partners(env) {
  const row = await env.DB.prepare("SELECT data FROM state WHERE id = 1").first().catch(() => null);
  let all = {}; try { all = row ? (JSON.parse(row.data).partners || {}) : {}; } catch {}
  return all;
}
export const isActive = p => !!p && ACTIVE.includes(p.phase);
export async function activeList(env) {
  const all = await partners(env);
  return Object.values(all).filter(isActive).map(p => ({ id: p.id, name: p.name, zone: p.zone || "" })).sort((a, b) => a.name.localeCompare(b.name));
}

// a chi va la prenotazione: prima il QR (via), poi "Dove alloggi?" scelto dalla lista
export async function attribute(env, b) {
  const all = await partners(env);
  const viaId = b.via && typeof b.via === "object" ? String(b.via.id || "") : "";
  for (const id of [viaId, String(b.stay || "")]) { const p = all[id]; if (isActive(p)) return { p, how: id === viaId ? "QR" : "stay" }; }
  return null;
}

const pctOf = p => Math.max(0, Math.min(50, +p.pct || 15));
const eur = n => (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, "") + "€";
// solo nome e iniziale del cognome: all'hotel basta per riconoscere il suo ospite
export const guest = name => { const w = clip(name, 80).split(/\s+/).filter(Boolean); return w.length > 1 ? `${w[0]} ${w[w.length - 1][0].toUpperCase()}.` : (w[0] || "Guest"); };

export async function key(env, slug) {
  const r = await env.DB.prepare("SELECT k FROM partner_keys WHERE slug = ?").bind(slug).first();
  if (r) return r.k;
  const k = newId(24);
  await env.DB.prepare("INSERT INTO partner_keys (slug, k, created) VALUES (?, ?, ?) ON CONFLICT(slug) DO NOTHING").bind(slug, k, new Date().toISOString()).run();
  return (await env.DB.prepare("SELECT k FROM partner_keys WHERE slug = ?").bind(slug).first()).k;
}
export async function pageUrl(env, slug) { return `${SITE(env)}/p/${slug}/${await key(env, slug)}`; }

async function log(env, slug, booking, kind, label, amount, note = "") {
  await env.DB.prepare("INSERT INTO partner_log (slug, at, booking, kind, label, amount, note) VALUES (?,?,?,?,?,?,?)")
    .bind(slug, new Date().toISOString(), booking || null, kind, clip(label, 200), Math.round((+amount || 0) * 100) / 100, clip(note, 300)).run();
}

// email all'hotel: si attiva con RESEND_KEY + MAIL_FROM (serve un dominio). Senza, non parte e il registro resta.
async function mail(env, ctx, to, subject, text) {
  if (!env.RESEND_KEY || !env.MAIL_FROM || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to || "")) return false;
  const p = fetch(env.MAIL_API || "https://api.resend.com/emails", {   // MAIL_API: solo per le prove
    method: "POST", headers: { authorization: `Bearer ${env.RESEND_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text, ...(env.MAIL_REPLY ? { reply_to: env.MAIL_REPLY } : {}) }),
  }).then(r => r.ok).catch(() => false);
  if (ctx && ctx.waitUntil) ctx.waitUntil(p);
  return p;
}
const sign = "\n\nFlavio · Verdemare\n(This message is sent automatically by the booking system, the moment it happens.)";

// --- gli eventi ---
export async function onNew(env, ctx, bk, att) {
  const { p, how } = att, c = bk.total * pctOf(p) / 100, g = guest(bk.name);
  const label = `${g} · ${bk.group} · ${eur(bk.total)}`;
  await log(env, p.id, bk.id, "new", label, 0, `${how === "QR" ? "from your QR code" : "said they're staying with you"}${bk.dates ? " · in Peniche " + bk.dates : ""}`);
  const url = await pageUrl(env, p.id);
  await mail(env, ctx, p.email, `New booking from your guest ${g}`,
    `Hi ${p.person || p.name},\n\nA guest of yours just booked a surf session${how === "QR" ? " with your QR code" : ""}:\n\n${g} · ${bk.group} · ${eur(bk.total)}${bk.dates ? "\nIn Peniche: " + bk.dates : ""}\nBooking ${bk.id}\n\nWhen the session is done you earn ${eur(c)} (${pctOf(p)}%). If they cancel and I keep the deposit, you get ${pctOf(p)}% of the deposit.\n\nNothing to do on your side. Everything is also on your page: ${url}${sign}`);
  notify(env, ctx, `🏨 ${p.name}: avvisato della prenotazione ${bk.id}`);
}

// cambio di stato fatto da Flavio in Studio (o dal pagamento): scrive il registro e avvisa
export async function onStatus(env, ctx, row, from, to, opts = {}) {
  if (!row.partner || from === to) return;
  const all = await partners(env), p = all[row.partner]; if (!p) return;
  const pct = pctOf(p), g = guest(row.name), d = JSON.parse(row.data || "{}");
  if (to === "confirmed") return log(env, p.id, row.id, "confirmed", `${g} · deposit paid`, 0);
  if (to === "done") {
    const c = row.total * pct / 100;
    await log(env, p.id, row.id, "done", `${g} · ${d.group || "session"} done · ${eur(row.total)}`, c);
    return mail(env, ctx, p.email, `Session done: you earned ${eur(c)}`, `Hi ${p.person || p.name},\n\n${g}'s session is done (${eur(row.total)}). Your commission: ${eur(c)}.\nIt's added to your balance, paid at the end of the month.\n\nYour page: ${await pageUrl(env, p.id)}${sign}`);
  }
  if (to === "cancelled") {
    const kept = from === "confirmed" && opts.kept, c = kept ? row.pay * pct / 100 : 0;
    await log(env, p.id, row.id, "cancelled", `${g} · cancelled${kept ? ` · deposit kept ${eur(row.pay)}` : from === "confirmed" ? " · deposit refunded" : ""}`, c);
    return mail(env, ctx, p.email, kept ? `Booking cancelled: you still earn ${eur(c)}` : `Booking cancelled: ${g}`,
      `Hi ${p.person || p.name},\n\n${g} cancelled the session.\n${kept ? `I kept the deposit (${eur(row.pay)}), so you get ${pct}% of it: ${eur(c)}.` : from === "confirmed" ? "The deposit was refunded, so there's no commission this time." : "No deposit had been paid, so there's no commission this time."}\n\nYour page: ${await pageUrl(env, p.id)}${sign}`);
  }
  if (from === "done" || from === "cancelled") return log(env, p.id, row.id, "reopened", `${g} · booking reopened (${to})`, from === "done" ? -(row.total * pct / 100) : 0, "the previous line no longer counts");
}
export async function onDelete(env, row) { if (row && row.partner) await log(env, row.partner, row.id, "deleted", `${guest(row.name)} · booking deleted by Flavio`, 0, "this line stays on the record"); }

// sessione prenotata a voce o su WhatsApp, registrata da Flavio in Studio: entra nel registro come fatta
export async function manualSession(env, ctx, slug, s) {
  const all = await partners(env), p = all[slug]; if (!p) return null;
  const total = Math.max(0, Math.round(+s.total * 100) / 100), c = total * pctOf(p) / 100, g = guest(s.client || "Guest");
  await log(env, slug, null, "done", `${g} · ${clip(s.label, 60) || "session"} done · ${eur(total)}`, c, `booked by WhatsApp or in person · ${clip(s.date, 10)}`);
  await mail(env, ctx, p.email, `Session done: you earned ${eur(c)}`, `Hi ${p.person || p.name},\n\nA guest of yours (${g}) did a session (${eur(total)}). Your commission: ${eur(c)}.\nIt's added to your balance, paid at the end of the month.\n\nYour page: ${await pageUrl(env, slug)}${sign}`);
  return true;
}
export async function payout(env, ctx, slug, amount, note) {
  const all = await partners(env), p = all[slug]; if (!p) return null;
  await log(env, slug, null, "payout", `Commission paid${note ? " · " + note : ""}`, -Math.abs(amount));
  await mail(env, ctx, p.email, `Commission paid: ${eur(Math.abs(amount))}`, `Hi ${p.person || p.name},\n\nI just paid you ${eur(Math.abs(amount))}${note ? " (" + note + ")" : ""}.\nThe detail is on your page: ${await pageUrl(env, slug)}${sign}`);
  return true;
}

export async function ledger(env, slug) {
  const { results } = await env.DB.prepare("SELECT at, booking, kind, label, amount, note FROM partner_log WHERE slug = ? ORDER BY at DESC, rowid DESC LIMIT 500").bind(slug).all();
  const l = results || [];
  const earned = l.filter(x => x.kind !== "payout").reduce((a, x) => a + x.amount, 0), paid = -l.filter(x => x.kind === "payout").reduce((a, x) => a + x.amount, 0);
  const { results: sc } = await env.DB.prepare("SELECT substr(day,1,7) AS m, SUM(n) AS n FROM clicks WHERE slug = ? GROUP BY m ORDER BY m DESC LIMIT 12").bind(slug).all();
  return { log: l, earned: Math.round(earned * 100) / 100, paid: Math.round(paid * 100) / 100, owed: Math.round((earned - paid) * 100) / 100, scans: sc || [] };
}
