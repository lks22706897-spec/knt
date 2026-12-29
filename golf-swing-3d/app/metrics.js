// Angles and distances read from the 3D skeleton. Right-handed golfer: +X toward the ball, -Z toward the target.
import { V } from './model.js';
const D = 180 / Math.PI, angle = (a, b) => Math.acos(Math.min(1, Math.max(-1, V.dot(V.unit(a), V.unit(b))))) * D;
const sub = (s, a, b) => V.sub(s.at(b), s.at(a));
export const METRICS = [
  ['shoulder', '어깨 회전', '°', 8], ['hip', '골반 회전', '°', 8], ['coil', '상·하체 꼬임', '°', 10], ['bend', '상체 숙임', '°', 5], ['handH', '손 높이', 'cm', 5],
  ['cock', '손목 꺾임', '°', 10], ['armL', '왼팔 굽힘', '°', 10], ['armR', '오른팔 굽힘', '°', 10], ['kneeL', '왼무릎 굽힘', '°', 8], ['kneeR', '오른무릎 굽힘', '°', 8], ['headY', '머리 높이 변화', 'cm', 3], ['headX', '머리 앞뒤 이동', 'cm', 4]
];
const wrap = a => a > 180 ? a - 360 : a <= -180 ? a + 360 : a;
export function measure(sw, frame, scale = 1) {
  const f = sw.pose(frame), o = {}, turn = (l, r) => { const d = sub(sw, l, r); return Math.atan2(-d[0], d[2]) * D; };
  const ch = sw.R[sw.rig.bi.spine_03]; o.shoulder = Math.atan2(ch[0], -ch[6]) * D; o.hip = turn('thigh_l', 'thigh_r'); o.coil = wrap(o.shoulder - o.hip);
  const sp = sub(sw, 'pelvis', 'neck_01'); o.bend = Math.atan2(Math.hypot(sp[0], sp[2]), sp[1]) * D;
  o.handH = (sw.at('hand_l')[1] + sw.at('hand_r')[1]) / 2 * 100 * scale; o.cock = angle(sub(sw, 'lowerarm_l', 'hand_l'), f.u);
  for (const [k, s] of [['L', 'l'], ['R', 'r']]) { o['arm' + k] = angle(sub(sw, 'upperarm_' + s, 'lowerarm_' + s), sub(sw, 'lowerarm_' + s, 'hand_' + s)); o['knee' + k] = angle(sub(sw, 'thigh_' + s, 'calf_' + s), sub(sw, 'calf_' + s, 'foot_' + s)); }
  const h = sw.at('head'); sw.head0 ??= (sw.pose(sw.d.ev.address), [...sw.at('head')]); o.headY = (h[1] - sw.head0[1]) * 100 * scale; o.headX = (h[0] - sw.head0[0]) * 100 * scale; return o;
}
export function tempo(d) { const e = d.ev, b = (e.top - e.start) / d.fps, w = (e.impact - e.top) / d.fps; return { back: b, down: w, ratio: b / w }; }
// takeaway, top and finish from the club and hand motion; impact comes from the ball
export function findEvents(sw, impact) {
  const n = sw.n, H = [], U = [], st = .25; for (let t = 0; t <= n - 1; t += st) { const c = sw.pose(t); H.push(c.head); U.push(c.u); }
  const ki = Math.round(impact / st), dU = U.map((u, i) => i ? angle(u, U[i - 1]) : 0), a = H.slice(0, Math.max(2, Math.round(ki * .12))), m = V.mul(a.reduce(V.add), 1 / a.length);
  let top = Math.round(ki - 6 / st), lo = 1e9; for (let i = Math.round(ki - .55 * sw.d.fps / st); i < ki - .14 * sw.d.fps / st; i++) if (i > 2) { const s = dU[i - 1] + dU[i] + dU[i + 1]; if (s < lo) { lo = s; top = i; } }
  let start = 0; for (let i = top; i > 0; i--) if (V.len(V.sub(H[i], m)) < .07) { start = i; break; }
  let fin = H.length - 1; for (let i = ki + Math.round(.35 * sw.d.fps / st); i < H.length - 3; i++) if (V.len(V.sub(H[i + 2], H[i])) / (2 * st / sw.d.fps) < .9) { fin = i; break; }
  return { address: Math.max(0, Math.min(5, start * st - 2)), start: start * st, top: top * st, impact, finish: fin * st };
}
