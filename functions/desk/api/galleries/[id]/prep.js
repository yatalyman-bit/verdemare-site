import { getGallery, json, needBindings } from "../../../../../lib/gallery.js";
import { prepStep } from "../../../../../lib/zip.js";

// Studio prepara lo zip (calcolo dei CRC) dopo la pubblicazione o lo sblocco, così il cliente lo scarica subito.
// POST → un pezzo da 1 MB; si ripete finché left = 0. Solo i file con l'originale online.
export async function onRequestPost({ env, params }) {
  const miss = needBindings(env); if (miss) return miss;
  const g = await getGallery(env, params.id);
  if (!g) return json({ error: "Non trovata." }, 404);
  return json(await prepStep(env, g.id, g.files.map(f => f.n)));
}
