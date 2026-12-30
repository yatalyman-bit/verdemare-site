import { getGallery, getOrder, lastOrder, siteData, json, needBindings } from "../../../../lib/gallery.js";
import { offer } from "../../../../lib/returning.js";

// Dati della gallery per la pagina del cliente. Mai le chiavi degli originali se non è pagata.
// Open session: con ?o=&k= aggiunge l'ordine di chi sta guardando.
export async function onRequestGet({ env, params, request }) {
  const miss = needBindings(env); if (miss) return miss;
  const g = await getGallery(env, params.id);
  if (!g || !g.ready) return json({ error: "Gallery not found." }, 404);
  const u = new URL(request.url);
  const site = await siteData(env, request.url);
  const base = { client: g.client, title: g.title, expires: g.expires, kind: g.kind, cover: g.cover || "", whatsapp: site.whatsapp || "", instagram: site.instagram || "",
    review_url: site.review_url || "", from_price: ((site.prices || {}).photo || [])[0] || 0 };
  // dopo il download: com'è andata (già risposto? ha già scaricato qualcosa?)
  const after = async (ord, order) => {
    const [fb, dl, back] = await Promise.all([
      env.DB.prepare("SELECT rating, comment, public FROM feedback WHERE gallery = ? AND ord = ?").bind(g.id, ord || "").first().catch(() => null),
      env.DB.prepare("SELECT 1 FROM downloads WHERE gallery = ? LIMIT 1").bind(g.id).first().catch(() => null),
      offer(env, site, g, order).catch(() => null)]);
    return { feedback: fb || null, saved: !!dl, back };
  };
  if (g.kind === "open") {
    const order = await getOrder(env, params.id, u.searchParams.get("o"), u.searchParams.get("k")) || (g.pick ? await lastOrder(env, params.id) : null);
    if ((g.expired || g.pruned) && !(order && order.status === "paid")) return json({ error: "This gallery has expired." }, 410);
    const files = g.pruned ? g.files.filter(f => order.photos.includes(f.n)) : g.files;
    return json({
      ...base, archived: !!g.pruned, paid: false, pick: !!g.pick,
      files: files.map(f => ({ n: f.n, t: f.t, w: f.w, h: f.h, z: f.z === 2 ? 2 : f.z ? 1 : 0, c: f.c ? (f.c === "webm" ? "webm" : 1) : 0, s: f.s || 0 })),   // s: peso dell'originale (per salvare a gruppi sul telefono)
      tiers: (site.open && site.open.tiers) || [], extra: (site.open && site.open.extra) || 0, payments: site.payments || [], kept_days: (site.open && site.open.kept_days) || 30,
      video_tiers: (site.open && site.open.video_tiers) || [], bundle: (site.open && site.open.bundle) || 0, prints: site.prints || [], shipping: site.shipping || 0,
      order: order ? { id: order.id, status: order.status, photos: order.photos, total: order.total, paid: order.paid, claimed: !!order.claimed, gifts: JSON.parse(order.gifts || "[]") } : null,
      ...(order && order.status === "paid" ? await after(g.pick ? "" : order.id, order) : {}),
    }, 200, { "X-Robots-Tag": "noindex" });
  }
  if (g.expired) return json({ error: "This gallery has expired." }, 410);
  return json({
    ...base, paid: !!g.paid, share: !!g.share,
    due: g.paid ? 0 : (g.due || 0) / 100, claimed: !g.paid && !!g.claimed, payments: g.paid ? [] : (site.payments || []),
    zip: g.paid ? g.zip_size : 0,
    files: g.files.map(f => ({ n: f.n, t: f.t, w: f.w, h: f.h, z: f.z === 2 ? 2 : f.z ? 1 : 0, c: f.c ? (f.c === "webm" ? "webm" : 1) : 0, s: g.paid ? f.s : undefined })),
    prints: g.share ? [] : site.prints || [], shipping: site.shipping || 0,
    ...(g.paid && !g.share ? await after("", null) : {}),
  }, 200, { "X-Robots-Tag": "noindex" });
}
