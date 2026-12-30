import { logSave, HOW } from "../../../../../lib/downloads.js";
import { getGallery, getOrder, paidPhotos, json, needBindings, key, okName, thumbOf, KINDS, PUBLIC_KINDS } from "../../../../../lib/gallery.js";

// Una gallery con 70 foto = 70 richieste quasi insieme: i dati della gallery si tengono in memoria per pochi secondi
// invece di chiederli al database ogni volta. (Pagata sì/no si aggiorna al massimo dopo 15 s.)
const memo = new Map();
async function gallery(env, id) {
  const m = memo.get(id); if (m && m.t > Date.now()) return m.p;
  const p = getGallery(env, id); memo.set(id, { p, t: Date.now() + 15e3 });
  if (memo.size > 200) memo.delete(memo.keys().next().value);
  try { return await p; } catch (e) { memo.delete(id); throw e; }
}

// Zoom a pezzi: chi non ha pagato può vedere al massimo il 60% dei pezzi di ogni foto (e 400 pezzi al giorno per gallery).
// Guardare i dettagli ingrandendo ne usa pochi; per ricomporre la foto intera servirebbero tutti → non li avrà mai.
const ZT_SHARE = .6, ZT_DAY = 400, ZOOM_PX = 2400, ZT = 512;
async function tileCap(env, g, name, request) {
  const m = name.match(/^(.+)_t(\d+)-(\d+)\.jpg$/); if (!m) return json({ error: "Not found." }, 404);
  const photo = m[1], f = g.files.find(x => x.n.replace(/\.[^.]+$/, "") === photo);
  if (!f || !f.w || !f.h) return json({ error: "Not found." }, 404);
  const k = Math.min(1, ZOOM_PX / Math.max(f.w, f.h)), total = Math.ceil(Math.round(f.w * k) / ZT) * Math.ceil(Math.round(f.h * k) / ZT);
  const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "local";
  const hb = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + "|" + g.id));
  const who = [...new Uint8Array(hb)].slice(0, 12).map(b => b.toString(16).padStart(2, "0")).join("");
  try {
    if (await env.DB.prepare("SELECT 1 FROM zt_seen WHERE gallery = ? AND who = ? AND tile = ?").bind(g.id, who, name).first()) return null;   // già visto: ok
    const since = new Date(Date.now() - 864e5).toISOString();
    const r = await env.DB.prepare("SELECT SUM(photo = ?) AS p, COUNT(*) AS d FROM zt_seen WHERE gallery = ? AND who = ? AND at > ?").bind(photo, g.id, who, since).first();
    if ((r && r.p || 0) >= Math.max(1, Math.floor(total * ZT_SHARE)) || (r && r.d || 0) >= ZT_DAY) return json({ error: "Zoom limit reached for this photo." }, 429);
    await env.DB.prepare("INSERT OR IGNORE INTO zt_seen (gallery, who, photo, tile, at) VALUES (?,?,?,?,?)").bind(g.id, who, photo, name, new Date().toISOString()).run();
  } catch (e) { if (/no such table/.test(String(e))) { await env.DB.prepare("CREATE TABLE IF NOT EXISTS zt_seen (gallery TEXT NOT NULL, who TEXT NOT NULL, photo TEXT NOT NULL, tile TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (gallery, who, tile))").run(); return tileCap(env, g, name, request); } throw e; }
  return null;
}

// /api/g/<id>/f/<kind>/<name>  — anteprime sempre; versioni pulite, originali e zip solo dopo il saldo.
// Quando il cliente salva/scarica, le pagine aggiungono ?save=… (vedi lib/downloads.js).

export async function onRequestGet({ env, params, request, waitUntil }) {
  const miss = needBindings(env); if (miss) return miss;
  const [kind, ...rest] = params.path || [];
  const name = decodeURIComponent(rest.join("/"));
  if (!KINDS.includes(kind) || !okName(name)) return json({ error: "Not found." }, 404);
  const g = await gallery(env, params.id);
  if (!g || !g.ready || g.expired) return json({ error: "Not found." }, 404);
  let clean = !!g.paid;   // può vedere le versioni senza watermark?
  if (g.kind === "open") {
    // open session: anteprime per tutti finché la gallery è online; versioni pulite solo per chi ha pagato quelle foto
    const u = new URL(request.url);
    const needOrder = !PUBLIC_KINDS.includes(kind) || g.pruned;
    if (kind === "zip") return json({ error: "Not found." }, 404);
    if (needOrder) {
      let mine;
      if (g.pick) mine = [...await paidPhotos(env, params.id)].some(n => n === name || thumbOf(n) === name);   // gallery di una persona sola
      else { const o = await getOrder(env, params.id, u.searchParams.get("o"), u.searchParams.get("k")); mine = o && o.status === "paid" && o.photos.some(n => n === name || thumbOf(n) === name); }
      if (!mine) return json({ error: "Available after payment." }, 403);
      clean = true;
    } else clean = false;
  } else if (!PUBLIC_KINDS.includes(kind) && !g.paid) return json({ error: "Available after payment." }, 403);
  if (kind === "zt" && !clean) { const no = await tileCap(env, g, name, request); if (no) return no; }
  const hasRange = request.headers.has("range");
  const opts = hasRange ? { range: request.headers, onlyIf: request.headers } : { onlyIf: request.headers };
  let obj = await env.GALLERY.get(key(params.id, kind, name), opts);
  // gallery caricate prima delle miniature col watermark: al loro posto l'anteprima (anche lei col watermark)
  if (!obj && kind === "tw") obj = await env.GALLERY.get(key(params.id, "prev", name), opts);
  if (!obj && kind === "tw" && clean) obj = await env.GALLERY.get(key(params.id, "thumb", name), opts);
  if (!obj) return json({ error: "Not found." }, 404);
  const h = new Headers();
  obj.writeHttpMetadata(h);
  h.set("etag", obj.httpEtag);
  h.set("accept-ranges", "bytes");
  h.set("X-Robots-Tag", "noindex");
  // i file non cambiano mai (stesso nome = stesso file): il browser li tiene, anche quelli pagati (solo lui, "private")
  h.set("cache-control", kind === "zip" ? "private, no-store" : "private, max-age=604800");
  const dl = new URL(request.url).searchParams.get("dl");
  if (dl) h.set("content-disposition", `attachment; filename="${name.replace(/"/g, "")}"`);
  // salvataggio vero (non la semplice vista): registra; per i video a pezzi conta solo il primo pezzo
  const save = new URL(request.url).searchParams.get("save");
  if (save && HOW[save] && (!hasRange || !obj.range || !(obj.range.offset > 0))) { const p = logSave(env, g, save, name, obj.size); if (waitUntil) waitUntil(p); }
  if (!("body" in obj)) return new Response(null, { status: 304, headers: h });
  if (hasRange && obj.range) {
    const start = obj.range.offset ?? 0, end = start + (obj.range.length ?? obj.size - start) - 1;
    h.set("content-range", `bytes ${start}-${end}/${obj.size}`);
    h.set("content-length", String(end - start + 1));
    return new Response(obj.body, { status: 206, headers: h });
  }
  h.set("content-length", String(obj.size));
  return new Response(obj.body, { headers: h });
}

// HEAD (anteprime dei link su Instagram/Facebook): stesse regole del GET, senza il file
export async function onRequestHead(ctx) { const r = await onRequestGet(ctx); if (r.body) r.body.cancel(); return new Response(null, { status: r.status, headers: r.headers }); }
