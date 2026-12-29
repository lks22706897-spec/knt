// Reads a swing video on this device: frames -> body points -> steady picture -> shaft. Nothing leaves the browser.
import * as K from './club.js';
import { bytes, bundle } from './bytes.js';
import { dA } from './club.js';
import { fuse } from './fuse.js';
import { events, expected, shaftPath, pickTimes, observe } from './track.js';
const sleep = (t = 0) => new Promise(r => setTimeout(r, t)), { min, max, round, hypot } = Math;
const SWAP = [0, 4, 5, 6, 1, 2, 3, 8, 7, 10, 9, ...Array.from({ length: 22 }, (_, i) => i % 2 ? i + 10 : i + 12)];
export class Cancelled extends Error { }

export class Clip {                      // a video file that can show any of its frames
  constructor(file) { this.url = URL.createObjectURL(file); const v = this.v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = this.url; }
  async open() {
    const v = this.v; await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('video')); setTimeout(() => no(new Error('video')), 20000); v.load(); });
    if (!v.videoWidth) throw new Error('video'); if (!Number.isFinite(v.duration)) { v.currentTime = 1e7; await new Promise(r => { v.onseeked = r; setTimeout(r, 3000); }); v.currentTime = 0; }
    this.w = v.videoWidth; this.h = v.videoHeight; this.dur = v.duration; this.dt = 1 / 30;
    if (v.requestVideoFrameCallback) { // frame spacing, from a short silent playback
      const T = []; let on = true; const cb = (_, m) => { T.push(m.mediaTime); if (on) v.requestVideoFrameCallback(cb); }; v.requestVideoFrameCallback(cb); try { v.playbackRate = .5; await v.play(); await Promise.race([sleep(1800), new Promise(r => { v.onended = r; })]); } catch { /* playback refused: keep 30 a second */ } on = false; v.pause(); v.playbackRate = 1;
      const d = T.slice(1).map((t, i) => t - T[i]).filter(x => x > .003 && x < .2).sort((a, b) => a - b); if (d.length > 6) { const m = d[d.length >> 2], near = d.filter(x => Math.abs(x - m) < m * .3); this.dt = near.reduce((a, b) => a + b, 0) / near.length; }
      for (const f of [24, 25, 30, 50, 60, 120, 240]) if (Math.abs(this.dt * f - 1) < .003) this.dt = 1 / f;
    }
    await this.go(0); return this;
  }
  async go(t) { // shows the frame at time t
    const v = this.v; t = min(max(t, 0), this.dur - this.dt * .4); if (Math.abs(v.currentTime - t) < 1e-4 && v.readyState >= 2 && !v.seeking) return; await new Promise(r => { let done = false; const fin = () => { if (!done) { done = true; r(); } }; v.onseeked = () => { if (v.requestVideoFrameCallback && !document.hidden) { v.requestVideoFrameCallback(fin); setTimeout(fin, 80); } else fin(); }; setTimeout(fin, 4000); v.currentTime = t; });
  }
  close() { URL.revokeObjectURL(this.url); this.v.removeAttribute('src'); this.v.load(); }
}
let model = null;
async function detector(say, probe) {
  if (model) return model; const { FilesetResolver, PoseLandmarker } = await import('./vision_bundle.mjs');
  const D = 2959046, L = 27704918, det = await bytes(['./pose_detector.txt'], D, p => say(p * D / (D + L))), lm = await bytes(['./pose_landmarks_1.txt', './pose_landmarks_2.txt'], L, p => say((D + p * L) / (D + L))), buf = bundle([['pose_detector.tflite', det], ['pose_landmarks_detector.tflite', lm]]);
  const files = { wasmLoaderPath: new URL('./vision_wasm_internal.js', import.meta.url).href, wasmBinaryPath: new URL('./vision_wasm_internal.wasm', import.meta.url).href };
  const make = d => PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetBuffer: buf.slice(), delegate: d }, runningMode: 'IMAGE', numPoses: 1 });
  // graphics chip first; where it is missing or slower than the processor, use the processor
  const c = canvas(256, 256), time = m => { m.detect(probe ?? c); const t = performance.now(); m.detect(probe ?? c); return performance.now() - t; }; c.x.fillRect(0, 0, 256, 256); let tg = Infinity, g = null;
  try { g = await make('GPU'); tg = time(g); } catch { g?.close?.(); g = null; } if (tg < 160) return model = g;
  const p = await make('CPU'), tp = time(p); if (tp < tg) { g?.close?.(); model = p; } else { p.close(); model = g; } model.ms = Math.min(tp, tg); return model;
}
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.x = c.getContext('2d', { willReadFrequently: w < 900 }); return c; };
const blobOf = c => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('memory')), 'image/jpeg', .9));

// info: { impactTime, slow, mirror, view, club, grip, hand, name, S }
export async function analyse(clip, info, meta, tpl, say, stop) {
  const check = () => { if (stop.on) throw new Cancelled(); }; const real = clip.dt / info.slow, k = max(1, round(1 / 30 / real)), step = clip.dt * k, fps = 1 / (real * k);
  const f0 = floorTo(info.impactTime, clip.dt), before = min(floorN(f0 / step), round(2.1 * fps)), after = min(floorN((clip.dur - f0) / step), round(1.45 * fps)); if (before < .7 * fps || after < .25 * fps) throw new Error('short');
  const n = before + after + 1, times = Array.from({ length: n }, (_, i) => f0 + (i - before) * step + clip.dt * .5);
  say('자세 인식 준비', 0); 
  const z = min(1, 1280 / max(clip.w, clip.h)), W = round(clip.w * z), H = round(clip.h * z), full = canvas(W, H), runs = [[], [], []], world = [], blobs = [];
  const grab = () => { full.x.save(); if (info.mirror) { full.x.translate(W, 0); full.x.scale(-1, 1); } full.x.drawImage(clip.v, 0, 0, W, H); full.x.restore(); };
  const see = c => { const r = det.detect(c); return r.landmarks[0] ? { p: r.landmarks[0].map(p => [p.x * c.width, p.y * c.height, p.visibility]), w: r.worldLandmarks[0].map(p => [p.x, p.y, p.z]) } : null; };
  let box = null, crop = null, miss = 0; await clip.go(times[0]); grab(); const det = await detector(p => say('자세 인식 준비', p * .08), full); check();
  for (let i = 0; i < n; i++) {
    check(); await clip.go(times[i]); grab(); blobs.push(await blobOf(full)); const a = see(full);
    if (!box && a) { const xs = a.p.map(p => p[0]), ys = a.p.map(p => p[1]), s = max(max(...xs) - min(...xs), max(...ys) - min(...ys)) * 1.5, cx = (max(...xs) + min(...xs)) / 2, cy = (max(...ys) + min(...ys)) / 2 - s * .08, x = max(0, round(cx - s / 2)), y = max(0, round(cy - s / 2)); box = { x, y, w: min(W, round(cx + s / 2)) - x, h: min(H, round(cy + s / 2)) - y }; crop = canvas(box.w, box.h); }
    runs[2].push(a?.p ?? null); let b = null, c = null;
    if (box) { crop.x.setTransform(1, 0, 0, 1, 0, 0); crop.x.drawImage(full, -box.x, -box.y); b = see(crop); crop.x.setTransform(-1, 0, 0, 1, box.w, 0); crop.x.drawImage(full, -box.x, -box.y); c = see(crop); crop.x.setTransform(1, 0, 0, 1, 0, 0); }
    runs[0].push(b ? b.p.map(p => [p[0] + box.x, p[1] + box.y, p[2]]) : null); runs[1].push(c ? SWAP.map(j => [box.w - c.p[j][0] + box.x, c.p[j][1] + box.y, c.p[j][2]]) : null); world.push(b?.w ?? a?.w ?? null); if (!a && !b && !c) miss++;
    say('몸 움직임 찾기', .08 + .52 * (i + 1) / n); await sleep(); if (stop.log && i % 10 === 0) stop.log(i, n);
  }
  if (miss > n * .3) throw new Error('nobody'); const F0 = fuse(runs), s = min(280 / F0.size, 1), w = round(W * s), h = round(H * s), small = canvas(w, h); if (!(F0.size > 60)) throw new Error('nobody');
  // steady picture
  const load = async i => { const b = await createImageBitmap(blobs[i]); small.x.imageSmoothingQuality = 'high'; small.x.drawImage(b, 0, 0, w, h); b.close(); return small.x.getImageData(0, 0, w, h).data; };
  const P = F0.kp.map(p => p.map(q => [q[0] * s, q[1] * s, q[2]])), xs = [], ys = []; for (const p of P) for (const q of p) if (q[2] > .2) { xs.push(q[0]); ys.push(q[1]); } const X0 = min(...xs) - 25, X1 = max(...xs) + 25, Y0 = min(...ys) - 25, Y1 = max(...ys), inBox = (x, y) => x > X0 && x < X1 && y > Y0 && y < Y1 + 25;
  const ref = K.pyramid(K.gray(await load(0), w * h), w, h), near = K.corners(ref[0], (x, y) => inBox(x, y) || y < Y1 - 150), all = K.corners(ref[0], inBox), M = []; let gN = [1, 0, 0, 0], gA = gN, base = null;
  for (let i = 0; i < n; i++) { check(); const cur = K.pyramid(K.gray(await load(i), w * h), w, h), a = K.shake(ref, all, cur, gA), b = near.length >= 24 ? K.shake(ref, near, cur, gN) : { n: 0 }; gA = a.m; if (b.n >= 15) { gN = b.m; base = { near: b.m, all: a.m }; } else if (base) { const d = mul(a.m, K.inverse(base.all)); gN = mul(d, base.near); } else gN = a.m; M.push(gN); say('화면 흔들림 보정', .60 + .12 * (i + 1) / n); if (i % 3 === 0) await sleep(); }
  const still = []; for (let i = 0; i < 21; i++) { const j = round(i * (n - 1) / 20); still.push(K.steady(await load(j), w, h, M[j])); } const bg = K.backdrop(still); still.length = 0;
  const inv = M.map(K.inverse), kp = P.map((p, t) => p.map(q => [...K.move(inv[t], q[0], q[1]), q[2]])), hands = F0.hands.map((q, t) => K.move(inv[t], q[0] * s, q[1] * s)), cands = [];
  for (let i = 0; i < n; i++) { check(); cands.push(K.shaft(K.change(K.steady(await load(i), w, h, M[i]), bg, w, h), w, h, hands[i], F0.size * s)); say('클럽 찾기', .72 + .28 * (i + 1) / n); if (i % 2 === 0) await sleep(); }
  const size = F0.size * s, ev = events(hands, before, size, fps), exp = expected(meta, tpl, ev, n, info.view === 'face'), line = shaftPath({ cands, kp, ev, exp, fps }), keys = pickTimes(ev, n);
  const A0 = { cands, kp, hands, ev, exp, fps, keys, size, line, view: info.view, taps: {} }; guess(A0); const taps = A0.taps, h0 = taps[keys[0]].head, ball = info.view === 'face' ? [h0[0] + size * .03, h0[1] + size * .01] : [h0[0] + size * .05, h0[1] + size * .02];
  return { n, fps, times, blobs, z, s, W, H, w, h, M, kp, m3: world, hands, cands, ev, exp, line, keys, taps, ball, size, info };
}
const floorTo = (t, d) => Math.floor(t / d + 1e-6) * d, floorN = x => Math.floor(x + 1e-6), mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[1] * b[0] + a[0] * b[1], a[0] * b[2] - a[1] * b[3] + a[2], a[1] * b[2] + a[0] * b[3] + a[3]];
// where grip end and club head should be in the frames people check; frames already checked steer the others
export function guess(A) {
  const { keys, size, ev, exp } = A, fixed = Object.fromEntries(Object.entries(A.taps).filter(([, q]) => q.done && !q.off)), line = shaftPath({ cands: A.cands, kp: A.kp, ev, exp, taps: fixed, fps: A.fps }), g = size * .06, known = [], r = [];
  line.forEach((L, t) => { if (!L) return; known.push([t, dA(L.a, exp[t].a), L.tap ? 3 : min(1, L.score / 300)]); }); for (let t = 0; t <= ev.start; t++) if (line[t] && !line[t].tap) r.push((line[t].len + g) / exp[t].len); for (const t in fixed) if (exp[t].len > 200) r.push(hypot(fixed[t].head[0] - fixed[t].butt[0], fixed[t].head[1] - fixed[t].butt[1]) / exp[t].len); r.sort((a, b) => a - b); const k = r.length ? r[r.length >> 1] : size / 480;
  for (const t of keys) { if (A.taps[t]?.done) continue; const L = line[t] && !line[t].tap ? line[t] : null, q = A.hands[t]; let a = L?.a; if (!L) { let s = 0, w = 0; for (const [u, d, z] of known) { const e = z * Math.exp(-Math.abs(u - t) / (2.5 * A.fps / 30)); s += e * d; w += e; } a = exp[t].a + (w > .02 ? s / w : 0); }
    const c = L ? [L.x, L.y] : q, want = exp[t].len * k - g, len = L && L.len > .75 * want ? L.len : want; A.taps[t] = { butt: [c[0] - Math.cos(a) * g, c[1] - Math.sin(a) * g], head: [c[0] + Math.cos(a) * len, c[1] + Math.sin(a) * len], off: false, done: false }; }
}
export function prepare(A) {            // after the points were checked: the solver's input
  const taps = Object.fromEntries(Object.entries(A.taps).filter(([, q]) => !q.off)), line = shaftPath({ cands: A.cands, kp: A.kp, ev: A.ev, exp: A.exp, taps, fps: A.fps }).map(c => c && !c.tap ? c : null);
  return observe({ kp: A.kp, m3: A.m3, line, taps, ball: A.ball, ev: A.ev, n: A.n, fps: A.fps, s: A.s, W: A.w, H: A.h, info: A.info });
}
