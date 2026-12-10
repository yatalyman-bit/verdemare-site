import { notify } from "../../../lib/notify.js";

// Studio → "🔔 Prova notifica": dice se le notifiche sono attive e ne manda una di prova al telefono.
export async function onRequestPost({ env, waitUntil }) {
  const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json" } });
  if (!env.NTFY_TOPIC) return json({ ok: false, reason: "missing" });
  notify(env, { waitUntil }, "🔔 Prova: le notifiche di Verdemare arrivano su questo telefono.");
  return json({ ok: true, topic: env.NTFY_TOPIC.slice(0, 3) + "…" });
}
