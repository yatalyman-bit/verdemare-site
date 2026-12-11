import { onStatus } from "../../lib/partners.js";
import { json } from "../../lib/gallery.js";
import { ensureSchema } from "../../lib/access.js";
import { checkAction, notify } from "../../lib/notify.js";
import { logEvent } from "../../lib/events.js";

// Pulsanti della notifica ntfy: "✓ Pagato" sblocca/conferma, "✗ Non arrivato" toglie il "dice di aver pagato".
// Il link è firmato (vedi lib/notify.js): senza la firma giusta non fa niente.
export async function onRequestPost(ctx) {
  const { env, request } = ctx;
  const a = await checkAction(env, new URL(request.url).searchParams.get("t"));
  if (!a || !env.DB) return json({ error: "Link non valido o scaduto." }, 403);
  await ensureSchema(env.DB);
  const DB = env.DB, now = new Date().toISOString(), ok = a.act === "ok";
  let msg = "";
  if (a.what === "booking") {
    const r = await DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(a.id).first();
    if (!r) return json({ error: "Non trovata." }, 404);
    if (ok) { if (r.status === "new") { await DB.prepare("UPDATE bookings SET status = 'confirmed' WHERE id = ?").bind(r.id).run(); await onStatus(env, null, r, "new", "confirmed").catch(() => {}); }
      msg = r.kind === "gift" ? `✓ Buono di ${r.name} segnato come pagato. Ora crea il buono da Studio → Prenotazioni.` : `✓ Prenotazione di ${r.name} confermata. Scrivigli per scegliere il giorno.`; }
    else { await DB.prepare("UPDATE bookings SET claimed = NULL, claimed_how = NULL WHERE id = ?").bind(r.id).run(); msg = `Pagamento di ${r.name} segnato come non arrivato.`; }
  } else if (a.what === "balance") {
    const g = await DB.prepare("SELECT id, client FROM galleries WHERE id = ?").bind(a.id).first();
    if (!g) return json({ error: "Non trovata." }, 404);
    if (ok) { await DB.prepare("UPDATE galleries SET paid = 1, paid_at = COALESCE(paid_at, ?) WHERE id = ?").bind(now, g.id).run(); await logEvent(env, { gallery: g.id, kind: "g_paid", name: "dalla notifica" }); msg = `✓ Gallery di ${g.client} sbloccata.`; }
    else { await DB.prepare("UPDATE galleries SET claimed = NULL, claimed_how = NULL WHERE id = ?").bind(g.id).run(); msg = `Saldo di ${g.client} segnato come non arrivato.`; }
  } else if (a.what === "order") {
    const o = await DB.prepare("SELECT o.id, o.name, g.pick FROM open_orders o LEFT JOIN galleries g ON g.id = o.gallery WHERE o.id = ?").bind(a.id).first();
    if (!o) return json({ error: "Non trovato." }, 404);
    // gli originali non sono online: li carichi tu da Studio → Open (📤 Carica le foto e sblocca)
    if (ok && o.pick === 2) { await DB.prepare("UPDATE open_orders SET verified = ?, status = 'paid', paid = ? WHERE id = ?").bind(now, now, o.id).run(); msg = `✓ Pagamento di ${o.name} verificato: le foto sono già sbloccate.`; }   // ex gallery privata: originali già online
    else if (ok) { await DB.prepare("UPDATE open_orders SET verified = ? WHERE id = ?").bind(now, o.id).run(); msg = `✓ Pagamento di ${o.name} verificato. Ora da Studio → Open: 📤 Carica le foto e sblocca.`; }
    else { await DB.prepare("UPDATE open_orders SET claimed = NULL, claimed_how = NULL, verified = NULL WHERE id = ?").bind(o.id).run(); msg = `Pagamento di ${o.name} segnato come non arrivato.`; }
  } else if (a.what === "print") {
    const o = await DB.prepare("SELECT id, name FROM print_orders WHERE id = ?").bind(a.id).first();
    if (!o) return json({ error: "Non trovato." }, 404);
    if (ok) { await DB.prepare("UPDATE print_orders SET verified = ? WHERE id = ?").bind(now, o.id).run(); msg = `✓ Stampe di ${o.name} pagate: ordinale su Saal Digital (Studio → Stampe).`; }
    else { await DB.prepare("UPDATE print_orders SET claimed = NULL, claimed_how = NULL, verified = NULL WHERE id = ?").bind(o.id).run(); msg = `Pagamento stampe di ${o.name} segnato come non arrivato.`; }
  } else return json({ error: "Non valido." }, 400);
  notify(env, ctx, msg);
  return json({ ok: true, msg });
}
