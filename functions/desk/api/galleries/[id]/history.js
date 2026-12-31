import { json, needBindings } from "../../../../../lib/gallery.js";

// Storico di una gallery, dal più vecchio al più recente: quando l'ha aperta, cosa ha guardato,
// ordini, "I've paid", sblocco, download. Raccoglie le righe da galleries, open_orders, downloads ed events.
const DEV = { phone: "telefono", tablet: "tablet", computer: "computer" };
const size = b => !b ? "" : b >= 1e9 ? ` (${(b / 1e9).toFixed(1).replace(".", ",")} GB)` : ` (${Math.round(b / 1e6)} MB)`;
const eur = c => `${c}€`;
const n = (x, one, many) => `${x} ${x === 1 ? one : many}`;

export async function onRequestGet({ env, params }) {
  const miss = needBindings(env); if (miss) return miss;
  const id = params.id;
  const g = await env.DB.prepare("SELECT id, client, created, claimed, claimed_how, paid, kind, pick FROM galleries WHERE id = ?").bind(id).first();
  if (!g) return json({ error: "Non trovata." }, 404);
  const [ev, orders, dls, fbs] = await Promise.all([
    env.DB.prepare("SELECT at, sid, kind, name, dev, country FROM events WHERE gallery = ? ORDER BY at LIMIT 5000").bind(id).all(),
    env.DB.prepare("SELECT id, created, photos, total, name, status, paid, claimed, claimed_how, gifts FROM open_orders WHERE gallery = ? ORDER BY created").bind(id).all(),
    env.DB.prepare("SELECT at, how, name, bytes FROM downloads WHERE gallery = ? ORDER BY at").bind(id).all(),
    env.DB.prepare("SELECT at, client, rating, comment, public FROM feedback WHERE gallery = ?").bind(id).all(),
  ]);
  const out = [];
  const add = (at, icon, text) => at && out.push({ at, icon, text });
  add(g.created, "📤", "Gallery pubblicata");
  for (const f of fbs.results || []) add(f.at, { 3: "😍", 2: "🙂", 1: "😕" }[f.rating] || "💬", `${{ 3: "Love them", 2: "Good", 1: "Not quite" }[f.rating]}${f.client && f.client !== g.client ? " · " + f.client : ""}${f.comment ? ": “" + f.comment + "”" : ""}${f.public ? " · puoi pubblicarla ✓" : ""}`);
  if (g.claimed) add(g.claimed, "💶", `Ha premuto "I've paid"${g.claimed_how ? " (" + g.claimed_how + ")" : ""}`);

  // eventi della pagina, raggruppati per visita (sid): una riga per apertura, una per le foto guardate
  const visits = new Map();
  for (const e of ev.results || []) {
    const k = e.sid || e.at.slice(0, 13);
    let v = visits.get(k); if (!v) visits.set(k, v = { at: e.at, dev: e.dev, country: e.country, views: new Map(), first: null });
    if (e.kind === "g_open") v.opened = v.opened || e.at;
    else if (e.kind === "g_view") { v.views.set(e.name, (v.views.get(e.name) || 0) + 1); v.firstView = v.firstView || e.at; }
    else if (e.kind === "g_pay") add(e.at, "🛒", "Ha aperto la schermata di pagamento");
    else if (e.kind === "g_email") add(e.at, "✉️", "Si è mandato il link per email (backup / altro dispositivo)");
    else if (e.kind === "g_copy") add(e.at, "🔗", "Ha copiato il link");
    else if (e.kind === "g_print") add(e.at, "🖨️", "Ha guardato le stampe");
    else if (e.kind === "g_zip") add(e.at, "📦", "Ha premuto Download zip");
    else if (e.kind === "g_zterr") add(e.at, "🔧", `Zoom: pezzi non arrivati (${e.name}). Dato tecnico per Claude.`);
    else if (e.kind === "g_zipmiss") add(e.at, "⚠️", `Ha provato a scaricare lo zip, ma mancavano ${e.name} originali: niente zip a metà, gli è apparso "still uploading"`);
    else if (e.kind === "g_saveall") add(e.at, "📲", "Ha premuto Save all");
    else if (e.kind === "g_share") add(e.at, "📸", `Ha preparato una foto per Instagram (${e.name || ""})`);
    else if (e.kind === "g_book") add(e.at, "🏄", `Ha guardato la sessione privata (${e.name || ""})`);
    else if (e.kind === "g_paid") add(e.at, "🔓", `Segnata pagata ${e.name || ""}`.trim());
  }
  for (const v of visits.values()) {
    const where = [DEV[v.dev], v.country].filter(Boolean).join(", ");
    if (v.opened) add(v.opened, "👀", `Ha aperto il link${where ? " (" + where + ")" : ""}`);
    if (v.views.size) {
      const top = [...v.views.entries()].sort((a, b) => b[1] - a[1]).filter(x => x[1] > 1).slice(0, 3).map(x => `${x[0]} ×${x[1]}`);
      add(v.firstView, "🖼️", `Ha guardato ${n(v.views.size, "foto", "foto")} da vicino${top.length ? " · più guardate: " + top.join(", ") : ""}`);
    }
  }
  for (const o of orders.results || []) {
    const ph = JSON.parse(o.photos || "[]"), gifts = JSON.parse(o.gifts || "[]");
    const nv = ph.filter(x => /\.(mov|mp4|m4v|webm)$/i.test(x)).length, np = ph.length - nv;
    const what = [np && n(np, "foto", "foto"), nv && n(nv, "video", "video")].filter(Boolean).join(" + ");
    add(o.created, "📝", `Ordine ${o.id}: ${what} · ${eur(o.total)}${gifts.length ? ` · 🎁 ${gifts.length} in regalo` : ""}${o.name && o.name !== g.client ? " · " + o.name : ""}`);
    if (o.claimed) add(o.claimed, "💶", `Ha premuto "I've paid"${o.claimed_how ? " (" + o.claimed_how + ")" : ""} · ordine ${o.id}`);
    if (o.status === "paid" && o.paid) add(o.paid, "🔓", `Pagato e sbloccato · ordine ${o.id}`);
    if (o.status === "cancelled") add(o.created, "✖️", `Ordine ${o.id} annullato (ne ha fatto uno nuovo o l'hai annullato tu)`);
  }
  // download: lo zip uno per uno; i file salvati raggruppati se a meno di 30 minuti l'uno dall'altro
  let grp = null, zg = null;
  const flushZip = () => { if (zg) add(zg.at, "⬇️", `Ha scaricato lo zip${size(zg.bytes)}${zg.n > 1 ? ` · richiesto ${zg.n} volte di fila (il telefono riprova o ha toccato più volte: il file è uno)` : ""}`); zg = null; };
  const flush = () => { if (grp) add(grp.at, "⬇️", `Ha salvato ${n(grp.files.size, "file", "file")}${grp.phone ? " sul telefono" : ""}${size(grp.bytes)}`); grp = null; };
  for (const d of dls.results || []) {
    if (d.how === "zip") {   // richieste ripetute dello stesso zip (il telefono riprova, doppio tocco): una riga sola
      flush();
      if (zg && Date.parse(d.at) - zg.last <= 10 * 6e4) { zg.n++; zg.last = Date.parse(d.at); zg.bytes = Math.max(zg.bytes, d.bytes || 0); continue; }
      flushZip(); zg = { at: d.at, last: Date.parse(d.at), n: 1, bytes: d.bytes || 0 }; continue;
    }
    if (grp && Date.parse(d.at) - grp.last > 30 * 6e4) flush();
    if (!grp) grp = { at: d.at, files: new Set(), bytes: 0, phone: false };
    if (!grp.files.has(d.name)) grp.bytes += d.bytes || 0;
    grp.files.add(d.name); grp.last = Date.parse(d.at); if (d.how === "phone") grp.phone = true;
  }
  flush(); flushZip();
  out.sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : 0);
  return json({ client: g.client, items: out });
}
