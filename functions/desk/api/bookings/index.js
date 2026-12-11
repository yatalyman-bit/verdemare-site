import { json, newId } from "../../../../lib/gallery.js";
import { ensureSchema } from "../../../../lib/access.js";
import { onStatus, onDelete } from "../../../../lib/partners.js";

const STATUS = ["new", "confirmed", "done", "cancelled"];

export async function onRequestGet({ env }) {
  await ensureSchema(env.DB);
  const { results } = await env.DB.prepare("SELECT * FROM bookings ORDER BY created DESC LIMIT 300").all();
  return json((results || []).map(r => ({ ...r, k: undefined, data: JSON.parse(r.data || "{}") })));
}

// POST {pay} — prenotazione di prova con l'importo che vuoi (solo da Studio): per provare il pagamento con 1€
export async function onRequestPost({ env, request }) {
  const b = await request.json().catch(() => ({}));
  const pay = Math.round(+b.pay * 100) / 100;
  if (!(pay > 0 && pay <= 1000)) return json({ error: "Importo non valido." }, 400);
  await ensureSchema(env.DB);
  const id = newId(6).toUpperCase(), k = newId(24), total = Math.round(pay * 2 * 100) / 100;
  const data = { svc: "photo", n: 1, x: 0, w: 0, group: "Solo", lines: [["TEST · Surf photos · 1 surfer", total]], total, pay };
  await env.DB.prepare("INSERT INTO bookings (id, k, created, kind, data, total, pay, name, contact, note) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .bind(id, k, new Date().toISOString(), "session", JSON.stringify(data), total, pay, "TEST Flavio", "test", "Prenotazione di prova creata da Studio").run();
  return json({ ok: true, id, k });
}

// PATCH {id, status?, day?, claimed?: false} — DELETE ?id=
export async function onRequestPatch({ env, request, waitUntil }) {
  const b = await request.json().catch(() => ({}));
  await ensureSchema(env.DB);
  const r = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(String(b.id || "")).first();
  if (!r) return json({ error: "Prenotazione non trovata." }, 404);
  const sets = [], vals = [];
  if ("status" in b) { if (!STATUS.includes(b.status)) return json({ error: "Stato non valido." }, 400); sets.push("status = ?"); vals.push(b.status); }
  if ("day" in b) { const d = String(b.day || ""); if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return json({ error: "Data non valida." }, 400); sets.push("day = ?"); vals.push(d || null); }
  if (b.claimed === false) { sets.push("claimed = NULL", "claimed_how = NULL"); }
  if (!sets.length) return json({ ok: true });
  await env.DB.prepare(`UPDATE bookings SET ${sets.join(", ")} WHERE id = ?`).bind(...vals, r.id).run();
  if ("status" in b && b.status !== r.status) await onStatus(env, { waitUntil }, r, r.status, b.status, { kept: !!b.kept }).catch(() => {});   // registro del partner + email
  return json({ ok: true });
}

export async function onRequestDelete({ env, request }) {
  const id = new URL(request.url).searchParams.get("id") || "";
  await ensureSchema(env.DB);
  const r = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first();
  await env.DB.prepare("DELETE FROM bookings WHERE id = ?").bind(id).run();
  await onDelete(env, r).catch(() => {});   // nel registro del partner resta scritto
  return json({ ok: true });
}
