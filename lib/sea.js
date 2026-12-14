// Mare e meteo a Peniche da Open-Meteo (gratis, open source, senza chiave; dati CC BY 4.0, va citato).
// Una sola richiesta ogni 30 minuti per tutti i visitatori (cache), il resto è servito dalla cache.
export const SPOT = { name: "Peniche", lat: 39.36, lon: -9.38 };
const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
export const dir = d => (d == null || isNaN(d)) ? "" : DIRS[Math.round(((d % 360) + 360) % 360 / 45) % 8];
const r1 = x => x == null || isNaN(x) ? null : Math.round(x * 10) / 10;
const r0 = x => x == null || isNaN(x) ? null : Math.round(x);
const avg = a => { const v = a.filter(x => x != null && !isNaN(x)); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
// media vettoriale delle direzioni (360° e 0° sono vicini)
const avgDir = a => { const v = a.filter(x => x != null && !isNaN(x)); if (!v.length) return null; const s = v.reduce((p, d) => [p[0] + Math.sin(d * Math.PI / 180), p[1] + Math.cos(d * Math.PI / 180)], [0, 0]); return (Math.atan2(s[0], s[1]) * 180 / Math.PI + 360) % 360; };

// marine + forecast (orari, ora di Lisbona) → { now, days:[{date, sunrise, sunset, water, slots:[{label, wave, period, wdir, wind, gust, windDir, code}]}] }
export function shape(m, f, nowIso) {
  const H = m.hourly, F = f.hourly, D = f.daily;
  const idx = {}; F.time.forEach((t, i) => idx[t] = i);
  const row = i => { const t = H.time[i], j = idx[t]; return { t, wave: H.wave_height[i], period: H.wave_period[i], wdir: H.wave_direction[i], sst: (H.sea_surface_temperature || [])[i], wind: j != null ? F.wind_speed_10m[j] : null, gust: j != null ? F.wind_gusts_10m[j] : null, windDir: j != null ? F.wind_direction_10m[j] : null, code: j != null ? F.weather_code[j] : null, temp: j != null ? F.temperature_2m[j] : null }; };
  const rows = H.time.map((_, i) => row(i));
  const hourNow = (nowIso || "").slice(0, 13);
  const cur = rows.find(r => r.t.slice(0, 13) === hourNow) || rows[0];
  const slot = (list, label) => list.length ? { label, wave: r1(avg(list.map(r => r.wave))), period: r0(avg(list.map(r => r.period))), wdir: dir(avgDir(list.map(r => r.wdir))), wind: r0(avg(list.map(r => r.wind))), gust: r0(Math.max(...list.map(r => r.gust ?? 0))), windDir: dir(avgDir(list.map(r => r.windDir))), code: list[Math.floor(list.length / 2)].code } : null;
  const days = (D.time || []).slice(0, 3).map((date, k) => {
    const of = h => rows.filter(r => r.t.startsWith(date) && +r.t.slice(11, 13) >= h[0] && +r.t.slice(11, 13) < h[1]);
    return { date, sunrise: (D.sunrise[k] || "").slice(11, 16), sunset: (D.sunset[k] || "").slice(11, 16), water: r0(avg(rows.filter(r => r.t.startsWith(date)).map(r => r.sst))),
      slots: [slot(of([7, 12]), "Morning"), slot(of([12, Math.max(13, +(D.sunset[k] || "T17").slice(11, 13) || 17)]), "Afternoon")].filter(Boolean) };
  });
  return { spot: SPOT.name, updated: cur.t, now: { wave: r1(cur.wave), period: r0(cur.period), wdir: dir(cur.wdir), wind: r0(cur.wind), gust: r0(cur.gust), windDir: dir(cur.windDir), water: r0(cur.sst), temp: r0(cur.temp), code: cur.code }, days };
}

export function urls() {
  const q = `latitude=${SPOT.lat}&longitude=${SPOT.lon}&timezone=Europe%2FLisbon&forecast_days=3`;
  return {
    marine: `https://marine-api.open-meteo.com/v1/marine?${q}&hourly=wave_height,wave_period,wave_direction,sea_surface_temperature`,
    forecast: `https://api.open-meteo.com/v1/forecast?${q}&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code,temperature_2m&daily=sunrise,sunset&wind_speed_unit=kmh`,
  };
}
