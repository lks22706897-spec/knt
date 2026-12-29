import * as T from 'three';

const $ = id => document.getElementById(id);
const stage = $('stage'), wait = $('wait');
const BG = 0xd9cbb6;

// ---------- data ----------
// swing.txt holds the binary swing data as base64 text, because the page's host serves text but no .bin files
async function load(url, size) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const T64 = new Uint8Array(256).fill(255), out = new Uint8Array(size), rd = r.body.getReader();
  [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].forEach((c, k) => { T64[c.charCodeAt(0)] = k; });
  let n = 0, acc = 0, bits = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    for (const c of value) {
      const v = T64[c];
      if (v === 255) continue;
      acc = (acc << 6 | v) & 0xffff; bits += 6;
      if (bits >= 8) { bits -= 8; out[n++] = acc >> bits & 255; }
    }
    wait.textContent = `스윙을 불러오는 중입니다 ${Math.min(99, Math.round(n / size * 100))}%`;
  }
  if (n !== size) throw new Error('incomplete');
  return out.buffer;
}

const buf = await load('./swing.txt', 5891852).catch(e => { wait.textContent = '스윙 데이터를 불러오지 못했습니다. 새로고침해 주세요.'; throw e; });
const hl = new DataView(buf).getUint32(0, true);
const H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
const at = (Type, off, n) => new Type(buf, 4 + hl + off, n);
const NB = H.bones, K = H.frames, DUR = (K - 1) / H.rate;
const BP = at(Float32Array, H.bp, K * NB * 3), BQ = at(Int16Array, H.bq, K * NB * 4), P0 = at(Float32Array, H.p0, NB * 3);

// ---------- scene ----------
const gl = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: location.hash === '#capture' });
gl.setClearColor(BG); gl.autoClear = false;
gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap; gl.shadowMap.autoUpdate = false;
gl.toneMapping = T.NoToneMapping;
stage.prepend(gl.domElement);
const scene = new T.Scene();
scene.add(new T.HemisphereLight(0xffffff, 0xbfae97, 1.5));
const C = new T.Vector3(H.cen[0] + .25, 0, H.cen[2]);
const key = new T.DirectionalLight(0xfff4e4, 2.3);
key.position.set(C.x + 1.3, 4.4, C.z + 1.5); key.target.position.copy(C); key.castShadow = true;
Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: .5, far: 9 });
key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 3.5; key.shadow.bias = -.0004; key.shadow.normalBias = .012;
scene.add(key, key.target);
for (const [x, y, z, i] of [[-3, 2.4, -2.5, 1.5], [3, 1.6, -3, .9], [-2.5, 1.5, 3, .9]]) {
  const l = new T.DirectionalLight(0xeef2ff, i); l.position.set(C.x + x, y, C.z + z); l.target.position.set(C.x, 1, C.z); scene.add(l, l.target);
}
const floor = new T.Mesh(new T.PlaneGeometry(14, 14), new T.ShadowMaterial({ color: 0x4a3520, opacity: .26 }));
floor.rotation.x = -Math.PI / 2; floor.position.copy(C); floor.receiveShadow = true; scene.add(floor);

const bones = Array.from({ length: NB }, () => { const b = new T.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; });
const inv = bones.map((_, i) => new T.Matrix4().makeTranslation(-P0[i * 3], -P0[i * 3 + 1], -P0[i * 3 + 2]));
const skeleton = new T.Skeleton(bones, inv);
const look = {
  cloth: { roughness: .9 }, sleeve: { roughness: .9 }, skin: { roughness: .62 }, handr: { roughness: .58 }, glove: { roughness: .75 }, eye: { roughness: .15 }, hair: { roughness: .48 },
  shoe: { roughness: .55 }, rubber: { roughness: .8 }, shaft: { roughness: .3 }, metal: { roughness: .34 }
};
const body = [], outer = [];   // hidden while looking closely at the hands; parts that reach furthest out
for (const g of H.groups) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(at(Float32Array, g.pos, g.nv * 3), 3));
  geo.setAttribute('normal', new T.BufferAttribute(at(Int16Array, g.nor, g.nv * 3), 3, true));
  const c = at(Uint8Array, g.col, g.nv * 3), lin = new Float32Array(c.length), t = new T.Color();
  for (let i = 0; i < c.length; i += 3) { t.setRGB(c[i] / 255, c[i + 1] / 255, c[i + 2] / 255, T.SRGBColorSpace); lin[i] = t.r; lin[i + 1] = t.g; lin[i + 2] = t.b; }
  geo.setAttribute('color', new T.BufferAttribute(lin, 3));
  geo.setAttribute('skinIndex', new T.BufferAttribute(at(Uint8Array, g.ji, g.nv * 4), 4));
  geo.setAttribute('skinWeight', new T.BufferAttribute(at(Uint8Array, g.jw, g.nv * 4), 4, true));
  geo.setIndex(new T.BufferAttribute(at(Uint32Array, g.idx, g.ni), 1));
  const mat = new T.MeshStandardMaterial({ vertexColors: true, side: ['cloth', 'sleeve', 'skin', 'handr', 'glove'].includes(g.mat) ? T.DoubleSide : T.FrontSide, ...look[g.mat] });
  const m = new T.SkinnedMesh(geo, mat);
  m.frustumCulled = false; m.castShadow = true; m.receiveShadow = g.mat !== 'eye'; m.bind(skeleton, new T.Matrix4()); scene.add(m);
  if (['cloth', 'sleeve', 'skin', 'eye', 'hair', 'shoe'].includes(g.mat)) body.push(m);
  if (['shoe', 'metal', 'cloth'].includes(g.mat)) outer.push([m, Math.ceil(g.nv / 90)]);
}
const white = new T.MeshStandardMaterial({ color: 0xfbfbf8, roughness: .35 });
const ball = new T.Mesh(new T.SphereGeometry(.02134, 32, 20), white); ball.castShadow = true; scene.add(ball);
const teeH = H.ball[1] - .0205, tee = new T.Mesh(new T.CylinderGeometry(.0052, .0022, teeH, 16), new T.MeshStandardMaterial({ color: 0xa8683a, roughness: .7 }));
tee.position.set(H.ball[0], teeH / 2, H.ball[2]); tee.castShadow = true; scene.add(tee);

// ---------- pose at any time ----------
const qa = new T.Quaternion(), qb = new T.Quaternion(), pa = new T.Vector3(), pb = new T.Vector3(), one = new T.Vector3(1, 1, 1);
function pose(t) {
  const f = Math.min(Math.max(t, 0), DUR) * H.rate, k = Math.min(Math.floor(f), K - 2), u = f - k;
  for (let i = 0; i < NB; i++) {
    const a = (k * NB + i) * 4, b = a + NB * 4, c = (k * NB + i) * 3, d = c + NB * 3;
    qa.set(BQ[a], BQ[a + 1], BQ[a + 2], BQ[a + 3]).normalize(); qb.set(BQ[b], BQ[b + 1], BQ[b + 2], BQ[b + 3]).normalize(); qa.slerp(qb, u);
    pa.fromArray(BP, c).lerp(pb.fromArray(BP, d), u);
    bones[i].matrixWorld.compose(pa, qa, one);
  }
  skeleton.update();
  const dt = Math.max(0, t - H.impact), [x, y, z] = H.ball, v = H.ballv;
  ball.position.set(x + v[0] * dt, y + v[1] * dt - 4.9 * dt * dt, z + v[2] * dt); ball.visible = dt < .6;
}

// ---------- three fixed cameras, framed so body and club never leave the panel ----------
const dirs = {
  front: { dir: new T.Vector3(1, .06, 0), up: new T.Vector3(0, 1, 0) },
  side: { dir: new T.Vector3(0, .06, 1), up: new T.Vector3(0, 1, 0) },
  top: { dir: new T.Vector3(0, 1, 0), up: new T.Vector3(-1, 0, 0) }
};
const FOV = 20, pts = [];
{
  const hs = new T.Vector3(...H.hosel).multiplyScalar(1.09), v = new T.Vector3(), use = [...Array(24).keys()].filter(i => i < 22);
  for (let k = 0; k < K; k += 4) {
    pose(k / H.rate);
    pts.push(v.copy(hs).applyMatrix4(bones[H.club].matrixWorld).clone());
    for (const i of use) pts.push(v.setFromMatrixPosition(bones[i].matrixWorld).clone());
    if (k % 8 === 0) for (const [m, step] of outer) for (let i = 0; i < m.geometry.attributes.position.count; i += step) pts.push(m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).clone());
  }
  pts.push(new T.Vector3(H.ball[0] + .06, 0, H.ball[2]));
}
function frame(name, aspect) {
  const { dir, up } = dirs[name], cam = new T.PerspectiveCamera(FOV, aspect, .5, 40), f = dir.clone().normalize();
  cam.up.copy(up); cam.position.copy(f); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  const r = new T.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), u = new T.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  const th = Math.tan(FOV * Math.PI / 360), tw = th * aspect, pad = .08;
  let c = new T.Vector3(C.x, .9, C.z), d = 8;
  for (let it = 0; it < 12; it++) {   // centre and distance that just contain every sampled point
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, need = 0;
    for (const p of pts) {
      const q = p.clone().sub(c), z = d - q.dot(f), x = q.dot(r) / z, y = q.dot(u) / z;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    c.addScaledVector(r, (x0 + x1) / 2 * d).addScaledVector(u, (y0 + y1) / 2 * d);
    need = Math.max((x1 - x0) / 2 / tw, (y1 - y0) / 2 / th) * d * (1 + pad); d += (need - d) * .8;
  }
  cam.position.copy(c).addScaledVector(f, d); cam.lookAt(c); cam.updateMatrixWorld(); return cam;
}
// hands only: the same three directions, close up, travelling with the grip; drag turns them
let hands = false, turn = [0, 0];
const grip = new T.Vector3(), gripRest = new T.Vector3(...H.hosel).normalize().multiplyScalar(.075);
function aimHands(c) {
  const { dir, up } = dirs[c.name], f = dir.clone().normalize(), side = new T.Vector3().crossVectors(up, f).normalize();
  const q = new T.Quaternion().setFromAxisAngle(up, turn[0]).multiply(new T.Quaternion().setFromAxisAngle(side, turn[1]));
  f.applyQuaternion(q); c.cam.up.copy(up).applyQuaternion(q);
  const need = .15 / Math.tan(FOV * Math.PI / 360) / Math.min(1, c.cam.aspect);
  c.cam.position.copy(grip).addScaledVector(f, need); c.cam.near = .1; c.cam.updateProjectionMatrix(); c.cam.lookAt(grip); c.cam.updateMatrixWorld();
}
let view = 'all', cams = [], W = 0, HH = 0;
function layout() {
  const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
  const film = document.body.classList.contains('film'), all = view === 'all', pw = film ? w : all ? Math.min(w, h * 9 / 16 * 1.25) : w;
  gl.setPixelRatio(film ? 2 : Math.min(devicePixelRatio || 1, 2)); gl.setSize(w, h, false); W = w; HH = h;
  const list = all ? ['front', 'side', 'top'] : [view], ph = Math.floor(h / list.length);
  cams = list.map((n, i) => ({ name: n, cam: frame(n, (all ? pw : w) / ph), x: Math.round((w - (all ? pw : w)) / 2), y: h - ph * (i + 1), w: Math.round(all ? pw : w), h: ph }));
  dirty = true;
}
function draw() {
  pose(time);
  for (const m of body) m.visible = !hands;
  floor.visible = !hands;
  if (hands) { grip.copy(gripRest).applyMatrix4(bones[H.club].matrixWorld); cams.forEach(aimHands); }
  gl.shadowMap.needsUpdate = true;
  gl.setScissorTest(false); gl.setViewport(0, 0, W, HH); gl.clear();
  gl.setScissorTest(true);
  for (const c of cams) { gl.setViewport(c.x, c.y, c.w, c.h); gl.setScissor(c.x, c.y, c.w, c.h); gl.render(scene, c.cam); }
}

// ---------- playback ----------
const speeds = [[1, '1x'], [1 / 2, '1/2x'], [1 / 4, '1/4x'], [1 / 8, '1/8x'], [1 / 16, '1/16x']];
let time = 0, playing = true, seq = true, si = 0, hold = 0, dirty = true, last = 0;
const marks = [['어드레스', 0], ['탑', (223.5 - 186) / 30], ['임팩트', H.impact], ['피니시', (250 - 186) / 30]];
$('marks').innerHTML = marks.map(([n, t], i) => `<button data-t="${t}" style="left:${t / DUR * 100}%">${n}</button>`).join('');
for (const [, t] of marks.slice(1)) { const b = document.createElement('b'); b.style.left = t / DUR * 100 + '%'; $('bar').insertBefore(b, $('fill')); }
$('speeds').innerHTML = speeds.map(([, n], i) => `<button data-i="${i}">${n}</button>`).join('') + '<button data-i="seq">5단계 연속</button>';
$('views').innerHTML = [['all', '전체'], ['front', '정면'], ['side', '측면'], ['top', '항공']].map(([k, n]) => `<button data-v="${k}">${n}</button>`).join('') + '<button id="hands">손 확대</button>';
function ui() {
  $('rate').textContent = speeds[si][1];
  stage.classList.toggle('close', hands);
  $('play').textContent = playing ? '정지' : '재생';
  for (const b of $('speeds').children) b.setAttribute('aria-pressed', b.dataset.i === 'seq' ? seq : !seq && +b.dataset.i === si);
  for (const b of $('views').children) b.setAttribute('aria-pressed', b.id ? hands : b.dataset.v === view);
}
function place() {
  const p = time / DUR * 100; $('knob').style.left = $('fill').style.width = p + '%';
  $('bar').setAttribute('aria-valuenow', Math.round(p)); $('bar').setAttribute('aria-valuetext', time.toFixed(2) + '초');
}
function seek(t, stop = true) { time = Math.min(DUR, Math.max(0, t)); hold = 0; if (stop && playing) { playing = false; ui(); } dirty = true; }
const bar = $('bar');
const drag = e => { const r = bar.getBoundingClientRect(); seek((e.clientX - r.left) / r.width * DUR); };
bar.addEventListener('pointerdown', e => { bar.setPointerCapture(e.pointerId); bar.focus({ preventScroll: true }); drag(e); });
bar.addEventListener('pointermove', e => { if (bar.hasPointerCapture(e.pointerId)) drag(e); });
const STEP = 1 / 120;
addEventListener('keydown', e => {
  const d = { ArrowLeft: -STEP, ArrowRight: STEP }[e.key];
  if (d) { seek(time + d); e.preventDefault(); } else if (e.key === ' ' && e.target.tagName !== 'BUTTON') { $('play').click(); e.preventDefault(); }
});
$('back').onclick = () => seek(time - STEP);
$('next').onclick = () => seek(time + STEP);
$('play').onclick = () => { playing = !playing; if (playing && time >= DUR) time = 0; ui(); };
$('marks').onclick = e => { if (e.target.dataset.t) seek(+e.target.dataset.t); };
$('speeds').onclick = e => {
  const i = e.target.dataset.i; if (i === undefined) return;
  if (i === 'seq') { seq = true; si = 0; time = 0; playing = true; } else { seq = false; si = +i; playing = true; if (time >= DUR) time = 0; }
  hold = 0; dirty = true; ui();
};
$('hands').onclick = () => { hands = !hands; turn = [0, 0]; layout(); ui(); };
$('views').onclick = e => { if (e.target.dataset.v) { view = e.target.dataset.v; layout(); ui(); } };
// tap a panel to enlarge it, tap again to go back to all three
let grab = null;
stage.addEventListener('pointerdown', e => { grab = { x: e.clientX, y: e.clientY, t: [...turn], moved: false }; if (hands) stage.setPointerCapture(e.pointerId); });
stage.addEventListener('pointermove', e => {
  if (!grab) return;
  const dx = e.clientX - grab.x, dy = e.clientY - grab.y; if (Math.hypot(dx, dy) > 6) grab.moved = true;
  if (hands && grab.moved) { turn = [grab.t[0] - dx * .01, Math.max(-1.5, Math.min(1.5, grab.t[1] - dy * .01))]; dirty = true; }
});
stage.addEventListener('pointercancel', () => { grab = null; });
stage.onclick = e => {
  const moved = grab && grab.moved; grab = null; if (moved) return;
  if (view === 'all') { const y = stage.getBoundingClientRect().bottom - e.clientY, c = cams.find(c => y >= c.y && y < c.y + c.h); if (!c) return; view = c.name; } else view = 'all';
  layout(); ui();
};
function tick(now) {
  const dt = Math.min(.3, (now - last) / 1000 || 0); last = now;
  if (playing) {
    if (time >= DUR) { hold += dt; if (hold > .5) { hold = 0; time = 0; if (seq) { si = (si + 1) % speeds.length; ui(); } dirty = true; } }
    else { time = Math.min(DUR, time + dt * speeds[si][0]); dirty = true; }
  }
  if (dirty) { dirty = false; draw(); place(); }
  requestAnimationFrame(tick);
}
const ro = new ResizeObserver(() => { layout(); draw(); }); ro.observe(stage);
if (location.hash === '#capture') document.body.classList.add('film');
if (matchMedia('(prefers-reduced-motion:reduce)').matches) playing = false;
layout(); ui(); wait.remove();
// draws the swing through the camera of the reference video, to check it against the footage
function refView(t, crop) {
  const cam = new T.PerspectiveCamera(2 * Math.atan(960 / 1480) * 180 / Math.PI, 9 / 16, .1, 60);
  cam.position.set(0, H.cam[0], 0); cam.rotation.x = H.cam[1]; if (crop) cam.setViewOffset(1080, 1920, ...crop); cam.updateMatrixWorld();
  seek(t); cams = [{ cam, x: 0, y: 0, w: W, h: HH }]; draw();
}
window.swing = { refView, setHands(v, t = [0, 0]) { hands = v; turn = t; layout(); ui(); }, seek, setView(v) { view = v; layout(); ui(); }, setRate(i) { si = i; ui(); }, draw, DUR, impact: H.impact, ready: true };
requestAnimationFrame(tick);
