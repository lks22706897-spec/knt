// Turns body points, hand path and shaft candidates into the observations the solver needs.
import { Rig, V, splineAt } from './model.js';
import { choose, dA } from './club.js';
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
export function expected(meta, tpl, ev, n, face) { // direction of the shaft in the picture for an ordinary swing with these moments
  const rig = new Rig(meta), c = Float64Array.from(tpl.c.flat()), q = new Float64Array(52), psi = face ? PI / 2 : 0, ko = evKeys(ev, n), kt = evKeys(tpl.ev, tpl.n), out = [];
  splineAt(c, 52, tpl.n, 3, q); rig.scale(tpl.sc); rig.fk(q); const f0 = V.mul(V.add(rig.P('foot_l'), rig.P('foot_r')), .5), D = 4, h = 1.3, th = .15;
  const pj = p => { const x = p[0] - f0[0], z = p[2] - f0[2], a = cos(psi) * x - sin(psi) * z, b = sin(psi) * x + cos(psi) * z - D, y = p[1] - h, d = max(sin(th) * y - cos(th) * b, .3); return [FX * a / d, -FX * (cos(th) * y + sin(th) * b) / d]; };
  for (let t = 0; t < n; t++) { splineAt(c, 52, tpl.n, min(max(lin(t, ko, kt), 0), tpl.n - 1), q); rig.fk(q); const k = rig.club(tpl.gL), a = pj(k.bt), b = pj(V.add(k.bt, V.mul(k.u, tpl.Lh))); out.push({ a: atan2(b[1] - a[1], b[0] - a[0]), len: hypot(b[0] - a[0], b[1] - a[1]) }); } return out;
}
export function shaftPath({ cands, kp, ev, exp: E, taps = {}, fps }) { // taps[t] = { head, butt }
  const fix = {}, s = fps / 30; for (const t in taps) if (taps[t].head && taps[t].butt) fix[t] = atan2(taps[t].head[1] - taps[t].butt[1], taps[t].head[0] - taps[t].butt[0]);
  const rate = t => (t < ev.start ? .12 : t < ev.top - 2 ? .4 : t < ev.impact + .5 * (ev.finish - ev.impact) ? .85 : .3) / s;
  const known = Object.keys(fix).map(Number).sort((a, b) => a - b), shift = t => { let a = 0, w = 0; for (const k of known) { const g = exp(-abs(k - t) / (4 * s)); a += g * dA(fix[k], E[k].a); w += g; } return w ? a / w * min(1, w) : 0; };
  return choose(cands, fix, rate, (t, c) => { let f = 0; const d = abs(dA(c.a, E[t].a + shift(t))) / (known.length ? .55 : .8); f += min(d * d, 9); for (const [e, w] of [[13, 15], [14, 16]]) { const p = kp[t]; if (p[e][2] < .1) continue; const x = p[e][0] - c.x, y = p[e][1] - c.y; if (hypot(x, y) > 25 && abs(dA(atan2(y, x), c.a)) < .5) f += 5; } return f; });
}

const BODY = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
export function observe({ kp, m3, line, taps, ball, ev, n, fps, s, W, H, info, focal }) { // pixels of the steady small picture -> the solver's standard camera
  const w = W / s, h = H / s, F = focal ?? .77 * max(h, w * 16 / 9, w), cv = p => [540 + (p[0] - W / 2) / s * FX / F, 960 + (p[1] - H / 2) / s * FX / F], frames = [];
  for (let t = 0; t < n; t++) {
    const L = line[t], q = taps[t], arm = q ? .3 : 1; frames.push({ t, kp: kp[t].map((p, j) => [...cv(p), p[2] * (j >= 15 && j <= 22 ? arm : 1)]), m3: m3?.[t] ? BODY.map(j => { const m = m3[t][j]; return [m[0], -m[1], -m[2]]; }) : null,
      line: L && !q ? [...cv([L.x + L.near * cos(L.a), L.y + L.near * sin(L.a)]), ...cv([L.x + L.len * cos(L.a), L.y + L.len * sin(L.a)]), min(1, max(0, (L.score - 60) / 250))] : null, head: q?.head ? [...cv(q.head), 1] : null, butt: q?.butt ? [...cv(q.butt), 1] : null });
  }
  return { n, fps, frames, ball: cv(ball), ev, impact: ev.impact, ballY: info.club === 'iron' ? .021 : .06, hoselY: info.club === 'iron' ? .02 : .05, Lh: { driver: 1.04, wood: .97, iron: .84 }[info.club], S: info.height ? info.height / 1.495 : 1.10, Ss: info.height ? .015 : .07, hands: info.hands, fs: abs(h / w - 16 / 9) < .03 || abs(h / w - 9 / 16) < .03 ? .08 : .16, cs: abs(h / w - 16 / 9) < .03 || abs(h / w - 9 / 16) < .03 || abs(h / w - 4 / 3) < .02 || abs(h / w - 3 / 4) < .02 ? 12 : 100, view: info.view, club: info.club, grip: info.grip, hand: info.hand, name: info.name };
}
