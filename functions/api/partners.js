import { json } from "../../lib/gallery.js";
import { ensureSchema } from "../../lib/access.js";
import { activeList } from "../../lib/partners.js";

// lista pubblica delle strutture partner attive (solo nome e zona) per "Dove alloggi?" nella prenotazione
export async function onRequestGet({ env }) {
  if (!env.DB) return json([]);
  await ensureSchema(env.DB);
  return json(await activeList(env).catch(() => []), 200, { "cache-control": "public, max-age=300" });
}
