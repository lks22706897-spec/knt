// Tempo of two swings on one time scale: bars for backswing and downswing, and how the club speeds up.
import { V } from './model.js';
import { tempo } from './metrics.js';
const { min, max, round, abs, floor, ceil } = Math, NS = 'http://www.w3.org/2000/svg';
const TONE = [['#3f78b0', '#234a72', '#ffffff', '#ffffff'], ['#d9702f', '#8f3f12', '#2b231b', '#ffffff']];   // backswing, downswing, and the ink on each
const two = x => round(x * 100) / 100, sec = x => x.toFixed(2) + '초';
const el = (n, a = {}, t) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (t != null) e.textContent = t; return e; };
// differences smaller than this are within what a 30-a-second video can tell; swings made from a video here are less exact
export const limits = made => made ? { back: .15, down: .06, ratio: .6, all: .15 } : { back: .08, down: .04, ratio: .3, all: .08 };
export function times(d) { const t = tempo(d), back = two(t.back), down = two(t.down); return { back, down, ratio: round(t.back / t.down * 10) / 10, all: two(back + down) }; }
export function compare(a, b) {
  const A = times(a), B = times(b), L = limits(a.fit || b.fit), d = {}; for (const k in A) { const x = k === 'ratio' ? round((B[k] - A[k]) * 10) / 10 : two(B[k] - A[k]); d[k] = abs(x) >= L[k] - 1e-9 ? x : 0; } return { A, B, d };
}
export function sentence(name, { d }) {
  if (!d.back && !d.down) return d.ratio || d.all ? '구간별 시간은 비슷합니다.' : '두 스윙의 템포가 비슷합니다.'; const p = (n, x, more, less) => `${n}이 ${sec(abs(x))} ${x > 0 ? more : less}`;
  return `${name} 쪽 ${[d.back && p('백스윙', d.back, ...d.down ? ['길고', '짧고'] : ['깁니다', '짧습니다']), d.down && p('다운스윙', d.down, '깁니다', '짧습니다')].filter(Boolean).join(' ')}.`;
}
export const odd = d => { const t = tempo(d); return t.down > .5 || t.down < .14 || t.back > 1.7 || t.back < .35; };   // most likely the wrong filming speed was chosen
const kept = new WeakMap();
function speed(sw) {                    // club head speed through the swing, as a share of its own highest
  const d = sw.d; if (kept.has(d)) return kept.get(d); const st = d.fps / 120, P = [], w = 4; for (let t = 0; t <= d.n - 1; t += st) P.push([...sw.pose(t).head]);
  const v = P.map((_, i) => { const a = max(0, i - w), b = min(P.length - 1, i + w); return V.len(V.sub(P[b], P[a])) / (b - a); }), m = max(...v), r = { st, v: v.map(x => x / m * 100) }; kept.set(d, r); return r;
}
export class Beat {
  constructor(host, now, seek) {
    Object.assign(this, { host, now }); let from = null, on = false; const go = e => { if (!this.g) return; const x = e.clientX - host.getBoundingClientRect().left; seek(min(this.g.t1, max(this.g.t0, this.g.t0 + (x - this.g.x0) / this.g.k))); };
    host.addEventListener('pointerdown', e => { from = e.clientX; on = false; host.setPointerCapture(e.pointerId); });   // a finger moving up or down scrolls the panel instead
    host.addEventListener('pointermove', e => { if (from === null) return; on ||= abs(e.clientX - from) > 5; if (on) go(e); }); host.addEventListener('pointerup', e => { if (from !== null) go(e); from = null; }); host.addEventListener('pointercancel', () => { from = null; });
  }
  draw(people, zero, align) {           // zero: where the two swings are lined up on the shared timeline, in seconds
    const W = this.host.clientWidth; if (!W) return; const D = people.map(p => p.data), z = align === 'start' ? 'start' : 'impact', at = (i, f) => zero + (f - D[i].ev[z]) / D[i].fps;
    const t0 = min(...D.map((d, i) => at(i, d.ev.start))) - .04, hit = max(...D.map((d, i) => at(i, d.ev.impact))), t1 = hit + max(.36, (hit - t0) * 68 / (W - 68)), x0 = 0,   // room for the ratio after the bars
      k = (W - 1) / (t1 - t0), X = t => x0 + (t - t0) * k, C0 = 116, C1 = 182, H = 202, Y = v => C1 - v / 100 * (C1 - C0);
    const s = el('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img' }); this.g = { t0, t1, x0, k, X, Y, at, D, S: people.map(p => speed(p.sw)) };
    for (let i = ceil((t0 - zero) / .5 - 1e-6); zero + i * .5 <= t1; i++) { const x = X(zero + i * .5); s.append(el('line', { x1: x, x2: x, y1: 0, y2: C1, class: i ? 'grid' : 'grid zero' })); const t = i ? (i < 0 ? '−' : '') + abs(i * .5).toFixed(1) + '초' : align === 'start' ? '출발' : '임팩트', q = el('text', { x: min(max(x, 0), W), y: H - 6, 'text-anchor': x < 20 ? 'start' : x > W - 20 ? 'end' : 'middle', class: 'soft' }, t); s.append(q); }
    for (const v of [0, 50, 100]) s.append(el('line', { x1: 0, x2: W, y1: Y(v), y2: Y(v), class: 'grid' }));
    this.host.replaceChildren(s);
    D.forEach((d, i) => {
      const y = i * 46, T = times(d), a = X(at(i, d.ev.start)), b = X(at(i, d.ev.top)), c = X(at(i, d.ev.impact)); s.append(el('rect', { x: 0, y, width: 0, height: 17, class: 'back' }), el('circle', { cx: 6, cy: y + 8, r: 6, fill: TONE[i][0] }), el('text', { x: 18, y: y + 13, class: 'name' }, d.name));
      const nm = s.lastChild, bg = nm.previousSibling.previousSibling; bg.setAttribute('width', nm.getComputedTextLength() + 24);
      [[a, b - 1, '백스윙 ', T.back], [b + 1, c, '다운 ', T.down]].forEach(([p, q, n, v], j) => { s.append(el('rect', { x: p, y: y + 18, width: max(q - p, 1), height: 22, rx: 4, fill: TONE[i][j] })); for (const t of [n + sec(v), sec(v)]) { const e = el('text', { x: p + 6, y: y + 34, fill: TONE[i][2 + j], class: 'in' }, t); s.append(e); if (e.getComputedTextLength() + 10 <= q - p) break; e.remove(); } });
      s.append(el('text', { x: c + 9, y: y + 35, class: 'ratio' }, T.ratio.toFixed(1) + ' : 1'));
    });
    s.append(el('rect', { x: 0, y: 92, width: 0, height: 18, class: 'back' }), el('text', { x: 0, y: 106, class: 'soft' }, '클럽 빠르기 (각자 가장 빠를 때가 100)')); { const e = s.lastChild; e.previousSibling.setAttribute('width', e.getComputedTextLength() + 6); }
    D.forEach((d, i) => { const { st, v } = this.g.S[i]; let p = ''; v.forEach((q, j) => { const t = at(i, j * st); if (t >= t0 && t <= t1) p += (p ? 'L' : 'M') + X(t).toFixed(1) + ' ' + Y(q).toFixed(1); }); s.append(el('path', { d: p, stroke: TONE[i][0], class: 'curve' })); });
    this.head = el('line', { y1: 0, y2: C1, class: 'head' }); this.dots = D.map((_, i) => el('circle', { r: 5, fill: TONE[i][0], class: 'dot' })); s.append(this.head, ...this.dots);
    s.setAttribute('aria-label', D.map(d => { const T = times(d); return `${d.name}: 백스윙 ${sec(T.back)}, 다운스윙 ${sec(T.down)}, 비율 ${T.ratio.toFixed(1)} 대 1`; }).join('. '));
    this.now.replaceChildren(...D.map((_, i) => { const e = document.createElement('span'), o = document.createElement('i'), n = document.createElement('b'), p = document.createElement('span'); o.style.setProperty('--c', TONE[i][0]); e.append(o, p, n); return e; }));
  }
  move(t) {                             // the moment being played
    const g = this.g; if (!g) return; const inside = t >= g.t0 && t <= g.t1, x = g.X(t); this.head.setAttribute('x1', x); this.head.setAttribute('x2', x); this.head.style.display = inside ? '' : 'none';
    g.D.forEach((d, i) => { const f = (t - g.at(i, 0)) * d.fps, { st, v } = g.S[i], j = f / st, a = floor(j), q = a >= 0 && a < v.length - 1 ? v[a] + (v[a + 1] - v[a]) * (j - a) : null, o = this.dots[i], [, p, b] = this.now.children[i].children; o.style.display = inside && q != null ? '' : 'none'; if (q != null) { o.setAttribute('cx', x); o.setAttribute('cy', g.Y(q)); }
      p.textContent = f < d.ev.start ? '어드레스' : f < d.ev.top ? '백스윙' : f < d.ev.impact ? '다운스윙' : '임팩트 후'; b.textContent = q == null ? '' : round(q); });
  }
}
