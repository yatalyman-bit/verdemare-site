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
  // Originali che il cliente ha già pagato ma che su R2 non ci sono (caricamento non finito): senza, lo zip non parte.
  const orig = {};
  cursor = undefined;
  do {
    const l = await env.GALLERY.list({ prefix: "g/", cursor, limit: 1000 });
    for (const o of l.objects) { const [, id, kind, ...rest] = o.key.split("/"); if (kind === "orig") (orig[id] ||= new Set()).add(rest.join("/")); }
    cursor = l.truncated ? l.cursor : undefined;
  } while (cursor);
  const missing = {};
  if (env.DB) {
    const now = new Date().toISOString();
    const { results: gs } = await env.DB.prepare("SELECT id, kind, pick, paid, files FROM galleries WHERE ready = 1 AND pruned = 0 AND expires > ?").bind(now).all();
    const { results: os } = await env.DB.prepare("SELECT gallery, photos FROM open_orders WHERE status = 'paid'").all();
    const paidBy = {};
    for (const o of os || []) for (const n of JSON.parse(o.photos || "[]")) (paidBy[o.gallery] ||= new Set()).add(n);
    for (const g of gs || []) {
      const names = g.kind === "open" ? [...(paidBy[g.id] || [])] : g.paid ? JSON.parse(g.files || "[]").map(f => f.n) : [];
      const have = orig[g.id] || new Set(), miss = names.filter(n => !have.has(n));
      if (miss.length) missing[g.id] = miss;   // nomi dei file pagati senza originale
    }
  }
  return json({ total, objects, by, free: 10e9, missing });
}
