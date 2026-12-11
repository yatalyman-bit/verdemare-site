import { json } from "../../../lib/gallery.js";
import { ensureSchema } from "../../../lib/access.js";
import { notify, payButtons } from "../../../lib/notify.js";

async function get(env, id, k) {
  if (!env.DB || !/^[A-Z0-9]{6}$/.test(id || "") || !/^[A-Za-z0-9]{24}$/.test(k || "")) return null;
  await ensureSchema(env.DB);
  const r = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first();
  return r && r.k === k ? r : null;
}
const pub = r => { const d = JSON.parse(r.data || "{}"); return { id: r.id, kind: r.kind, status: r.status, day: r.day, total: r.total, pay: r.pay, lines: d.lines, group: d.group, to: d.to, dates: r.dates, claimed: !!r.claimed, name: r.name, partner: d.partner_name || "" }; };

// Stato della prenotazione (link personale del cliente).
export async function onRequestGet({ env, params, request }) {
  const r = await get(env, params.id, new URL(request.url).searchParams.get("k"));
  return r ? json(pub(r)) : json({ error: "Booking not found." }, 404);
}

// "Ho pagato": il cliente lo segnala, Flavio controlla e conferma da Studio.
export async function onRequestPost(ctx) {
  const { env, params, request } = ctx;
  const r = await get(env, params.id, new URL(request.url).searchParams.get("k"));
  if (!r) return json({ error: "Booking not found." }, 404);
  let b = {}; try { b = JSON.parse((await request.text()).slice(0, 500)); } catch {}
  const how = String(b.how || "").replace(/[^\w &.-]/g, "").slice(0, 30);
  if (!r.claimed) {
    await env.DB.prepare("UPDATE bookings SET claimed = ?, claimed_how = ? WHERE id = ?").bind(new Date().toISOString(), how, r.id).run();
    notify(env, ctx, `💶 ${r.name} dice di aver pagato ${r.pay}€${how ? " con " + how : ""} · ${r.kind === "gift" ? "buono" : "prenotazione"} ${r.id}. Controlla la banca e tocca un pulsante.`, "/desk/", await payButtons(env, new URL(request.url).origin, "booking", r.id));
  }
  return json({ ok: true });
}
