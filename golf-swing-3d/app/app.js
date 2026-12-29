import { Rig, loadBody } from './model.js';
import { Viewer, COLORS } from './viewer.js';
import { bytes } from './bytes.js';
import { list, remove, recall, keep } from './store.js';
import { METRICS, measure } from './metrics.js';
import { Beat, compare, sentence, odd } from './tempo.js';
const $ = id => document.getElementById(id), stage = $('stage'), wait = $('wait');
const get = async (u, fn = r => r.json()) => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return fn(r); };
const fail = e => { wait.textContent = '불러오지 못했습니다. 새로고침해 주세요.'; throw e; };
const { meta, groups } = await bytes(['./body.txt'], 5082768).then(b => loadBody(b.buffer)).catch(fail);
const samples = await Promise.all(['a', 'b'].map(k => get(`./swing_${k}.json`))).catch(fail);
const rig = new Rig(meta), v = new Viewer(stage, rig, { groups });
const grips = await get('./grips.json').catch(fail), fixed = samples.map((data, i) => ({ id: 'ab'[i], data })), all = async () => [...fixed, ...await list()], chosen = recall('slots') ?? ['a', 'b'];
{ const L = await all(); v.people = []; [0, 1].forEach(i => { const s = L.find(q => q.id === chosen[i]) ?? fixed[i]; chosen[i] = s.id; v.set(i, s.data); }); } v.mode = 'over'; v.refresh();
const names = () => v.people.map(p => p?.data.name ?? '');

// ---------- playback ----------
const speeds = [[1, '1x'], [1 / 2, '1/2x'], [1 / 4, '1/4x'], [1 / 8, '1/8x'], [1 / 16, '1/16x']];
let playing = !matchMedia('(prefers-reduced-motion:reduce)').matches, seq = false, si = 0, hold = 0, last = 0, at = 'now', panel = '', before = null;
const row = (id, list) => { $(id).innerHTML = list.map(([k, n]) => `<button data-k="${k}">${n}</button>`).join(''); };
row('speeds', [...speeds.map(([, n], i) => [i, n]), ['seq', '연속']]); row('views', [['all', '전체'], ['front', '정면'], ['side', '측면'], ['top', '항공'], ['hands', '손 확대']]); row('modes', [['one', '한 명'], ['side', '나란히'], ['over', '겹치기'], ['diff', '자세 차이'], ['tempo', '템포']]);
row('bAlign', [['start', '출발에 맞춤'], ['impact', '임팩트에 맞춤']]); row('phases', [['now', '지금'], ['address', '어드레스'], ['top', '탑'], ['impact', '임팩트'], ['finish', '피니시']]);
const press = (id, on) => { for (const b of $(id).children) b.setAttribute('aria-pressed', !!on(b.dataset.k)); };
function marks() {
  $('marks').innerHTML = v.marks.map(([n, t]) => `<button data-t="${t}" style="left:${t / v.dur * 100}%">${n}</button>`).join(''); document.querySelectorAll('#bar b').forEach(b => b.remove());
  const own = v.pair && v.sync === 'real';  // in real time each swing has its own moments
  for (const i of own ? [0, 1] : [0]) for (const t of own ? v.times(i).slice(1) : v.marks.slice(1).map(m => m[1])) { const b = document.createElement('b'); b.style.left = t / v.dur * 100 + '%'; if (own) b.style.background = COLORS[i]; $('bar').insertBefore(b, $('fill')); }
}
v.onlayout = cells => {
  $('tags').replaceChildren(...cells.map((c, i) => {
    const d = document.createElement('div'), first = cells.findIndex(q => q.v === c.v) === i; d.className = 'tag'; d.style.cssText = `left:${c.x + 10}px;top:${v.H - c.y - c.h + 6}px`;
    d.textContent = first ? { front: '정면', side: '측면', top: '항공' }[c.v] : ''; if (v.pair && v.mode === 'side') { const s = document.createElement('span'); s.textContent = names()[c.who[0]]; s.style.color = COLORS[c.who[0]]; if (cells.findIndex(q => q.who[0] === c.who[0]) === i) d.append(s); } return d;
  }));
};
function ui() {
  $('rate').textContent = speeds[si][1]; stage.classList.toggle('close', v.hands || v.view !== 'all'); $('play').textContent = playing ? '정지' : '재생'; document.body.classList.toggle('panel', !!panel); $('sheet').hidden = panel !== 'diff'; $('beat').hidden = panel !== 'tempo';
  press('speeds', k => k === 'seq' ? seq : !seq && +k === si); press('views', k => k === 'hands' ? v.hands : k === v.view); press('modes', k => k === 'diff' || k === 'tempo' ? k === panel : k === v.mode); press('bAlign', k => k === v.align); $('bSlow').setAttribute('aria-pressed', si === 2); press('phases', k => k === at);
  const two = v.people[0] && v.people[1]; for (const b of $('modes').children) b.disabled = !two && b.dataset.k !== 'one';
  document.querySelectorAll('.slot').forEach((b, i) => { b.querySelector('span').textContent = names()[i] || '비어 있음'; b.classList.toggle('dim', !v.shown.includes(i)); b.firstElementChild.setAttribute('aria-pressed', v.shown.includes(i)); });
  for (const [id, on] of [['oSync', v.sync === 'motion'], ['oHeight', v.height], ['oBall', v.anchor === 'ball'], ['oLines', v.lines]]) $(id).checked = on;
  if (panel === 'tempo') tempoSheet(); v.dirty = true;
}
const fmt = (x, u) => (Math.abs(x) < .5 ? 0 : Math.round(x)) + u;
function table() {
  if (panel !== 'diff' || !v.people[0] || !v.people[1]) return; const fr = at === 'now' ? (v.pair ? v.now : null) : null;
  const wide = v.people.some(p => p.data.fit) ? 2 : 1;   // swings made from a video on this device are less exact
  const m = [0, 1].map(i => measure(v.people[i].sw, fr ? Math.min(Math.max(fr[i], 0), v.people[i].sw.n - 1) : at === 'now' ? v.time * v.people[i].data.fps : v.people[i].data.ev[at], v.scaleOf(i)));
  $('rows').innerHTML = METRICS.map(([k, n, u, tol]) => { let d = Math.round(m[1][k]) - Math.round(m[0][k]); if (u === '°') d = ((d + 540) % 360) - 180; const big = Math.abs(d) >= tol * wide; return `<tr class="${big ? 'big' : ''}"><th scope="row">${n}</th><td>${fmt(m[0][k], u)}</td><td>${fmt(m[1][k], u)}</td><td>${big ? (d > 0 ? '+' : '−') + Math.abs(Math.round(d)) + u : '비슷'}</td></tr>`; }).join('');
}
// ---------- tempo ----------
const beat = new Beat($('bPlot'), $('bNow'), t => seek(t)); let drawn = '';
function tempoSheet() {
  if (!v.pair) return; const D = v.people.map(p => p.data), c = compare(...D), key = [...chosen, JSON.stringify(D.map(d => [d.name, d.ev])), v.align, v.zero, $('bPlot').clientWidth].join(); if (key === drawn && !stale) return; drawn = key; stale = false; beat.draw(v.people, v.zero, v.align); beat.move(v.time);
  $('bSay').textContent = sentence(D[1].name, c); const s = x => x.toFixed(2) + '초', q = x => x.toFixed(1) + ' : 1';
  $('tempo').innerHTML = [['백스윙', 'back', s], ['다운스윙', 'down', s], ['백스윙 : 다운스윙', 'ratio', q], ['합계', 'all', s]].map(([n, k, f]) => { const d = c.d[k]; return `<tr class="${d ? 'big' : ''}"><th scope="row">${n}</th><td>${f(c.A[k])}</td><td>${f(c.B[k])}</td><td>${d ? (d > 0 ? '+' : '−') + (k === 'ratio' ? Math.abs(d).toFixed(1) : s(Math.abs(d))) : '비슷'}</td></tr>`; }).join('');
  const bad = D.filter(odd).map(d => d.name); $('bOdd').textContent = bad.length ? `${bad.join(', ')}: 시간이 보통 스윙과 많이 다릅니다. 영상을 추가할 때 촬영 속도(보통, 슬로)를 맞게 골랐는지 확인해 주세요.` : '';
}
let stale = false;
function show(p) {                      // '', 'diff' or 'tempo'; tempo plays in real time, the rest keeps the choice made before
  if (p === panel) p = ''; if (panel === 'tempo' && before) { v.sync = before; v.align = 'impact'; before = null; } panel = p; if (p && v.mode === 'one') v.mode = 'over';
  if (p === 'tempo') { before = v.sync; v.sync = 'real'; v.align = recall('align') === 'impact' ? 'impact' : 'start'; si = 0; seq = false; stale = true; }
}
function place() { if (panel === 'tempo') beat.move(v.time); const p = v.time / v.dur * 100; $('knob').style.left = $('fill').style.width = p + '%'; $('bar').setAttribute('aria-valuenow', Math.round(p)); $('bar').setAttribute('aria-valuetext', v.time.toFixed(2) + '초'); }
function seek(t, stop = true) { v.time = Math.min(v.dur, Math.max(0, t)); hold = 0; if (stop && playing) { playing = false; ui(); } v.dirty = true; }
const reset = () => { v.turn = [0, 0]; v.zoom = 1; };
const change = fn => { fn(); v.refresh(); marks(); ui(); };
const bar = $('bar'), drag = e => { at = 'now'; const r = bar.getBoundingClientRect(); seek((e.clientX - r.left) / r.width * v.dur); };
bar.addEventListener('pointerdown', e => { bar.setPointerCapture(e.pointerId); bar.focus({ preventScroll: true }); drag(e); }); bar.addEventListener('pointermove', e => { if (bar.hasPointerCapture(e.pointerId)) drag(e); });
const STEP = 1 / 120;
addEventListener('keydown', e => { if (e.target.closest?.('dialog,input,select')) return; const d = { ArrowLeft: -STEP, ArrowRight: STEP }[e.key]; if (d) { seek(v.time + d); e.preventDefault(); } else if (e.key === ' ' && e.target.tagName !== 'BUTTON') { $('play').click(); e.preventDefault(); } });
$('back').onclick = () => seek(v.time - STEP); $('next').onclick = () => seek(v.time + STEP);
$('play').onclick = () => { playing = !playing; if (playing && v.time >= v.dur) v.time = 0; ui(); };
$('marks').onclick = e => { if (e.target.dataset.t) seek(+e.target.dataset.t); };
$('speeds').onclick = e => { const k = e.target.dataset.k; if (k === undefined) return; if (k === 'seq') { seq = true; si = 0; v.time = 0; } else { seq = false; si = +k; if (v.time >= v.dur) v.time = 0; } playing = true; hold = 0; ui(); };
$('views').onclick = e => { const k = e.target.dataset.k; if (!k) return; if (k === 'hands') v.hands = !v.hands; else v.view = k; reset(); v.layout(); ui(); };
$('modes').onclick = e => { const k = e.target.dataset.k; if (!k) return; if (k === 'diff' || k === 'tempo') show(k); else { if (k === 'one') show(''); v.mode = k; } change(() => {}); if (panel === 'tempo' && k === 'tempo') { seek(0, false); if (!matchMedia('(prefers-reduced-motion:reduce)').matches) playing = true; ui(); } };
$('bSlow').onclick = () => { si = si === 2 ? 0 : 2; seq = false; if (v.time >= v.dur) v.time = 0; playing = true; hold = 0; ui(); };
$('bAlign').onclick = e => { const k = e.target.dataset.k; if (!k) return; keep('align', k); change(() => { v.align = k; }); };
$('phases').onclick = e => { const k = e.target.dataset.k; if (!k) return; at = k; if (k !== 'now') { const i = { address: 0, top: 1, impact: 2, finish: 3 }[k]; seek(v.marks[i][1]); } ui(); };
$('oSync').onchange = e => change(() => { v.sync = e.target.checked ? 'motion' : 'real'; }); $('oHeight').onchange = e => change(() => { v.height = e.target.checked; }); $('oBall').onchange = e => change(() => { v.anchor = e.target.checked ? 'ball' : 'feet'; }); $('oLines').onchange = e => { v.lines = e.target.checked; ui(); };
document.querySelectorAll('.slot').forEach((b, i) => { b.style.setProperty('--c', COLORS[i]); b.lastElementChild.onclick = () => library(i); b.firstElementChild.onclick = () => { if (v.people[i]) change(() => { reset(); show(''); v.mode = 'one'; v.active = i; }); }; });
// tap a picture to enlarge that direction, tap again to go back; in the hands view, drag to turn
let grab = null, pinch = 0; const fingers = new Map();
stage.addEventListener('pointerdown', e => { fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 2) { const [a, b] = [...fingers.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]) / v.zoom; if (grab) grab.moved = true; return; } grab = { x: e.clientX, y: e.clientY, t: [...v.turn], moved: false }; if (v.hands || v.view !== 'all') stage.setPointerCapture(e.pointerId); });
const free = () => v.hands || v.view !== 'all';
stage.addEventListener('pointermove', e => { if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 2 && free()) { const [a, b] = [...fingers.values()]; v.zoom = Math.min(4, Math.max(.7, Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch)); v.dirty = true; return; } if (!grab) return; const dx = e.clientX - grab.x, dy = e.clientY - grab.y; if (Math.hypot(dx, dy) > 6) grab.moved = true; if (free() && grab.moved) { v.turn = [grab.t[0] - dx * .01, Math.max(-1.5, Math.min(1.5, grab.t[1] - dy * .01))]; v.dirty = true; } });
stage.addEventListener('pointercancel', e => { fingers.delete(e.pointerId); grab = null; }); stage.addEventListener('pointerup', e => { fingers.delete(e.pointerId); });
stage.addEventListener('wheel', e => { if (!free()) return; e.preventDefault(); v.zoom = Math.min(4, Math.max(.7, v.zoom * Math.exp(-e.deltaY * .0012))); v.dirty = true; }, { passive: false });
stage.addEventListener('click', e => { const moved = grab?.moved; grab = null; if (moved) return; if (v.view === 'all') { const r = stage.getBoundingClientRect(), x = e.clientX - r.left, y = r.bottom - e.clientY, c = v.panels.find(c => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h); if (!c) return; v.view = c.v; } else v.view = 'all'; reset(); v.layout(); ui(); });
// ---------- choosing and adding swings ----------
let into = 0; const CLUB = { driver: '드라이버', wood: '우드', iron: '아이언' };
const put = (i, s) => { chosen[i] = s.id; keep('slots', chosen); change(() => { v.set(i, s.data); v.active = i; if (v.mode === 'one' && v.people[0] && v.people[1]) v.mode = 'over'; v.time = 0; }); };
async function library(i) {
  into = i; const L = await all(); $('libL').replaceChildren(...L.map(s => { const li = document.createElement('li'), b = document.createElement('button'), n = document.createElement('b'), d = document.createElement('span'); b.className = 'pick'; n.textContent = s.data.name; d.textContent = CLUB[s.data.club] + (s.at ? ' · ' + new Date(s.at).toLocaleDateString('ko-KR') : ' · 기본 제공'); b.append(n, d); b.setAttribute('aria-pressed', chosen[i] === s.id); b.onclick = () => { put(i, s); $('lib').close(); }; li.append(b);
    if (s.at) { const x = document.createElement('button'); x.className = 'del'; x.textContent = '삭제'; x.onclick = async () => { if (!x.dataset.sure) { x.dataset.sure = 1; x.textContent = '정말 삭제'; return; } await remove(s.id); [0, 1].forEach(k => { if (chosen[k] === s.id) put(k, fixed[k]); }); library(i); }; li.append(x); } return li; })); if (!$('lib').open) $('lib').showModal();
}
$('libX').onclick = () => $('lib').close(); let sheet = null; $('libNew').onclick = async () => { sheet ??= import('./add.js').then(m => { m.setup({ meta, grips, templates: samples, onsave: s => put(into, s) }); return m; }); const m = await sheet; $('lib').close(); playing = false; ui(); m.openAdd(into); };
let shownAt = 0;
function tick(now) {
  const dt = Math.min(.3, (now - last) / 1000 || 0); last = now;
  if (playing && !document.hidden && !document.querySelector('dialog[open]')) { if (v.time >= v.dur) { hold += dt; if (hold > .5) { hold = 0; v.time = 0; if (seq) { si = (si + 1) % speeds.length; ui(); } v.dirty = true; } } else { v.time = Math.min(v.dur, v.time + dt * speeds[si][0]); v.dirty = true; } }
  if (v.dirty) { v.dirty = false; v.draw(); place(); if (now - shownAt > 90 || !playing) { shownAt = now; table(); v.poseAll(v.time); } }
  requestAnimationFrame(tick);
}
new ResizeObserver(() => { v.layout(); v.draw(); }).observe(stage); new ResizeObserver(() => { if (panel === 'tempo') tempoSheet(); }).observe($('bPlot'));
if (location.hash === '#capture') document.body.classList.add('film');
marks(); ui(); wait.remove(); requestAnimationFrame(tick);
window.app = { v, seek, ui, change, setDiff(d, p) { if (d !== (panel === 'diff')) show('diff'); at = p ?? at; ui(); table(); }, table, ready: true, stop() { playing = false; ui(); } };
