import { getGallery, getOrder, siteData, json, needBindings, newId } from "../../../../lib/gallery.js";
import { notify, payButtons } from "../../../../lib/notify.js";
import { ensureSchema } from "../../../../lib/access.js";
import { openTotal } from "../../../../lib/openprice.js";

const clip = (v, n) => String(v ?? "").trim().slice(0, n);

// Open session: il surfista sceglie le sue foto e manda l'ordine. Il prezzo si ricalcola qui.
export async function onRequestPost({ env, params, request, waitUntil }) {
  const miss = needBindings(env); if (miss) return miss;
  const g = await getGallery(env, params.id);
  if (!g || !g.ready || g.kind !== "open" || g.expired || g.pruned) return json({ error: "This gallery is no longer online." }, 404);
  const text = await request.text();
  if (text.length > 60000) return json({ error: "Too large." }, 413);
  let b; try { b = JSON.parse(text); } catch { return json({ error: "Invalid request." }, 400); }
  if (b.website) return json({ ok: true, id: "x", k: "x" }); // trappola per i bot
  const site = await siteData(env, request.url), op = site.open || {};
  const sellVideos = (op.video_tiers || []).length > 0;   // i video si vendono solo se hanno un prezzo
  const names = new Set(g.files.filter(f => f.t !== "v" || sellVideos).map(f => f.n)), vids = new Set(g.files.filter(f => f.t === "v").map(f => f.n));
  const photos = [...new Set((Array.isArray(b.photos) ? b.photos : []).map(String))];
  if (!photos.length) return json({ error: "Pick at least one photo." }, 400);
  if (photos.some(n => !names.has(n))) return json({ error: "Some photos are not in this gallery." }, 400);
  const name = clip(b.name, 120) || (g.pick ? g.client : ""), contact = clip(b.contact, 160) || (g.pick ? "—" : ""), note = clip(b.note, 400);   // "sceglie lui": nome e contatto li hai già
  if (!name || !contact) return json({ error: "Please add your name and your Instagram or WhatsApp." }, 400);
  const nv = photos.filter(n => vids.has(n)).length;
  const total = openTotal(photos.length - nv, nv, op);
  if (!isFinite(total)) return json({ error: "Prices not set." }, 500);
  const id = newId(8), k = newId(24);
  await ensureSchema(env.DB);
  await env.DB.prepare("INSERT INTO open_orders (id, gallery, k, created, photos, total, name, contact, note) VALUES (?,?,?,?,?,?,?,?,?)")
    .bind(id, params.id, k, new Date().toISOString(), JSON.stringify(photos), total, name, contact, note).run();
  // avviso sul telefono di Flavio appena arriva un ordine, con i pulsanti per segnarlo pagato
  { const np = photos.length - nv, w = [np && `${np} foto`, nv && `${nv} video`].filter(Boolean).join(" + ");
    notify(env, { waitUntil }, `🛒 ${name} ha scelto ${w} · ${total}€ (${g.client}${g.title ? " · " + g.title : ""}). Quando vedi il pagamento: ✓ Pagato.`, "/desk/#open", await payButtons(env, new URL(request.url).origin, "order", id)); }
  // "sceglie lui": un ordine nuovo sostituisce quelli non ancora pagati (anche se fatti da un altro telefono)
  if (g.pick) await env.DB.prepare("UPDATE open_orders SET status = 'cancelled', note = ? WHERE gallery = ? AND status = 'new' AND id != ?").bind(`replaced by ${id}`, params.id, id).run();
  // "Change my order": il nuovo ordine sostituisce quello vecchio, se non è ancora pagato
  if (b.replace && typeof b.replace === "object") {
    const old = await getOrder(env, params.id, String(b.replace.o || ""), String(b.replace.k || ""));
    if (old && old.status === "new") await env.DB.prepare("UPDATE open_orders SET status = 'cancelled', note = ? WHERE id = ?").bind(clip(`${old.note ? old.note + " · " : ""}replaced by ${id}`, 400), old.id).run();
  }
  return json({ ok: true, id, k, total, count: photos.length, videos: nv });
}
