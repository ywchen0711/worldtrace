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
// 大廳縮圖 960×540：node tools/thumb.mjs 輸出.jpg
await page.setViewport({ width: 960, height: 540 });
const ev = (f, ...a) => page.evaluate(f, ...a);
await page.goto('http://local.test/index.html'); await wait(500);
await ev(() => { location.hash = '#play/world'; });
for (let i = 0; i < 160; i++) { if (await ev(() => window.WT._round && document.querySelector('.view img.main') && document.querySelector('.view img.main').naturalWidth > 0)) break; await wait(250); }
await ev(() => {
  document.querySelector('.top').style.display = 'none';
  const t = WT._round.truth; WT._round.guessAt(t.lat + 2, t.lon + 2);
  document.querySelector('.guess').classList.add('big');
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;left:22px;top:20px;z-index:2000;background:#1f2a2ee6;color:#e8e2d4;padding:14px 22px;border-radius:16px;font-family:"Microsoft JhengHei",sans-serif;box-shadow:0 6px 20px #0008';
  d.innerHTML = '<div style="font-size:40px;font-weight:900;letter-spacing:3px">🧭 世界尋蹤</div><div style="font-size:17px;color:#d9b45a;margin-top:4px">看景色猜地點，猜中就插上 🏅 榮譽點</div>';
  document.body.appendChild(d);
});
await wait(2500);
await page.screenshot({ path: process.argv[2], type: 'jpeg', quality: 88 });
await b.close();
