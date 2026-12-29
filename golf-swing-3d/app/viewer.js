// Stage: panels, cameras, side-by-side and overlay drawing, and the shared timeline
import * as T from 'three';
import { Person } from './people.js';
export const COLORS = ['#3f78b0', '#d9702f'];
const FOV = 20, dirs = { front: { dir: new T.Vector3(1, .06, 0), up: new T.Vector3(0, 1, 0) }, side: { dir: new T.Vector3(0, .06, 1), up: new T.Vector3(0, 1, 0) }, top: { dir: new T.Vector3(0, 1, 0), up: new T.Vector3(-1, 0, 0) } };
const PHASE = ['start', 'top', 'impact', 'finish'];
const interp = (x, X, Y) => { const n = X.length; let i = 0; while (i < n - 2 && x > X[i + 1]) i++; const w = X[i + 1] - X[i] || 1; return Y[i] + (x - X[i]) * (Y[i + 1] - Y[i]) / w; };
export class Viewer {
  constructor(stage, rig, body) {
    Object.assign(this, { stage, rig, body, people: [], mode: 'one', active: 0, view: 'all', hands: false, turn: [0, 0], sync: 'motion', align: 'impact', height: true, anchor: 'feet', lines: true, zoom: 1, time: 0, W: 0, H: 0, panels: [] });
    const gl = this.gl = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: location.hash === '#capture' });
    gl.setClearColor(0xd9cbb6); gl.autoClear = false; gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap; gl.shadowMap.autoUpdate = false; gl.toneMapping = T.NoToneMapping; stage.prepend(gl.domElement);
    const s = this.scene = new T.Scene(); s.add(new T.HemisphereLight(0xffffff, 0xbfae97, 1.5));
    const key = new T.DirectionalLight(0xfff4e4, 2.3); key.position.set(1.5, 4.4, 1.5); key.target.position.set(.25, 0, 0); key.castShadow = true;
    Object.assign(key.shadow.camera, { left: -2.1, right: 2.1, top: 2.1, bottom: -2.1, near: .5, far: 9 }); key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 3.5; key.shadow.bias = -.0004; key.shadow.normalBias = .012; s.add(key, key.target);
    for (const [x, y, z, i] of [[-3, 2.4, -2.5, 1.5], [3, 1.6, -3, .9], [-2.5, 1.5, 3, .9]]) { const l = new T.DirectionalLight(0xeef2ff, i); l.position.set(x, y, z); l.target.position.set(0, 1, 0); s.add(l, l.target); }
    this.floor = new T.Mesh(new T.PlaneGeometry(16, 16), new T.ShadowMaterial({ color: 0x4a3520, opacity: .24 })); this.floor.rotation.x = -Math.PI / 2; this.floor.receiveShadow = true; s.add(this.floor);
  }
  set(slot, data) { this.people[slot]?.dispose(); this.people[slot] = data ? new Person(this.scene, this.rig, this.body, data, COLORS[slot]) : null; this.refresh(); }
  get pair() { return this.mode !== 'one' && this.people[0] && this.people[1]; }
  get shown() { return this.pair ? [0, 1] : [this.people[this.active] ? this.active : this.people[0] ? 0 : 1]; }
  scaleOf(i) { const [a, b] = this.people; return this.height && a && b && i === 1 ? a.stature / b.stature : 1; }
  refresh() {            // positions, timeline and framing after any change
    if (!this.people[0] && !this.people[1]) return;
    this.people.forEach((p, i) => { if (!p) return; const s = this.scaleOf(i), o = this.anchor === 'ball' ? [p.data.ball[0] - .78, 0, p.data.ball[2] - .1] : p.stance; p.place(s, [-o[0] * s, 0, -o[2] * s]); });
    const old = this.dur ? this.time / this.dur : 0, on = this.shown.map(i => this.people[i]), lead = on[0], d = lead.data, e = d.ev;
    if (this.pair && this.sync === 'real') {
      const z = this.align, pre = Math.max(...on.map(p => p.data.ev[z] / p.data.fps)), post = Math.max(...on.map(p => (p.sw.n - 1 - p.data.ev[z]) / p.data.fps)); this.dur = pre + post; this.zero = pre;
      this.frames = t => on.map(p => p.data.ev[z] + (t - pre) * p.data.fps); this.times = i => PHASE.map(k => pre + (on[i].data.ev[k] - on[i].data.ev[z]) / on[i].data.fps);
    } else {
      this.dur = (lead.sw.n - 1) / d.fps; const key = p => [0, ...PHASE.map(k => p.data.ev[k]), p.sw.n - 1];
      this.frames = t => on.map((p, i) => i ? interp(t * d.fps, key(lead), key(p)) : t * d.fps); this.times = () => PHASE.map(k => e[k] / d.fps);
    }
    this.marks = [['어드레스', 0], ['탑', this.times(0)[1]], ['임팩트', this.times(0)[2]], ['피니시', this.times(0)[3]]];
    this.time = Math.min(this.dur, old * this.dur); this.sample(); this.layout();
  }
  frameAt(i, phase) { return this.people[i].data.ev[phase]; }
  sample() {             // points the cameras have to contain
    this.pts = [];
    for (const i of this.shown) {
      const p = this.people[i], n = p.sw.n, pad = .13;
      for (let f = 0; f < n; f += .5) {
        const c = p.sw.pose(f), h = p.world(c.head.map((v, k) => v + c.u[k] * .07)); this.pts.push(new T.Vector3(...h));
        for (const b of ['head', 'pelvis', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r', 'calf_l', 'calf_r']) { const q = p.world(p.sw.at(b)), r = b === 'head' ? .24 : pad; for (const [x, y, z] of [[r, 0, 0], [-r, 0, 0], [0, r, 0], [0, 0, r], [0, 0, -r]]) this.pts.push(new T.Vector3(q[0] + x, q[1] + y, q[2] + z)); }
        for (const b of ['foot_l', 'foot_r', 'ball_l', 'ball_r']) { const q = p.world(p.sw.at(b)); for (const [x, z] of [[.15, 0], [-.15, 0], [0, .15], [0, -.15]]) this.pts.push(new T.Vector3(q[0] + x, -.01, q[2] + z)); }
      }
      this.pts.push(new T.Vector3(...p.world([p.data.ball[0] + .06, 0, p.data.ball[2]])));
    }
  }
  frame(name, aspect) {
    const { dir, up } = dirs[name], cam = new T.PerspectiveCamera(FOV, aspect, .5, 60), f = dir.clone().normalize(); cam.up.copy(up); cam.position.copy(f); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    const r = new T.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), u = new T.Vector3().setFromMatrixColumn(cam.matrixWorld, 1), th = Math.tan(FOV * Math.PI / 360), tw = th * aspect, c = new T.Vector3(0, .9, 0); let d = 8;
    for (let it = 0; it < 12; it++) {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const p of this.pts) { const qx = p.x - c.x, qy = p.y - c.y, qz = p.z - c.z, z = d - (qx * f.x + qy * f.y + qz * f.z), x = (qx * r.x + qy * r.y + qz * r.z) / z, y = (qx * u.x + qy * u.y + qz * u.z) / z; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      c.addScaledVector(r, (x0 + x1) / 2 * d).addScaledVector(u, (y0 + y1) / 2 * d); d += (Math.max((x1 - x0) / 2 / tw, (y1 - y0) / 2 / th) * d * 1.05 - d) * .8;
    }
    cam.position.copy(c).addScaledVector(f, d); cam.lookAt(c); cam.updateMatrixWorld(); return cam;
  }
  orbit(c) {             // one direction only: turned and zoomed by dragging and pinching
    const cam = c.cam, b = c.base ??= { p: cam.position.clone(), q: cam.quaternion.clone(), up: cam.up.clone(), t: this.focus(cam) }, { up } = dirs[c.v], side = new T.Vector3().setFromMatrixColumn(new T.Matrix4().makeRotationFromQuaternion(b.q), 0);
    const q = new T.Quaternion().setFromAxisAngle(up, this.turn[0]).multiply(new T.Quaternion().setFromAxisAngle(side, this.turn[1]));
    cam.position.copy(b.p).sub(b.t).applyQuaternion(q).multiplyScalar(1 / this.zoom).add(b.t); cam.up.copy(b.up).applyQuaternion(q); cam.lookAt(b.t); cam.updateMatrixWorld();
  }
  focus(cam) { const f = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), p = cam.position; return p.clone().addScaledVector(f, -p.clone().sub(new T.Vector3(0, .85, 0)).dot(f)); }
  aimHands(cam, name, at) {
    const { dir, up } = dirs[name], f = dir.clone().normalize(), side = new T.Vector3().crossVectors(up, f).normalize(), q = new T.Quaternion().setFromAxisAngle(up, this.turn[0]).multiply(new T.Quaternion().setFromAxisAngle(side, this.turn[1])), g = new T.Vector3(...at);
    f.applyQuaternion(q); cam.up.copy(up).applyQuaternion(q); cam.position.copy(g).addScaledVector(f, .15 / this.zoom / Math.tan(FOV * Math.PI / 360) / Math.min(1, cam.aspect)); cam.near = .1; cam.updateProjectionMatrix(); cam.lookAt(g); cam.updateMatrixWorld();
  }
  layout() {
    const w = this.stage.clientWidth, h = this.stage.clientHeight; if (!w || !h || !this.pts) return;
    const film = document.body.classList.contains('film'); this.gl.setPixelRatio(film ? 2 : Math.min(devicePixelRatio || 1, 2)); this.gl.setSize(w, h, false); this.W = w; this.H = h;
    const views = this.view === 'all' ? ['front', 'side', 'top'] : [this.view], ps = this.pair && this.mode === 'side' ? [[0], [1]] : this.pair ? [[0, 1]] : [this.shown], cells = [];
    // rows for the directions, columns for the people; a single direction uses whichever split leaves the larger pictures
    let cols = ps.length, rows = views.length, swap = false;
    if (views.length === 1 && ps.length === 2 && Math.min(w, h / 2) > Math.min(w / 2, h)) { cols = 1; rows = 2; swap = true; }
    if (views.length === 3 && ps.length === 1 && w > h * 1.5) { cols = 3; rows = 1; }
    if (views.length === 3 && ps.length === 2 && w > h * 2.2) { cols = 3; rows = 2; swap = true; }
    const cw = w / cols, ch = h / rows;
    views.forEach((v, i) => ps.forEach((who, j) => { const [r, c] = cols === 3 && ps.length === 1 ? [0, i] : swap ? [j, i] : [i, j]; cells.push({ v, who, x: Math.round(c * cw), y: Math.round(h - (r + 1) * ch), w: Math.round(cw), h: Math.round(ch), cam: this.frame(v, cw / ch) }); }));
    this.panels = cells; this.onlayout?.(cells); this.dirty = true;
  }
  poseAll(t) {
    const fr = this.frames(t); this.people.forEach(p => p?.show(false));
    this.shown.forEach((i, k) => { const p = this.people[i]; p.lines.visible = this.lines && !this.hands && (this.mode === 'over' || !this.pair); p.tint(this.pair && this.mode === 'over'); p.pose(fr[k]); p.detail(this.hands); });
    if (this.hands && this.pair && this.mode === 'over') {      // lay the second club exactly on the first so that only the hands differ
      const [a, b] = this.people, A = a.shaft[0].matrix, B = b.shaft[0].matrix.clone(), keep = b.G.clone(); b.G.premultiply(B.invert()).premultiply(A); b.pose(fr[1]); b.detail(true); b.G.copy(keep);
    }
    this.now = fr; return fr;
  }
  draw() {
    if (!this.panels.length) return; const { gl, scene, floor } = this; this.poseAll(this.time); const P = this.people, over = this.pair && this.mode === 'over';
    gl.setScissorTest(false); gl.setViewport(0, 0, this.W, this.H); gl.clear(); gl.setScissorTest(true);
    const run = (c, clear) => { gl.setViewport(c.x, c.y, c.w, c.h); gl.setScissor(c.x, c.y, c.w, c.h); if (clear) gl.clearDepth(); if (this.hands) this.aimHands(c.cam, c.v, P[c.who[0]].gripAt); else if (this.view !== 'all') this.orbit(c); gl.render(scene, c.cam); };
    if (!over) {
      for (const i of this.shown) { P[i].fade(1); P[i].show(true); floor.visible = !this.hands; gl.shadowMap.needsUpdate = true; for (const c of this.panels) if (c.who[0] === i) run(c); P[i].show(false); }
    } else {
      floor.visible = !this.hands; for (const p of P) { p.fade(1); p.show(true); p.colorWrite(false); p.lineMat.visible = false; } gl.shadowMap.needsUpdate = true; for (const c of this.panels) run(c); floor.visible = false; for (const p of P) { p.show(false); p.colorWrite(true); }
      const ln = this.lines && !this.hands;
      P.forEach((p, k) => {          // each body: depth first, then one see-through layer
        const o = ln ? [.55, .42][k] : this.hands ? [1, .5][k] : [.86, .58][k]; p.show(true); p.colorWrite(false); for (const c of this.panels) { run(c, true); p.colorWrite(true); p.fade(o); run(c); p.fade(1); p.colorWrite(false); } p.colorWrite(true); p.show(false);
      });
      if (ln) for (const p of P) { p.show(true); p.lineMat.visible = true; for (const { m } of p.parts) m.visible = false; const hide = [p.shaft[0], p.shaft[1], p.shaft[3], p.ball, p.tee].filter(Boolean); hide.forEach(m => { m.visible = false; }); for (const c of this.panels) run(c); hide.forEach(m => { m.visible = true; }); p.show(false); }
    }
    for (const p of P) if (p) p.lineMat.visible = true;
  }
}
