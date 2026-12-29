// Golfer model: spline-driven skeleton, club, and hands fixed to the club. No rendering here.
export const FX = 1480;
const { sin, cos, sqrt, abs, max, min, floor } = Math;

// 3x3 matrices are flat, row major
export const M = {
  mul(a, b, o = new Float64Array(9)) {
    const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8];
    const b0 = b[0], b1 = b[1], b2 = b[2], b3 = b[3], b4 = b[4], b5 = b[5], b6 = b[6], b7 = b[7], b8 = b[8];
    o[0] = a0 * b0 + a1 * b3 + a2 * b6; o[1] = a0 * b1 + a1 * b4 + a2 * b7; o[2] = a0 * b2 + a1 * b5 + a2 * b8;
    o[3] = a3 * b0 + a4 * b3 + a5 * b6; o[4] = a3 * b1 + a4 * b4 + a5 * b7; o[5] = a3 * b2 + a4 * b5 + a5 * b8;
    o[6] = a6 * b0 + a7 * b3 + a8 * b6; o[7] = a6 * b1 + a7 * b4 + a8 * b7; o[8] = a6 * b2 + a7 * b5 + a8 * b8;
    return o;
  },
  T(a) { return [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]]; },
  v(a, x) { return [a[0] * x[0] + a[1] * x[1] + a[2] * x[2], a[3] * x[0] + a[4] * x[1] + a[5] * x[2], a[6] * x[0] + a[7] * x[1] + a[8] * x[2]]; },
  cols(a, b, c) { return [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]]; },
  id() { return [1, 0, 0, 0, 1, 0, 0, 0, 1]; }
};
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]), unit: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
};
export function axisRot(x, y, z, t, o) {      // rotation by angle t about the unit axis x,y,z
  const c = cos(t), s = sin(t), C = 1 - c;
  o[0] = c + x * x * C; o[1] = x * y * C - z * s; o[2] = x * z * C + y * s;
  o[3] = y * x * C + z * s; o[4] = c + y * y * C; o[5] = y * z * C - x * s;
  o[6] = z * x * C - y * s; o[7] = z * y * C + x * s; o[8] = c + z * z * C;
  return o;
}
export function rotVec(x, y, z, o) { const t = sqrt(x * x + y * y + z * z + 1e-18); return axisRot(x / t, y / t, z / t, t, o); }

export class Rig {
  constructor(meta) {
    this.m = meta; this.main = meta.main; this.n = meta.main.length; this.ix = Object.fromEntries(meta.main.map((n, i) => [n, i]));
    this.off = {}; let c = 0; for (const [k, n] of meta.lay) { this.off[k] = c; c += n; } this.nd = c;
    this.p = new Float64Array(this.n * 3); this.R = Array.from({ length: this.n }, () => new Float64Array(9)); this.L = Array.from({ length: this.n }, () => new Float64Array(9));
    this.t1 = new Float64Array(9); this.t2 = new Float64Array(9); this.t3 = new Float64Array(9);
    this.ofs = new Float64Array(this.n * 3); this.bi = Object.fromEntries(meta.bones.map((n, i) => [n, i]));
  }
  scale(sc) { const { off, gid } = this.m; for (let i = 0; i < this.n; i++) for (let k = 0; k < 3; k++) this.ofs[i * 3 + k] = off[i][k] * sc[0] * sc[1 + gid[i]]; this.sc = sc; }
  fk(q, at = 0) {        // fills this.p and this.R for the 22 main bones
    const { off, ix, L, R, p, ofs, t1, t2, t3, m } = this, g = k => at + off[k], n = this.n;
    let a = g('pel'); axisRot(0, 1, 0, q[a], t1); axisRot(1, 0, 0, q[a + 1], t2); M.mul(t1, t2, t3); axisRot(0, 0, 1, q[a + 2], t1); M.mul(t3, t1, L[ix.pelvis]);
    a = g('sp1'); rotVec(q[a] / 2, q[a + 1] / 2, q[a + 2] / 2, L[ix.spine_01]); L[ix.spine_02].set(L[ix.spine_01]);
    a = g('sp2'); rotVec(q[a], q[a + 1], q[a + 2], L[ix.spine_03]); a = g('nk'); rotVec(q[a], q[a + 1], q[a + 2], L[ix.neck_01]); a = g('hd'); rotVec(q[a], q[a + 1], q[a + 2], L[ix.head]);
    for (const s of 'lr') {
      const sg = s === 'l' ? 1 : -1, two = (A, u, B, v, o) => { axisRot(A[0], A[1], A[2], u, t1); axisRot(B[0], B[1], B[2], v, t2); M.mul(t1, t2, o); };
      a = g('cl' + s); axisRot(0, 1, 0, q[a] * sg, t1); axisRot(0, 0, 1, q[a + 1] * sg, t2); M.mul(t1, t2, L[ix['clavicle_' + s]]);
      a = g('ua' + s); rotVec(q[a], q[a + 1], q[a + 2], L[ix['upperarm_' + s]]);
      a = g('el' + s); two(m.elb[s], q[a], m.fax[s], q[a + 1], L[ix['lowerarm_' + s]]);
      a = g('wr' + s); two(m.hside[s], q[a], m.hnrm[s], q[a + 1], L[ix['hand_' + s]]);
      a = g('th' + s); rotVec(q[a], q[a + 1], q[a + 2], L[ix['thigh_' + s]]); a = g('kn' + s); axisRot(1, 0, 0, q[a], L[ix['calf_' + s]]);
      a = g('ft' + s); rotVec(q[a], q[a + 1], q[a + 2], L[ix['foot_' + s]]); a = g('bl' + s); axisRot(1, 0, 0, q[a], L[ix['ball_' + s]]);
    }
    a = g('pos'); p[0] = q[a]; p[1] = q[a + 1]; p[2] = q[a + 2]; R[0].set(L[0]);
    for (let i = 1; i < n; i++) {
      const j = m.par[i], r = R[j], x = ofs[i * 3], y = ofs[i * 3 + 1], z = ofs[i * 3 + 2];
      p[i * 3] = p[j * 3] + r[0] * x + r[1] * y + r[2] * z; p[i * 3 + 1] = p[j * 3 + 1] + r[3] * x + r[4] * y + r[5] * z; p[i * 3 + 2] = p[j * 3 + 2] + r[6] * x + r[7] * y + r[8] * z;
      M.mul(r, L[i], R[i]);
    }
  }
  P(name) { const i = this.ix[name] * 3; return [this.p[i], this.p[i + 1], this.p[i + 2]]; }
  club(gL) {             // butt, direction, face-side normal, from the left hand
    const i = this.ix.hand_l, S = this.sc[0], r = this.R[i], o = M.v(r, V.mul(gL[0], S)), u = M.v(r, gL[1]), n = M.v(r, gL[2]);
    return { bt: [this.p[i * 3] + o[0] - u[0] * .055, this.p[i * 3 + 1] + o[1] - u[1] * .055, this.p[i * 3 + 2] + o[2] - u[2] * .055], u, n };
  }
}
export function splineAt(c, nd, n, t, out = new Float64Array(nd)) {   // cubic B-spline with n + 2 rows
  const i = max(0, min(floor(t), n - 2)), f = min(max(t - i, 0), 1), b0 = (1 - f) ** 3 / 6, b1 = (3 * f ** 3 - 6 * f * f + 4) / 6, b2 = (-3 * f ** 3 + 3 * f * f + 3 * f + 1) / 6, b3 = f ** 3 / 6;
  for (let k = 0; k < nd; k++) out[k] = b0 * c[i * nd + k] + b1 * c[(i + 1) * nd + k] + b2 * c[(i + 2) * nd + k] + b3 * c[(i + 3) * nd + k];
  return out;
}
export function project(x, cam) { const y = x[1] - cam[0], c = cos(cam[1]), s = sin(cam[1]), d = max(s * y - c * x[2], .3); return [540 + FX * x[0] / d, 960 - FX * (c * y + s * x[2]) / d]; }

// One recorded swing: gives every bone at any moment
export class Swing {
  constructor(rig, d) {
    this.rig = rig; this.d = d; this.n = d.n; this.c = d.c instanceof Float64Array ? d.c : Float64Array.from(d.c.flat ? d.c.flat() : d.c); this.dur = (d.n - 1) / d.fps;
    const m = rig.m, S = d.sc[0]; this.rest = [];
    m.bones.forEach((n, i) => { const j = m.bpar[i], k = m.bgid[i] >= 0 ? S * d.sc[1 + m.bgid[i]] : S; this.rest.push(j < 0 ? V.mul(m.P[i], S) : n.startsWith('lowerarm0') ? this.rest[m.bones.indexOf(n.replace('0', ''))] || null : V.add(this.rest[j], V.mul(V.sub(m.P[i], m.P[j]), k))); });
    m.bones.forEach((n, i) => { if (n.startsWith('lowerarm0')) this.rest[i] = this.rest[rig.bi[n.replace('0', '')]]; });
    this.q = new Float64Array(rig.nd); this.R = m.bones.map(() => new Float64Array(9)); this.p = m.bones.map(() => [0, 0, 0]);
    this.fing = m.bones.map(n => d.fing[n] ? d.fing[n].flat() : null); this.hg = Object.fromEntries(['lR', 'rR', 'lt', 'rt'].map(k => [k, d.hg[k].flat()]));
    const f = this.pose(d.ev.address); this.B0T = M.T(this.basis(f)); this.addr = { u: f.u, bt: f.bt };
  }
  basis(f) { return M.cols(f.u, f.n, V.cross(f.u, f.n)); }
  pose(frame) {          // frame number, may be fractional
    const { rig, d, q, R, p } = this, m = rig.m; rig.scale(d.sc); splineAt(this.c, rig.nd, this.n, frame, q); rig.fk(q);
    const club = rig.club(d.gL), e2 = V.cross(club.u, club.n), B = M.cols(club.n, e2, club.u);
    for (let i = 0; i < rig.n; i++) { const b = rig.bi[m.main[i]]; R[b].set(rig.R[i]); p[b] = [rig.p[i * 3], rig.p[i * 3 + 1], rig.p[i * 3 + 2]]; }
    for (const s of 'lr') {              // hands stay locked to the club; the forearm turns the last few millimetres
      const h = rig.bi['hand_' + s], e = rig.bi['lowerarm_' + s], old = p[h];
      M.mul(B, this.hg[s + 'R'], R[h]); p[h] = V.add(club.bt, M.v(B, this.hg[s + 't']));
      const a = V.unit(V.sub(old, p[e])), b = V.unit(V.sub(p[h], p[e])), x = V.cross(a, b), l = V.len(x);
      if (l > 1e-7) { const r = axisRot(x[0] / l, x[1] / l, x[2] / l, Math.asin(min(l, 1)), new Float64Array(9)); R[e].set(M.mul(r, R[e])); }
      const w = rig.bi['lowerarm0_' + s], f = m.fax[s]; M.mul(R[e], axisRot(f[0], f[1], f[2], -q[rig.off['el' + s] + 1], new Float64Array(9)), R[w]); p[w] = p[e];
    }
    m.bones.forEach((n, i) => {
      if (n in rig.ix || n.startsWith('lowerarm0')) return;
      const j = m.bpar[i]; if (this.fing[i]) M.mul(R[j], this.fing[i], R[i]); else R[i].set(R[j]);
      p[i] = V.add(p[j], M.v(R[j], V.sub(this.rest[i], this.rest[j])));
    });
    club.B = this.basis(club); club.Rc = this.B0T ? M.mul(club.B, this.B0T) : M.id(); club.head = V.add(club.bt, V.mul(club.u, d.Lh)); this.club = club; return club;
  }
  at(name) { return this.p[this.rig.bi[name]]; }
}

// Rest mesh of the reference character moved to another body's proportions
export function fitMesh(rig, sw, pos, ji, jw) {
  const m = rig.m, ref = [], S0 = m.scRef[0], S = sw.d.sc[0], K = [];
  m.bones.forEach((n, i) => { const j = m.bpar[i], k = m.bgid[i] >= 0 ? S0 * m.scRef[1 + m.bgid[i]] : S0; ref.push(j < 0 ? V.mul(m.P[i], S0) : n.startsWith('lowerarm0') ? null : V.add(ref[j], V.mul(V.sub(m.P[i], m.P[j]), k))); });
  m.bones.forEach((n, i) => { if (!ref[i]) ref[i] = ref[rig.bi[n.replace('0', '')]]; });
  m.bones.forEach((n, i) => {
    const c = m.child[i]; let k = 0, d = [0, 0, 0];
    if (c >= 0 && m.bgid[c] >= 0) { d = V.unit(V.sub(m.P[c], m.P[i])); k = sw.d.sc[1 + m.bgid[c]] / m.scRef[1 + m.bgid[c]] - 1; }
    K.push([d, k]);
  });
  const o = new Float32Array(pos.length), s = S / S0;
  for (let v = 0; v < pos.length / 3; v++) {
    let x = 0, y = 0, z = 0;
    for (let a = 0; a < 4; a++) {
      const w = jw[v * 4 + a] / 255; if (!w) continue; const b = ji[v * 4 + a], r = ref[b], [d, k] = K[b], q = sw.rest[b];
      const px = pos[v * 3] - r[0], py = pos[v * 3 + 1] - r[1], pz = pos[v * 3 + 2] - r[2], t = k * (px * d[0] + py * d[1] + pz * d[2]);
      x += w * (q[0] + s * (px + t * d[0])); y += w * (q[1] + s * (py + t * d[1])); z += w * (q[2] + s * (pz + t * d[2]));
    }
    o[v * 3] = x; o[v * 3 + 1] = y; o[v * 3 + 2] = z;
  }
  return o;
}
export async function loadBody(buf) {
  const hl = new DataView(buf).getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), at = (T, off, n) => new T(buf, 4 + hl + off, n);
  return { meta, groups: meta.groups.map(g => ({ role: g.role, pos: at(Float32Array, g.pos, g.nv * 3), nor: at(Int16Array, g.nor, g.nv * 3), col: at(Uint8Array, g.col, g.nv * 3), ji: at(Uint8Array, g.ji, g.nv * 4), jw: at(Uint8Array, g.jw, g.nv * 4), idx: at(Uint32Array, g.idx, g.ni) })) };
}
