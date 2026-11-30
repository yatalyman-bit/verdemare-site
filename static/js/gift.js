// Pagina Gift: scegli la sessione, vedi il prezzo, compri e paghi subito (PayPal/Wise con l'importo già scritto).
// L'ordine arriva a Studio → Prenotazioni; Flavio controlla il pagamento e manda il buono in PDF (Studio → Buono).
(() => {
  const f = document.getElementById("giftf"); if (!f) return;
  const D = JSON.parse(document.getElementById("g-data").textContent), P = D.prices, $ = s => document.querySelector(s);
  const names = { photo: "Surf photos · 1 hour", shoot: "Surf + lifestyle shoot · 1h30", video: "Video: edited reel + all clips · 1 hour", clips: "Video: clips only · 1 hour" };
  const type = n => n == 1 ? "Solo" : n == 2 ? "Couple" : "Friends";
  const price = (k, n) => k === "shoot" ? P.photo[n - 1] + P.shoot : P[k][n - 1];
  function draw() {
    const n = +f.n.value, k = f.k.value;
    $("#gsum").textContent = `${type(n)} · ${names[k]}`;
    $("#gtot").textContent = price(k, n) + "€";
  }
  f.addEventListener("input", draw); f.addEventListener("change", draw); f.addEventListener("submit", e => e.preventDefault()); draw();
  $("#ggo").onclick = async () => {
    const fd = Object.fromEntries(new FormData(f)), err = $("#gerr"); err.textContent = "";
    if (!fd.to.trim() || !fd.from.trim() || fd.contact.trim().length < 5) { err.textContent = "Please add their name, your name and your email or WhatsApp."; return; }
    $("#ggo").disabled = true;
    try {
      const r = await fetch("/api/booking", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "gift", n: fd.n, svc: fd.k, to: fd.to, name: fd.from, contact: fd.contact, msg: fd.msg, website: fd.website }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { err.textContent = j.error || "Something went wrong. Please try again."; $("#ggo").disabled = false; return; }
      f.querySelectorAll("input,select").forEach(x => x.disabled = true); $("#ggo").hidden = true;
      vmPay.render($("#gpay"), {
        payments: D.payments, amount: j.total, ref: `Gift ${j.id} for ${fd.to.trim()}`,
        done: `Thanks! I check the payment and send you the voucher for ${fd.to.trim()} as a PDF, the same day.`,
        claim: async how => { const c = await fetch(`/api/booking/${j.id}?k=${j.k}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ how }) }); if (!c.ok) throw 0; },
      });
      $("#gpay").scrollIntoView({ behavior: "smooth", block: "center" });
    } catch { err.textContent = "Connection problem. Please try again."; $("#ggo").disabled = false; }
  };
})();
