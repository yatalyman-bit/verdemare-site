// Prezzo delle foto di una open session: il più conveniente per il cliente.
// Pacchetti (es. 1 foto 10€, 4 foto 20€), poi ogni foto in più +extra (es. 3€), con un tetto: il prezzo di "tutte" (photos 0).
// Stesso calcolo nel browser (static/js/openprice.js deve restare uguale).
export function openPrice(n, tiers, extra = 0) {
  if (!n) return 0;
  const all = tiers.find(t => !t.photos), packs = tiers.filter(t => t.photos > 0);
  const cap = all ? all.price : Infinity;
  if (!packs.length) return cap;
  // fino al pacchetto più grande: la combinazione più conveniente di pacchetti
  const top = packs.reduce((a, p) => p.photos > a.photos ? p : a);
  const dp = [0], m = Math.min(n, top.photos);
  for (let i = 1; i <= m; i++) { dp[i] = Infinity; for (const p of packs) dp[i] = Math.min(dp[i], dp[Math.max(0, i - p.photos)] + p.price); }
  // oltre il pacchetto più grande: ogni foto in più costa "extra" (se impostato), mai oltre il prezzo di "tutte"
  let price = n <= top.photos ? dp[n] : extra > 0 ? dp[top.photos] + (n - top.photos) * extra : null;
  if (price === null) { for (let i = m + 1; i <= n; i++) { dp[i] = Infinity; for (const p of packs) dp[i] = Math.min(dp[i], dp[Math.max(0, i - p.photos)] + p.price); } price = dp[n]; }
  return Math.min(cap, price);
}
