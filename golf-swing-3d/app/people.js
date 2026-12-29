// Turns a Swing into meshes: shared character fitted to the person's proportions, club, ball, and measuring lines
import * as T from 'three';
import { Swing, fitMesh, V } from './model.js';
import { tube, headGeometry } from './clubmesh.js';
const srgb = (r, g, b) => new T.Color().setRGB(r, g, b, T.SRGBColorSpace);
const LOOK = { top: { roughness: .9 }, pants: { roughness: .92 }, neck: { roughness: .9 }, cap: { roughness: .85 }, skin: { roughness: .62 }, hand: { roughness: .58 }, handLo: { roughness: .58 }, glove: { roughness: .75 }, gloveLo: { roughness: .75 }, eye: { roughness: .15 }, hair: { roughness: .5 }, shoe: { roughness: .55 } };
const BODY = ['top', 'pants', 'neck', 'cap', 'skin', 'eye', 'hair', 'shoe'];
const LINES = [['upperarm_l', 'upperarm_r'], ['thigh_l', 'thigh_r'], ['pelvis', 'neck_01'], ['neck_01', 'head'], ['upperarm_l', 'lowerarm_l'], ['lowerarm_l', 'hand_l'], ['upperarm_r', 'lowerarm_r'], ['lowerarm_r', 'hand_r'], ['thigh_l', 'calf_l'], ['calf_l', 'foot_l'], ['thigh_r', 'calf_r'], ['calf_r', 'foot_r']];
export class Person {
  constructor(scene, rig, body, data, color) {
    this.rig = rig; this.sw = new Swing(rig, data); this.data = data; this.group = new T.Group(); scene.add(this.group);
    const n = rig.m.bones.length, rest = this.sw.rest;
    this.bones = Array.from({ length: n }, () => { const b = new T.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; });
    this.skel = new T.Skeleton(this.bones, rest.map(p => new T.Matrix4().makeTranslation(-p[0], -p[1], -p[2])));
    this.G = new T.Matrix4(); this.parts = []; this.mats = [];
    for (const g of body.groups) {
      const geo = new T.BufferGeometry(), lin = new Float32Array(g.col.length), t = new T.Color();
      for (let i = 0; i < lin.length; i += 3) { t.copy(srgb(g.col[i] / 255, g.col[i + 1] / 255, g.col[i + 2] / 255)); lin[i] = t.r; lin[i + 1] = t.g; lin[i + 2] = t.b; }
      geo.setAttribute('position', new T.BufferAttribute(fitMesh(rig, this.sw, g.pos, g.ji, g.jw), 3)); geo.setAttribute('normal', new T.BufferAttribute(g.nor, 3, true)); geo.setAttribute('color', new T.BufferAttribute(lin, 3));
      geo.setAttribute('skinIndex', new T.BufferAttribute(g.ji, 4)); geo.setAttribute('skinWeight', new T.BufferAttribute(g.jw, 4, true)); geo.setIndex(new T.BufferAttribute(g.idx, 1));
      const flat = ['top', 'pants', 'cap', 'neck'].includes(g.role), mat = new T.MeshStandardMaterial({ vertexColors: !flat, side: ['shoe', 'eye'].includes(g.role) ? T.FrontSide : T.DoubleSide, ...LOOK[g.role] }), m = new T.SkinnedMesh(geo, mat);
      m.frustumCulled = false; m.castShadow = true; m.receiveShadow = g.role !== 'eye'; m.bind(this.skel, new T.Matrix4()); this.group.add(m); this.parts.push({ role: g.role, m }); this.mats.push(mat);
    }
    const mk = (geo, o) => { const mat = new T.MeshStandardMaterial(o), m = new T.Mesh(geo, mat); m.matrixAutoUpdate = false; m.frustumCulled = false; m.castShadow = true; this.group.add(m); this.mats.push(mat); return m; };
    const L = data.Lh, f = this.sw.pose(data.ev.address), hy = f.head[1];
    this.shaft = [mk(tube(.0133, .0102, -.001, .2565, 28), { color: srgb(.05, .05, .055), roughness: .8 }), mk(tube(.0108, .0106, .2562, .2625, 24), { color: 0xffffff, roughness: .4 }), mk(tube(.0074, .005, .262, L - .018), { color: 0xffffff, roughness: .35 }), mk(tube(.0062, .0078, L - .022, L + .010), { color: srgb(.04, .04, .045), roughness: .4 })];
    this.head = [mk(headGeometry(data.club, hy), { color: data.club === 'iron' ? srgb(.62, .64, .67) : srgb(.10, .105, .12), roughness: .34, metalness: data.club === 'iron' ? .35 : 0, side: T.DoubleSide })];
    { const to = data.club === 'iron' ? new T.Vector3(.006, -Math.min(.085, Math.max(.025, hy)) + .02, 0) : new T.Vector3(.016, -Math.min(.085, Math.max(.025, hy)) + .044, .004), from = new T.Vector3(...f.u).multiplyScalar(-.004), d = to.clone().sub(from), g = tube(.0078, .0125, 0, d.length()); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())); g.translate(from.x, from.y, from.z); this.head.push(mk(g, { color: data.club === 'iron' ? srgb(.62, .64, .67) : srgb(.09, .095, .11), roughness: .34 })); }
    this.ball = mk(new T.SphereGeometry(.02134, 28, 18), { color: 0xfbfbf8, roughness: .35 });
    const th = Math.max(.012, data.ball[1] - .0205); this.tee = data.ball[1] > .035 ? mk(tube(.0022, .0052, 0, th, 14), { color: srgb(.66, .41, .23), roughness: .7 }) : null; if (this.tee) this.tee.userData.p = [data.ball[0], 0, data.ball[2]];
    this.lineMat = new T.MeshBasicMaterial({ depthTest: false, transparent: true, toneMapped: false });
    this.lines = new T.Group(); this.lines.visible = false; this.group.add(this.lines); this.lineM = [...LINES, 'club'].map((l, i) => { const m = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 10), this.lineMat); m.matrixAutoUpdate = false; m.frustumCulled = false; m.renderOrder = 10; this.lines.add(m); return m; });
    this.dots = [...new Set(LINES.flat())].map(n => { const m = new T.Mesh(new T.SphereGeometry(1, 14, 10), this.lineMat); m.matrixAutoUpdate = false; m.frustumCulled = false; m.renderOrder = 10; m.userData.n = n; this.lines.add(m); return m; });
    this.setColor(color); this.place(1, [0, 0, 0]);
    // stance: middle of the ankles at address
    const a = this.sw.at('foot_l'), b = this.sw.at('foot_r'); this.stance = [(a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2]; this.stature = this.sw.rest[rig.bi.head][1] - Math.min(this.sw.rest[rig.bi.foot_l][1], this.sw.rest[rig.bi.foot_r][1]);
  }
  setColor(hex) {
    this.color = hex; const c = new T.Color(hex), h = {}; c.getHSL(h); const at = l => new T.Color().setHSL(h.h, h.s * .92, l);
    for (const { role, m } of this.parts) if (role === 'top') m.material.color.copy(c); else if (role === 'pants') m.material.color.copy(at(h.l * .52)); else if (role === 'cap') m.material.color.copy(at(Math.min(.9, h.l + .32))); else if (role === 'neck') m.material.color.copy(at(Math.min(.9, h.l + .36)));
    this.lineMat.color.copy(at(h.l * .82));
  }
  tint(on) {             // while two swings overlap, club and hands take the person's colour
    const c = new T.Color(this.color), h = {}; c.getHSL(h); const light = new T.Color().setHSL(h.h, h.s, .74), W = new T.Color(1, 1, 1);
    for (const { role, m } of this.parts) if (/glove|hand|skin|shoe/.test(role)) m.material.color.copy(on ? light : W);
    this.shaft[2].material.color.copy(on ? c : W); this.head[0].material.color.copy(on ? new T.Color().setHSL(h.h, h.s * .9, h.l * .5) : this.head[0].userData.c ??= this.head[0].material.color.clone());
  }
  place(s, off) { this.s = s; this.o = off; this.G.makeScale(s, s, s).setPosition(...off); }
  world(p) { return [p[0] * this.s + this.o[0], p[1] * this.s + this.o[1], p[2] * this.s + this.o[2]]; }
  pose(frame) {
    const f = Math.min(Math.max(frame, 0), this.sw.n - 1), c = this.sw.pose(f), m = new T.Matrix4(), { R, p } = this.sw;
    this.bones.forEach((b, i) => { const r = R[i], q = p[i]; m.set(r[0], r[1], r[2], q[0], r[3], r[4], r[5], q[1], r[6], r[7], r[8], q[2], 0, 0, 0, 1); b.matrixWorld.multiplyMatrices(this.G, m); });
    this.skel.update();
    const y = new T.Vector3(...c.u), x = new T.Vector3(...c.n), z = new T.Vector3().crossVectors(x, y); m.makeBasis(x, y, z).setPosition(...c.bt); for (const s of this.shaft) s.matrix.multiplyMatrices(this.G, m);
    const r = c.Rc; m.set(r[0], r[1], r[2], c.head[0], r[3], r[4], r[5], c.head[1], r[6], r[7], r[8], c.head[2], 0, 0, 0, 1); for (const s of this.head) s.matrix.multiplyMatrices(this.G, m);
    const d = this.data, dt = Math.max(0, frame - d.impact) / d.fps, v = d.ballv, B = d.ball; m.makeTranslation(B[0] + v[0] * dt, Math.max(.0213, B[1] + v[1] * dt - 4.9 * dt * dt), B[2] + v[2] * dt); this.ball.matrix.multiplyMatrices(this.G, m); this.ball.visible = dt < .6;
    if (this.tee) this.tee.matrix.multiplyMatrices(this.G, m.makeTranslation(...this.tee.userData.p));
    if (this.lines.visible) {
      const up = new T.Vector3(0, 1, 0), q = new T.Quaternion(), put = (o, a, b, w) => { const A = new T.Vector3(...a), D = new T.Vector3(...b).sub(A), l = D.length(); q.setFromUnitVectors(up, D.divideScalar(l)); o.matrix.compose(A.addScaledVector(D, l / 2), q, new T.Vector3(w, l, w)).premultiply(this.G); };
      LINES.forEach(([a, b], i) => put(this.lineM[i], this.sw.at(a), this.sw.at(b), i < 3 ? .011 : .008)); put(this.lineM[LINES.length], c.bt, c.head, .006);
      for (const o of this.dots) { const s = o.userData.n === 'head' ? .05 : .014; o.matrix.makeScale(s, s, s).setPosition(...this.sw.at(o.userData.n)).premultiply(this.G); }
    }
    this.gripAt = this.world(V.add(c.bt, V.mul(c.u, .085))); return c;
  }
  detail(hands) {        // close-up of the hands uses the fine meshes and hides the body
    for (const { role, m } of this.parts) m.visible = BODY.includes(role) ? !hands : /Lo$/.test(role) ? !hands : hands;
    this.ball.visible &&= !hands;
  }
  fade(o) { for (const m of this.mats) { m.transparent = o < 1; m.opacity = o; } }
  colorWrite(b) { for (const m of this.mats) m.colorWrite = b; }
  show(b) { this.group.visible = b; }
  dispose() { this.group.removeFromParent(); this.group.traverse(o => { o.geometry?.dispose(); }); for (const m of this.mats) m.dispose(); this.lineMat.dispose(); this.skel.dispose(); }
}
