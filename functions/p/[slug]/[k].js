import { ensureSchema } from "../../../lib/access.js";
import { partners, ledger } from "../../../lib/partners.js";

// Pagina privata del partner: tutto quello che lo riguarda, scritto dal sistema nel momento in cui succede.
// Non serve guardarla: le email arrivano da sole. È lì per chi vuole controllare.
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eur = n => (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, "") + "€";
const KIND = { new: "New booking", confirmed: "Deposit paid", done: "Session done", cancelled: "Cancelled", reopened: "Reopened", deleted: "Deleted", payout: "Paid to you" };
const day = s => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const month = m => new Date(m + "-01T12:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric" });

export async function onRequestGet({ env, params }) {
  const notFound = () => new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  if (!env.DB) return notFound();
  await ensureSchema(env.DB);
  const slug = String(params.slug || ""), k = String(params.k || "");
  const row = await env.DB.prepare("SELECT k FROM partner_keys WHERE slug = ?").bind(slug).first();
  if (!row || k.length < 20 || row.k !== k) return notFound();
  const p = (await partners(env))[slug]; if (!p) return notFound();
  const L = await ledger(env, slug), pct = Math.max(0, Math.min(50, +p.pct || 15));
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(p.name)} · Verdemare partner</title>
<style>body{margin:0;background:#10261f;color:#f4efe6;font:16px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}main{max-width:820px;margin:auto;padding:28px 18px 60px}
h1{font-size:1.7rem;margin:0 0 4px}p{color:#cfd8d3}.k{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:20px 0}
.k div{background:#173a2f;border-radius:14px;padding:14px}.k b{display:block;font-size:1.6rem;color:#f08a3c}.k span{font-size:.85rem;color:#bcc8c2}
table{width:100%;border-collapse:collapse;font-size:.95rem}td,th{text-align:left;padding:9px 6px;border-bottom:1px solid #2a4a3f;vertical-align:top}th{color:#bcc8c2;font-weight:600;font-size:.8rem;text-transform:uppercase}
td.a{text-align:right;white-space:nowrap;font-weight:700}.n{color:#9fb0a8;font-size:.85rem}.pay td{color:#8fd19e}h2{font-size:1.1rem;margin:30px 0 6px}</style></head><body><main>
<h1>${esc(p.name)}</h1><p>Your guests' surf sessions with Verdemare, written down by the booking system the moment they happen. Lines are only ever added, never edited or removed. You get the same by email, so there's nothing you need to check here.</p>
<div class="k"><div><b>${eur(L.earned)}</b><span>earned so far (${pct}%)</span></div><div><b>${eur(L.paid)}</b><span>paid to you</span></div><div><b>${eur(L.owed)}</b><span>to be paid</span></div><div><b>${L.scans.reduce((a, x) => a + x.n, 0)}</b><span>QR code scans</span></div></div>
<h2>Everything, newest first</h2>
${L.log.length ? `<table><thead><tr><th>Date</th><th>What</th><th>Booking</th><th style="text-align:right">You</th></tr></thead><tbody>${L.log.map(x => `<tr class="${x.kind === "payout" ? "pay" : ""}"><td class="n">${day(x.at)}</td><td><b>${KIND[x.kind] || esc(x.kind)}</b><br>${esc(x.label)}${x.note ? `<br><span class="n">${esc(x.note)}</span>` : ""}</td><td class="n">${esc(x.booking || "")}</td><td class="a">${x.amount ? (x.kind === "payout" ? "−" : x.amount > 0 ? "+" : "−") + eur(Math.abs(x.amount)) : ""}</td></tr>`).join("")}</tbody></table>` : `<p>Nothing yet. When a guest books with your QR code, or says they're staying with you, it shows up here and you get an email.</p>`}
${L.scans.length ? `<h2>QR code scans per month</h2><table><tbody>${L.scans.map(s => `<tr><td>${month(s.m)}</td><td class="a">${s.n}</td></tr>`).join("")}</tbody></table>` : ""}
<p class="n" style="margin-top:30px">How it works: you earn ${pct}% of every session your guests do. If a guest cancels and I keep the deposit, you get ${pct}% of the deposit. Paid at the end of each month. Questions: just reply to any email, or WhatsApp me.</p>
</main></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY", "Content-Security-Policy": "frame-ancestors 'none'" } });
}
