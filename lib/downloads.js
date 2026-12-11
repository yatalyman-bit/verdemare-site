// Cosa salva il cliente: una riga in "downloads" e un avviso a Flavio (ntfy).
// Al massimo un avviso ogni 30 minuti per gallery (un "salva tutte" sono decine di file); lo zip a parte.
import { notify } from "./notify.js";

export const HOW = { zip: "lo zip con tutti gli originali", phone: "le foto sul telefono", one: "una foto", full: "una foto a piena risoluzione", video: "un video" };
const size = b => b >= 1e9 ? (b / 1e9).toFixed(1).replace(".", ",") + " GB" : Math.round(b / 1e6) + " MB";

export async function logSave(env, g, how, name, bytes) {
  try {
    // lo zip ha il suo limite (10 min: il telefono a volte richiede due volte lo stesso download)
    const now = new Date(), since = new Date(now - (how === "zip" ? 10 : 30) * 6e4).toISOString();
    const recent = await env.DB.prepare(`SELECT 1 FROM downloads WHERE gallery = ? AND notified = 1 AND at > ? AND how ${how === "zip" ? "=" : "!="} 'zip' LIMIT 1`).bind(g.id, since).first();
    await env.DB.prepare("INSERT INTO downloads (gallery, at, how, name, bytes, notified) VALUES (?,?,?,?,?,?)").bind(g.id, now.toISOString(), how, name, bytes || 0, recent ? 0 : 1).run();
    if (!recent) await notify(env, null, `⬇️ ${g.client} sta scaricando ${HOW[how] || "le foto"}${how === "zip" && bytes >= 1e6 ? ` (${size(bytes)})` : ""}${g.title ? " · " + g.title : ""}.`, "/desk/#galleries");
  } catch {}
}
