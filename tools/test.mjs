// 測試共用開頭
import { createRequire } from 'module';
const require = createRequire('C:/WulinBricks/package.json');
const puppeteer = require('puppeteer-core'); const fs = require('fs'), path = require('path');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..');
const shots = process.argv[2];
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const page = await b.newPage(); await page.setViewport({ width: 1400, height: 860 });
const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await page.setRequestInterception(true);
page.on('request', r => { const u = new URL(r.url()); if (u.host !== 'local.test') return /wikimedia.org|openstreetmap.org/.test(u.host) ? r.continue() : r.abort(); const f = path.join(root, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname));
  const ext = path.extname(f); r.respond({ status: fs.existsSync(f) ? 200 : 404, contentType: { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' }[ext] || 'application/octet-stream', body: fs.existsSync(f) ? fs.readFileSync(f) : '' }); });
const wait = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const shot = async n => { if (shots) await page.screenshot({ path: path.join(shots, n + '.png') }); };
// 端對端測試（會連到 Wikimedia 與 OpenStreetMap）：node tools/test.mjs [截圖資料夾]
if (shots) fs.mkdirSync(shots, { recursive: true });
const ev = (f, ...a) => page.evaluate(f, ...a);
const until = async (fn, ms = 40000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(fn)) return true; await wait(250); } return false; };
await page.goto('http://local.test/index.html'); await wait(800);
await ev(() => localStorage.clear()); await page.reload(); await wait(800);
ok(await ev(() => document.querySelectorAll('.mode').length === 3), 'home shows 3 modes');
ok(await ev(() => WT.PLACES.length > 150 && WT.PLACES.every(p => Math.abs(p[1]) <= 90 && Math.abs(p[2]) <= 180)), 'places list ' + await ev(() => WT.PLACES.length));
ok(await ev(() => Math.round(WT.dist({ lat: 25.04, lon: 121.53 }, { lat: 35.68, lon: 139.76 })) > 2050 && Math.round(WT.dist({ lat: 25.04, lon: 121.53 }, { lat: 35.68, lon: 139.76 })) < 2150), 'distance 台北→東京 ≈ 2100 km');
await shot('home');
// 一局：環遊世界
await ev(() => { location.hash = '#play/world'; });
ok(await until(() => window.WT._round && document.querySelector('.view img.main') && document.querySelector('.view img.main').naturalWidth > 0, 60000), 'round 1 photo loaded');
const r1 = await ev(() => ({ n: document.querySelectorAll('.strip img').length, title: document.body.innerText.includes('File:') }));
ok(!r1.title, 'photo title is hidden during the round (' + r1.n + ' nearby photos)');
await wait(1500); await shot('round');
// 猜正確位置附近 → 得到榮譽點
await ev(() => { const t = WT._round.truth; WT._round.guessAt(t.lat + .3, t.lon + .3); WT._round.submit(); });
ok(await until(() => document.querySelector('.result')), 'result shown');
const res1 = await ev(() => WT._lastResult);
ok(res1.honor && res1.d < 60 && res1.score > 4800, 'close guess earns an honor point: ' + Math.round(res1.d) + ' km, ' + res1.score + ' pts, ' + res1.place);
await wait(1200); await shot('result');
ok(await ev(() => WT.honors().length === 1 && !!WT.honors()[0].img), 'honor saved with photo');
// 第 2 題猜很遠 → 沒有
await ev(() => document.getElementById('nx').click());
ok(await until(() => WT._round && document.querySelector('.guess') && !document.querySelector('.result'), 60000), 'round 2 loaded');
await ev(() => { const t = WT._round.truth; WT._round.guessAt(-t.lat, t.lon > 0 ? t.lon - 170 : t.lon + 170); WT._round.submit(); });
await until(() => document.querySelector('.result'));
const res2 = await ev(() => WT._lastResult);
ok(!res2.honor && res2.d > 5000, 'far guess: no honor (' + Math.round(res2.d) + ' km, ' + res2.score + ' pts)');
for (let i = 3; i <= 5; i++) {
  await ev(() => document.getElementById('nx').click());
  ok(await until(() => WT._round && document.querySelector('.guess') && !document.querySelector('.result'), 60000), 'round ' + i + ' loaded');
  await ev(() => { const t = WT._round.truth; WT._round.guessAt(t.lat + 1, t.lon); WT._round.submit(); });
  await until(() => document.querySelector('.result'));
}
await ev(() => document.getElementById('nx').click());
ok(await until(() => document.querySelector('.summary')), 'summary after 5 rounds');
await shot('summary');
const nh = await ev(() => WT.honors().length);
ok(nh === 4, 'honor count after the game: ' + nh + ' (1 close + 3 within 300 km)');
// 榮譽地圖
await ev(() => document.getElementById('hon').click());
ok(await until(() => document.querySelectorAll('.honors .item').length === 4 && document.querySelectorAll('.medal').length === 4), 'honor map shows ' + nh + ' medals');
await wait(1500); await shot('honors');
// 我家附近（假裝位置在台北）
await ev(() => { WT._fakeHome = { lat: 25.033, lon: 121.565 }; location.hash = '#play/home'; });
ok(await until(() => WT._round && document.querySelector('.view img.main') && document.querySelector('.view img.main').naturalWidth > 0, 60000), 'home mode round loaded');
const hd = await ev(() => WT.dist(WT._fakeHome, WT._round.truth));
ok(hd < 25, 'home mode picks a place near home (' + hd.toFixed(1) + ' km)');
await ev(() => { const t = WT._round.truth; WT._round.guessAt(t.lat + .004, t.lon); WT._round.submit(); });
await until(() => document.querySelector('.result'));
const r3 = await ev(() => WT._lastResult);
ok(r3.honor && r3.d < 1, 'home honor within 1 km: ' + (r3.d * 1000).toFixed(0) + ' m');
await wait(1000); await shot('home-result');
ok(errs.length === 0, 'no errors ' + errs.slice(0, 3).join(' | '));
await b.close();
