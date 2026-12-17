import { getGallery, getOrder, paidPhotos, json, needBindings } from "../../../../lib/gallery.js";
import { zipState, prepStep, zipResponse } from "../../../../lib/zip.js";
import { logSave } from "../../../../lib/downloads.js";
import { notify } from "../../../../lib/notify.js";

// Zip di tutti gli originali che il cliente ha comprato, creato mentre si scarica.
//   GET  /api/g/<id>/zip[?o=&k=]          → lo zip (409 se i file non sono ancora pronti)
//   GET  /api/g/<id>/zip?check=1          → { ready, left, total, files }
//   POST /api/g/<id>/zip                  → prepara un pezzo (1 MB); la pagina lo ripete finché left = 0
// Gallery privata pagata: tutti i file. Open session: le foto del suo ordine pagato. "Sceglie lui": tutte le foto pagate.
async function allowed(env, params, request) {
  const g = await getGallery(env, params.id);
  if (!g || !g.ready || g.expired) return { err: json({ error: "Not found." }, 404) };
  let names;
  if (g.kind === "open") {
    let set;
    if (g.pick) set = await paidPhotos(env, g.id);
    else { const u = new URL(request.url), o = await getOrder(env, g.id, u.searchParams.get("o"), u.searchParams.get("k")); set = new Set(o && o.status === "paid" ? o.photos : []); }
    names = g.files.map(f => f.n).filter(n => set.has(n));
  } else names = g.paid ? g.files.map(f => f.n) : [];
  if (!names.length) return { err: json({ error: "Available after payment." }, 403) };
  return { g, names };
}

export async function onRequestGet({ env, params, request, waitUntil }) {
  const miss = needBindings(env); if (miss) return miss;
  const a = await allowed(env, params, request); if (a.err) return a.err;
  const st = await zipState(env, a.g.id, a.names);
  const u = new URL(request.url);
  // Mancano originali su R2 (caricamento non finito): niente zip a metà. Al cliente "still uploading", a Flavio un avviso (max 1 ogni 30 min).
  if (st.absent.length) {
    if (!u.searchParams.get("check")) {
      const since = new Date(Date.now() - 30 * 6e4).toISOString();
      const recent = await env.DB.prepare("SELECT 1 FROM events WHERE gallery = ? AND kind = 'g_zipmiss' AND at > ? LIMIT 1").bind(a.g.id, since).first().catch(() => null);
      await env.DB.prepare("INSERT INTO events (at, gallery, kind, name) VALUES (?,?,?,?)").bind(new Date().toISOString(), a.g.id, "g_zipmiss", String(st.absent.length)).run().catch(() => {});
      if (!recent) notify(env, { waitUntil }, `⚠️ ${a.g.client} vuole scaricare lo zip, ma mancano ${st.absent.length} originali su ${a.names.length}. Ricaricali da Studio.`, "/desk/#galleries");
    }
    return json({ ready: false, missing: st.absent.length, files: a.names.length, error: "Still uploading." }, u.searchParams.get("check") ? 200 : 409);
  }
  if (u.searchParams.get("check")) return json({ ready: !st.todo.length && st.ready.length > 0, left: st.left, total: st.total, files: st.ready.length + st.todo.length });
  if (st.todo.length) return json({ error: "Preparing.", left: st.left, total: st.total }, 409);
  if (!st.ready.length) return json({ error: "Not found." }, 404);
  const name = `Verdemare ${a.g.client}${a.g.title ? " " + a.g.title : ""}.zip`;
  const res = zipResponse(env, a.g.id, st.ready, name, new Date(a.g.created || Date.now()));
  if (u.searchParams.get("save")) { const p = logSave(env, a.g, "zip", "all.zip", +res.headers.get("content-length")); if (waitUntil) waitUntil(p); }
  return res;
}

export async function onRequestPost({ env, params, request }) {
  const miss = needBindings(env); if (miss) return miss;
  const a = await allowed(env, params, request); if (a.err) return a.err;
  return json(await prepStep(env, a.g.id, a.names));
}
