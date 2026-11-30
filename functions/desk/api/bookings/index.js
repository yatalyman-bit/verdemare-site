import { json } from "../../../../lib/gallery.js";
import { ensureSchema } from "../../../../lib/access.js";

const STATUS = ["new", "confirmed", "done", "cancelled"];

export async function onRequestGet({ env }) {
  await ensureSchema(env.DB);
  const { results } = await env.DB.prepare("SELECT * FROM bookings ORDER BY created DESC LIMIT 300").all();
  return json((results || []).map(r => ({ ...r, k: undefined, data: JSON.parse(r.data || "{}") })));
}

// PATCH {id, status?, day?, claimed?: false} — DELETE ?id=
export async function onRequestPatch({ env, request }) {
  const b = await request.json().catch(() => ({}));
  await ensureSchema(env.DB);
  const r = await env.DB.prepare("SELECT id FROM bookings WHERE id = ?").bind(String(b.id || "")).first();
  if (!r) return json({ error: "Prenotazione non trovata." }, 404);
  const sets = [], vals = [];
  if ("status" in b) { if (!STATUS.includes(b.status)) return json({ error: "Stato non valido." }, 400); sets.push("status = ?"); vals.push(b.status); }
  if ("day" in b) { const d = String(b.day || ""); if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return json({ error: "Data non valida." }, 400); sets.push("day = ?"); vals.push(d || null); }
  if (b.claimed === false) { sets.push("claimed = NULL", "claimed_how = NULL"); }
  if (!sets.length) return json({ ok: true });
  await env.DB.prepare(`UPDATE bookings SET ${sets.join(", ")} WHERE id = ?`).bind(...vals, r.id).run();
  return json({ ok: true });
}

export async function onRequestDelete({ env, request }) {
  const id = new URL(request.url).searchParams.get("id") || "";
  await ensureSchema(env.DB);
  await env.DB.prepare("DELETE FROM bookings WHERE id = ?").bind(id).run();
  return json({ ok: true });
}
