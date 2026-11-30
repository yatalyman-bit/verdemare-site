import { json, needBindings } from "../../../lib/gallery.js";

// Spazio occupato nell'archivio foto (R2), totale e per gallery. Il piano gratuito di R2 include 10 GB.
export async function onRequestGet({ env }) {
  const miss = needBindings(env); if (miss) return miss;
  const by = {}; let total = 0, objects = 0, cursor;
  do {
    const l = await env.GALLERY.list({ prefix: "g/", cursor, limit: 1000 });
    for (const o of l.objects) { const id = o.key.split("/")[1]; by[id] = (by[id] || 0) + o.size; total += o.size; objects++; }
    cursor = l.truncated ? l.cursor : undefined;
  } while (cursor);
  return json({ total, objects, by, free: 10e9 });
}
