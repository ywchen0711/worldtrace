// iPad 觸控測試（會連到 Wikimedia 與 OpenStreetMap）：node tools/ipadtest.mjs [截圖資料夾]
import { createRequire } from 'module';
const require = createRequire('C:/WulinBricks/package.json');
const puppeteer = require('puppeteer-core'); const fs = require('fs'), path = require('path');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..');
const shots = process.argv[2];
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const page = await b.newPage(); await page.setViewport({ width: 820, height: 1180, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
await page.setUserAgent('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await page.setRequestInterception(true);
page.on('request', r => { const u = new URL(r.url()); if (u.host !== 'local.test') return /wikimedia.org|openstreetmap.org/.test(u.host) ? r.continue() : r.abort(); const f = path.join(root, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname));
  const ext = path.extname(f); r.respond({ status: fs.existsSync(f) ? 200 : 404, contentType: { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' }[ext] || 'application/octet-stream', body: fs.existsSync(f) ? fs.readFileSync(f) : '' }); });
const wait = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const shot = async n => { if (shots) await page.screenshot({ path: path.join(shots, n + '.png') }); };
if (shots) fs.mkdirSync(shots, { recursive: true });
const ev = (f, ...a) => page.evaluate(f, ...a);
const until = async (fn, ms = 40000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(fn)) return true; await wait(250); } return false; };
const cdp = await page.target().createCDPSession();
const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], i) => ({ x, y, id: i + 1, radiusX: 4, radiusY: 4, force: 1 })) });
const tap = async (x, y) => { await touch('touchStart', [[x, y]]); await wait(40); await touch('touchEnd', []); };
const pinch = async (cx, cy, from, to, steps = 8) => { await touch('touchStart', [[cx - from, cy], [cx + from, cy]]); for (let i = 1; i <= steps; i++) { const d = from + (to - from) * i / steps; await touch('touchMove', [[cx - d, cy], [cx + d, cy]]); await wait(16); } await touch('touchEnd', []); };
const drag = async (x0, y0, x1, y1, steps = 8) => { await touch('touchStart', [[x0, y0]]); for (let i = 1; i <= steps; i++) { await touch('touchMove', [[x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps]]); await wait(16); } await touch('touchEnd', []); };
const rect = sel => ev(s => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, sel);
const overlap = (a, c) => a && c && a.l < c.r && c.l < a.r && a.t < c.b && c.t < a.b;

await page.goto('http://local.test/index.html'); await wait(800);
await ev(() => localStorage.clear()); await page.reload(); await wait(800);
ok(await ev(() => /user-scalable=no/.test(document.querySelector('meta[name=viewport]').content)), 'page cannot be pinch-zoomed as a whole');
await ev(() => { document.querySelector('[data-v=google]').click(); });
ok(await ev(() => parseFloat(getComputedStyle(document.getElementById('gkey')).fontSize) >= 16), 'key input is 16px (no iOS auto zoom on focus)');
await ev(() => { document.querySelector('[data-v=wiki]').click(); location.hash = '#play/world'; });
ok(await until(() => WT._round && document.querySelector('.view img.main')?.naturalWidth > 0, 60000), 'round loaded on iPad');
await wait(800); await shot('ipad-round');
// layout: thumbnails and the guess map do not cover each other
const st = await rect('.strip'), gu = await rect('.guess');
ok(!overlap(st, gu), 'portrait: thumbnails clear of the guess map ' + JSON.stringify([st, gu].map(r => r && [Math.round(r.t), Math.round(r.b)])));
// tapping the guess map does not blow it up; the size button does, and shrinks it again
const mr = await rect('.guess .map');
await tap(mr.l + mr.w / 2, mr.t + mr.h / 2); await wait(500);
ok(await ev(() => !document.querySelector('.guess').classList.contains('big') && !document.querySelector('.guess .go').disabled), 'tap on the map places a pin without enlarging it');
await ev(() => document.querySelector('.guess .size').click()); await wait(400);
ok(await ev(() => document.querySelector('.guess').classList.contains('big') && /縮小/.test(document.querySelector('.guess .size').textContent)), 'size button enlarges the guess map');
await shot('ipad-big');
await ev(() => document.querySelector('.guess .size').click()); await wait(400);
ok(await ev(() => !document.querySelector('.guess').classList.contains('big')), 'and shrinks it back');
// zoom the map in, then the reset button brings the whole world back
await ev(() => WT._round.map.setView([35, 139], 9, { animate: false }));
const rc = await rect('.guess .reset-ctl a');
ok(!!rc, 'map has a reset button');
await tap(rc.l + rc.w / 2, rc.t + rc.h / 2); await wait(600);
ok(await ev(() => WT._round.map.getZoom() <= 2), 'reset button returns the map to the whole world (zoom ' + await ev(() => WT._round.map.getZoom()) + ')');
// pinch the map itself (Leaflet) and reset again
const mr2 = await rect('.guess .map');
await pinch(mr2.l + mr2.w / 2, mr2.t + mr2.h / 2, 20, 110); await wait(600);
const zin = await ev(() => WT._round.map.getZoom());
ok(zin > 1, 'two-finger pinch zooms the map in (zoom ' + zin + ')');
await tap(rc.l + rc.w / 2, rc.t + rc.h / 2); await wait(600);
ok(await ev(() => WT._round.map.getZoom() <= 2), 'reset after pinch');
// the photo: pinch in, pan, double tap back; the unzoom button
const vw = await rect('.view');
await pinch(vw.w / 2, vw.h / 3, 30, 150); await wait(300);
ok(await ev(() => document.querySelector('.view').classList.contains('zoomed')), 'pinch zooms the photo');
await shot('ipad-photo-zoom');
await drag(vw.w / 2, vw.h / 3, vw.w / 2 - 120, vw.h / 3 + 40); await wait(200);
ok(await ev(() => /translate\(-?\d/.test(document.querySelector('.view img.main').style.transform)), 'drag pans the zoomed photo');
ok(await ev(() => getComputedStyle(document.querySelector('.unzoom')).display !== 'none'), 'a 復原照片 button shows while zoomed');
await tap(vw.w / 2, vw.h / 3); await wait(80); await tap(vw.w / 2, vw.h / 3); await wait(400);
ok(await ev(() => !document.querySelector('.view').classList.contains('zoomed')), 'double tap returns the photo to normal');
await tap(vw.w / 2, vw.h / 3); await wait(80); await tap(vw.w / 2, vw.h / 3); await wait(400);
ok(await ev(() => document.querySelector('.view').classList.contains('zoomed')), 'double tap zooms in');
await ev(() => document.querySelector('.unzoom').click()); await wait(400);
ok(await ev(() => !document.querySelector('.view').classList.contains('zoomed')), '復原照片 button resets');
// swipe to the next photo
const n = await ev(() => document.querySelectorAll('.strip img').length);
if (n > 1) {
  const p0 = await ev(() => document.querySelector('.strip img.on') && [...document.querySelectorAll('.strip img')].indexOf(document.querySelector('.strip img.on')));
  await wait(400); await drag(vw.w * 0.7, vw.h / 3, vw.w * 0.2, vw.h / 3, 6); await wait(500);
  const p1 = await ev(() => [...document.querySelectorAll('.strip img')].indexOf(document.querySelector('.strip img.on')));
  ok(p1 === (p0 + 1) % n, `swipe left shows the next photo (${p0} → ${p1})`);
}
// landscape
await page.setViewport({ width: 1180, height: 820, isMobile: true, hasTouch: true }); await wait(600);
ok(!overlap(await rect('.strip'), await rect('.guess')), 'landscape: thumbnails clear of the guess map');
await shot('ipad-landscape');
// result and summary
for (let i = 1; i <= 5; i++) {
  if (i > 1) { await ev(() => document.getElementById('nx').click()); ok(await until(() => WT._round && document.querySelector('.guess') && !document.querySelector('.result'), 60000), 'round ' + i); }
  await ev(() => { const t = WT._round.truth; WT._round.guessAt(t.lat + 1, t.lon); WT._round.submit(); });
  await until(() => document.querySelector('.result'));
}
await wait(800); await shot('ipad-result');
ok(await ev(() => document.querySelectorAll('.leaflet-tooltip').length >= 2), 'result labels are always shown (no hover on iPad)');
await ev(() => document.getElementById('nx').click()); await wait(500);
ok(await ev(() => { const s = document.querySelector('.summary'); const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return !!s && s.contains(e); }), 'the summary card is on top and visible');
await shot('ipad-summary');
await ev(() => document.getElementById('hon').click());
ok(await until(() => document.querySelectorAll('.honors .item').length >= 1), 'honor map on iPad');
await wait(800); await shot('ipad-honors');
ok(errs.length === 0, 'no errors ' + errs.slice(0, 3).join(' | '));
await b.close();
