// Verifica che la richiesta sia passata da Cloudflare Access (login con codice via email).
// Se Access non è configurato, Desk resta chiuso: meglio chiuso che aperto a tutti.
let jwksCache = { keys: null, at: 0 };

function b64urlToBytes(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}
const decodeJSON = s => JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));

function readToken(request) {
  const h = request.headers.get("Cf-Access-Jwt-Assertion");
  if (h) return h;
  const m = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)CF_Authorization=([^;]+)/);
  return m ? m[1] : null;
}

async function keys(team) {
  if (jwksCache.keys && Date.now() - jwksCache.at < 3600e3) return jwksCache.keys;
  const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error("certs " + r.status);
  jwksCache = { keys: (await r.json()).keys || [], at: Date.now() };
  return jwksCache.keys;
}

export async function verifyAccess(request, env) {
  const team = (env.ACCESS_TEAM_DOMAIN || "").replace(/^https?:\/\//, "").replace(/\/$/, "");
  const aud = env.ACCESS_AUD || "";
  if (!team || !aud) return { ok: false, status: 503, why: "Desk non ancora protetto: manca la configurazione di Cloudflare Access." };
  const tok = readToken(request);
  if (!tok) return { ok: false, status: 401, why: "Accesso richiesto." };
  const parts = tok.split(".");
  if (parts.length !== 3) return { ok: false, status: 401, why: "Token non valido." };
  let head, claims;
  try { head = decodeJSON(parts[0]); claims = decodeJSON(parts[1]); } catch { return { ok: false, status: 401, why: "Token non valido." }; }
  if (head.alg !== "RS256") return { ok: false, status: 401, why: "Token non valido." };
  const jwk = (await keys(team)).find(k => k.kid === head.kid);
  if (!jwk) return { ok: false, status: 401, why: "Token non valido." };
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const good = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlToBytes(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  const now = Math.floor(Date.now() / 1000);
  const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!good || claims.exp < now || !auds.includes(aud) || claims.iss !== `https://${team}`)
    return { ok: false, status: 401, why: "Accesso scaduto o non valido." };
  return { ok: true, email: claims.email || "" };
}

export const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK (id = 1), rev INTEGER NOT NULL, data TEXT NOT NULL, updated TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS clicks (slug TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (slug, day))",
  "CREATE TABLE IF NOT EXISTS galleries (id TEXT PRIMARY KEY, client TEXT NOT NULL, title TEXT NOT NULL, created TEXT NOT NULL, expires TEXT NOT NULL, paid INTEGER NOT NULL DEFAULT 0, files TEXT NOT NULL DEFAULT '[]', zip_size INTEGER NOT NULL DEFAULT 0, ready INTEGER NOT NULL DEFAULT 0)",
  "CREATE TABLE IF NOT EXISTS open_orders (id TEXT PRIMARY KEY, gallery TEXT NOT NULL, k TEXT NOT NULL, created TEXT NOT NULL, photos TEXT NOT NULL, total INTEGER NOT NULL, name TEXT, contact TEXT, note TEXT, status TEXT NOT NULL DEFAULT 'new', paid TEXT)",
  "CREATE TABLE IF NOT EXISTS bookings (id TEXT PRIMARY KEY, k TEXT NOT NULL, created TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'session', data TEXT NOT NULL, total INTEGER NOT NULL, pay INTEGER NOT NULL, name TEXT, contact TEXT, dates TEXT, note TEXT, via TEXT, status TEXT NOT NULL DEFAULT 'new', day TEXT, claimed TEXT, claimed_how TEXT)",
  "CREATE TABLE IF NOT EXISTS print_orders (id TEXT PRIMARY KEY, gallery TEXT NOT NULL, created TEXT NOT NULL, items TEXT NOT NULL, total INTEGER NOT NULL, name TEXT, email TEXT, phone TEXT, address TEXT, country TEXT, note TEXT, status TEXT NOT NULL DEFAULT 'new', shipped TEXT)",
  // cosa scarica il cliente (per avvisare Flavio e mostrarlo in Studio)
  "CREATE TABLE IF NOT EXISTS downloads (gallery TEXT NOT NULL, at TEXT NOT NULL, how TEXT NOT NULL, name TEXT NOT NULL, bytes INTEGER NOT NULL DEFAULT 0, notified INTEGER NOT NULL DEFAULT 0)",
  "CREATE INDEX IF NOT EXISTS downloads_g ON downloads (gallery, at)",
  // CRC degli originali, calcolato a pezzi: serve allo zip creato mentre si scarica (lib/zip.js)
  "CREATE TABLE IF NOT EXISTS file_crc (gallery TEXT NOT NULL, name TEXT NOT NULL, etag TEXT NOT NULL, size INTEGER NOT NULL, pos INTEGER NOT NULL, crc INTEGER NOT NULL, PRIMARY KEY (gallery, name))",
  // cosa succede sul sito e nelle gallery (storico per cliente + Report in Studio). Niente IP, niente cookie:
  // sid = numero a caso della visita (si perde chiudendo la scheda). Le righe di una gallery si cancellano con lei,
  // quelle del sito dopo 13 mesi (cleanup).
  "CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, sid TEXT, gallery TEXT, kind TEXT NOT NULL, page TEXT, name TEXT, dev TEXT, country TEXT, ref TEXT, via TEXT)",
  "CREATE INDEX IF NOT EXISTS events_g ON events (gallery, at)",
  "CREATE INDEX IF NOT EXISTS events_at ON events (at)",
  // com'è andata, dal cliente dopo aver scaricato: voto 1-3, commento, permesso di pubblicarlo (recensione)
  // tentativi di password sbagliati per Studio (solo l'ora, niente IP): oltre una soglia si blocca per 15 minuti
  "CREATE TABLE IF NOT EXISTS login_fail (at TEXT NOT NULL)",
  // pezzi dello zoom visti da chi non ha pagato: impronta dell'IP (hash, non l'IP) + pezzo. Serve a non dare a nessuno
  // tutti i pezzi di una foto (si potrebbero ricomporre). Righe cancellate dopo 2 giorni (cleanup) e con la gallery.
  "CREATE TABLE IF NOT EXISTS zt_seen (gallery TEXT NOT NULL, who TEXT NOT NULL, photo TEXT NOT NULL, tile TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (gallery, who, tile))",
  // partner: registro che si può solo aggiungere (mai modificare né cancellare) + chiave della loro pagina privata
  "CREATE TABLE IF NOT EXISTS partner_log (slug TEXT NOT NULL, at TEXT NOT NULL, booking TEXT, kind TEXT NOT NULL, label TEXT NOT NULL, amount REAL NOT NULL DEFAULT 0, note TEXT)",
  "CREATE INDEX IF NOT EXISTS partner_log_s ON partner_log (slug, at)",
  "CREATE TABLE IF NOT EXISTS partner_keys (slug TEXT PRIMARY KEY, k TEXT NOT NULL, created TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS feedback (gallery TEXT NOT NULL, ord TEXT NOT NULL DEFAULT '', at TEXT NOT NULL, client TEXT, rating INTEGER NOT NULL, comment TEXT, public INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (gallery, ord))",
];
// Colonne aggiunte dopo: si aggiungono da sole al primo avvio (se esistono già, l'errore si ignora).
const MIGRATIONS = [
  "ALTER TABLE galleries ADD COLUMN kind TEXT NOT NULL DEFAULT 'private'",
  "ALTER TABLE galleries ADD COLUMN pruned INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE galleries ADD COLUMN listed INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE galleries ADD COLUMN due INTEGER NOT NULL DEFAULT 0",   // saldo da pagare, in centesimi
  "ALTER TABLE open_orders ADD COLUMN removed TEXT NOT NULL DEFAULT '[]'",   // foto tolte da un ordine: si possono rimettere
  // "Ho pagato" premuto dal cliente: data e metodo (PayPal, Revolut, Wise…). Il pagamento lo controlli tu.
  "ALTER TABLE galleries ADD COLUMN claimed TEXT",
  "ALTER TABLE galleries ADD COLUMN claimed_how TEXT",
  "ALTER TABLE open_orders ADD COLUMN claimed TEXT",
  "ALTER TABLE open_orders ADD COLUMN claimed_how TEXT",
  "ALTER TABLE print_orders ADD COLUMN claimed TEXT",
  "ALTER TABLE print_orders ADD COLUMN claimed_how TEXT",
  // pagamento verificato da Flavio (pulsante "✓ Pagato" nella notifica), quando lo sblocco richiede ancora un passo
  "ALTER TABLE open_orders ADD COLUMN verified TEXT",
  "ALTER TABLE print_orders ADD COLUMN verified TEXT",
  // gallery "sceglie lui": come una open session ma per una persona sola (niente "trova te stesso", tutte le foto sono sue)
  "ALTER TABLE galleries ADD COLUMN pick INTEGER NOT NULL DEFAULT 0",
  // link da condividere: foto col watermark che chiunque col link può vedere e salvare (niente saldo, niente stampe)
  "ALTER TABLE galleries ADD COLUMN share INTEGER NOT NULL DEFAULT 0",
  // foto e video regalati da Flavio dentro un ordine (non cambiano il prezzo)
  "ALTER TABLE open_orders ADD COLUMN gifts TEXT NOT NULL DEFAULT '[]'",
  // foto di copertina della gallery (anteprima del link su WhatsApp): vuota = la prima foto
  "ALTER TABLE galleries ADD COLUMN cover TEXT",
  // quando la gallery privata è stata pagata (per lo sconto "torna in acqua" entro N giorni)
  "ALTER TABLE galleries ADD COLUMN paid_at TEXT",
  // prenotazione fatta con lo sconto cliente che torna: da quale gallery (uno sconto per gallery/ordine)
  "ALTER TABLE bookings ADD COLUMN back TEXT",
  // a quale partner va la commissione (dal QR o da "Dove alloggi?")
  "ALTER TABLE bookings ADD COLUMN partner TEXT",
];
// Lo schema si controlla con UNA query: la versione salvata nel database. Le tabelle e le colonne nuove
// si creano solo quando cambia (prima erano ~30 query a ogni avvio del server: pagine lente al primo colpo).
const SCHEMA_V = (() => { let h = 5381; for (const c of SCHEMA.concat(MIGRATIONS).join("|")) h = (h * 33 ^ c.charCodeAt(0)) >>> 0; return h.toString(36); })();
let ready = null;
export function ensureSchema(db) {
  return ready ||= (async () => {
    try { const r = await db.prepare("SELECT v FROM schema_meta WHERE k = 'v'").first(); if (r && r.v === SCHEMA_V) return; } catch {}
    await db.batch(SCHEMA.map(q => db.prepare(q)));
    for (const m of MIGRATIONS) { try { await db.prepare(m).run(); } catch {} }
    await db.batch([db.prepare("CREATE TABLE IF NOT EXISTS schema_meta (k TEXT PRIMARY KEY, v TEXT)"), db.prepare("INSERT OR REPLACE INTO schema_meta (k, v) VALUES ('v', ?)").bind(SCHEMA_V)]);
  })().catch(e => { ready = null; throw e; });
}
