import { Solver } from './solver.js';
import { Rig, Swing, V } from './model.js';
import { findEvents } from './metrics.js';
onmessage = async ({ data: { meta, tpl, ob } }) => {
  try {
    const s = new Solver(meta, tpl, ob), r = await s.run(p => postMessage({ p })), G = s.G(s.g); s.prep(G);
    // how well the figure matches the picture: joints and club points, in centimetres at the golfer's distance
    const o = [0, 0], J = [], C = [], pts = [], base = s.base, cm = (dx, dy) => Math.hypot(dx, dy) / 1480 * 100 * Math.max(1, dist(base, G, s)), names = [['lowerarm_l', 13], ['lowerarm_r', 14], ['hand_l', 15], ['hand_r', 16], ['calf_l', 25], ['calf_r', 26], ['upperarm_l', 11], ['upperarm_r', 12], ['thigh_l', 23], ['thigh_r', 24]], sw = new Swing(new Rig(meta), r);
    for (const f of ob.frames) { const p = sw.pose(f.t); s.pj(...p.bt, o, 0); pts.push([...o]); s.pj(...p.head, o, 0); pts[pts.length - 1].push(...o); for (const [n, j] of names) { const k = f.kp[j]; if (k[2] > .5) { s.pj(...sw.at(n), o, 0); J.push(cm(o[0] - k[0], o[1] - k[1])); } } if (f.head) { s.pj(...p.head, o, 0); C.push(cm(o[0] - f.head[0], o[1] - f.head[1])); } }
    const med = a => a.sort((x, y) => x - y)[a.length >> 1] ?? null; const e = findEvents(sw, r.ev.impact); r.ev = { ...e, start: Math.abs(e.start - ob.ev.start) < 6 ? e.start : ob.ev.start, top: Math.abs(e.top - ob.ev.top) < 5 ? e.top : ob.ev.top }; r.ev.address = Math.max(0, Math.min(r.ev.address, r.ev.start - 2)); r.fit = { joints: med(J), club: med(C) };
    // the ball leaves along the direction the club head was moving
    const a = sw.pose(r.ev.impact - .15).head.slice(), b = sw.pose(r.ev.impact + .05).head, d = V.sub(b, a), sp = Math.hypot(...d) / (.2 / r.fps); r.ballv = [d[0] / Math.hypot(...d) * sp * 1.3 * .3, Math.max(.12, d[1] / Math.hypot(...d) + (r.club === 'iron' ? .28 : .17)) * Math.min(sp, 55) * 1.3, -Math.min(sp, 55) * 1.3]; postMessage({ r, pts, cost: s.f });
  } catch (e) { postMessage({ error: String(e?.message ?? e) }); }
};
const dist = (b, G, s) => { const a = s.ax.back; return -(a[0] * b[0] + a[1] * (.9 - G.h) + a[2] * b[2]); };
