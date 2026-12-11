import { json, newId, siteData } from "../../../lib/gallery.js";
import { ensureSchema } from "../../../lib/access.js";
import { quote } from "../../../lib/booking.js";
import { notify } from "../../../lib/notify.js";
import { check as backCheck } from "../../../lib/returning.js";
import { attribute, onNew } from "../../../lib/partners.js";

const clip = (v, n) => String(v ?? "").trim().slice(0, n);
const day = v => (/^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : "");

// Nuova prenotazione (kind "session": acconto 50%) o buono regalo (kind "gift": si paga tutto).
export async function onRequestPost(ctx) {
  const { env, request } = ctx;
  if (!env.DB) return json({ error: "Not available." }, 503);
  const text = await request.text();
  if (text.length > 8000) return json({ error: "Too large." }, 413);
  let b; try { b = JSON.parse(text); } catch { return json({ error: "Invalid request." }, 400); }
  if (b.website) return json({ ok: true, id: "x", k: "x" });   // trappola per i bot
  const gift = b.kind === "gift";
  const site = await siteData(env, request.url);
  const q = quote(site.prices, b, gift);
  if (!q) return json({ error: "Please choose a session." }, 400);
  const name = clip(b.name, 120), contact = clip(b.contact, 160), note = clip(b.note, 600);
  if (!name || contact.length < 5) return json({ error: gift ? "Please add your name and your email or WhatsApp." : "Please add your name and your WhatsApp number or email." }, 400);
  const data = { ...q };
  let dates = "", back = null;
  await ensureSchema(env.DB);
  // contro chi riempie Studio e le notifiche di prenotazioni finte: più di 15 in 10 minuti non è gente vera
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM bookings WHERE created > ?").bind(new Date(Date.now() - 10 * 60e3).toISOString()).first().catch(() => null);
  if (recent && recent.n >= 15) return json({ error: "Too many bookings right now. Please try again in a few minutes, or message me on WhatsApp." }, 429);
  if (!gift && b.back) {   // sconto "torna in acqua": vale solo se il server lo ritrova valido
    back = await backCheck(env, site, b.back);
    if (back) { const off = Math.min(back.off, q.total); q.lines.push([`Welcome back (${back.client})`, -off]); q.total -= off; q.pay = Math.ceil(q.total / 2); Object.assign(data, q, { back: back.key }); }
  }
  if (gift) {
    data.to = clip(b.to, 80); data.msg = clip(b.msg, 140);
    if (!data.to) return json({ error: "Who is the voucher for?" }, 400);
  } else {
    const from = day(b.from), to = day(b.to);
    dates = from ? (to && to !== from ? `${from} → ${to}` : from) : "";
  }
  const via = b.via && typeof b.via === "object" ? clip(b.via.n, 80) + (b.via.id ? ` (${clip(b.via.id, 60)})` : "") : "";
  const att = await attribute(env, b).catch(() => null);   // ospite di un partner? (QR o "Dove alloggi?")
  if (att) data.partner_name = att.p.name;
  const id = newId(6).toUpperCase(), k = newId(24);
  await env.DB.prepare("INSERT INTO bookings (id, k, created, kind, data, total, pay, name, contact, dates, note, via, back, partner) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind(id, k, new Date().toISOString(), gift ? "gift" : "session", JSON.stringify(data), q.total, q.pay, name, contact, dates, note, via, back ? back.key : null, att ? att.p.id : null).run();
  if (att) await onNew(env, ctx, { id, name, group: q.group, total: q.total, dates }, att).catch(() => {});   // l'hotel lo sa subito, da solo
  notify(env, ctx, gift
    ? `🎁 Buono regalo ${id}: ${name} per ${data.to} · ${q.group} · ${q.lines[0][0]} · ${q.total}€ (da pagare ora)`
    : `📅 Prenotazione ${id}: ${name} · ${q.group} · ${q.lines.map(l => l[0]).join(", ")} · ${q.total}€, acconto ${q.pay}€${back ? " · 🔁 cliente che torna (sconto " + (back.off) + "€)" : ""}${dates ? " · " + dates : ""}${via ? " · via " + via : ""}${att && att.how === "stay" ? " · alloggia da " + att.p.name : ""}`);
  return json({ ok: true, id, k, total: q.total, pay: q.pay, lines: q.lines, group: q.group, partner: att ? att.p.name : "" });
}
