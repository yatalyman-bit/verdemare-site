// Zip degli originali creato dal server MENTRE si scarica (niente in memoria, né sul telefono né qui).
// File "stored" (le foto e i video sono già compressi): i byte passano da R2 al cliente così come sono.
// Per scrivere l'intestazione di ogni file serve il suo CRC-32: lo calcoliamo prima, a pezzi da 1 MB
// (prepStep, una richiesta per pezzo, così ogni richiesta resta leggera) e lo teniamo nella tabella file_crc.
import { key } from "./gallery.js";

/* ---------- CRC-32 (quello degli zip), slicing-by-8 ---------- */
const T = new Int32Array(256 * 8);
for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; T[i] = c; }
for (let i = 0; i < 256; i++) for (let s = 1; s < 8; s++) T[s * 256 + i] = (T[(s - 1) * 256 + i] >>> 8) ^ T[T[(s - 1) * 256 + i] & 255];
export function crc32(u8, crc = 0) {
  let c = ~crc, i = 0; const n = u8.length, m = n - (n % 8);
  for (; i < m; i += 8) {
    const a = (u8[i] | u8[i + 1] << 8 | u8[i + 2] << 16 | u8[i + 3] << 24) ^ c;
    const b = u8[i + 4] | u8[i + 5] << 8 | u8[i + 6] << 16 | u8[i + 7] << 24;
    c = T[1792 + (a & 255)] ^ T[1536 + (a >>> 8 & 255)] ^ T[1280 + (a >>> 16 & 255)] ^ T[1024 + (a >>> 24)] ^ T[768 + (b & 255)] ^ T[512 + (b >>> 8 & 255)] ^ T[256 + (b >>> 16 & 255)] ^ T[b >>> 24];
  }
  for (; i < n; i++) c = T[(c ^ u8[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}

const CHUNK = 1 << 20;   // 1 MB per richiesta: ~1-2 ms di calcolo

// Originali presenti in R2 per questa gallery: nome -> { size, etag }
export async function origList(env, gid) {
  const out = new Map(); let cursor;
  const pre = `g/${gid}/orig/`;
  do {
    const l = await env.GALLERY.list({ prefix: pre, cursor, limit: 1000 });
    for (const o of l.objects) out.set(o.key.slice(pre.length), { size: o.size, etag: o.etag });
    cursor = l.truncated ? l.cursor : undefined;
  } while (cursor);
  return out;
}

// Stato dei file richiesti: pronti (CRC valido per quella versione del file) e da preparare (con i byte mancanti)
export async function zipState(env, gid, names) {
  const r2 = await origList(env, gid);
  const { results } = await env.DB.prepare("SELECT name, etag, size, pos, crc FROM file_crc WHERE gallery = ?").bind(gid).all();
  const rows = new Map((results || []).map(r => [r.name, r]));
  const ready = [], todo = [], absent = [];
  let left = 0, total = 0;
  for (const n of names) {
    const o = r2.get(n);
    if (!o) { absent.push(n); continue; }
    total += o.size;
    const r = rows.get(n);
    if (r && r.etag === o.etag && r.size === o.size && r.pos === o.size) ready.push({ name: n, size: o.size, etag: o.etag, crc: r.crc >>> 0 });
    else { const pos = r && r.etag === o.etag && r.size === o.size ? r.pos : 0; todo.push({ name: n, size: o.size, etag: o.etag, pos }); left += o.size - pos; }
  }
  return { ready, todo, absent, left, total };
}

// Un passo di preparazione: 1 MB di un file ancora da fare (scelto a caso, così più richieste in parallelo lavorano su file diversi)
export async function prepStep(env, gid, names) {
  const st = await zipState(env, gid, names);
  if (!st.todo.length) return { left: 0, total: st.total, files: st.ready.length };
  const t = st.todo[Math.floor(Math.random() * st.todo.length)];
  const row = await env.DB.prepare("SELECT etag, size, pos, crc FROM file_crc WHERE gallery = ? AND name = ?").bind(gid, t.name).first();
  const fresh = !row || row.etag !== t.etag || row.size !== t.size;
  const pos = fresh ? 0 : row.pos, prev = fresh ? 0 : row.crc >>> 0;
  let crc = prev, next = pos;
  if (t.size > pos) {
    const obj = await env.GALLERY.get(key(gid, "orig", t.name), { range: { offset: pos, length: Math.min(CHUNK, t.size - pos) } });
    if (!obj || obj.etag !== t.etag) return { left: st.left, total: st.total, files: st.ready.length, retry: true };
    const buf = new Uint8Array(await obj.arrayBuffer());
    crc = crc32(buf, prev); next = pos + buf.length;
  }
  if (fresh) {
    // nuovo (o file cambiato): riparte da zero
    await env.DB.prepare("INSERT INTO file_crc (gallery, name, etag, size, pos, crc) VALUES (?,?,?,?,?,?) ON CONFLICT (gallery, name) DO UPDATE SET etag = excluded.etag, size = excluded.size, pos = excluded.pos, crc = excluded.crc")
      .bind(gid, t.name, t.etag, t.size, next, crc | 0).run();
  } else {
    // solo se nessun'altra richiesta ha già fatto questo pezzo
    await env.DB.prepare("UPDATE file_crc SET pos = ?, crc = ? WHERE gallery = ? AND name = ? AND etag = ? AND pos = ?").bind(next, crc | 0, gid, t.name, t.etag, pos).run();
  }
  return { left: Math.max(0, st.left - (next - pos)), total: st.total, files: st.ready.length + (next === t.size ? 1 : 0) };
}

/* ---------- struttura dello zip ---------- */
const M32 = 0xFFFFFFFF;
const enc = new TextEncoder();
function dosTime(d) {
  const t = (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1);
  const dt = ((Math.max(1980, d.getUTCFullYear()) - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate();
  return [t, dt];
}
class W {
  constructor(n) { this.b = new Uint8Array(n); this.v = new DataView(this.b.buffer); this.p = 0; }
  u16(x) { this.v.setUint16(this.p, x, true); this.p += 2; return this; }
  u32(x) { this.v.setUint32(this.p, x >>> 0, true); this.p += 4; return this; }
  u64(x) { this.v.setBigUint64(this.p, BigInt(x), true); this.p += 8; return this; }
  bytes(a) { this.b.set(a, this.p); this.p += a.length; return this; }
}

// entries: [{ name, size, crc }] → intestazioni di ogni file, coda (central directory), lunghezza totale.
// Zip64 solo quando serve (file o zip oltre 4 GB, oltre 65535 file). force64 = solo per i test.
export function zipPlan(entries, date = new Date(), force64 = false) {
  const [tm, dt] = dosTime(date);
  const heads = [], cds = [];
  let off = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const big = force64 || e.size >= M32, farOff = force64 || off >= M32;
    const lx = big ? 20 : 0;
    const h = new W(30 + name.length + lx);
    h.u32(0x04034b50).u16(big ? 45 : 20).u16(0x0800).u16(0).u16(tm).u16(dt).u32(e.crc)
      .u32(big ? M32 : e.size).u32(big ? M32 : e.size).u16(name.length).u16(lx).bytes(name);
    if (big) h.u16(1).u16(16).u64(e.size).u64(e.size);
    heads.push(h.b);
    const cx = (big ? 16 : 0) + (farOff ? 8 : 0);
    const c = new W(46 + name.length + (cx ? 4 + cx : 0));
    c.u32(0x02014b50).u16(45).u16(big || farOff ? 45 : 20).u16(0x0800).u16(0).u16(tm).u16(dt).u32(e.crc)
      .u32(big ? M32 : e.size).u32(big ? M32 : e.size).u16(name.length).u16(cx ? 4 + cx : 0).u16(0).u16(0).u16(0).u32(0)
      .u32(farOff ? M32 : off).bytes(name);
    if (cx) { c.u16(1).u16(cx); if (big) c.u64(e.size).u64(e.size); if (farOff) c.u64(off); }
    cds.push(c.b);
    off += h.b.length + e.size;
  }
  const cdSize = cds.reduce((a, b) => a + b.length, 0), cdOff = off;
  const z64 = force64 || entries.length >= 0xFFFF || cdOff >= M32 || cdSize >= M32;
  const end = new W((z64 ? 56 + 20 : 0) + 22);
  if (z64) {
    end.u32(0x06064b50).u64(44).u16(45).u16(45).u32(0).u32(0).u64(entries.length).u64(entries.length).u64(cdSize).u64(cdOff);
    end.u32(0x07064b50).u32(0).u64(cdOff + cdSize).u32(1);
  }
  end.u32(0x06054b50).u16(0).u16(0).u16(z64 ? 0xFFFF : entries.length).u16(z64 ? 0xFFFF : entries.length)
    .u32(z64 ? M32 : cdSize).u32(z64 ? M32 : cdOff).u16(0);
  const tail = new Uint8Array(cdSize + end.b.length);
  let p = 0; for (const c of cds) { tail.set(c, p); p += c.length; } tail.set(end.b, p);
  return { heads, tail, total: off + tail.length };
}

// Risposta in streaming: intestazione, byte del file da R2 (passano senza toccarli), … , coda.
export function zipResponse(env, gid, entries, filename, date) {
  const plan = zipPlan(entries, date);
  const { readable, writable } = new FixedLengthStream(plan.total);
  (async () => {
    try {
      for (let i = 0; i < entries.length; i++) {
        let w = writable.getWriter(); await w.write(plan.heads[i]); w.releaseLock();
        const obj = await env.GALLERY.get(key(gid, "orig", entries[i].name));
        if (!obj || obj.size !== entries[i].size || obj.etag !== entries[i].etag) throw new Error("file changed: " + entries[i].name);
        await obj.body.pipeTo(writable, { preventClose: true });
      }
      const w = writable.getWriter(); await w.write(plan.tail); await w.close();
    } catch (e) { try { await writable.abort(e); } catch {} }
  })();
  return new Response(readable, { headers: {
    "content-type": "application/zip",
    "content-length": String(plan.total),
    "content-disposition": `attachment; filename="${filename.replace(/[^\w .()-]/g, "")}"`,
    "cache-control": "private, no-store",
    "X-Robots-Tag": "noindex",
  } });
}
