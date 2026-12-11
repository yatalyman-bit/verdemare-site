import { json } from "../../../lib/gallery.js";
import { ensureSchema } from "../../../lib/access.js";
import { partners, pageUrl, ledger, payout, manualSession } from "../../../lib/partners.js";

// GET ?id= → link della pagina del partner + registro. POST {id, amount, note} → registra un pagamento (e avvisa)
export async function onRequestGet({ env, request }) {
  await ensureSchema(env.DB);
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!(await partners(env))[id]) return json({ error: "Partner non trovato (salva prima la scheda)." }, 404);
  return json({ url: await pageUrl(env, id), ...(await ledger(env, id)), mail: !!(env.RESEND_KEY && env.MAIL_FROM) });
}
export async function onRequestPost({ env, request, waitUntil }) {
  await ensureSchema(env.DB);
  const b = await request.json().catch(() => ({}));
  if (b.session) { const ok = await manualSession(env, { waitUntil }, String(b.id || ""), b.session); return ok ? json({ ok: true }) : json({ error: "Partner non trovato." }, 404); }
  const amount = Math.round(+b.amount * 100) / 100;
  if (!(amount > 0 && amount < 10000)) return json({ error: "Importo non valido." }, 400);
  const ok = await payout(env, { waitUntil }, String(b.id || ""), amount, String(b.note || "").slice(0, 80));
  return ok ? json({ ok: true }) : json({ error: "Partner non trovato." }, 404);
}
