// Pagare dal sito, uguale ovunque (prenotazione, buono regalo): pulsanti PayPal/Revolut/Wise con l'importo,
// causale da copiare, poi "I've paid" che avvisa Flavio (lo controlla lui e conferma da Studio).
window.vmPay = (() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const money = v => (Math.round(v * 100) % 100 ? (+v).toFixed(2) : String(Math.round(v)));
  function href(p, amount, ref) {
    let u = /^https?:/.test(p.url) ? p.url : "https://" + p.url;
    const a = money(amount);
    if (/paypal\.(me|com\/paypalme)/i.test(u)) return u.replace(/[?#].*$/, "").replace(/\/+$/, "") + "/" + a + "EUR";
    if (/wise\.com|transferwise\.com/i.test(u)) return u + (u.includes("?") ? "&" : "?") + "amount=" + a + "&currency=EUR&description=" + encodeURIComponent(ref);
    return u;
  }
  // box: elemento dove disegnare; claim(how) → Promise; done: testo dopo "I've paid"
  function render(box, { payments, amount, ref, claim, done, claimed }) {
    if (claimed) { box.innerHTML = `<p class="pay-done">✓ ${esc(done)}</p>`; return; }
    const ps = (payments || []).filter(p => p.url);
    let how = "";
    box.innerHTML = `<p><strong>1. Pay ${money(amount)}€ now</strong></p>
      <div class="pay-chips">${ps.map(p => `<a class="pay-chip" href="${esc(href(p, amount, ref))}" target="_blank" rel="noopener" data-how="${esc(p.name)}"><b>${esc(p.name)}</b> · ${/revolut/i.test(p.url) ? "enter " : ""}${money(amount)}€</a>`).join("")}</div>
      <p class="small muted">In the payment note write: <b>${esc(ref)}</b> <button type="button" class="linkbtn" data-copy>copy</button></p>
      <p style="margin-top:14px"><strong>2. Paid? Let me know</strong></p>
      <button type="button" class="btn" data-claim>I've paid</button> <span class="small muted" data-st></span>`;
    box.querySelectorAll("[data-how]").forEach(a => a.addEventListener("click", () => { how = a.dataset.how; }));
    box.querySelector("[data-copy]").onclick = e => { navigator.clipboard && navigator.clipboard.writeText(ref); e.target.textContent = "copied ✓"; };
    box.querySelector("[data-claim]").onclick = async e => {
      e.target.disabled = true; box.querySelector("[data-st]").textContent = "Sending…";
      try { await claim(how); box.innerHTML = `<p class="pay-done">✓ ${esc(done)}</p>`; }
      catch { e.target.disabled = false; box.querySelector("[data-st]").textContent = "Something went wrong, please try again."; }
    };
  }
  return { href, render, money, esc };
})();
