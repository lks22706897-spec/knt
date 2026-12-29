// The "new swing" sheet: choose a video, find impact, analyse, build the 3D swing; correcting the club points is optional.
import { Clip, analyse, prepare, place, find, Cancelled } from './analyse.js';
import { table } from './track.js';
import * as K from './club.js';
import { save, recall, keep } from './store.js';
const $ = id => document.getElementById(id), { min, max, round, hypot, abs } = Math;
const SEG = { view: [['dtl', '뒤에서'], ['face', '정면에서']], club: [['driver', '드라이버'], ['wood', '우드'], ['iron', '아이언']], grip: [['interlock', '인터로킹'], ['overlap', '오버래핑'], ['baseball', '베이스볼']], hand: [['R', '오른손'], ['L', '왼손']], slow: [['1', '보통'], ['4', '슬로 4배'], ['8', '슬로 8배']] };
const WHY = { video: '이 영상은 이 브라우저에서 열 수 없습니다. 휴대폰 카메라 원본(MP4, MOV)으로 다시 시도해 주세요.', short: '임팩트 앞뒤로 영상이 너무 짧습니다. 어드레스부터 피니시까지 들어 있는 영상이 필요합니다.', nobody: '화면에서 사람을 찾지 못했습니다. 몸 전체가 보이는 영상인지, 임팩트 순간이 맞는지 확인해 주세요.', model: '자세 인식 파일을 받지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.' };
let item = null, ctx = null, clip = null, A = null, stop = { on: false }, form = { view: 'dtl', club: 'driver', grip: 'interlock', hand: 'R', slow: '1', ...recall('form') }, t0 = 0, idx = 0, act = 'head', zoom = false, workers = [];

const step = s => { for (const e of document.querySelectorAll('#add [data-step]')) e.hidden = e.dataset.step !== s; $('add').dataset.at = s; $('addMsg').textContent = ''; $('add').scrollTop = 0; };
const say = (t, p) => { $('runT').textContent = t; $('runB').style.width = p * 100 + '%'; $('runP').textContent = Math.floor(p * 100) + '%'; };
const fail = (e, back) => { console.warn(e); step(back); $('addMsg').textContent = WHY[e?.message] ?? '처리하지 못했습니다. 다른 영상으로 다시 시도해 주세요.'; };
function segs() { for (const k in SEG) $('f_' + k).innerHTML = SEG[k].map(([v, n]) => `<button type="button" data-v="${v}" aria-pressed="${form[k] === v}">${n}</button>`).join(''); }

export function setup(c) {              // c: { meta, grips, templates, onsave }
  ctx = c; segs(); $('fName').value = form.name ?? ''; $('fTall').value = form.tall ?? '';
  for (const k in SEG) $('f_' + k).onclick = e => { const v = e.target.dataset.v; if (!v) return; form[k] = v; segs(); keep('form', form); };
  $('fName').oninput = e => { form.name = e.target.value; keep('form', form); }; $('fTall').oninput = e => { form.tall = e.target.value; keep('form', form); };
  $('fFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; clip?.close(); clip = null; $('fGo').disabled = true; $('fPick').textContent = '영상을 여는 중입니다'; try { const c = new Clip(f); await c.open(); clip = c; $('fPick').textContent = f.name; $('fGo').disabled = false; $('addMsg').textContent = ''; c.heard = sound(f); } catch (err) { $('fPick').textContent = '스윙 영상 고르기'; $('addMsg').textContent = WHY.video; } e.target.value = ''; };
  $('fGo').onclick = async () => { const r = $('iBar'), c = clip; r.max = max(1, round(c.dur / c.dt) - 1); A = item = null; stop = { on: false }; const my = stop; step('run'); say('임팩트 찾는 중', 0); await c.heard; r.value = round((c.hint ?? c.dur * .55) / c.dt); const sure = c.hint != null && await burst(c, c.hint, +form.slow, p => say('임팩트 찾는 중', p), my); if (my.on || c !== clip) return; if (sure) go(); else askImpact(); };
  $('dImp').onclick = askImpact;
  let busy = false, again = false; const live = async () => { if (busy) { again = true; return; } busy = true; do { again = false; await show(); } while (again); busy = false; };
  $('iBar').oninput = live; const nudge = d => { $('iBar').value = +$('iBar').value + d; live(); }; $('iL').onclick = () => nudge(-1); $('iR').onclick = () => nudge(1); $('iBack').onclick = () => step(item ? 'done' : 'form'); $('iGo').onclick = go;
  $('addX').onclick = close; $('add').addEventListener('cancel', e => { e.preventDefault(); close(); }); $('rStop').onclick = () => { stop.on = true; halt(); if (item) step('done'); else askImpact(); };
  $('cL').onclick = () => { if (idx) { idx--; pick(); } }; $('cR').onclick = () => { if (idx < A.keys.length - 1) { idx++; pick(); } }; $('cGo').onclick = () => build(); $('cOff').onchange = e => { A.taps[A.keys[idx]].off = e.target.checked; paint(); }; $('dFix').onclick = () => { idx = 0; act = 'head'; zoom = false; step('check'); pick(); }; $('cBack').onclick = () => step('done'); $('cZoom').onclick = () => { zoom = !zoom; paint(); };
  $('cWhich').onclick = e => { const m = e.target.dataset.v; if (m) { act = m; paint(); } }; $('dGo').onclick = () => $('add').close(); hand($('cPic')); new ResizeObserver(() => { if ($('add').open && !$('cPic').closest('[data-step]').hidden) paint(); }).observe($('cPic'));
}
export function openAdd(slot) { ctx.slot = slot; $('add').showModal(); step('form'); }
const halt = () => { workers.forEach(w => w.terminate()); workers = []; };
function close() { stop.on = true; halt(); if (A) for (const k in A) delete A[k]; A = null; $('add').close(); }
async function sound(file) {            // the click of the ball gives a first guess for impact
  try { const c = clip, a = new OfflineAudioContext(1, 1, 44100), b = await a.decodeAudioData(await file.arrayBuffer()), x = b.getChannelData(0), h = round(b.sampleRate * .004), E = []; for (let i = 0; i + h < x.length; i += h) { let s = 0; for (let j = 1; j < h; j++) s += (x[i + j] - x[i + j - 1]) ** 2; E.push(s); } let best = 0, at = -1; for (let i = 12; i < E.length; i++) { let m = 1e-9; for (let j = 3; j < 12; j++) m = max(m, E[i - j]); const v = E[i] * min(E[i] / m, 30); if (v > best && i * .004 > .8) { best = v; at = i; } } if (at > 0) c.hint = at * .004; } catch { /* no sound track */ }
}
async function burst(c, t, slow, say, stop) { // is the click also the moment of the fastest movement? someone else's shot on the range is not
  const w = 96, h = max(1, round(96 * c.h / c.w)), cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d', { willReadFrequently: true }), m = [], at = [], grab = async x => { await c.go(x); g.drawImage(c.v, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; }, gap = max(c.dt, slow / 30);
  for (let i = -12; i <= 10; i++) { if (stop.on) return false; const x = t + i * .09 * slow; if (x < 0 || x + gap > c.dur) continue; const a = await grab(x - gap / 2), b = await grab(x + gap / 2), d = []; for (let k = 0; k < a.length; k += 4) d.push(abs(a[k + 1] - b[k + 1])); d.sort((p, q) => q - p); m.push(d.slice(0, d.length * .04 | 0).reduce((p, q) => p + q, 0) / (d.length * .04)); at.push(i); say((i + 13) / 23); }
  const best = m.indexOf(max(...m)), calm = [...m].sort((p, q) => p - q)[m.length >> 2]; c.burst = m.map((v, i) => [at[i], round(v)]); return at.length > 12 && abs(at[best]) <= 2 && m[best] > 1.8 * calm && m[best] > 12;
}
async function askImpact() { step('impact'); await show(); }
async function show() { const i = +$('iBar').value; await clip.go((i + .5) * clip.dt); const c = $('iPic'), k = min(1, 900 / max(clip.w, clip.h)); c.width = clip.w * k; c.height = clip.h * k; c.getContext('2d').drawImage(clip.v, 0, 0, c.width, c.height); $('iT').textContent = (i * clip.dt).toFixed(2) + '초'; }

async function go() {
  stop = { on: false }; const my = stop; step('run'); say('준비 중', 0); let lock = null; try { lock = await navigator.wakeLock?.request('screen'); } catch { /* not allowed */ }
  const tall = +String(form.tall ?? '').replace(/[^\d.]/g, ''), info = { impactTime: (+$('iBar').value + .5) * clip.dt, slow: +form.slow, mirror: form.hand === 'L', view: form.view, club: form.club, grip: form.grip, hand: form.hand, name: (form.name ?? '').trim() || '새 스윙', height: tall > 100 && tall < 230 ? tall / 100 : 0, hands: ctx.grips[form.grip] };
  try { const t = performance.now(); A = await analyse(clip, info, ctx.meta, ctx.templates[0], say, my); A.ms = performance.now() - t; window.addState = { A }; build(); } catch (e) { if (!(e instanceof Cancelled) && !my.on) { fail(e, 'impact'); show(); } } finally { lock?.release?.(); }
}
// ---------- checking the club points ----------
const NAME = { butt: '그립 끝', head: '클럽 헤드', ball: '공' }, TINT = { butt: '#ffffff', head: '#ff7a1a', ball: '#ffe04a' };
let bmp = null, V = null;
const label = t => { const e = A.ev; return t <= e.start ? '어드레스' : Math.abs(t - e.top) < 1.5 ? '탑' : t < e.top ? '백스윙' : t < e.impact - 1.5 ? '다운스윙' : t < e.impact ? '임팩트 직전' : t < e.impact + 2 ? '임팩트 직후' : t >= e.finish ? '피니시' : '폴로스루'; };
async function pick() { const t = A.keys[idx], b = await createImageBitmap(A.blobs[t]); if (!A || A.keys[idx] !== t) return; bmp = b; if (act === 'ball' && idx) act = 'head'; paint(); }
const pts = () => { const q = A.taps[A.keys[idx]], o = { butt: q.butt, head: q.head }; if (!idx) o.ball = A.ball; return o; };
const toPic = p => { const r = K.move(A.M[A.keys[idx]], p[0], p[1]); return [r[0] / A.s, r[1] / A.s]; }, fromPic = p => K.move(K.inverse(A.M[A.keys[idx]]), p[0] * A.s, p[1] * A.s);
function paint() {
  const t = A.keys[idx], q = A.taps[t], P = pts(), c = $('cPic'), b = c.getBoundingClientRect(), d = min(devicePixelRatio, 2); if (!b.width || !bmp) return; c.width = b.width * d; c.height = b.height * d;
  const all = [...Object.values(P), A.kp[t][0], A.kp[t][27], A.kp[t][28]].map(toPic), xs = all.map(p => p[0]), ys = all.map(p => p[1]), pad = A.size / A.s * .12; let x0 = min(...xs) - pad, x1 = max(...xs) + pad, y0 = min(...ys) - pad, y1 = max(...ys) + pad;
  if (!V || V.t !== t || V.z !== zoom || V.w !== c.width || V.a !== (zoom && act)) { if (zoom) { const f = toPic(P[act]), r = A.size / A.s * .16; x0 = f[0] - r; x1 = f[0] + r; y0 = f[1] - r; y1 = f[1] + r; } const k = min(c.width / (x1 - x0), c.height / (y1 - y0)); V = { t, z: zoom, w: c.width, a: zoom && act, k, x: (x0 + x1) / 2 - c.width / 2 / k, y: (y0 + y1) / 2 - c.height / 2 / k, d }; }
  const g = c.getContext('2d'); g.fillStyle = '#2b231b'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, -V.x * V.k, -V.y * V.k, A.W * V.k, A.H * V.k); g.globalAlpha = q.off ? .3 : 1;
  const S = Object.fromEntries(Object.entries(P).map(([m, p]) => { const r = toPic(p); return [m, [(r[0] - V.x) * V.k, (r[1] - V.y) * V.k]]; })); g.lineWidth = 1.5 * d; g.strokeStyle = '#ffffffaa'; g.beginPath(); g.moveTo(...S.butt); g.lineTo(...S.head); g.stroke();
  for (const m in S) { const [x, y] = S[m], r = (m === act ? 15 : 11) * d; g.lineWidth = 4 * d; g.strokeStyle = '#000a'; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); g.lineWidth = 2.2 * d; g.strokeStyle = TINT[m]; g.stroke(); g.beginPath(); g.arc(x, y, 1.8 * d, 0, 7); g.fillStyle = TINT[m]; g.fill(); } g.globalAlpha = 1; V.S = S;
  $('cT').textContent = `${idx + 1} / ${A.keys.length}  ${label(t)}`; $('cOff').checked = q.off; $('cOff').parentElement.hidden = !idx; $('cR').disabled = idx === A.keys.length - 1; $('cL').disabled = !idx; $('cZoom').setAttribute('aria-pressed', zoom);
  $('cWhich').innerHTML = Object.keys(P).map(m => `<button type="button" data-v="${m}" aria-pressed="${m === act}"><i style="background:${TINT[m]}"></i>${NAME[m]}</button>`).join('');
}
const put = (m, p) => { const t = A.keys[idx], v = fromPic([p[0] / V.k + V.x, p[1] / V.k + V.y]); if (m === 'ball') A.ball = v; else { A.taps[t][m] = v; A.taps[t].done = true; find(A); } paint(); };
function hand(c) {
  let g = null; const at = e => { const b = c.getBoundingClientRect(); return [(e.clientX - b.left) * V.d, (e.clientY - b.top) * V.d]; };
  c.onpointerdown = e => { if (!V?.S) return; c.setPointerCapture(e.pointerId); c.focus({ preventScroll: true }); const p = at(e); let m = act, best = 34 * V.d; for (const k in V.S) { const d = hypot(V.S[k][0] - p[0], V.S[k][1] - p[1]) - (k === act ? 8 * V.d : 0); if (d < best) { best = d; m = k; } } const was = act; act = m; g = { p, o: V.S[m], moved: false }; if (was !== m) { const v = V; paint(); V = v; } };
  c.onpointermove = e => { if (!g) return; const p = at(e); if (!g.moved && hypot(p[0] - g.p[0], p[1] - g.p[1]) < 4 * V.d) return; g.moved = true; put(act, [g.o[0] + p[0] - g.p[0], g.o[1] + p[1] - g.p[1]]); };
  c.onpointerup = e => { if (g && !g.moved) put(act, at(e)); g = null; }; c.onpointercancel = () => { g = null; };
  c.onkeydown = e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); put(act, V.S[act].map((v, i) => v + d[i] * V.d * 1.5)); };
}
function build() {
  stop = { on: false }; const my = stop; step('run'); say('3D로 만드는 중', 0); const t = performance.now();
  // one camera leaves near and far partly open: solve from two different swings at once and keep the one that fits the video better
  const from = ctx.templates.slice(0, (navigator.hardwareConcurrency ?? 4) > 2 ? 2 : 1), ob = prepare(A, from.map(tpl => table(ctx.meta, tpl, A.info.view === 'face'))), P = from.map(() => 0), R = from.map(() => null); halt();
  const got = (i, data) => { if (my.on) return; if (data.p != null) { P[i] = data.p; return say('3D로 만드는 중', min(...P)); } R[i] = data; P[i] = 1; if (R.every(Boolean)) { halt(); const good = R.filter(q => q.r).sort((a, b) => a.cost - b.cost); if (good[0]) finish(good[0].r, good[0].pts); else fail(new Error(R[0].error), item ? 'check' : 'impact'); } };
  workers = from.map((tpl, i) => { const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.onerror = e => got(i, { error: e.message }); w.onmessage = e => got(i, e.data); w.postMessage({ meta: ctx.meta, tpl, ob: { ...ob, sync: null, when: ob.sync[i] } }); return w; });
  const finish = async (r, pts) => { place(A, pts); item = { id: item?.id ?? 'v' + Date.now().toString(36), at: item?.at ?? Date.now(), data: r }; const ok = await save(item); r.ms = round(performance.now() - t); $('dT').textContent = `${r.name} 완성`; $('dF').textContent = `영상에 겹쳐 봤을 때의 차이(중앙값): 몸 관절 ${r.fit.joints.toFixed(1)}cm, 클럽 헤드 ${r.fit.club.toFixed(1)}cm. 카메라 한 대로는 앞뒤 깊이를 추정하므로 실제 오차는 이보다 큽니다.`; $('dS').textContent = ok ? '이 브라우저에 저장했습니다. 이름을 누르면 다시 불러올 수 있습니다.' : '이 브라우저에는 저장할 수 없어, 창을 닫으면 사라집니다.'; window.addState = { A, ob, r, costs: R.map(q => q.cost) }; step('done'); ctx.onsave(item); };
}
