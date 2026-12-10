import { getGallery, getOrder, lastOrder, json } from "../../../../lib/gallery.js";
import { notify, payButtons } from "../../../../lib/notify.js";

// "Ho pagato" dalla gallery: saldo di una gallery privata, ordine di una open session, ordine di stampe.
export async function onRequestPost(ctx) {
  const { env, params, request } = ctx;
  const g = await getGallery(env, params.id);
  if (!g) return json({ error: "Gallery not found." }, 404);
  let b = {}; try { b = JSON.parse((await request.text()).slice(0, 800)); } catch {}
  const how = String(b.how || "").replace(/[^\w &.-]/g, "").slice(0, 30), now = new Date().toISOString();
  const origin = new URL(request.url).origin, check = " Controlla la banca e tocca un pulsante.";
  if (b.what === "balance" && !g.paid) {
    if (!g.claimed) { await env.DB.prepare("UPDATE galleries SET claimed = ?, claimed_how = ? WHERE id = ?").bind(now, how, g.id).run(); notify(env, ctx, `💶 ${g.client} dice di aver pagato il saldo di ${(g.due || 0) / 100}€${how ? " con " + how : ""}.` + check, "/desk/", await payButtons(env, origin, "balance", g.id)); }
    return json({ ok: true });
  }
  if (b.what === "order") {
    const o = await getOrder(env, g.id, String(b.o || ""), String(b.k || "")) || (g.pick ? await lastOrder(env, g.id) : null);   // "sceglie lui": senza codice
    if (!o) return json({ error: "Order not found." }, 404);
    if (!o.claimed) { await env.DB.prepare("UPDATE open_orders SET claimed = ?, claimed_how = ? WHERE id = ?").bind(now, how, o.id).run(); notify(env, ctx, `💶 ${o.name} dice di aver pagato ${o.total}€${how ? " con " + how : ""} · open session ${g.client}, ordine ${o.id}.` + check, "/desk/", await payButtons(env, origin, "order", o.id)); }
    return json({ ok: true });
  }
  if (b.what === "print" && /^[A-Za-z0-9]{8}$/.test(b.id || "")) {
    const o = await env.DB.prepare("SELECT id, name, total, claimed FROM print_orders WHERE id = ? AND gallery = ?").bind(b.id, g.id).first();
    if (!o) return json({ error: "Order not found." }, 404);
    if (!o.claimed) { await env.DB.prepare("UPDATE print_orders SET claimed = ?, claimed_how = ? WHERE id = ?").bind(now, how, o.id).run(); notify(env, ctx, `💶 ${o.name} dice di aver pagato ${o.total}€ di stampe${how ? " con " + how : ""} · ordine ${o.id}.` + check, "/desk/", await payButtons(env, origin, "print", o.id)); }
    return json({ ok: true });
  }
  return json({ error: "Invalid request." }, 400);
}
