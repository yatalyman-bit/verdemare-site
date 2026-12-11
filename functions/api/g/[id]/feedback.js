import { getGallery, getOrder, lastOrder, json, needBindings } from "../../../../lib/gallery.js";
import { notify } from "../../../../lib/notify.js";

// "How do you like your photos?" dopo il download. Solo chi ha pagato. Una risposta per gallery (o per ordine di una open session),
// si può cambiare. rating: 3 = love them, 2 = good, 1 = not quite. public: il cliente permette di usare il commento come recensione.
const FACE = { 3: "😍 Love them", 2: "🙂 Good", 1: "😕 Not quite" };
export async function onRequestPost({ env, params, request, waitUntil }) {
  const miss = needBindings(env); if (miss) return miss;
  const g = await getGallery(env, params.id);
  if (!g || !g.ready) return json({ error: "Not found." }, 404);
  let b; try { const t = await request.text(); if (t.length > 4000) return json({ error: "Too long." }, 413); b = JSON.parse(t); } catch { return json({ error: "Invalid request." }, 400); }
  const rating = [1, 2, 3].includes(+b.rating) ? +b.rating : 0;
  if (!rating) return json({ error: "Invalid rating." }, 400);
  let ord = "", who = g.client;
  if (g.kind === "open") {
    const o = g.pick ? await lastOrder(env, g.id) : await getOrder(env, g.id, String(b.o || ""), String(b.k || ""));
    if (!o || o.status !== "paid") return json({ error: "Available after payment." }, 403);
    if (!g.pick) { ord = o.id; who = o.name || g.client; }
  } else if (!g.paid) return json({ error: "Available after payment." }, 403);
  const comment = String(b.comment || "").trim().slice(0, 1500), pub = b.public && rating === 3 && comment ? 1 : 0;
  const prev = await env.DB.prepare("SELECT rating, comment FROM feedback WHERE gallery = ? AND ord = ?").bind(g.id, ord).first();
  await env.DB.prepare(`INSERT INTO feedback (gallery, ord, at, client, rating, comment, public) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT (gallery, ord) DO UPDATE SET at = excluded.at, rating = excluded.rating, comment = excluded.comment, public = excluded.public`)
    .bind(g.id, ord, new Date().toISOString(), who, rating, comment || null, pub).run();
  if (!prev || prev.rating !== rating || (prev.comment || "") !== comment) {
    const msg = rating === 1 ? `😕 ${who} non è soddisfatto delle foto${comment ? `: “${comment.slice(0, 300)}”` : ""}. Scrivigli.` : `${FACE[rating]} · ${who}${comment ? `: “${comment.slice(0, 300)}”` : ""}${pub ? " (puoi pubblicarla ✓)" : ""}`;
    const p = notify(env, null, msg, "/desk/#galleries"); if (waitUntil && p) waitUntil(p);
  }
  return json({ ok: true });
}
