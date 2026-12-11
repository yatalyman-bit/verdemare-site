// Ospite arrivato dal QR di un hotel (/book/<id>/ → /?via=<id>&n=<nome>):
// ricorda l'hotel per 30 giorni e lo aggiunge a tutti i messaggi WhatsApp, così si sa chi ha portato il cliente.
(() => {
  const K = "vm-via", q = new URLSearchParams(location.search);
  let v = null;
  // il browser di Flavio (ha aperto Studio) non viene mai segnato come ospite; ?via=off cancella il segno
  // ?guest=1 (pulsante "Vedi il sito come un ospite" in Studio): questo browser torna a essere un ospite qualsiasi
  try { if (q.get("guest")) { localStorage.removeItem("vm-owner"); history.replaceState(null, "", location.pathname + location.hash); } } catch {}
  try { if (q.get("via") === "off" || localStorage.getItem("vm-owner")) { localStorage.removeItem(K); if (q.get("via")) history.replaceState(null, "", location.pathname + location.hash); window.vmTag = m => m; return; } } catch {}
  try {
    if (q.get("via") && q.get("n")) { v = { id: q.get("via").slice(0, 80), n: q.get("n").slice(0, 80), t: Date.now() }; localStorage.setItem(K, JSON.stringify(v)); history.replaceState(null, "", location.pathname + location.hash); }
    else { v = JSON.parse(localStorage.getItem(K) || "null"); if (v && Date.now() - v.t > 30 * 864e5) { localStorage.removeItem(K); v = null; } }
  } catch { v = null; }
  const tag = msg => v ? msg.replace(/^Hi Flavio!/, `Hi Flavio! I'm staying at ${v.n}.`).replace(/^(?!Hi Flavio! I'm staying)/, `(Guest at ${v.n}) `) : msg;
  window.vmTag = tag;
  if (!v) return;
  const fix = a => { try { const u = new URL(a.href); if (u.hostname !== "wa.me" || a.dataset.via || a.hasAttribute("data-novia")) return; u.searchParams.set("text", tag(u.searchParams.get("text") || "Hi Flavio! I'd like info on a private surf session.")); a.href = u.toString(); a.dataset.via = 1; } catch {} };
  const run = () => document.querySelectorAll('a[href^="https://wa.me/"]').forEach(fix);
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", run) : run();
})();

// Pallino verde su "Find your photos" quando ci sono open session online
(() => {
  const go = () => fetch("/api/open").then(r => r.ok ? r.json() : []).then(l => { if (l.length) document.querySelectorAll(".fyp .live,.m-fyp .live,.burger summary .live").forEach(e => e.hidden = false); }).catch(() => {});
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", go) : go();
})();

// Statistiche del sito per il Report di Studio: pagina vista e clic su WhatsApp / Instagram / email.
// Niente cookie né dati personali: sid = numero a caso della visita (si perde chiudendo la scheda).
// Il browser di Flavio (ha aperto Studio) non conta.
(() => {
  let sid = "", via = "";
  try {
    if (localStorage.getItem("vm-owner")) return;
    sid = sessionStorage.getItem("vm-sid") || ""; if (!sid) { sid = Math.random().toString(36).slice(2, 14); sessionStorage.setItem("vm-sid", sid); }
    const v = JSON.parse(localStorage.getItem("vm-via") || "null"); if (v && v.n) via = v.n;
  } catch { return; }
  if (navigator.webdriver) return;
  const page = location.pathname;
  const ref = document.referrer && !document.referrer.startsWith(location.origin) ? document.referrer : "";
  const send = ev => {
    const body = JSON.stringify({ sid, page, ref, via, ev });
    try { if (!(navigator.sendBeacon && navigator.sendBeacon("/api/ev", new Blob([body], { type: "text/plain" })))) fetch("/api/ev", { method: "POST", body, keepalive: true }).catch(() => {}); } catch {}
  };
  send([{ k: "pv" }]);
  document.addEventListener("click", e => {
    const a = e.target.closest && e.target.closest("a[href]"); if (!a) return;
    const h = a.getAttribute("href") || "";
    const k = /^https:\/\/wa\.me\//.test(h) ? "wa" : /instagram\.com/.test(h) ? "ig" : /^mailto:/.test(h) ? "mail" : null;
    if (k) send([{ k }]);
  }, true);
})();
