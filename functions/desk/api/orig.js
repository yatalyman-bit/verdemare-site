import { key, needBindings } from "../../../lib/gallery.js";

// Originale di una foto per Studio (stampe): sempre disponibile per Flavio, anche se la gallery non è ancora pagata.
// GET ?g=<gallery>&n=<nome file>
export async function onRequestGet({ env, request }) {
  const miss = needBindings(env); if (miss) return miss;
  const q = new URL(request.url).searchParams, g = q.get("g") || "", n = q.get("n") || "";
  if (!/^[A-Za-z0-9]{10,40}$/.test(g) || !n || n.includes("/") || n.length > 200) return new Response("Bad request", { status: 400 });
  const obj = await env.GALLERY.get(key(g, "orig", n));
  if (!obj) return new Response("Not found", { status: 404 });
  return new Response(obj.body, { headers: { "content-type": obj.httpMetadata?.contentType || "image/jpeg", "cache-control": "private, no-store" } });
}
