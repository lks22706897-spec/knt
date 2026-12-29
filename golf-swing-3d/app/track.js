// Turns body points, hand path and shaft candidates into the observations the solver needs.
import { Rig, V, splineAt } from './model.js';
import { dA } from './club.js';
const { hypot, min, max, abs, round, floor, sin, cos, atan2, exp, PI } = Math, FX = 1480;
const med = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
export const lin = (x, X, Y) => { const n = X.length; let i = 0; while (i < n - 2 && x > X[i + 1]) i++; return Y[i] + (x - X[i]) / (X[i + 1] - X[i] || 1) * (Y[i + 1] - Y[i]); };
export const evKeys = (ev, n) => [0, ev.start, ev.top, ev.impact, ev.finish, n - 1];
export function events(hands, impact, size, fps) { // start, top and finish from the path of the hands
  const n = hands.length, k = max(1, round(fps / 30)), sp = t => { const a = hands[max(0, t - k)], b = hands[min(n - 1, t + k)]; return hypot(a[0] - b[0], a[1] - b[1]) / size / (min(n - 1, t + k) - max(0, t - k)) * fps; }, im = min(n - 2, max(2, round(impact)));
  // top: the slowest, highest moment before the downswing burst
  let burst = im; for (let t = im; t > max(0, im - .5 * fps); t--) if (sp(t) > sp(burst)) burst = t; let top = max(1, burst - 2); const lo = max(1, im - round(.62 * fps)), y0 = med(hands.slice(0, max(3, round(fps * .1))).map(p => p[1])); let bs = 1e9;
  for (let t = max(1, im - round(.17 * fps)); t >= lo; t--) { const s = sp(t) + .8 * hypot(0, max(0, (hands[t][1] - min(...hands.slice(lo, im).map(p => p[1]))) / size)) * 2; if (s < bs) { bs = s; top = t; } }
  // start: walking back from the top until the hands have come to rest near the address place
  let start = top; for (let t = top - 1; t >= 0; t--) { start = t; const w = hands.slice(max(0, t - 2 * k), t + 1), rest = max(...w.map(p => hypot(p[0] - hands[t][0], p[1] - hands[t][1]))) / size; if (rest < .022 && sp(t) < .18 && hands[t][1] > hands[top][1] + .25 * size) break; }
  start = min(start + round(.1 * fps), top - 3); let finish = n - 1; for (let t = im + round(.35 * fps); t < n; t++) if (sp(t) < .35 && hands[t][1] < y0 - .2 * size) { finish = t + round(.18 * fps); break; }   // the club comes to rest a little after the hands
  return { address: max(0, start - round(.27 * fps)), start: max(1, start), top, impact, finish: max(im + 4, min(finish, n - 1)) };
}
export function pickTimes(ev, n) {      // the moments people check by hand
  const b = ev.top - ev.start, d = ev.impact - ev.top, u = [max(0, ev.start - 3), ev.start + b * .22, ev.start + b * .45, ev.start + b * .7, ev.top, ev.top + d * .45, ev.top + d * .75, ev.impact - .9, ev.impact + 1.1, ev.impact + (ev.finish - ev.impact) * .28, ev.impact + (ev.finish - ev.impact) * .55, ev.finish]; return [...new Set(u.map(t => min(n - 1, max(0, round(t)))))];
}
const FINE = 4;                         // steps per frame in the table below
export function table(meta, tpl, face) { // an ordinary swing as this camera would see it: direction and length of the club, direction of the arms
  const rig = new Rig(meta), c = Float64Array.from(tpl.c.flat()), q = new Float64Array(52), psi = face ? PI / 2 : 0, out = [];
  splineAt(c, 52, tpl.n, 3, q); rig.scale(tpl.sc); rig.fk(q); const f0 = V.mul(V.add(rig.P('foot_l'), rig.P('foot_r')), .5), D = 4, h = 1.3, th = .15;
  const pj = p => { const x = p[0] - f0[0], z = p[2] - f0[2], a = cos(psi) * x - sin(psi) * z, b = sin(psi) * x + cos(psi) * z - D, y = p[1] - h, d = max(sin(th) * y - cos(th) * b, .3); return [FX * a / d, -FX * (cos(th) * y + sin(th) * b) / d]; };
  for (let i = 0; i <= (tpl.n - 1) * FINE; i++) { splineAt(c, 52, tpl.n, i / FINE, q); rig.fk(q); const k = rig.club(tpl.gL), a = pj(k.bt), b = pj(V.add(k.bt, V.mul(k.u, tpl.Lh))), s = pj(V.mul(V.add(rig.P('upperarm_l'), rig.P('upperarm_r')), .5)), e = pj(V.mul(V.add(rig.P('hand_l'), rig.P('hand_r')), .5)); out.push({ a: atan2(b[1] - a[1], b[0] - a[0]), len: hypot(b[0] - a[0], b[1] - a[1]), arm: atan2(e[1] - s[1], e[0] - s[0]), reach: hypot(e[0] - s[0], e[1] - s[1]) }); }
  out.ev = tpl.ev; out.n = tpl.n; return out;
}
export const plain = (T, ev, n) => { const ko = evKeys(ev, n), kt = evKeys(T.ev, T.n); return Array.from({ length: n }, (_, t) => min(max(lin(t, ko, kt), 0), T.n - 1)); }; // moment of the ordinary swing for each frame, from the events alone
export const expected = (T, when) => when.map(s => T[round(s * FINE)]);
export function sync({ T, club, kp, hands, ev, n, fps, size }) { // the same, following what is seen of the club and the arms: everyone has their own rhythm
  const base = plain(T, ev, n), k = club.scale, S = T.length, w0 = 9 * FINE, INF = 1e9, C = new Float64Array(n * S).fill(INF); let last = null; const from = new Int16Array(n * S);
  for (let t = 0; t < n; t++) {
    const p = kp[t], ax = hands[t][0] - (p[11][0] + p[12][0]) / 2, ay = hands[t][1] - (p[11][1] + p[12][1]) / 2, arm = atan2(ay, ax), al = hypot(ax, ay), c = club[t], c0 = base[t] * FINE, hit = abs(t - ev.impact), lo = max(0, round(c0 - (hit < 2 ? 1.5 * FINE : w0))), hi = min(S - 1, round(c0 + (hit < 2 ? 1.5 * FINE : w0))), step = t ? max((base[t] - base[t - 1]) * FINE, .5) : 0;
    for (let s = lo; s <= hi; s++) {
      const E = T[s], d = (s - c0) / FINE; let u = .012 * d * d, e; e = dA(arm, E.arm) / .3; u += min(e * e, 4) * min(1, al / (.25 * size), E.reach * k / (.25 * size));
      if (c) { const L = E.len * k, z = min(1, L / (.4 * size)); e = dA(c.L.a, E.a) / .3; u += (z * min(e * e, 6) + (1 - z) * 1.2) * min(1, c.L.score / 400); if (c.len != null && c.w > .3) { e = (c.len + .06 * size - L) / (.16 * size); u += min(e * e, 6) * c.w; } } else { e = T[s].len * k / (.35 * size); u += .5 * min(e * e, 2); } // a club that cannot be found is often seen end-on
      if (!t) { C[s] = u; continue; }
      let b = INF, bi = -1; for (let q = max(0, s - 3 * FINE - round(step)); q <= s; q++) { const v = C[(t - 1) * S + q]; if (v >= INF) continue; const g = ((s - q) - step) / (.7 * step + .3 * FINE), w = v + .35 * g * g; if (w < b) { b = w; bi = q; } } if (bi >= 0) { C[t * S + s] = b + u; from[t * S + s] = bi; }
    }
  }
  let b = 0; for (let s = 1; s < S; s++) if (C[(n - 1) * S + s] < C[(n - 1) * S + b]) b = s; const o = Array(n); for (let t = n - 1; t >= 0; t--) { o[t] = b / FINE; b = from[t * S + b]; }
  const r = max(1, round(fps / 30)); return o.map((v, t) => { if (abs(t - ev.impact) < 1.5) return v; let a = 0, w = 0; for (let i = -2 * r; i <= 2 * r; i++) { const j = t + i; if (j < 0 || j >= n || (j - ev.impact) * (t - ev.impact) < 0) continue; const g = exp(-i * i / (2 * r * r)); a += g * (o[j] - base[j]); w += g; } return base[t] + a / w; });
}
export const shaftRules = ({ kp, ev, exp: E, fps }) => ({ // how fast the club can turn, and which directions are unlikely to be a club
  turn: t => (t < ev.start ? .12 : t < ev.top - 2 ? .4 : t < ev.impact + .5 * (ev.finish - ev.impact) ? .85 : .3) / (fps / 30),
cost: (t, c, want = 1, sure = 0, len = 0) => { const d = abs(dA(c.a, E[t].a)) / (.8 * (1 + 1.5 * max(0, 1 - want / .5))); let f = min(d * d, 5); for (const [e, w] of [[13, 15], [14, 16]]) { const p = kp[t]; if (p[e][2] < .1) continue; const x = p[e][0] - c.x, y = p[e][1] - c.y, l = hypot(x, y); if (l > 25 && abs(dA(atan2(y, x), c.a)) < .5) f += len > l + 45 ? 5 - 4 * sure : 5; } return f; }
});
export const tune = { head: .3 };
const BODY = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
export const lens = (W, H, s, focal) => { const w = W / s, h = H / s, k = FX / (focal ?? .77 * max(h, w * 16 / 9, w)) / s; return { cv: p => [540 + (p[0] - W / 2) * k, 960 + (p[1] - H / 2) * k], uncv: p => [(p[0] - 540) / k + W / 2, (p[1] - 960) / k + H / 2] }; };
export function observe({ kp, m3, club, ball, ev, n, fps, s, W, H, info, focal, size = 280 }) { // pixels of the steady small picture -> the solver's standard camera
  const w = W / s, h = H / s, { cv } = lens(W, H, s, focal), frames = [];
  for (let t = 0; t < n; t++) {
    const C = club[t], L = C?.L, set = C?.set, end = C?.head ? min(L.len, C.len) : L?.len, more = t > ev.start ? .02 * size : 0, u = L && [cos(L.a), sin(L.a)]; // the head is seen a little before the point where the shaft enters it
    frames.push({ t, kp: kp[t].map((p, j) => [...cv(p), p[2] * (j >= 15 && j <= 22 && set ? .3 : 1)]), m3: m3?.[t] ? BODY.map(j => { const m = m3[t][j]; return [m[0], -m[1], -m[2]]; }) : null,
      line: L && !set && end > L.near + .05 * size ? [...cv([L.x + L.near * u[0], L.y + L.near * u[1]]), ...cv([L.x + end * u[0], L.y + end * u[1]]), min(1, max(0, (L.score - 60) / 250))] : null,
      head: set ? [...cv(C.head), 1] : C?.head && C.w > .45 ? [...cv([C.head[0] + u[0] * more, C.head[1] + u[1] * more]), tune.head * C.w] : null, butt: set ? [...cv([L.x - u[0] * .06 * size, L.y - u[1] * .06 * size]), 1] : null });
  }
  return { n, fps, frames, ball: cv(ball), ev, impact: ev.impact, ballY: info.club === 'iron' ? .021 : .06, hoselY: info.club === 'iron' ? .02 : .05, Lh: { driver: 1.04, wood: .97, iron: .84 }[info.club], S: info.height ? info.height / 1.495 : 1.10, Ss: info.height ? .015 : .07, hands: info.hands, fs: abs(h / w - 16 / 9) < .03 || abs(h / w - 9 / 16) < .03 ? .08 : .16, cs: abs(h / w - 16 / 9) < .03 || abs(h / w - 9 / 16) < .03 || abs(h / w - 4 / 3) < .02 || abs(h / w - 3 / 4) < .02 ? 12 : 100, view: info.view, club: info.club, grip: info.grip, hand: info.hand, name: info.name };
}
