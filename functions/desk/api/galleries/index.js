import { json, needBindings, newId, cleanup, siteData } from "../../../../lib/gallery.js";
import { ensureSchema } from "../../../../lib/access.js";

// Elenco e creazione delle gallery (solo da Desk: protetto dal middleware di /desk/).
export async function onRequestGet({ env, request }) {
  const miss = needBindings(env); if (miss) return miss;
  await ensureSchema(env.DB);
  const site = await siteData(env, request.url);
  await cleanup(env, (site.open && site.open.kept_days) || 30);
  const { results } = await env.DB.prepare(`SELECT g.id, g.client, g.title, g.created, g.expires, g.paid, g.due, g.claimed, g.claimed_how, g.listed, g.ready, g.zip_size, g.files, g.kind, g.pick, g.share, g.pruned, (SELECT COUNT(*) FROM open_orders o WHERE o.gallery = g.id) AS orders,
    (SELECT COUNT(*) FROM open_orders o WHERE o.gallery = g.id AND o.status = 'paid') AS opaid,
    (SELECT COUNT(*) FROM open_orders o WHERE o.gallery = g.id AND o.status = 'new') AS onew,
    (SELECT MAX(d.at) FROM downloads d WHERE d.gallery = g.id) AS dl_last,
    (SELECT f.rating FROM feedback f WHERE f.gallery = g.id ORDER BY f.at DESC LIMIT 1) AS fb,
    (SELECT COUNT(DISTINCT d.name) FROM downloads d WHERE d.gallery = g.id AND d.how != 'zip' AND d.name != 'originals.zip') AS dl_files,
    (SELECT COUNT(*) FROM downloads d WHERE d.gallery = g.id AND (d.name = 'originals.zip' OR d.how = 'zip')) AS dl_zip,
    (SELECT o.claimed_how || '|' FROM open_orders o WHERE o.gallery = g.id AND o.status = 'new' AND o.claimed IS NOT NULL ORDER BY o.created DESC LIMIT 1) AS oclaim
    FROM galleries g ORDER BY g.created DESC`).all();
  return json((results || []).map(r => ({ ...r, files: undefined, count: JSON.parse(r.files || "[]").length, paid: !!r.paid, ready: !!r.ready, pruned: !!r.pruned, listed: !!r.listed, pick: r.pick || 0, share: !!r.share })));
}

export async function onRequestPost({ env, request }) {
  const miss = needBindings(env); if (miss) return miss;
  let b; try { b = await request.json(); } catch { return json({ error: "JSON non valido." }, 400); }
  const client = String(b.client || "").trim().slice(0, 120), title = String(b.title || "").trim().slice(0, 160);
  if (!client) return json({ error: "Manca il nome del cliente." }, 400);
  const pick = b.kind === "pick" ? 2 : 0;   // 2 = le versioni pulite si caricano subito (bloccate finché non paga): sblocco immediato   // una persona sceglie e compra le sue foto: tecnicamente una open session, ma non in "Find your photos"
  const share = b.kind === "share" ? 1 : 0;   // link da condividere: foto già col watermark, si vedono e si salvano senza pagare
  const kind = b.kind === "open" || pick ? "open" : "private";
  const days = Math.max(1, Math.min(365, parseInt(b.days) || (kind === "open" ? 7 : 30)));
  const id = newId(20), now = new Date();
  await ensureSchema(env.DB);
  const listed = kind === "open" && !pick && b.listed !== false ? 1 : 0;   // open session: compare nella pagina "Find your photos" del sito
  const due = kind === "open" || share ? 0 : Math.max(0, Math.min(1e6, Math.round((+b.due || 0) * 100)));   // saldo in centesimi
  await env.DB.prepare("INSERT INTO galleries (id, client, title, created, expires, kind, listed, due, pick, share, paid) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .bind(id, client, title, now.toISOString(), new Date(now.getTime() + days * 864e5).toISOString(), kind, listed, due, pick, share, share).run();
  return json({ id });
}
