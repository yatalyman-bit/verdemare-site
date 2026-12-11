import { json, siteData } from "../../../lib/gallery.js";
import { ensureSchema } from "../../../lib/access.js";
import { check } from "../../../lib/returning.js";

// La pagina /booking/ chiede se lo sconto "torna in acqua" del link è ancora valido (solo per mostrarlo: il prezzo lo rifà il server).
export async function onRequestGet({ env, request }) {
  if (!env.DB) return json({ error: "Not available." }, 503);
  await ensureSchema(env.DB);
  const t = new URL(request.url).searchParams.get("t") || "";
  const b = await check(env, await siteData(env, request.url), t).catch(() => null);
  return b ? json({ off: b.off, until: b.until }) : json({ error: "Not valid." }, 404);
}
