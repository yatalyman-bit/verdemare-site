// Prenotazioni dal sito: il prezzo si ricalcola sempre qui dal listino (data/site.yaml → /site.json),
// quello mandato dal browser non conta.
export const SVC = { photo: "Surf photos", shoot: "Surf + lifestyle shoot", video: "Video: edited reel + all clips", clips: "Video: clips only" };
export const GROUP = n => (n === 1 ? "Solo" : n === 2 ? "Couple" : "Friends");

export function quote(P, b, gift = false) {
  const svc = Object.hasOwn(SVC, b.svc) ? b.svc : null;
  const n = Math.round(+b.n);
  if (!svc || !(n >= 1 && n <= 4) || !P || !P.photo) return null;
  const x = gift ? 0 : Math.max(0, Math.min(4, Math.round(+b.x || 0)));
  const w = gift ? 0 : (+b.w ? 1 : 0);
  const base = svc === "shoot" ? P.photo[n - 1] + P.shoot : P[svc][n - 1];
  const lines = [[`${SVC[svc]} · ${n} surfer${n > 1 ? "s" : ""} · ${svc === "shoot" ? "1h" + P.shoot_minutes : "1 hour"}`, base]];
  if (x) lines.push([`Extra time +${x * 30} min`, x * P.extra_hour / 2]);
  if (w) lines.push(["Ericeira or Nazaré", P.travel]);
  const total = lines.reduce((a, l) => a + l[1], 0);
  return { svc, n, x, w, group: GROUP(n), lines, total, pay: gift ? total : Math.ceil(total / 2) };
}
