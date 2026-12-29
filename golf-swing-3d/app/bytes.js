// Binary data kept beside the page as base64 text, turned back into bytes while it downloads.
const T = new Uint8Array(256).fill(255); [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].forEach((c, i) => { T[c.charCodeAt(0)] = i; });
export async function bytes(files, size, onprogress) {   // files: texts that follow each other, size: bytes in all
  const out = new Uint8Array(size); let o = 0;
  for (const f of files) {
    const r = await fetch(new URL(f, import.meta.url)); if (!r.ok) throw new Error(f + ' ' + r.status); const rd = r.body.getReader(); let acc = 0, bits = 0;
    for (; ;) { const { done, value } = await rd.read(); if (done) break; for (let i = 0; i < value.length; i++) { const v = T[value[i]]; if (v === 255) continue; acc = (acc << 6 | v) & 0xffff; bits += 6; if (bits >= 8) { bits -= 8; out[o++] = acc >> bits & 255; } } onprogress?.(o / size); }
  }
  if (o !== size) throw new Error('incomplete ' + files[0]); return out;
}
// MediaPipe reads its two networks from one bundle: an uncompressed zip with each part starting on a 4-byte boundary.
export function bundle(parts) {                          // [[name, Uint8Array], …]
  const C = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n; }), crc = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = C[(c ^ b[i]) & 255] ^ c >>> 8; return ~c >>> 0; }, enc = new TextEncoder();
  const P = parts.map(([n, b]) => ({ n: enc.encode(n), b, c: crc(b) })); let at = 0; for (const p of P) { at += (4 - (at + 30 + p.n.length) % 4) % 4; p.at = at; at += 30 + p.n.length + p.b.length; } const dir = at; for (const p of P) at += 46 + p.n.length;
  const out = new Uint8Array(at + 22), v = new DataView(out.buffer), both = (q, p) => { v.setUint16(q, 20, true); v.setUint16(q + 8, 0x21, true); v.setUint32(q + 10, p.c, true); v.setUint32(q + 14, p.b.length, true); v.setUint32(q + 18, p.b.length, true); v.setUint16(q + 22, p.n.length, true); }; let q = dir;
  for (const p of P) { v.setUint32(p.at, 0x04034b50, true); both(p.at + 4, p); out.set(p.n, p.at + 30); out.set(p.b, p.at + 30 + p.n.length); v.setUint32(q, 0x02014b50, true); v.setUint16(q + 4, 20, true); both(q + 6, p); v.setUint32(q + 42, p.at, true); out.set(p.n, q + 46); q += 46 + p.n.length; }
  v.setUint32(q, 0x06054b50, true); v.setUint16(q + 8, P.length, true); v.setUint16(q + 10, P.length, true); v.setUint32(q + 12, q - dir, true); v.setUint32(q + 16, dir, true); return out;
}
