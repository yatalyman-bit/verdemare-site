import { shape, urls } from "../../lib/sea.js";

// Condizioni del mare per il pulsante in apertura. Cache 30 minuti: Open-Meteo riceve al massimo una richiesta ogni mezz'ora.
export async function onRequestGet({ request, waitUntil }) {
  const cache = caches.default, key = new Request(new URL("/api/sea?v=1", request.url).toString());
  const hit = await cache.match(key); if (hit) return hit;
  try {
    const u = urls();
    const [m, f] = await Promise.all([u.marine, u.forecast].map(x => fetch(x, { cf: { cacheTtl: 1800 } }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })));
    const now = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Lisbon" }).replace(" ", "T");
    const res = new Response(JSON.stringify(shape(m, f, now)), { headers: { "content-type": "application/json", "cache-control": "public, max-age=1800" } });
    waitUntil(cache.put(key, res.clone()));
    return res;
  } catch (e) {
    return new Response(JSON.stringify({ error: "unavailable" }), { status: 503, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  }
}
