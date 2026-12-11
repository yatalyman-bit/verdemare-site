// Pagina /booking/: scegli la sessione, paghi l'acconto del 50% e la prenotazione arriva a Studio.
// Il prezzo vero lo ricalcola il server; qui serve solo a mostrarlo.
(() => {
  const D = JSON.parse(document.getElementById("q-data").textContent), P = D.prices, f = document.getElementById("q");
  const NAMES = { photo: "Surf photos", shoot: "Surf + lifestyle shoot", video: "Video: edited reel + all clips", clips: "Video: clips only" };
  const $ = s => document.querySelector(s), esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
  const each = (t, n) => { const e = t / n; return Number.isInteger(e) ? e + "€" : Number.isInteger(e * 2) ? e.toFixed(2) + "€" : "≈" + Math.round(e) + "€"; };
  // arrivando da una pagina sessione: ?n=2&svc=shoot&x=1&w=0
  const q = new URLSearchParams(location.search);
  const set = (name, v) => { const el = f.querySelector(`[name=${name}][value="${v}"]`); if (el) el.checked = true; else if (f[name] && f[name].tagName === "SELECT") f[name].value = v; };
  ["n", "svc", "w"].forEach(k => q.get(k) && set(k, q.get(k))); if (q.get("x")) f.x.value = q.get("x");
  // sconto "torna in acqua" (link dalla gallery): lo mostriamo solo se il server lo conferma
  let BACK = null;
  const bt = q.get("back") || (() => { try { return sessionStorage.getItem("vm-back"); } catch { return null; } })();
  if (bt) fetch(`/api/booking/back?t=${encodeURIComponent(bt)}`).then(r => r.ok ? r.json() : null).then(j => {
    if (!j) { try { sessionStorage.removeItem("vm-back"); } catch {} return; }
    BACK = { t: bt, ...j }; try { sessionStorage.setItem("vm-back", bt); } catch {}
    const n = $("#q-back"); n.hidden = false; n.textContent = `Welcome back! ${j.off}€ off, booking by ${new Date(j.until).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}.`;
    calc();
  }).catch(() => {});
  function calc() {
    const svc = f.svc.value, n = +f.n.value, x = +f.x.value, w = +f.w.value;
    const base = svc === "shoot" ? P.photo[n - 1] + P.shoot : P[svc][n - 1];
    const lines = [[`${NAMES[svc]} · ${n} surfer${n > 1 ? "s" : ""}`, base]];
    if (x) lines.push([`Extra time +${x * 30} min`, x * P.extra_hour / 2]);
    if (w) lines.push(["Ericeira or Nazaré", P.travel]);
    if (BACK) lines.push(["Welcome back", -Math.min(BACK.off, lines.reduce((a, l) => a + l[1], 0))]);
    const tot = lines.reduce((a, l) => a + l[1], 0);
    $("#q-lines").innerHTML = lines.map(([a, b]) => `<div class="q-row"><span>${a}</span><span>${b}€</span></div>`).join("");
    $("#q-tot").textContent = tot + "€"; $("#q-dep").textContent = Math.ceil(tot / 2) + "€";
    $("#q-each").textContent = n > 1 ? `${each(tot, n)} each, split between ${n}.` : "";
    $(".hint4").hidden = !(n === 4 && x === 0);
  }
  f.addEventListener("change", calc); calc();
  const KEY = "vm-booking";
  const STAT = {
    new: b => b.claimed ? "Thanks! I'm checking your payment. Then we pick the day together." : "Your booking is saved. Pay the deposit to confirm it.",
    confirmed: b => b.day ? `Confirmed ✓ Your session: ${new Date(b.day + "T12:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}.` : "Confirmed ✓ Deposit received. Now we pick the best day together, looking at the forecast.",
    done: () => "Done ✓ Thanks for surfing with me! Your photos arrive in your online gallery.",
    cancelled: () => "This booking was cancelled.",
  };
  function done(b, k) {
    $("#bk-form").hidden = true; document.querySelector(".bk-sum").hidden = true;
    const box = $("#bk-done"); box.hidden = false;
    const link = `${location.origin}/booking/#b=${b.id}&k=${k}`;
    box.innerHTML = `<h1>Booking ${esc(b.id)}</h1>
      <div class="q-out">${(b.lines || []).map(([a, c]) => `<div class="q-row"><span>${esc(a)}</span><span>${c}€</span></div>`).join("")}
      <div class="q-tot"><span>Total</span><strong>${b.total}€</strong></div><div class="q-tot bk-dep"><span>Deposit (50%)</span><strong>${b.pay}€</strong></div></div>
      ${b.partner ? `<p class="small muted">Booked through <strong>${esc(b.partner)}</strong></p>` : ""}
      <p class="bk-st"><strong>${esc(STAT[b.status] ? STAT[b.status](b) : "")}</strong></p>
      <div id="bk-pay"></div>
      <div class="help"><a class="btn" href="https://wa.me/${D.wa}?text=${encodeURIComponent(`Hi Flavio! It's ${b.name || ""}, booking ${b.id}. Let's pick the day!`)}" target="_blank" rel="noopener">${b.status === "confirmed" && b.day ? "Message me on WhatsApp" : "Pick the day with me on WhatsApp"}</a><a class="btn btn-o" href="/prices/#faq">Read the FAQ</a>
      <p class="small muted">Questions or doubts? Message me: I always reply myself, never a bot.</p></div>
      <p class="small muted" style="margin-top:18px">Your booking link (it works on any device): <a href="${link}">${esc(link)}</a></p>
      <p class="small"><a href="/booking/" id="bk-new">Book another session</a></p>`;
    $("#bk-new").onclick = () => { try { localStorage.removeItem(KEY); } catch {} };
    if (b.status === "new") vmPay.render($("#bk-pay"), {
      payments: D.payments, amount: b.pay, ref: `Booking ${b.id}`, claimed: b.claimed,
      done: "Thanks! I'm checking your payment. Then we pick the day together.",
      claim: async how => { const r = await fetch(`/api/booking/${b.id}?k=${k}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ how }) }); if (!r.ok) throw 0; },
    });
    window.scrollTo({ top: 0 });
  }
  async function load(id, k) {
    try { const r = await fetch(`/api/booking/${id}?k=${k}`); if (!r.ok) throw 0; done(await r.json(), k); return true; } catch { return false; }
  }
  $("#bk-go").onclick = async () => {
    const fd = Object.fromEntries(new FormData(f)); const err = $("#bk-err"); err.textContent = "";
    if (!fd.name.trim() || fd.contact.trim().length < 5) { err.textContent = "Please add your name and your WhatsApp number or email."; f.name.focus(); return; }
    let via = null; try { via = JSON.parse(localStorage.getItem("vm-via") || "null"); } catch {}
    $("#bk-go").disabled = true;
    try {
      const r = await fetch("/api/booking", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...fd, via, back: BACK ? BACK.t : "" }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { err.textContent = j.error || "Something went wrong. Please try again."; $("#bk-go").disabled = false; return; }
      try { localStorage.setItem(KEY, JSON.stringify({ id: j.id, k: j.k })); sessionStorage.removeItem("vm-back"); } catch {}
      history.replaceState(null, "", `#b=${j.id}&k=${j.k}`);
      done({ ...j, name: fd.name.trim(), status: "new", claimed: false }, j.k);
    } catch { err.textContent = "Connection problem. Please try again."; $("#bk-go").disabled = false; }
  };
  // "Dove alloggi?": le strutture partner (chi ti ha mandato qui prende la sua parte). Se arrivi dal QR è già scelta.
  fetch("/api/partners").then(r => r.ok ? r.json() : []).then(list => {
    if (!list.length) return;
    const s = $("#bk-stay"); let via = null; try { via = JSON.parse(localStorage.getItem("vm-via") || "null"); } catch {}
    s.insertAdjacentHTML("beforeend", list.map(p => `<option value="${esc(p.id)}">${esc(p.name)}${p.zone ? " · " + esc(p.zone) : ""}</option>`).join("") + `<option value="other">Somewhere else</option>`);
    if (via && list.some(p => p.id === via.id)) s.value = via.id;
    $("#bk-stay-l").hidden = false;
  }).catch(() => {});
  // link personale (#b=…&k=…) o prenotazione salvata su questo dispositivo
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get("b") && h.get("k")) load(h.get("b"), h.get("k"));
})();
