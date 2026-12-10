// Avviso sul telefono di Flavio con ntfy (open source, https://github.com/binwiederhier/ntfy).
// Si attiva con il secret NTFY_TOPIC su Cloudflare (un nome lungo e segreto). Senza, non fa niente.
// actions: pulsanti nella notifica ([{label, url}]): ntfy chiama l'URL in POST quando li tocchi.
export function notify(env, ctx, text, path = "/desk/", actions = []) {
  if (!env.NTFY_TOPIC) return;
  const site = env.SITE_URL || "https://verdemare-site.pages.dev";
  const p = fetch(env.NTFY_URL || "https://ntfy.sh/", {   // NTFY_URL: solo per le prove o per un server ntfy tuo
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      topic: env.NTFY_TOPIC, title: "Verdemare", message: text.slice(0, 900), tags: ["ocean"], click: site + path,
      actions: actions.map(a => ({ action: "http", label: a.label, url: a.url, method: "POST", clear: true })),
    }),
  }).catch(() => {});
  if (ctx && ctx.waitUntil) ctx.waitUntil(p);
  return p;
}

// Link firmati per i pulsanti "✓ Pagato" / "✗ Non arrivato": validi 30 giorni, solo per quella cosa.
// La chiave dipende da NTFY_TOPIC e DESK_PASSWORD: nessuno può fabbricarli.
const enc = new TextEncoder();
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function key(env) {
  return crypto.subtle.importKey("raw", enc.encode(`vm-confirm|${env.NTFY_TOPIC || ""}|${env.DESK_PASSWORD || ""}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
export async function signAction(env, what, id, act, days = 30) {
  const body = `${what}.${id}.${act}.${Date.now() + days * 864e5}`;
  return body + "." + b64(await crypto.subtle.sign("HMAC", await key(env), enc.encode(body)));
}
export async function checkAction(env, t) {
  const parts = String(t || "").split("."); if (parts.length !== 5) return null;
  const [what, id, act, exp, sig] = parts, body = parts.slice(0, 4).join(".");
  if (!(+exp > Date.now())) return null;
  if (b64(await crypto.subtle.sign("HMAC", await key(env), enc.encode(body))) !== sig) return null;
  return { what, id, act };
}
// i due pulsanti per una cosa che il cliente dice di aver pagato
export async function payButtons(env, origin, what, id) {
  const u = async act => `${origin}/api/confirm?t=${encodeURIComponent(await signAction(env, what, id, act))}`;
  return [{ label: "✓ Pagato", url: await u("ok") }, { label: "✗ Non arrivato", url: await u("no") }];
}
