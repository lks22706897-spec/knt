// Club parts. Shaft parts run along +Y from the butt; the head sits in address orientation with the hosel at the origin.
import * as T from 'three';
const ss = (a, b, t) => { const u = Math.min(1, Math.max(0, (t - a) / (b - a))); return u * u * (3 - 2 * u); };
const mesh = (pos, idx) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; };
export function tube(r0, r1, y0, y1, n = 20) { const g = new T.CylinderGeometry(r1, r0, y1 - y0, n); g.translate(0, (y0 + y1) / 2, 0); return g; }
function wood(k, sink) {         // rounded pear seen from above, face toward -Z
  const na = 60, ne = 24, pos = [], idx = [], TAU = Math.PI * 2;
  for (let i = 0; i < na; i++) for (let j = 0; j < ne; j++) {
    const a = i / na * TAU, e = -Math.PI / 2 + j / (ne - 1) * Math.PI, c = Math.cos(a), s = Math.sin(a), rad = Math.cos(e) ** .55, back = s > 0;
    const x = .060 * Math.sign(c) * Math.abs(c) ** .85 * rad; let z = back ? .088 * s * rad : -.024 * Math.abs(s) ** .32 * Math.max(Math.cos(e), 0) ** .18;
    const zr = Math.min(1, Math.max(0, z / .088)), y = e > 0 ? .034 * Math.sin(e) * (1 - .38 * zr ** 1.5) : .026 * Math.sin(e) * (1 - .45 * zr ** 1.6);
    if (!back) z += y * Math.tan(10 * Math.PI / 180);
    pos.push(x * k + .052 * k, y * k + sink + .032 * k, z * k + .006);
  }
  for (let i = 0; i < na; i++) for (let j = 0; j < ne - 1; j++) { const p = i * ne + j, q = (i + 1) % na * ne + j; idx.push(p, q + 1, q, p, p + 1, q + 1); }
  return mesh(pos, idx);
}
function iron(sink) {            // blade with loft, sole on the ground
  const out = [[-.004, .004], [.012, 0], [.045, -.001], [.066, .004], [.077, .018], [.079, .036], [.074, .050], [.064, .055], [.030, .040], [.006, .030], [-.005, .026]], n = out.length, pos = [], idx = [], loft = Math.tan(30 * Math.PI / 180);
  for (const back of [0, 1]) for (const [x, y] of out) { const th = .017 - .012 * ss(0, .04, y); pos.push(x + .004, y + sink + .004, y * loft + (back ? th : 0) - .004); }
  for (let i = 1; i < n - 1; i++) idx.push(0, i + 1, i, n, n + i, n + i + 1);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(i, j, n + j, i, n + j, n + i); }
  return mesh(pos, idx).toNonIndexed();
}
export function headGeometry(type, hoselY) {
  const sink = -Math.min(.085, Math.max(.025, hoselY));     // hosel height at address puts the sole on the ground
  if (type === 'iron') { const g = iron(sink); g.computeVertexNormals(); return g; }
  return wood(type === 'wood' ? .78 : 1, sink);
}
