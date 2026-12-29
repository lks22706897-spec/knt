// Merges several looks at the same video into one steady set of body points with a confidence for each.
const { hypot, min, max, exp, abs } = Math;
const med = a => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
// best path through the candidates of each frame: smooth in speed, so single wild frames drop out
export function track(cands, size) {
  const n = cands.length, C = cands.map(c => [...c, null]); let S = null; const back = [];
  // state = (candidate now, candidate before); null = not seen
  const pred = (p, q) => p && q ? [2 * p[0] - q[0], 2 * p[1] - q[1]] : p;
  let prev = [[0, null, null]]; const hist = [];
  for (let t = 0; t < n; t++) {
    const cur = []; for (let i = 0; i < C[t].length; i++) { const c = C[t][i]; let best = null; prev.forEach((s, k) => {
      let f; if (!c) f = s[0] + 2.5; else { const g = s[3] ?? 1, p = (g > 1 ? s[1] : pred(s[1], s[2])) ?? c, d = hypot(c[0] - p[0], c[1] - p[1]) / (size * (g > 1 ? .12 : .085) * g); f = s[0] + min(d * d, 12) + (c[2] ?? 0); }
      if (!best || f < best[0]) best = [f, c ?? s[1], c ? (s[3] > 1 ? null : s[1]) : null, c ? 1 : (s[3] ?? 1) + 1, k, !!c]; }); cur.push(best); }
    hist.push(cur); prev = cur;
  }
  let k = 0; prev.forEach((s, i) => { if (s[0] < prev[k][0]) k = i; }); const out = Array(n); for (let t = n - 1; t >= 0; t--) { const s = hist[t][k]; out[t] = s[5] ? s[1] : null; k = s[4]; }
  let last = -1; for (let t = 0; t < n; t++) if (out[t]) { for (let u = last + 1; u < t; u++) { const f = (u - last) / (t - last); out[u] = last < 0 ? [out[t][0], out[t][1], 9] : [out[last][0] * (1 - f) + out[t][0] * f, out[last][1] * (1 - f) + out[t][1] * f, 9]; } last = t; } for (let u = last + 1; u < n; u++) out[u] = last < 0 ? null : [out[last][0], out[last][1], 9]; return out;
}
export function fuse(runs) {            // runs[v][t] = 33 x [x, y, seen] or null
  const n = runs[0].length, at = (t, j) => runs.map(r => r[t]?.[j]).filter(p => p && Number.isFinite(p[0])), size = med(Array.from({ length: n }, (_, t) => { const a = at(t, 11), b = at(t, 27), c = at(t, 12), d = at(t, 28); return med(b.concat(d).map(p => p[1])) - med(a.concat(c).map(p => p[1])); }));
  const kp = Array.from({ length: n }, () => Array(33)), paths = {};
  // both hands hold one club: pairs whose wrists are close together are the trusted candidates
  const hands = track(Array.from({ length: n }, (_, t) => { const L = at(t, 15), R = at(t, 16), out = []; for (const a of L) for (const b of R) { const d = hypot(a[0] - b[0], a[1] - b[1]) / size; if (d < .16) out.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, d * 3]); } if (out.length < 3) for (const p of L.concat(R)) out.push([p[0], p[1], 1.6]); return out; }), size);
  for (let j = 0; j < 33; j++) {
    const arm = j >= 13 && j <= 22, wrist = j >= 15 && j <= 22, tr = track(Array.from({ length: n }, (_, t) => at(t, j).filter(p => !wrist || !hands[t] || hypot(p[0] - hands[t][0], p[1] - hands[t][1]) < size * .17).map(p => [p[0], p[1], 0])), size);
    for (let t = 0; t < n; t++) { const p = tr[t]; if (!p) { kp[t][j] = [hands[t]?.[0] ?? 0, hands[t]?.[1] ?? 0, .02]; continue; } const c = at(t, j), near = c.filter(q => hypot(q[0] - p[0], q[1] - p[1]) < size * .05), m = near.length ? [med(near.map(q => q[0])), med(near.map(q => q[1]))] : p, agree = near.length / runs.length, seen = near.length ? med(near.map(q => q[2])) : 0; kp[t][j] = [m[0], m[1], p[2] === 9 ? .03 : max(.05, min(1, (seen - .2) / .6)) * agree * agree]; }
  }
  return { kp, hands, size };
}
