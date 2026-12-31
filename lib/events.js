// Eventi per lo storico delle gallery e il Report di Studio. Solo dati utili, niente IP né cookie.
export const SITE_KINDS = ["pv", "wa", "ig", "mail", "book"];                       // pagina vista, clic WhatsApp/Instagram/email, prenotazione inviata
export const GALLERY_KINDS = ["g_open", "g_view", "g_pay", "g_email", "g_copy", "g_print", "g_zip", "g_saveall", "g_share", "g_book", "g_zterr"];   // g_zterr: un pezzo dello zoom non arrivato (diagnosi)
export const SERVER_KINDS = ["g_paid"];                                              // saldo di una privata segnato pagato (gli ordini hanno già le loro date)

export const device = ua => /iPad|Tablet|Android(?!.*Mobile)/i.test(ua) ? "tablet" : /Mobi|iPhone|Android/i.test(ua) ? "phone" : "computer";
export const isBot = ua => !ua || /bot|crawl|spider|slurp|headless|preview|facebookexternalhit|whatsapp|telegram|discord|curl|wget|python|node-fetch|lighthouse/i.test(ua);
const cut = (s, n) => s == null ? null : String(s).slice(0, n);

// row: { gallery?, kind, page?, name?, sid?, ref?, via? } — request: per dispositivo e paese
export async function logEvent(env, row, request) {
  try {
    const ua = request ? request.headers.get("user-agent") || "" : "";
    await env.DB.prepare("INSERT INTO events (at, sid, gallery, kind, page, name, dev, country, ref, via) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .bind(new Date().toISOString(), cut(row.sid, 24), row.gallery || null, row.kind, cut(row.page, 120), cut(row.name, 120),
        request ? device(ua) : null, request && request.cf ? cut(request.cf.country, 2) : null, cut(row.ref, 80), cut(row.via, 80)).run();
  } catch {}
}
