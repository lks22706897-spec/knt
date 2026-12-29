// Renders the viewer in its 9:16 layout.  node render.js stills out/ 0.2 1.25 ...   |   node render.js frames out/ part parts
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, 'viewer'), types = { '.html': 'text/html', '.js': 'text/javascript', '.bin': 'application/octet-stream' };
const FPS = 30, SLOWEST = 16;
(async () => {
  const [, , mode, out, ...args] = process.argv;
  fs.mkdirSync(out, { recursive: true });
  const srv = http.createServer((q, r) => {
    const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'text/plain' }); r.end(d); });
  }).listen(0);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  p.on('pageerror', e => { console.error(e.message); process.exitCode = 1; });
  await p.goto(`http://localhost:${srv.address().port}/#capture`);
  await p.waitForFunction(() => window.swing && swing.ready);
  await p.evaluate(() => document.fonts.ready);
  const dur = await p.evaluate(() => swing.DUR);
  if (mode === 'stills') {
    for (const t of args) { await p.evaluate(t => { swing.setView('all'); swing.seek(t); swing.draw(); }, +t); await p.screenshot({ path: path.join(out, `still_${t}.png`) }); }
  } else {   // every distinct frame of the 1/16x pass; faster passes reuse every 2nd, 4th, 8th and 16th of them
    const [part, parts] = args.map(Number), n = Math.round(dur * FPS * SLOWEST);
    await p.addStyleTag({ content: '#rate{display:none}' });
    for (let i = part; i <= n; i += parts) {
      const f = path.join(out, String(i).padStart(5, '0') + '.jpg'); if (fs.existsSync(f)) continue;
      const u = await p.evaluate(t => { swing.seek(t); swing.draw(); const c = document.createElement('canvas'); c.width = 1080; c.height = 1920; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(document.querySelector('#stage canvas'), 0, 0, 1080, 1920); return c.toDataURL('image/jpeg', .97); }, i / (FPS * SLOWEST));
      fs.writeFileSync(f, Buffer.from(u.split(',')[1], 'base64'));
    }
  }
  await b.close(); srv.close();
})();
