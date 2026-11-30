// Avviso sul telefono di Flavio con ntfy (open source, https://github.com/binwiederhier/ntfy).
// Si attiva mettendo il secret NTFY_TOPIC su Cloudflare (un nome lungo e segreto). Senza, non fa niente.
export function notify(env, ctx, text, path = "/desk/") {
  if (!env.NTFY_TOPIC) return;
  const p = fetch("https://ntfy.sh/" + encodeURIComponent(env.NTFY_TOPIC), {
    method: "POST", body: text.slice(0, 900),
    headers: { Title: "Verdemare", Tags: "ocean", Click: (env.SITE_URL || "https://verdemare-site.pages.dev") + path },
  }).catch(() => {});
  if (ctx && ctx.waitUntil) ctx.waitUntil(p);
}
