import { getGallery, thumbOf } from "../../lib/gallery.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const day = d => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long" });

// /g/<id>/ → la pagina della gallery (un'unica pagina statica che legge i dati dall'API).
// In più: titolo, descrizione e foto di copertina per l'anteprima del link (WhatsApp, Instagram, Messenger…).
// La copertina è un'anteprima col watermark (già pubblica): niente di pulito esce prima del pagamento.
export async function onRequestGet({ env, request }) {
  const res = await env.ASSETS.fetch(new URL("/gallery-app/", request.url));
  let html = await res.text();
  try {
    const id = new URL(request.url).pathname.split("/").filter(Boolean)[1];
    const g = env.DB && await getGallery(env, id);
    if (g && g.ready && !g.expired && !g.pruned) {
      const origin = new URL(request.url).origin, photos = g.files.filter(f => f.t !== "v"), vids = g.files.length - photos.length;
      const cover = g.files.find(f => f.n === g.cover) || photos[0] || g.files[0];
      const count = [photos.length && `${photos.length} photo${photos.length > 1 ? "s" : ""}`, vids && `${vids} video${vids > 1 ? "s" : ""}`].filter(Boolean).join(" + ");
      const spot = g.kind === "open" && !g.pick;
      const title = spot ? `${g.client}${g.title ? " · " + g.title : ""}: find your photos 🌊` : `${g.client}, your surf photos are ready 🌊`;
      const desc = [spot ? "Surf photos of the session" : g.title, count, g.share || g.paid ? "" : `online until ${day(g.expires)}`].filter(Boolean).join(" · ");
      let meta = `<title>${esc(title)}</title>
<meta property="og:type" content="website"><meta property="og:site_name" content="Verdemare">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta name="description" content="${esc(desc)}">
<meta property="og:url" content="${esc(origin + "/g/" + id)}"><meta name="twitter:card" content="summary_large_image">`;
      if (cover) {
        const k = Math.min(1, 1600 / Math.max(cover.w || 1, cover.h || 1));
        meta += `\n<meta property="og:image" content="${esc(`${origin}/api/g/${id}/f/prev/${encodeURIComponent(thumbOf(cover.n))}`)}"><meta property="og:image:secure_url" content="${esc(`${origin}/api/g/${id}/f/prev/${encodeURIComponent(thumbOf(cover.n))}`)}"><meta property="og:image:type" content="image/jpeg"><meta property="og:image:alt" content="${esc(title)}">`
          + (cover.w && cover.h ? `<meta property="og:image:width" content="${Math.round(cover.w * k)}"><meta property="og:image:height" content="${Math.round(cover.h * k)}">` : "");
      }
      html = html.replace(/<title>[^<]*<\/title>/, meta);
    }
  } catch {}
  const h = new Headers(res.headers);
  h.delete("content-length");
  h.set("X-Robots-Tag", "noindex, nofollow");
  h.set("cache-control", "no-store");
  h.set("Referrer-Policy", "no-referrer");
  h.set("X-Frame-Options", "DENY"); h.set("Content-Security-Policy", "frame-ancestors 'none'");   // nessun sito può mostrare la gallery dentro la sua pagina
  return new Response(html, { status: res.status, headers: h });
}

// alcuni lettori di anteprime (Instagram/Facebook) controllano prima con HEAD
export async function onRequestHead(ctx) { const r = await onRequestGet(ctx); return new Response(null, { status: r.status, headers: r.headers }); }
