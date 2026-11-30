// Pagina Gift: scegli la sessione, vedi il prezzo e paghi subito (PayPal/Wise con l'importo già scritto),
// poi mandi i dettagli su WhatsApp e Flavio prepara il buono in PDF (Studio → Buono).
(() => {
  const f = document.getElementById("giftf"); if (!f) return;
  const D = JSON.parse(document.getElementById("g-data").textContent), P = D.prices;
  const names = { photo: "Surf photos · 1 hour", shoot: "Surf + lifestyle shoot · 1h30", video: "Video: edited reel + all clips · 1 hour", clips: "Video: clips only · 1 hour" };
  const type = n => n == 1 ? "Solo" : n == 2 ? "Couple" : "Friends";
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const price = (k, n) => k === "shoot" ? P.photo[n - 1] + P.shoot : P[k][n - 1];
  function href(p, amt, ref) {
    let u = /^https?:/.test(p.url) ? p.url : "https://" + p.url;
    if (/paypal\.(me|com\/paypalme)/i.test(u)) return u.replace(/[?#].*$/, "").replace(/\/+$/, "") + "/" + amt + "EUR";
    if (/wise\.com/i.test(u)) return u + (u.includes("?") ? "&" : "?") + "amount=" + amt + "&currency=EUR&description=" + encodeURIComponent(ref);
    return u;
  }
  function draw() {
    const n = +f.n.value, k = f.k.value, tot = price(k, n), to = f.to.value.trim(), from = f.from.value.trim();
    document.getElementById("gsum").textContent = `${type(n)} · ${names[k]}`;
    document.getElementById("gtot").textContent = tot + "€";
    const ok = to && from, ref = `Gift voucher for ${to || "…"}`;
    const pays = (D.payments || []).filter(p => p.url);
    const wa = `https://wa.me/${D.whatsapp}?text=` + encodeURIComponent(`Hi Flavio! I've paid ${tot}€ for a gift voucher.\n\nFor: ${to}\nFrom: ${from}\nSession: ${type(n)} · ${names[k]}${f.msg.value.trim() ? `\nMessage: ${f.msg.value.trim()}` : ""}\n\nPaid with: `);
    document.getElementById("gpay").innerHTML = !ok
      ? `<p class="muted small">Add their name and yours to see how to pay.</p>`
      : `<p><strong>1. Pay ${tot}€</strong></p><div class="chips">${pays.map(p => `<a class="chip" href="${esc(href(p, tot, ref))}" target="_blank" rel="noopener"><b>${esc(p.name)}</b> · ${/revolut/i.test(p.url) ? "enter " : ""}${tot}€</a>`).join("")}</div>
         <p class="muted small">In the payment note write: <b>${esc(ref)}</b></p>
         <p style="margin-top:14px"><strong>2. Send me the details</strong></p>
         <a class="btn" href="${wa}">I've paid: send on WhatsApp</a>
         <p class="muted small">I check the payment and send you the voucher as a PDF, the same day.</p>`;
  }
  f.addEventListener("input", draw); f.addEventListener("change", draw); f.addEventListener("submit", e => e.preventDefault());
  draw();
})();
