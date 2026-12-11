import { json, needBindings } from "../../../lib/gallery.js";

// Report per Studio: sito pubblico e gallery negli ultimi N giorni. Tutto calcolato dal database del sito.
export async function onRequestGet({ env, request }) {
  const miss = needBindings(env); if (miss) return miss;
  const days = Math.max(1, Math.min(400, parseInt(new URL(request.url).searchParams.get("days")) || 30));
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const q = (sql, ...b) => env.DB.prepare(sql).bind(...b).all().then(r => r.results || []);
  const one = (sql, ...b) => env.DB.prepare(sql).bind(...b).first();

  // --- sito pubblico ---
  const [visits, pages, refs, countries, devs, clicks, hotels, daily, bookings] = await Promise.all([
    one("SELECT COUNT(DISTINCT sid) AS visits, COUNT(*) AS views FROM events WHERE gallery IS NULL AND kind = 'pv' AND at >= ?", since),
    q("SELECT page, COUNT(*) AS views, COUNT(DISTINCT sid) AS visits FROM events WHERE gallery IS NULL AND kind = 'pv' AND at >= ? GROUP BY page ORDER BY visits DESC LIMIT 12", since),
    q("SELECT ref, COUNT(DISTINCT sid) AS visits FROM events WHERE gallery IS NULL AND kind = 'pv' AND at >= ? AND ref IS NOT NULL AND ref != '' GROUP BY ref ORDER BY visits DESC LIMIT 10", since),
    q("SELECT country, COUNT(DISTINCT sid) AS visits FROM events WHERE gallery IS NULL AND kind = 'pv' AND at >= ? AND country IS NOT NULL AND country != '' GROUP BY country ORDER BY visits DESC LIMIT 10", since),
    q("SELECT dev, COUNT(DISTINCT sid) AS visits FROM events WHERE gallery IS NULL AND kind = 'pv' AND at >= ? GROUP BY dev", since),
    q("SELECT kind, page, COUNT(*) AS n FROM events WHERE gallery IS NULL AND kind IN ('wa','ig','mail') AND at >= ? GROUP BY kind, page ORDER BY n DESC", since),
    q("SELECT via, COUNT(DISTINCT sid) AS visits FROM events WHERE gallery IS NULL AND kind = 'pv' AND at >= ? AND via IS NOT NULL AND via != '' GROUP BY via ORDER BY visits DESC LIMIT 10", since),
    q("SELECT substr(at, 1, 10) AS day, COUNT(DISTINCT sid) AS visits FROM events WHERE gallery IS NULL AND kind = 'pv' AND at >= ? GROUP BY day ORDER BY day", since),
    q("SELECT kind, status, COUNT(*) AS n, SUM(total) AS total FROM bookings WHERE created >= ? GROUP BY kind, status", since),
  ]);
  // pagine da cui le visite se ne vanno (ultima pagina vista della visita) e quante visite scrivono su WhatsApp
  const [exits, waVisits] = await Promise.all([
    q(`SELECT page, COUNT(*) AS n FROM (SELECT sid, page, MAX(at) AS last FROM events WHERE gallery IS NULL AND kind = 'pv' AND at >= ? AND sid IS NOT NULL GROUP BY sid) GROUP BY page ORDER BY n DESC LIMIT 8`, since),
    one("SELECT COUNT(DISTINCT sid) AS n FROM events WHERE gallery IS NULL AND kind = 'wa' AND at >= ?", since),
  ]);

  // --- gallery ---
  const [opened, gdev, viewed, payScreens, orders, priv, dls, gsave] = await Promise.all([
    one("SELECT COUNT(DISTINCT gallery) AS galleries, COUNT(DISTINCT sid) AS visits FROM events WHERE gallery IS NOT NULL AND kind = 'g_open' AND at >= ?", since),
    q("SELECT dev, COUNT(DISTINCT sid) AS visits FROM events WHERE gallery IS NOT NULL AND kind = 'g_open' AND at >= ? GROUP BY dev", since),
    one("SELECT COUNT(*) AS views, COUNT(DISTINCT gallery || name) AS photos FROM events WHERE gallery IS NOT NULL AND kind = 'g_view' AND at >= ?", since),
    one("SELECT COUNT(DISTINCT gallery) AS n FROM events WHERE gallery IS NOT NULL AND kind = 'g_pay' AND at >= ?", since),
    one(`SELECT COUNT(*) AS orders, SUM(CASE WHEN claimed IS NOT NULL THEN 1 ELSE 0 END) AS claimed, SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) AS paid,
         SUM(CASE WHEN status = 'paid' THEN total ELSE 0 END) AS revenue, SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled FROM open_orders WHERE created >= ?`, since),
    one(`SELECT COUNT(*) AS n, SUM(g.due) AS due FROM events e JOIN galleries g ON g.id = e.gallery WHERE e.kind = 'g_paid' AND e.at >= ?`, since),
    one("SELECT COUNT(DISTINCT gallery) AS galleries, SUM(CASE WHEN how = 'zip' THEN 1 ELSE 0 END) AS zips, COUNT(DISTINCT CASE WHEN how != 'zip' THEN gallery || name END) AS files FROM downloads WHERE at >= ?", since),
    q("SELECT kind, COUNT(*) AS n FROM events WHERE gallery IS NOT NULL AND kind IN ('g_email','g_copy','g_print','g_zip','g_saveall','g_share','g_book') AND at >= ? GROUP BY kind", since),
  ]);
  // tempo tra la prima apertura della gallery e il pagamento (ordini pagati nel periodo)
  const waits = await q(`SELECT (julianday(o.paid) - julianday(MIN(e.at))) * 24 AS hours FROM open_orders o JOIN events e ON e.gallery = o.gallery AND e.kind = 'g_open'
    WHERE o.status = 'paid' AND o.paid >= ? GROUP BY o.id HAVING hours >= 0`, since);
  const hrs = waits.map(w => w.hours).sort((a, b) => a - b);
  const median = hrs.length ? hrs[Math.floor(hrs.length / 2)] : null;
  // gallery pagate ma ancora mai scaricate (da ricordare al cliente)
  const notSaved = await q(`SELECT g.id, g.client, g.expires FROM galleries g WHERE g.ready = 1 AND g.expires > ? AND (g.paid = 1 OR EXISTS (SELECT 1 FROM open_orders o WHERE o.gallery = g.id AND o.status = 'paid'))
    AND NOT EXISTS (SELECT 1 FROM downloads d WHERE d.gallery = g.id) ORDER BY g.expires LIMIT 20`, new Date().toISOString());

  // com'è andata: voti e commenti (gli ultimi 30)
  const [fbCount, fbList] = await Promise.all([
    q("SELECT rating, COUNT(*) AS n FROM feedback WHERE at >= ? GROUP BY rating", since),
    q("SELECT at, client, rating, comment, public FROM feedback WHERE at >= ? AND comment IS NOT NULL AND comment != '' ORDER BY at DESC LIMIT 30", since),
  ]);
  return json({ feedback: { counts: fbCount, list: fbList },
    days,
    site: { visits: visits.visits || 0, views: visits.views || 0, pages, refs, countries, devs, clicks, hotels, daily, exits, waVisits: waVisits.n || 0, bookings },
    galleries: { opened: opened.galleries || 0, visits: opened.visits || 0, devs: gdev, views: viewed.views || 0, photos: viewed.photos || 0, payScreens: payScreens.n || 0,
      orders: orders.orders || 0, claimed: orders.claimed || 0, paid: orders.paid || 0, cancelled: orders.cancelled || 0, revenue: orders.revenue || 0,
      privPaid: priv.n || 0, privRevenue: Math.round((priv.due || 0) / 100), downloads: dls, actions: gsave, medianHours: median, notSaved },
  });
}
