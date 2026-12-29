// Finds the camera shake and the club shaft in the frames. Pictures are small RGBA arrays (person about 280 pixels tall, shoulder to ankle).
const { sin, cos, min, max, abs, round, floor, hypot, atan2, PI } = Math;
export const gray = (a, n) => { const g = new Float32Array(n); for (let i = 0; i < n; i++) g[i] = .299 * a[4 * i] + .587 * a[4 * i + 1] + .114 * a[4 * i + 2]; return g; };
const half = (g, w, h) => { const W = w >> 1, H = h >> 1, o = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = 2 * y * w + 2 * x; o[y * W + x] = (g[i] + g[i + 1] + g[i + w] + g[i + w + 1]) / 4; } return { g: o, w: W, h: H }; };
export const pyramid = (g, w, h) => { const P = [{ g, w, h }]; for (let i = 0; i < 3; i++) { const p = P[P.length - 1]; P.push(half(p.g, p.w, p.h)); } return P; };
const smp = (P, x, y) => { x = min(max(x, 0), P.w - 1.001); y = min(max(y, 0), P.h - 1.001); const a = x | 0, b = y | 0, f = x - a, e = y - b, i = b * P.w + a, g = P.g; return (g[i] * (1 - f) + g[i + 1] * f) * (1 - e) + (g[i + P.w] * (1 - f) + g[i + P.w + 1] * f) * e; };
export function corners(P, skip) {       // well textured points, spread over the picture, away from the golfer
  const { g, w, h } = P, S = max(14, w / 26 | 0), out = [];
  for (let y0 = 8; y0 + S < h - 8; y0 += S) for (let x0 = 8; x0 + S < w - 8; x0 += S) { let b = null; for (let y = y0; y < y0 + S; y += 2) for (let x = x0; x < x0 + S; x += 2) { if (skip(x, y)) continue; let a = 0, c = 0, d = 0; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const i = (y + v) * w + x + u, gx = g[i + 1] - g[i - 1], gy = g[i + w] - g[i - w]; a += gx * gx; c += gx * gy; d += gy * gy; } const e = (a + d) / 2 - Math.sqrt((a - d) ** 2 / 4 + c * c); if (!b || e > b[2]) b = [x, y, e]; } if (b && b[2] > 300) out.push(b); }
  return out.sort((a, b) => b[2] - a[2]).slice(0, 220);
}
function follow(A, B, x, y, dx = 0, dy = 0) { // pyramidal Lucas-Kanade for one point
  const R = 6; for (let l = A.length - 1; l >= 0; l--) { const k = 1 / (1 << l), a = A[l], b = B[l], X = x * k, Y = y * k; if (a.w < 40) continue; let h0 = 0, h1 = 0, h2 = 0; const T = [], Gx = [], Gy = [];
    for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const gx = (smp(a, X + u + 1, Y + v) - smp(a, X + u - 1, Y + v)) / 2, gy = (smp(a, X + u, Y + v + 1) - smp(a, X + u, Y + v - 1)) / 2; T.push(smp(a, X + u, Y + v)); Gx.push(gx); Gy.push(gy); h0 += gx * gx; h1 += gx * gy; h2 += gy * gy; }
    const D = h0 * h2 - h1 * h1; if (D < 1) continue; let px = dx * k, py = dy * k; for (let it = 0; it < 12; it++) { let e0 = 0, e1 = 0, i = 0; for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++, i++) { const e = T[i] - smp(b, X + u + px, Y + v + py); e0 += e * Gx[i]; e1 += e * Gy[i]; } const sx = (h2 * e0 - h1 * e1) / D, sy = (h0 * e1 - h1 * e0) / D; px += sx; py += sy; if (abs(sx) + abs(sy) < .01) break; } dx = px / k; dy = py / k; }
  return [x + dx, y + dy];
}
const fit = (p, q, w) => { let W = 0, a = 0, b = 0, c = 0, d = 0; p.forEach((v, i) => { const t = w ? w[i] : 1; W += t; a += t * v[0]; b += t * v[1]; c += t * q[i][0]; d += t * q[i][1]; }); a /= W; b /= W; c /= W; d /= W; let s = 0, r = 0, z = 0; p.forEach((v, i) => { const t = w ? w[i] : 1, x = v[0] - a, y = v[1] - b, X = q[i][0] - c, Y = q[i][1] - d; s += t * (x * X + y * Y); r += t * (x * Y - y * X); z += t * (x * x + y * y); }); s /= z; r /= z; return [s, r, c - s * a + r * b, d - r * a - s * b]; };
export const move = (m, x, y) => [m[0] * x - m[1] * y + m[2], m[1] * x + m[0] * y + m[3]];
export const inverse = m => { const d = m[0] ** 2 + m[1] ** 2, a = m[0] / d, b = -m[1] / d; return [a, b, -(a * m[2] - b * m[3]), -(b * m[2] + a * m[3])]; };
export function shake(ref, pts, cur, guess) { // motion of the picture: point in the reference -> point in this frame
  const p = [], q = []; for (const c of pts) { const g = guess ? move(guess, c[0], c[1]) : c, f = follow(ref, cur, c[0], c[1], g[0] - c[0], g[1] - c[1]), w = ref[0]; if (f[0] < 6 || f[1] < 6 || f[0] > w.w - 7 || f[1] > w.h - 7) continue; const b = follow(cur, ref, f[0], f[1], c[0] - f[0], c[1] - f[1]); if (hypot(b[0] - c[0], b[1] - c[1]) < .5) { p.push(c); q.push(f); } }
  if (p.length < 8) return { m: guess ?? [1, 0, 0, 0], n: p.length }; let best = null, seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let k = 0; k < 200; k++) { const i = rnd() * p.length | 0, j = rnd() * p.length | 0; if (hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]) < 40) continue; const m = fit([p[i], p[j]], [q[i], q[j]]); if (abs(hypot(m[0], m[1]) - 1) > .08) continue; let n = 0; p.forEach((v, a) => { const o = move(m, v[0], v[1]); if (hypot(o[0] - q[a][0], o[1] - q[a][1]) < 1.2) n++; }); if (!best || n > best.n) best = { m, n }; }
  if (!best || best.n < 6) return { m: guess ?? [1, 0, 0, 0], n: 0 }; let m = best.m; for (let k = 0; k < 4; k++) m = fit(p, q, p.map((v, a) => { const o = move(m, v[0], v[1]), d = hypot(o[0] - q[a][0], o[1] - q[a][1]); return d < 1.5 ? 1 : 1e-6; })); return { m, n: best.n };
}
export function steady(a, w, h, m) {    // the frame as if the camera had not moved
  const o = new Uint8ClampedArray(w * h * 3); for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 3) { let u = m[0] * x - m[1] * y + m[2], v = m[1] * x + m[0] * y + m[3]; u = min(max(u, 0), w - 1.001); v = min(max(v, 0), h - 1.001); const i = u | 0, j = v | 0, f = u - i, e = v - j, p = (j * w + i) * 4, A = (1 - f) * (1 - e), B = f * (1 - e), C = (1 - f) * e, D = f * e; for (let c = 0; c < 3; c++) o[k + c] = A * a[p + c] + B * a[p + 4 + c] + C * a[p + 4 * w + c] + D * a[p + 4 * w + 4 + c]; } return o;
}
export function backdrop(list) { const n = list[0].length, o = new Uint8ClampedArray(n), k = list.length, v = new Uint8Array(k); for (let i = 0; i < n; i++) { for (let j = 0; j < k; j++) { const x = list[j][i]; let q = j; while (q && v[q - 1] > x) { v[q] = v[q - 1]; q--; } v[q] = x; } o[i] = v[k >> 1]; } return o; }
export function change(f, bg, w, h) {   // how much each pixel differs from the empty scene, lightly blurred
  const n = w * h, d = new Float32Array(n), t = new Float32Array(n), K = [.054, .244, .404, .244, .054]; for (let i = 0; i < n; i++) d[i] = max(abs(f[3 * i] - bg[3 * i]), abs(f[3 * i + 1] - bg[3 * i + 1]), abs(f[3 * i + 2] - bg[3 * i + 2]));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let k = -2; k <= 2; k++) s += K[k + 2] * d[y * w + min(max(x + k, 0), w - 1)]; t[y * w + x] = s; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let k = -2; k <= 2; k++) s += K[k + 2] * t[min(max(y + k, 0), h - 1) * w + x]; d[y * w + x] = min(s, 50); } return d;
}
export function shaft(d, w, h, hand, size) { // straight thin things that start at the hands; the best few directions
  const st = size * .014, r0 = size * .13, r1 = size * .86, T = []; for (let t = r0; t < r1; t += size * .0125) T.push(t); const off = size * .026, g = [-3, -2, -1, 0, 1, 2, 3].map(v => v * size * .02), NA = 180, best = Array(NA), at = (x, y) => { x = round(x); y = round(y); return x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]; };
  const ev = (cx, cy, a) => { const ux = cos(a), uy = sin(a), nx = -uy * off, ny = ux * off; let c = 0, m = -1e9, e = 0; for (let i = 0; i < T.length; i++) { const x = cx + T[i] * ux, y = cy + T[i] * uy, v = at(x, y) - max(at(x + nx, y + ny), at(x - nx, y - ny)); c += v - 7; if (c > m) { m = c; e = i; } } return [m, T[e]]; };
  for (let k = 0; k < NA; k++) { const a = k * 2 * PI / NA, nx = -sin(a), ny = cos(a); let b = [-1e9]; for (let q = -9; q <= 9; q++) { const s = q * st * .8, x = hand[0] + nx * s, y = hand[1] + ny * s, r = ev(x, y, a); if (r[0] > b[0]) b = [r[0], x, y, a, r[1]]; } best[k] = b; }
  const out = []; const ord = best.map((b, i) => i).sort((a, b) => best[b][0] - best[a][0]); const used = new Uint8Array(NA);
  for (const k of ord) { if (out.length >= 6 || best[k][0] < 40) break; if (used[k]) continue; for (let i = -5; i <= 5; i++) used[(k + i + NA) % NA] = 1; let b = best[k]; const nx = -sin(b[3]), ny = cos(b[3]), b0 = b; for (let i = -8; i <= 8; i++) { const a = b0[3] + i * PI / 720; for (let q = -4; q <= 4; q++) { const s = q * st * .35, x = b0[1] + nx * s, y = b0[2] + ny * s, r = ev(x, y, a); if (r[0] > b[0]) b = [r[0], x, y, a, r[1]]; } } out.push({ score: b[0], x: b[1], y: b[2], a: b[3], len: b[4], near: r0 }); }
  return out;
}
export const dA = (a, b) => { const d = (a - b) % (2 * PI); return d > PI ? d - 2 * PI : d < -PI ? d + 2 * PI : d; };
export function choose(cands, fixed, rate, cost = () => 0) { // one direction per frame: strong, turning smoothly, and through the tapped frames
  const n = cands.length, C = cands.map((c, t) => fixed[t] != null ? [{ a: fixed[t], score: 1e3, tap: true }] : [...c, null]); let prev = [[0, null, 0, 1, -1]]; const hist = [];
  for (let t = 0; t < n; t++) { const top = max(1, ...C[t].filter(Boolean).map(c => c.score)); const cur = C[t].map(c => { let best = null; prev.forEach((s, k) => { let f, v = s[2]; if (!c) f = s[0] + 1.6; else if (s[1] == null) { f = s[0] + 1 - min(c.score / 400, 1); v = null; } else { const step = dA(c.a, s[1]) / s[3], e = v == null ? abs(step) / rate(t) : min(abs(step) / rate(t), abs(step - v) / (rate(t) * .6)); f = s[0] + min(e * e, 8) + 1 - min(c.score / 400, 1); v = step; } if (c && !c.tap) f += cost(t, c); if (!best || f < best[0]) best = [f, c ? c.a : s[1], c ? v : s[2], c ? 1 : s[3] + 1, k, c]; }); return best; }); hist.push(cur); prev = cur; }
  let k = 0; prev.forEach((s, i) => { if (s[0] < prev[k][0]) k = i; }); const out = Array(n); for (let t = n - 1; t >= 0; t--) { const s = hist[t][k]; out[t] = s[5]; k = s[4]; } return out;
}
