import { notify } from "../../../../../lib/notify.js";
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

// /api/g/<id>/f/<kind>/<name>  — anteprime sempre; versioni pulite, originali e zip solo dopo il saldo.
// Quando il cliente salva/scarica (le pagine aggiungono ?save=…): una riga in "downloads" e un avviso a Flavio,
// al massimo uno ogni 30 minuti per gallery (un "salva tutte" sono decine di file).
const HOW = { zip: "lo zip con tutti gli originali", phone: "le foto sul telefono", one: "una foto", full: "una foto a piena risoluzione", video: "un video" };
async function logSave(env, g, how, name, bytes) {
  try {
    const now = new Date(), since = new Date(now - 30 * 6e4).toISOString();
    const recent = await env.DB.prepare("SELECT 1 FROM downloads WHERE gallery = ? AND notified = 1 AND at > ? LIMIT 1").bind(g.id, since).first();
    await env.DB.prepare("INSERT INTO downloads (gallery, at, how, name, bytes, notified) VALUES (?,?,?,?,?,?)").bind(g.id, now.toISOString(), how, name, bytes || 0, recent ? 0 : 1).run();
    if (!recent) await notify(env, null, `⬇️ ${g.client} sta scaricando ${HOW[how] || "le foto"}${how === "zip" && name === "originals.zip" && bytes >= 1e6 ? ` (${(bytes / 1e9 >= 1 ? (bytes / 1e9).toFixed(1) + " GB" : Math.round(bytes / 1e6) + " MB")})` : ""}${g.title ? " · " + g.title : ""}.`, "/desk/#galleries");
  } catch {}
}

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
