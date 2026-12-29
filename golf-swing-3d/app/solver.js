// Fits the golfer model to what was seen in the video. Works on this device, no network.
// Damped least squares over a spline of 52 joint values, with camera, body proportions and club length solved together.
import { Rig, V, M, splineAt, FX } from './model.js';
const { sin, cos, sqrt, abs, min, max, floor, hypot, atan2, exp } = Math, ND = 52;
export const GL = ['S', 'torso', 'neck', 'shw', 'uarm', 'farm', 'hipw', 'thigh', 'calf', 'foot', 'h', 'th', 'psi', 'roll', 'Lh', 'sR', 'phR', 'f', 'dt', 'cx', 'cy'], NG = GL.length;
const interp = (x, X, Y) => { const n = X.length; let i = 0; while (i < n - 2 && x > X[i + 1]) i++; const w = X[i + 1] - X[i] || 1, t = min(1, max(0, (x - X[i]) / w)); return Y[i] + t * (Y[i + 1] - Y[i]); };
const lin = (x, X, Y) => { const n = X.length; let i = 0; while (i < n - 2 && x > X[i + 1]) i++; const w = X[i + 1] - X[i] || 1; return Y[i] + (x - X[i]) / w * (Y[i + 1] - Y[i]); };
const JN = ['upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r'], MP = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28], MPH = [0, 2, 5, 7, 8];
const KEYS = ['start', 'top', 'impact', 'finish'];

export class Solver {
  constructor(meta, tpl, ob) {        // ob: see track.js; pixel values already in the FX = 1480, centre (540, 960) camera
    const rig = this.rig = new Rig(meta); this.tpl = tpl; this.ob = ob; this.n = ob.n; this.face = ob.view === 'face';
    this.key = e => [0, ...KEYS.map(k => e.ev[k]), e.n - 1]; const kt = this.key(tpl), ko = this.key(ob); this.warp = ob.when ? t => { const i = min(max(floor(t), 0), ob.n - 2), f = t - i; return ob.when[i] * (1 - f) + ob.when[i + 1] * f; } : t => lin(t, ko, kt);
    this.tc = Float64Array.from(tpl.c.flat()); const g0 = this.g0 = new Float64Array(NG); this.gs = new Float64Array(NG);
    const set = (k, v, s) => { const i = GL.indexOf(k); g0[i] = v; this.gs[i] = s; };
    set('S', ob.S, ob.S * (ob.Ss ?? .02)); for (const k of GL.slice(1, 10)) set(k, 1, .05); set('h', ob.h ?? 1.3, .25); set('th', ob.th ?? .12, .15); set('psi', this.face ? Math.PI / 2 : 0, .10); set('roll', 0, .02); set('Lh', ob.Lh, ob.Lh * .03); set('sR', .1125, .002); set('phR', tpl.phR, .04); set('f', 0, ob.fs ?? .10); set('dt', 0, .3); set('cx', 0, ob.cs ?? 12); set('cy', 0, ob.cs > 50 ? 2.5 * ob.cs : 12);
    const gp = this.gp = ob.hands ?? tpl; this.gL = gp.gL; this.gR = gp.gR; this.g = new Float64Array(NG); this.c = new Float64Array((this.n + 2) * ND); this.q = new Float64Array(ND);
    this.prior(); this.sigmas(); this.blocks();
  }
  G(g) { const o = {}; for (let i = 0; i < NG; i++) o[GL[i]] = this.g0[i] + g[i] * this.gs[i]; return o; }
  sc(G) { return [G.S, ...GL.slice(1, 10).map(k => G[k])]; }
  view(G) {                             // world point -> picture and depth
    const cy = cos(G.psi), sy = sin(G.psi), cp = cos(G.th), sp = sin(G.th), cr = cos(G.roll), sr = sin(G.roll), F = FX * exp(G.f), h = G.h;
    return (x, y, z, o, i) => { const a = cy * x + -sy * z, b = sy * x + cy * z, v = y - h, yc = cp * v + sp * b, d = max(sp * v - cp * b, .3), px = F * a / d, py = F * yc / d; o[i] = 540 + G.cx + cr * px - sr * py; o[i + 1] = 960 + G.cy - (cr * py + sr * px); return d; };
  }
  camAxes(G) { const cy = cos(G.psi), sy = sin(G.psi), cp = cos(G.th), sp = sin(G.th); return { right: [cy, 0, -sy], up: [sp * sy, cp, sp * cy], back: [cp * sy, -sp, cp * cy] }; }
  ballAt(G) {                           // the ball sits on the ground: cut its sight line at that height
    const [px, py] = this.ob.ball, A = this.camAxes(G), F = FX * exp(G.f), cr = cos(G.roll), sr = sin(G.roll), dx = px - 540 - G.cx, dy = 960 + G.cy - py, a = (cr * dx + sr * dy) / F, b = (-sr * dx + cr * dy) / F;
    const d = [0, 1, 2].map(i => A.right[i] * a + A.up[i] * b - A.back[i]), t = (this.ob.ballY - G.h) / min(d[1], -.02); return [d[0] * t, this.ob.ballY, d[2] * t];
  }
  prior() {                             // the template swing, re-timed, is the starting point and a weak guide
    const { tpl, n, tc, rig } = this, q = new Float64Array(ND), c = this.pc = new Float64Array((n + 2) * ND);
    for (let k = -1; k <= n; k++) { splineAt(tc, ND, tpl.n, min(max(this.warp(k), 0), tpl.n - 1), q); c.set(q, (k + 1) * ND); }
    rig.scale(tpl.sc); splineAt(tc, ND, tpl.n, 2, q); rig.fk(q); const a = rig.P('foot_l'), b = rig.P('foot_r'); this.t0 = [(a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2]; this.guide = [];
    this.tAddr = rig.club(tpl.gL);
  }
  guideAt(t) { const { rig, tpl, tc } = this, q = new Float64Array(ND); rig.scale(tpl.sc); splineAt(tc, ND, tpl.n, min(max(this.warp(t), 0), tpl.n - 1), q); rig.fk(q); const a = rig.P('thigh_l'), b = rig.P('thigh_r'), h = rig.P('head'), k = this.ob.S / tpl.sc[0], u = rig.club(tpl.gL).u; return { hip: V.mul(V.sub(V.mul(V.add(a, b), .5), this.t0), k), head: V.mul(V.sub(h, this.t0), k), u, q }; }
  sigmas() {
    const sg = this.SG = new Float64Array(ND), ps = this.PS = new Float64Array(ND).fill(1e3), o = this.rig.off, put = (A, k, v) => { v.forEach((x, i) => { A[o[k] + i] = x; }); };
    put(sg, 'pos', [.12, .12, .12]); put(sg, 'pel', [.7, .7, .7]); put(sg, 'sp1', [.4, .4, .4]); put(sg, 'sp2', [.5, .5, .5]); put(sg, 'nk', [.4, .4, .4]); put(sg, 'hd', [.4, .4, .4]);
    put(ps, 'pel', [.35, .3, .2]); put(ps, 'sp1', [.25, .22, .16]); put(ps, 'sp2', [.25, .25, .18]); put(ps, 'nk', [.3, .35, .25]); put(ps, 'hd', [.3, .4, .25]);
    for (const s of 'lr') { put(sg, 'cl' + s, [.4, .4]); put(sg, 'ua' + s, [1.4, 1.4, 1.4]); put(sg, 'el' + s, [1.4, 1.4]); put(sg, 'wr' + s, [1.1, 1.1]); put(sg, 'th' + s, [.6, .6, .6]); put(sg, 'kn' + s, [.8]); put(sg, 'ft' + s, [.7, .7, .7]); put(sg, 'bl' + s, [.7]);
      put(ps, 'cl' + s, [.25, .22]); put(ps, 'ua' + s, [.8, .8, .8]); put(ps, 'el' + s, [.5, .7]); put(ps, 'wr' + s, [.45, .45]); put(ps, 'th' + s, [.35, .3, .25]); put(ps, 'kn' + s, [.45]); put(ps, 'ft' + s, [.35, .3, .3]); put(ps, 'bl' + s, [.5]); }
    const X = [186, 197, 204, 220, 225, 229, 232, 236, 242, 250, 283].map(f => f - 186), Y = [.12, .2, .8, .8, .7, 1, 1.5, 1.5, 1, .3, .12]; const A = { ev: { start: 13, top: 37, impact: 46.93, finish: 64 }, n: 97 }, ka = this.key(A), ko = this.key(this.ob); const kt = this.key(this.tpl); this.fast = this.ob.when ? t => interp(lin(this.warp(t), kt, ka), X, Y) : t => interp(lin(t, ko, ka), X, Y);
  }
  blocks() {                            // one residual block per observed moment
    const { ob, rig, tpl } = this, B = this.B = [], ev = ob.ev;
    ob.frames.forEach(f => { const t = f.t, gd = this.guideAt(t); B.push({ t, f, gd, addr: t < ev.start - 1, early: t < ev.top + (ev.impact - ev.top) * .55, plant: t < ev.impact, imp: false, w: 1 }); });
    for (let i = 0; i < 6; i++) { const t = ev.impact - 1.5 + .5 * i; if (abs(t - ev.impact) > .1) B.push({ t, f: null, gd: this.guideAt(t), sub: true, w: 1 }); }
    B.push({ t: ev.impact, f: null, gd: this.guideAt(ev.impact), sub: true, imp: true, w: 1 });
    // residual layout: [weight, size of the robust group (0 = plain)]
    const L = this.L = [], add = (n, rb) => { const s = L.length; for (let i = 0; i < n; i++) L.push(rb ? [i % rb === 0 ? rb : -1] : [0]); return s; };
    this.at = { kp: add(24, 2), head: add(10, 2), foot: add(8, 2), club: add(2, 2), l1: add(1, 1), l2: add(1, 1), butt: add(2, 2), grip: add(9), floor: add(24), anchor: add(8), m3: add(36, 3), pose: add(ND), depth: add(4), lim: add(12), dz: add(1), low: add(1), arc: add(1), ballpos: add(2), addr: add(6), imp: add(6) }; this.NR = L.length;
    // near the ball the club head travels a shallow arc, whatever the swing
    for (const b of B) { const s = this.warp(b.t); b.arc = (b.t > ev.start && s < tpl.ev.start + 6) || (b.sub && abs(b.t - ev.impact) < 1.1); }
    this.stand = ({ driver: [1.05, -.15], wood: [.95, -.10], iron: [.80, -.03] })[ob.club].map(v => v * ob.S); this.anchor = null; this.face0 = null;
  }
  residual(b, q, G, r, W) {
    const { rig, at, w } = this, m = rig.m, f = b.f, S = G.S; r.fill(0); if (W) W.fill(0);
    rig.fk(q); const pj = this.pj, o = this.o2, P = rig.p, ix = rig.ix, put = (i, v, wt) => { r[i] = v; if (W) W[i] = wt; };
    const pt = (bone, off, k) => { const i = ix[bone], R = rig.R[i], x = off[0] * k, y = off[1] * k, z = off[2] * k; return [P[i * 3] + R[0] * x + R[1] * y + R[2] * z, P[i * 3 + 1] + R[3] * x + R[4] * y + R[5] * z, P[i * 3 + 2] + R[6] * x + R[7] * y + R[8] * z]; };
    const c = rig.club(this.gL), hs = [c.bt[0] + c.u[0] * G.Lh, c.bt[1] + c.u[1] * G.Lh, c.bt[2] + c.u[2] * G.Lh], sf = S * G.foot, ft = {};
    for (const s of 'lr') ft[s] = { H: pt('foot_' + s, m.fp[s][0], sf), T: pt('ball_' + s, m.fp[s][1], sf), B: pt('foot_' + s, m.fp[s][2], sf) };
    if (f) {
      for (let j = 0; j < 12; j++) { const i = ix[JN[j]] * 3, k = f.kp[MP[j]]; pj(P[i], P[i + 1], P[i + 2], o, 0); put(at.kp + 2 * j, (o[0] - k[0]) / 7, k[2] * w.kp); put(at.kp + 2 * j + 1, (o[1] - k[1]) / 7, k[2] * w.kp); }
      for (let j = 0; j < 5; j++) { const p = pt('head', m.head[j], S), k = f.kp[MPH[j]]; pj(p[0], p[1], p[2], o, 0); put(at.head + 2 * j, (o[0] - k[0]) / 7, .5 * k[2] * w.kp); put(at.head + 2 * j + 1, (o[1] - k[1]) / 7, .5 * k[2] * w.kp); }
      [['l', 'H', 29], ['r', 'H', 30], ['l', 'T', 31], ['r', 'T', 32]].forEach(([s, e, k], j) => { const p = ft[s][e], z = f.kp[k]; pj(p[0], p[1], p[2], o, 0); put(at.foot + 2 * j, (o[0] - z[0]) / 12, .5 * z[2] * w.kp); put(at.foot + 2 * j + 1, (o[1] - z[1]) / 12, .5 * z[2] * w.kp); });
      if (f.head) { pj(hs[0], hs[1], hs[2], o, 0); put(at.club, (o[0] - f.head[0]) / 4, 2 * f.head[2] * w.club); put(at.club + 1, (o[1] - f.head[1]) / 4, 2 * f.head[2] * w.club); }
      if (f.line) { pj(c.bt[0] + c.u[0] * .15, c.bt[1] + c.u[1] * .15, c.bt[2] + c.u[2] * .15, o, 0); pj(hs[0], hs[1], hs[2], o, 2); const nx = -(o[3] - o[1]), ny = o[2] - o[0], l = sqrt(nx * nx + ny * ny + 1), L = f.line; put(at.l1, ((L[0] - o[0]) * nx + (L[1] - o[1]) * ny) / l / 2.5, L[4] * w.club); put(at.l2, ((L[2] - o[0]) * nx + (L[3] - o[1]) * ny) / l / 2.5, L[4] * w.club); }
      if (f.butt) { pj(c.bt[0], c.bt[1], c.bt[2], o, 0); put(at.butt, (o[0] - f.butt[0]) / 4, 2 * f.butt[2] * w.club); put(at.butt + 1, (o[1] - f.butt[1]) / 4, 2 * f.butt[2] * w.club); }
      if (f.m3 && w.m3) { const hx = (P[ix.thigh_l * 3] + P[ix.thigh_r * 3]) / 2, hy = (P[ix.thigh_l * 3 + 1] + P[ix.thigh_r * 3 + 1]) / 2, hz = (P[ix.thigh_l * 3 + 2] + P[ix.thigh_r * 3 + 2]) / 2, A = this.ax, D = [A.right, A.up, A.back]; for (let j = 0; j < 12; j++) { const i = ix[JN[j]] * 3, x = P[i] - hx, y = P[i + 1] - hy, z = P[i + 2] - hz, t = f.m3[j]; for (let a = 0; a < 3; a++) put(at.m3 + 3 * j + a, (D[a][0] * x + D[a][1] * y + D[a][2] * z - t[a] * this.m3s) / (a === 2 ? .08 : .06), w.m3 * f.kp[MP[j]][2]); } }
      const u = c.u, a = this.ax.back, d = u[0] * a[0] + u[1] * a[1] + u[2] * a[2]; put(at.dz, (d - b.dz) / .25, w.dz * (b.dzw ?? 1));
    }
    // right hand closes on the same grip
    const i = ix.hand_r, R = rig.R[i], cR = V.add([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], M.v(R, V.mul(this.gR[0], S))), uR = M.v(R, this.gR[1]), nR = M.v(R, this.gR[2]), cp = cos(G.phR), sp = sin(G.phR), b2 = V.cross(c.u, c.n);
    for (let a = 0; a < 3; a++) { put(at.grip + a, (cR[a] - c.bt[a] - c.u[a] * G.sR) / .006, w.grip); put(at.grip + 3 + a, (uR[a] - c.u[a]) / .06, w.grip); put(at.grip + 6 + a, (nR[a] - (-c.n[a] * cp - b2[a] * sp)) / .12, w.grip); }
    let e = at.floor; const F = w.foot;
    for (const s of 'lr') { const { H, T, B } = ft[s]; put(e++, min(H[1], 0) / .004, F); put(e++, min(T[1] - .012, 0) / .004, F); put(e++, min(B[1], 0) / .004, F); put(e++, B[1] / .006, s === 'l' ? .5 * F : b.early ? .5 * F : 0); put(e++, (T[1] - .014) / .006, s === 'r' ? .5 * F : 0); put(e++, H[1] / (s === 'r' ? .004 : .015), s === 'r' ? (b.early ? F : 0) : .5 * F);
      for (const g of [-1, 1]) { put(e++, min(pt('foot_' + s, [m.fp[s][0][0] + g * .030, m.fp[s][0][1], m.fp[s][0][2]], sf)[1] - .001, 0) / .0025, F); put(e++, min(pt('foot_' + s, [m.fp[s][2][0] + g * .046, m.fp[s][2][1], m.fp[s][2][2]], sf)[1] - .001, 0) / .0025, F); } put(e++, 0, 0); put(e++, 0, 0); }
    if (this.anchor) { const A = this.anchor, x = [ft.r.T, ft.l.B, ft.l.H, ft.r.H], a = [A.rT, A.lB, b.plant ? A.lH : A.lH2, A.rH], on = [1, 1, 1, b.early ? 1 : 0]; for (let j = 0; j < 4; j++) { put(at.anchor + 2 * j, (x[j][0] - a[j][0]) / .008, .5 * F * on[j]); put(at.anchor + 2 * j + 1, (x[j][2] - a[j][2]) / .008, .5 * F * on[j]); } }
    for (let j = 0; j < ND; j++) put(at.pose + j, (q[j] - b.gd.q[j]) / this.PS[j], w.pose);
    // along the sight line the picture says little: hips and head follow the usual shift there
    if (this.base) { const a = this.face ? [1, 0, 0] : [0, 0, 1], z = this.base, hip = [0, 1, 2].map(k => (P[ix.thigh_l * 3 + k] + P[ix.thigh_r * 3 + k]) / 2 - z[k]), hd = [0, 1, 2].map(k => P[ix.head * 3 + k] - z[k]); put(at.depth, (V.dot(hip, a) - V.dot(b.gd.hip, a)) / .025, w.com); put(at.depth + 1, (V.dot(hd, a) - V.dot(b.gd.head, a)) / .035, w.com); }
    e = at.lim; const O = rig.off, K = sqrt(2000); for (const s of 'lr') { const el = q[O['el' + s]], pr = q[O['el' + s] + 1], kn = q[O['kn' + s]], bl = q[O['bl' + s]], w1 = q[O['wr' + s]], w2 = q[O['wr' + s] + 1]; put(e++, K * min(el + m.restflex[s] - .05, 0) + K * max(el - 1.75, 0), 1); put(e++, K * max(abs(pr) - 1.3, 0), 1); put(e++, K * min(kn - .03, 0), 1); put(e++, K * (max(bl - .05, 0) + min(bl + 1.2, 0)), 1); put(e++, K * max(abs(w1) - .9, 0), 1); put(e++, K * max(abs(w2) - .9, 0), 1); }
    put(at.low, min(hs[1] - .035, 0) / .006, w.club);
    if (b.arc) { const d = hs[2] - this.ball[2]; put(at.arc, (hs[1] - this.ob.hoselY - .33 * d * d) / (.04 + .1 * abs(d)), w.club); }
    if (b.addr) { const x = (P[ix.foot_l * 3] + P[ix.foot_r * 3]) / 2, z = (P[ix.foot_l * 3 + 2] + P[ix.foot_r * 3 + 2]) / 2, e = this.stand; put(at.ballpos, (this.ball[0] - x - e[0]) / .12, 1); put(at.ballpos + 1, (this.ball[2] - z - e[1]) / .04, 1); }
    if (b.addr) { const B = this.ball, t = [-.062, 0, .055]; for (let a = 0; a < 3; a++) put(at.addr + a, (hs[a] - (a === 1 ? this.ob.hoselY : B[a] + t[a])) / [.03, .02, .035][a], .5 * w.club); for (let a = 0; a < 3; a++) put(at.addr + 3 + a, (c.n[a] - this.tAddr.n[a]) / .17, w.roll); }
    if (b.imp) { const B = this.ball, t = [-.055, 0, .039]; for (let a = 0; a < 3; a++) put(at.imp + a, (hs[a] - (a === 1 ? this.ob.hoselY + .012 : B[a] + t[a])) / .008, 3 * w.club); if (this.face0) { const fw = M.v(M.mul(M.cols(c.u, c.n, V.cross(c.u, c.n)), this.face0), [0, 0, -1]); put(at.imp + 3, fw[0] / .10, w.club); put(at.imp + 4, fw[1] / .10, w.club); put(at.imp + 5, (fw[2] + 1) / .10, w.club); } }
    return c;
  }
  prep(G) { this.rig.scale(this.sc(G)); this.pj = this.view(G); this.ax = this.camAxes(G); this.ball = this.ballAt(G); this.m3s = G.S / 1.0; this.o2 ??= new Float64Array(8); }
  lag(c, g) {                           // slowly moving references: planted feet, stance, square club face
    const G = this.G(g), { rig, ob, q } = this, m = rig.m, sf = G.S * G.foot, A = { rT: [0, 0, 0, 0], lB: [0, 0, 0, 0], lH: [0, 0, 0, 0], lH2: [0, 0, 0, 0], rH: [0, 0, 0, 0] }; this.prep(G);
    const pt = (n, off) => V.add(rig.P(n), M.v(rig.R[rig.ix[n]], V.mul(off, sf))), acc = (a, p) => { for (let i = 0; i < 3; i++) a[i] += p[i]; a[3]++; }; let st = [0, 0, 0], ns = 0;
    for (const b of this.B) if (b.f) { splineAt(c, ND, this.n, b.t, q); rig.fk(q); acc(A.rT, pt('ball_r', m.fp.r[1])); acc(A.lB, pt('foot_l', m.fp.l[2])); acc(b.plant ? A.lH : A.lH2, pt('foot_l', m.fp.l[0])); if (b.early) acc(A.rH, pt('foot_r', m.fp.r[0])); if (b.addr) { st = V.add(st, V.mul(V.add(rig.P('foot_l'), rig.P('foot_r')), .5)); ns++; } }
    for (const k in A) A[k] = A[k].slice(0, 3).map(v => v / A[k][3]); this.anchor = A; this.base = V.mul(st, 1 / ns); this.base[1] = 0;
    splineAt(c, ND, this.n, max(0, ob.ev.start - 6), q); rig.fk(q); const k = rig.club(this.gL); this.face0 = M.T(M.cols(k.u, k.n, V.cross(k.u, k.n)));
    for (const b of this.B) b.dz = V.dot(b.gd.u, this.ax.back);
  }
  cost(c, g) {
    const G = this.G(g), r = this.r ??= new Float64Array(this.NR), W = this.Wt ??= new Float64Array(this.NR); this.prep(G); let s = 0; const T = this.terms = {};
    for (const b of this.B) { splineAt(c, ND, this.n, b.imp ? b.t + G.dt : b.t, this.q); this.residual(b, this.q, G, r, W); s += this.sum(r, W) * b.w; }
    for (let i = 0; i < NG; i++) s += 2 * g[i] * g[i]; return s + this.smooth(c, null, null);
  }
  sum(r, W) { let s = 0; const L = this.L; for (let i = 0; i < this.NR; i++) { const k = L[i][0]; if (k < 0) continue; if (!k) s += W[i] * r[i] * r[i]; else { let a = 0; for (let j = 0; j < k; j++) a += r[i + j] * r[i + j]; s += W[i] * 2 * (sqrt(1 + a) - 1); } } return s; }
  smooth(c, H, gr) {                    // tempo-dependent smoothness on the spline
    const n = this.n + 2, w = this.w.sm, S = this.SG; let s = 0;
    const e = 30 / this.ob.fps, term = (rows, k, sg) => { for (let j = 0; j < ND; j++) { let v = 0; for (let a = 0; a < rows.length; a++) v += rows[a] * c[(k + a) * ND + j]; const wt = w / (sg * S[j]) ** 2; s += wt * v * v; if (H) for (let a = 0; a < rows.length; a++) { gr[(k + a) * ND + j] += wt * v * rows[a]; for (let b = 0; b <= a; b++) H.add((k + a) * ND + j, (k + b) * ND + j, wt * rows[a] * rows[b]); } } };
    for (let k = 0; k + 2 < n; k++) term([1, -2, 1], k, this.fast(k) * .10 * e * e); for (let k = 0; k + 3 < n; k++) term([-1, 3, -3, 1], k, this.fast(k + .5) * .08 * e ** 3); return s;
  }
  step(c, g, lam) {                     // builds and solves the damped normal equations
    const n = this.n + 2, N = n * ND, BW = 4 * ND - 1, NR = this.NR, NP = ND + NG, H = this.band ??= new Band(N, BW), gr = new Float64Array(N), E = this.E ??= new Float64Array(N * NG), Hg = new Float64Array(NG * NG), gg = new Float64Array(NG), J = this.J ??= new Float64Array(NR * NP), r0 = new Float64Array(NR), W = new Float64Array(NR), r1 = new Float64Array(NR), A = new Float64Array(NP * NP), av = new Float64Array(NP), G = this.G(g), eps = 1e-6; H.a.fill(0); E.fill(0);
    const Gp = []; for (let i = 0; i < NG; i++) { const h = Float64Array.from(g); h[i] += eps; Gp.push(this.G(h)); }
    const base = [], q = this.q, L = this.L; this.prep(G);
    for (const b of this.B) { splineAt(c, ND, this.n, b.imp ? b.t + G.dt : b.t, q); this.residual(b, q, G, r0, W); const j = new Float64Array(NR * NP); for (let k = 0; k < ND; k++) { const s = q[k]; q[k] = s + eps; this.residual(b, q, G, r1); q[k] = s; for (let i = 0; i < NR; i++) j[i * NP + k] = (r1[i] - r0[i]) / eps; } base.push({ r: Float64Array.from(r0), W: Float64Array.from(W), J: j }); }
    for (let k = 0; k < NG; k++) { this.prep(Gp[k]); this.B.forEach((b, z) => { splineAt(c, ND, this.n, b.imp ? b.t + Gp[k].dt : b.t, q); this.residual(b, q, Gp[k], r1); const { r, J: j } = base[z]; for (let i = 0; i < NR; i++) j[i * NP + ND + k] = (r1[i] - r[i]) / eps; }); }
    this.prep(G); let s = this.smooth(c, H, gr);
    this.B.forEach((b, z) => {
      const { r, W, J } = base[z]; s += this.sum(r, W) * b.w; for (let i = 0; i < NR; i++) { const k = L[i][0]; if (k > 0) { let a = 0; for (let j = 0; j < k; j++) a += r[i + j] * r[i + j]; const w = W[i] / sqrt(1 + a); for (let j = 0; j < k; j++) W[i + j] = w; } }
      A.fill(0); av.fill(0); const nz = new Int32Array(NP);
      for (let i = 0; i < NR; i++) { const w = W[i] * b.w; if (!w) continue; let m = 0; const o = i * NP; for (let a = 0; a < NP; a++) if (J[o + a] !== 0) nz[m++] = a; for (let x = 0; x < m; x++) { const a = nz[x], v = w * J[o + a]; av[a] += v * r[i]; const ra = a * NP; for (let y = 0; y <= x; y++) A[ra + nz[y]] += v * J[o + nz[y]]; } }
      const tb = b.imp ? b.t + G.dt : b.t, i0 = max(0, min(floor(tb), this.n - 2)), f = min(max(tb - i0, 0), 1), bs = [(1 - f) ** 3 / 6, (3 * f ** 3 - 6 * f * f + 4) / 6, (-3 * f ** 3 + 3 * f * f + 3 * f + 1) / 6, f ** 3 / 6];
      for (let u = 0; u < 4; u++) { if (!bs[u]) continue; const ru = (i0 + u) * ND; for (let a = 0; a < ND; a++) { gr[ru + a] += bs[u] * av[a]; for (let k = 0; k < NG; k++) E[(ru + a) * NG + k] += bs[u] * A[(ND + k) * NP + a]; }
        for (let v = 0; v <= u; v++) { const w = bs[u] * bs[v]; if (!w) continue; const rv = (i0 + v) * ND; for (let a = 0; a < ND; a++) for (let e = 0; e < (u === v ? a + 1 : ND); e++) { const h = a >= e ? A[a * NP + e] : A[e * NP + a]; if (h) H.add(ru + a, rv + e, w * h); } } }
      for (let a = 0; a < NG; a++) { gg[a] += av[ND + a]; for (let e = 0; e <= a; e++) Hg[a * NG + e] += A[(ND + a) * NP + ND + e]; }
    });
    for (let i = 0; i < NG; i++) { s += 2 * g[i] * g[i]; gg[i] += 2 * g[i]; Hg[i * NG + i] += 2; }
    this.f0 = s; this.sys = { H, gr, E, Hg, gg, N }; return s;
  }
  solve(lam) {
    const { H, gr, E, Hg, gg, N } = this.sys, F = this.fac ??= new Band(N, H.bw); F.a.set(H.a); for (let i = 0; i < N; i++) { const k = i * (H.bw + 1) + H.bw; F.a[k] += lam * F.a[k] + 1e-9; }
    if (!F.chol()) return null; const y = Float64Array.from(gr, v => -v); F.lower(y); const Y = Float64Array.from(E); F.lowerMany(Y, NG);
    const S = new Float64Array(NG * NG), b = new Float64Array(NG); for (let a = 0; a < NG; a++) { let t = -gg[a]; for (let i = 0; i < N; i++) t -= Y[i * NG + a] * y[i]; b[a] = t; for (let e = 0; e <= a; e++) { let v = Hg[a * NG + e]; for (let i = 0; i < N; i++) v -= Y[i * NG + a] * Y[i * NG + e]; S[a * NG + e] = v; } S[a * NG + a] += lam * Hg[a * NG + a]; }
    for (let a = 0; a < NG; a++) for (let e = 0; e <= a; e++) { let v = S[a * NG + e]; for (let k = 0; k < e; k++) v -= S[a * NG + k] * S[e * NG + k]; if (a === e) { if (v <= 0) return null; S[a * NG + a] = sqrt(v); } else S[a * NG + e] = v / S[e * NG + e]; }
    for (let a = 0; a < NG; a++) { let v = b[a]; for (let k = 0; k < a; k++) v -= S[a * NG + k] * b[k]; b[a] = v / S[a * NG + a]; } for (let a = NG - 1; a >= 0; a--) { let v = b[a]; for (let k = a + 1; k < NG; k++) v -= S[k * NG + a] * b[k]; b[a] = v / S[a * NG + a]; }
    for (let i = 0; i < N; i++) { let v = y[i]; for (let a = 0; a < NG; a++) v -= Y[i * NG + a] * b[a]; y[i] = v; } F.upper(y); return { dc: y, dg: b };
  }
  start() {                             // camera first: the address pose of the template must match the first pictures
    const { rig, ob, n, tc, tpl } = this, G0 = this.G(this.g), F = this.B.filter(b => b.f && b.t < max(2, ob.ev.start)), q = new Float64Array(ND), kp = MP.map((_, j) => { const p = [0, 0, 0]; for (const b of F) { const k = b.f.kp[MP[j]]; p[0] += k[0] * k[2]; p[1] += k[1] * k[2]; p[2] += k[2]; } return [p[0] / p[2], p[1] / p[2], p[2] / F.length]; });
    splineAt(tc, ND, tpl.n, min(5, tpl.n - 1), q); const s = ob.S / tpl.sc[0], sc = [...tpl.sc]; sc[0] = ob.S; rig.scale(sc); rig.fk(q); const pts = JN.map(k => V.mul(V.sub(rig.P(k), this.t0), 1)); for (const p of pts) p[1] *= 1; const y0 = q[rig.off.pos + 1], dy = y0 * (s - 1); for (const p of pts) p[1] += dy;
    const b0 = V.sub(tpl.ball, this.t0); let best = null; const o = new Float64Array(2);
    const fn = v => { const G = { ...G0, h: v[0], th: v[1], psi: G0.psi + v[2] }, pj = this.view(G), a = this.camAxes(G), r = [], sx = G0.psi > .7 ? v[4] : v[3], sz = G0.psi > .7 ? v[3] : v[4]; pts.forEach((p, j) => { pj(p[0] + sx, p[1], p[2] + sz, o, 0); const w = sqrt(kp[j][2]); r.push(w * (o[0] - kp[j][0]) / 8, w * (o[1] - kp[j][1]) / 8); }); pj(b0[0] + sx, ob.ballY, b0[2] + sz, o, 0); r.push((o[0] - ob.ball[0]) / 60, (o[1] - ob.ball[1]) / 25, (v[0] - 1.35) / .25, v[1] / .3, v[2] / .1); return r; };
    for (const d of [2.6, 3.6, 4.8, 6.5]) for (const th of [-.2, 0, .2]) { let v = [1.3, th, 0, 0, -d], lam = 1e-2, r = fn(v), f = r.reduce((a, x) => a + x * x, 0);
      for (let it = 0; it < 60; it++) { const J = v.map((x, k) => { const u = [...v]; u[k] += 1e-5; return fn(u).map((y, i) => (y - r[i]) / 1e-5); }), A = J.map(a => J.map(b => a.reduce((s, x, i) => s + x * b[i], 0))), g = J.map(a => -a.reduce((s, x, i) => s + x * r[i], 0)); A.forEach((a, i) => { a[i] *= 1 + lam; }); const dv = dense(A, g), u = v.map((x, i) => x + dv[i]), rr = fn(u), ff = rr.reduce((a, x) => a + x * x, 0); if (ff < f && u[4] < -.8) { const done = f - ff < 1e-7 * f; v = u; r = rr; f = ff; lam *= .3; if (done) break; } else lam *= 6; if (lam > 1e8) break; }
      if (!best || f < best.f) best = { f, v }; }
    const v = best.v, i = k => GL.indexOf(k); this.g[i('h')] = (v[0] - this.g0[i('h')]) / this.gs[i('h')]; this.g[i('th')] = (v[1] - this.g0[i('th')]) / this.gs[i('th')]; this.g[i('psi')] = v[2] / this.gs[i('psi')];
    // centre the camera priors on this first estimate
    for (const k of ['h', 'th']) { this.g0[i(k)] += this.g[i(k)] * this.gs[i(k)]; this.g[i(k)] = 0; } this.gs[i('h')] = ob.hs ?? .3; this.gs[i('th')] = ob.ths ?? .15;
    const off = G0.psi > .7 ? [v[4], v[3]] : [v[3], v[4]], P = rig.off.pos; for (let k = 0; k < n + 2; k++) { for (let j = 0; j < ND; j++) this.c[k * ND + j] = this.pc[k * ND + j]; const c = this.c; c[k * ND + P] = (c[k * ND + P] - this.t0[0]) * s + off[0]; c[k * ND + P + 1] *= s; c[k * ND + P + 2] = (c[k * ND + P + 2] - this.t0[2]) * s + off[1]; }
    this.err0 = best.f; return best;
  }
  async run(progress = () => { }, quick = 1) {
    const T0 = Date.now(); this.start(); const base = { kp: 1, club: 1, grip: 1, foot: 1, m3: .15, pose: .5, com: 1, dz: 1, roll: .3, sm: 1 }, P = this.rig.off.pos; this.g[GL.indexOf('dt')] = 0;
    for (const b of this.B) for (let j = 0; j < 3; j++) b.gd.q[P + j] = 0; for (let j = 0; j < 3; j++) this.PS[P + j] = 1e4;
    const stages = [[{ ...base, club: .25, grip: .3, foot: .3, pose: 1, dz: 3 }, 14], [{ ...base, dz: 2 }, 16], [{ ...base, grip: 3, pose: .3, dz: .6 }, 30]], total = stages.reduce((a, s) => a + s[1], 0); let done = 0;
    for (const [w, n] of stages) {
      this.w = w; let lam = 1e-3, k = 0, small = 0;
      for (; k < n; k++) {
        this.lag(this.c, this.g); const f = this.step(this.c, this.g); let ok = false;
        for (let t = 0; t < 6; t++) { const d = this.solve(lam); if (d) { const c = Float64Array.from(this.c, (v, i) => v + d.dc[i]), g = Float64Array.from(this.g, (v, i) => v + d.dg[i]), fn = this.cost(c, g); if (fn < f) { this.c = c; this.g = g; lam = max(lam * .3, 1e-7); ok = true; small = f - fn < 1e-4 * f ? small + 1 : 0; this.f = fn; break; } } lam = max(lam * 8, 1e-6); }
        progress(min(.99, (done + k + 1) / total)); await new Promise(r => setTimeout(r)); if (!ok || small > 2) break;
      }
      done += n; this.log = (this.log ?? '') + ` [${k} it, cost ${this.f?.toFixed(0)}, ${((Date.now() - T0) / 1000).toFixed(1)}s]`;
    }
    return this.result();
  }
  result() {
    const G = this.G(this.g), t = this.tpl; this.lag(this.c, this.g); const n = this.n + 2, c = []; for (let k = 0; k < n; k++) c.push(Array.from(this.c.subarray(k * ND, (k + 1) * ND), v => +v.toFixed(5)));
    const L = this.ob; return { v: 1, name: L.name, fps: L.fps, n: this.n, c, sc: this.sc(G).map(v => +v.toFixed(5)), cam: [G.h, G.th], view: { psi: G.psi, roll: G.roll, f: G.f }, Lh: G.Lh, sR: G.sR, phR: G.phR, ball: this.ball, ballv: L.ballv ?? [0, 10, -45], impact: L.ev.impact + G.dt, ev: { ...L.ev, impact: L.ev.impact + G.dt }, club: L.club, grip: L.grip ?? 'interlock', hand: L.hand ?? 'R', hg: this.gp.hg, fing: this.gp.fing, gL: this.gL, gR: this.gR };
  }
}
function dense(A, b) { const n = b.length, M = A.map((r, i) => [...r, b[i]]); for (let i = 0; i < n; i++) { let p = i; for (let j = i + 1; j < n; j++) if (abs(M[j][i]) > abs(M[p][i])) p = j; [M[i], M[p]] = [M[p], M[i]]; for (let j = i + 1; j < n; j++) { const f = M[j][i] / M[i][i]; for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k]; } } const x = Array(n); for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; } return x; }
class Band {                            // symmetric banded matrix, lower part, row by row
  constructor(n, bw) { this.n = n; this.bw = bw; this.a = new Float64Array(n * (bw + 1)); }
  add(i, j, v) { if (j > i) { const t = i; i = j; j = t; } this.a[i * (this.bw + 1) + j - i + this.bw] += v; }
  chol() {
    const { n, bw, a } = this, w = bw + 1;
    for (let i = 0; i < n; i++) { const j0 = max(0, i - bw), oi = i * w - i + bw; for (let j = j0; j <= i; j++) { const oj = j * w - j + bw; let s = a[oi + j]; for (let k = max(j0, j - bw); k < j; k++) s -= a[oi + k] * a[oj + k]; if (i === j) { if (!(s > 0)) return false; a[oi + i] = sqrt(s); } else a[oi + j] = s / a[oj + j]; } } return true;
  }
  lower(y) { const { n, bw, a } = this, w = bw + 1; for (let i = 0; i < n; i++) { const o = i * w - i + bw; let s = y[i]; for (let k = max(0, i - bw); k < i; k++) s -= a[o + k] * y[k]; y[i] = s / a[o + i]; } }
  lowerMany(Y, m) { const { n, bw, a } = this, w = bw + 1; for (let i = 0; i < n; i++) { const o = i * w - i + bw, yi = i * m; for (let k = max(0, i - bw); k < i; k++) { const v = a[o + k]; if (v) for (let c = 0, yk = k * m; c < m; c++) Y[yi + c] -= v * Y[yk + c]; } const d = a[o + i]; for (let c = 0; c < m; c++) Y[yi + c] /= d; } }
  upper(y) { const { n, bw, a } = this, w = bw + 1; for (let i = n - 1; i >= 0; i--) { const o = i * w - i + bw, v = y[i] / a[o + i]; y[i] = v; for (let k = max(0, i - bw); k < i; k++) y[k] -= a[o + k] * v; } }
}
