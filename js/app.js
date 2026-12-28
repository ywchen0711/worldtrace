// 世界尋蹤：看實景照片／街景，在世界地圖上點出你猜的位置；猜得夠近就在自己的地圖上得到一枚榮譽點
(function () {
  const WT = window.WT, app = document.getElementById('app');
  const ROUNDS = 5;
  const RANGE = {                       // 榮譽範圍（公里）
    world: { easy: 1000, normal: 300, hard: 50 },
    home: { easy: 3, normal: 1, hard: .3 },
  };
  const RANGE_NAME = { easy: '寬鬆', normal: '普通', hard: '嚴格' };
  const SCALE = { world: 1500, home: 2.5 };   // 分數衰減距離
  const TILES = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

  // ── 本機儲存 ──
  const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 無痕模式 */ } } };
  const S = WT.S = { range: ls.get('wt-range', 'normal'), source: ls.get('wt-source', 'wiki') };
  WT.honors = () => ls.get('wt-honors', []);
  WT.addHonor = h => { const a = WT.honors(); a.push(h); ls.set('wt-honors', a); };

  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let toastT = 0;
  WT.toast = t => { const d = document.getElementById('toast'); d.textContent = t; d.className = 'on'; clearTimeout(toastT); toastT = setTimeout(() => { d.className = ''; }, 2600); };
  const fmtKm = km => km < 1 ? Math.round(km * 1000) + ' 公尺' : km < 100 ? km.toFixed(1) + ' 公里' : Math.round(km).toLocaleString() + ' 公里';
  const pinIcon = (e, size) => L.divIcon({ className: 'pin', html: e, iconSize: [size || 28, size || 28], iconAnchor: [(size || 28) / 2, (size || 28) - 2] });
  const medalIcon = mode => L.divIcon({ className: '', html: '<div class="medal' + (mode === 'home' ? ' bronze' : '') + '">★</div>', iconSize: [26, 26], iconAnchor: [13, 13] });
  function baseMap(div, opt) {
    const m = L.map(div, Object.assign({ worldCopyJump: true, minZoom: 1, zoomControl: true, attributionControl: true, tapTolerance: 20 }, opt || {}));
    L.tileLayer(TILES, { maxZoom: 18, attribution: ATTR }).addTo(m);
    // 「回到起點」：放大之後一按就回到這張地圖一開始的範圍（觸控板、iPad 都適用）
    const Reset = L.Control.extend({ options: { position: 'topleft' }, onAdd() {
      const d = L.DomUtil.create('div', 'leaflet-bar reset-ctl'), a = L.DomUtil.create('a', '', d);
      a.href = '#'; a.title = '回到整張地圖'; a.setAttribute('role', 'button'); a.textContent = '⟲';
      L.DomEvent.disableClickPropagation(d);
      L.DomEvent.on(a, 'click', e => { L.DomEvent.preventDefault(e); if (m._home) m._home(); });
      return d;
    } });
    new Reset().addTo(m);
    m._home = () => m.setView([20, 10], 1);
    return m;
  }
  const fit = m => { if (maps.includes(m) && m._container && m._container.isConnected) m.invalidateSize(); };
  // 設定地圖的「起點」並立刻前往
  const homeView = (m, fn) => { m._home = fn; fn(); };
  function nearestPlace(p) { let best = null, bd = 1e9; for (const q of WT.PLACES) { const d = WT.dist(p, { lat: q[1], lon: q[2] }); if (d < bd) { bd = d; best = q; } } return { name: best[0], d: bd }; }

  // ══════ 首頁 ══════
  function home() {
    cleanup();
    const n = WT.honors().length;
    app.innerHTML = '';
    const h = el('div', 'home');
    h.innerHTML = `<h1>🧭 世界尋蹤<small>WorldTrace</small></h1>
      <div class="tag">你會被丟到世界上某個角落，只能看著眼前的景色。<br>街上的文字、房子的樣子、路邊的植物、天空與山……都是線索。在地圖上點出你覺得的位置，猜得夠近，就能在你的地圖上插上一枚榮譽點。</div>
      <div class="modes">
        <button class="mode" data-go="world"><span class="big">🌏</span><b>環遊世界</b><span>五個地點，散布在七大洲。從台灣巷口到安地斯山城都有可能。</span></button>
        <button class="mode" data-go="home"><span class="big">🏠</span><b>我家附近</b><span>用瀏覽器的位置，在你附近十公里內出題。你真的認識你住的地方嗎？</span></button>
        <button class="mode honor" data-go="honors"><span class="big">🏅</span><b>我的榮譽地圖</b><span>${n ? `已經收集 <b style="display:inline;font-size:inherit;color:var(--gold)">${n}</b> 枚榮譽點` : '還沒有榮譽點，去玩一局吧！'}</span></button>
      </div>
      <div class="settings">
        <h3>⚙ 設定</h3>
        <div class="row"><label>榮譽範圍</label><div class="seg" data-k="range">${Object.keys(RANGE_NAME).map(k => `<button data-v="${k}" class="${S.range === k ? 'on' : ''}">${RANGE_NAME[k]}</button>`).join('')}</div>
          <span class="note" id="rangeNote"></span></div>
        <div class="row"><label>景色來源</label><div class="seg" data-k="source"><button data-v="wiki" class="${S.source === 'wiki' ? 'on' : ''}">實景照片</button><button data-v="google" class="${S.source === 'google' ? 'on' : ''}">Google 街景</button></div></div>
        <div class="row" id="keyRow" style="display:${S.source === 'google' ? 'flex' : 'none'}"><label>Google 金鑰</label><input type="text" id="gkey" placeholder="貼上你的 Google Maps API 金鑰（AIza 開頭）" value="${esc(WT.googleKey())}"><button id="saveKey">儲存</button></div>
        <div class="note">實景照片來自 Wikimedia Commons 上有拍攝座標的照片，不需要任何帳號；每一題會給你同一個地點附近的好幾張照片。<br>
        Google 街景可以 360° 轉頭、沿著街道走，但要用你自己的 Google Maps API 金鑰（在 Google Cloud 開啟「Maps JavaScript API」，每月有免費額度）。金鑰只存在這台裝置的瀏覽器裡。</div>
      </div>`;
    app.appendChild(h);
    const note = () => { h.querySelector('#rangeNote').textContent = `環遊世界：${fmtKm(RANGE.world[S.range])} 內　我家附近：${fmtKm(RANGE.home[S.range])} 內`; };
    note();
    h.addEventListener('click', e => {
      const go = e.target.closest('[data-go]');
      if (go) { const g = go.dataset.go; if (g === 'honors') location.hash = '#honors'; else location.hash = '#play/' + g; return; }
      const b = e.target.closest('.seg button');
      if (b) {
        const k = b.parentNode.dataset.k; S[k] = b.dataset.v; ls.set('wt-' + k, S[k]);
        b.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
        if (k === 'range') note();
        if (k === 'source') h.querySelector('#keyRow').style.display = S.source === 'google' ? 'flex' : 'none';
      }
      if (e.target.id === 'saveKey') { try { localStorage.setItem('wt-gkey', h.querySelector('#gkey').value.trim()); } catch (er) { /* 略 */ } WT.toast('已儲存金鑰'); }
    });
  }

  // ══════ 一局遊戲 ══════
  let game = null, maps = [];
  function cleanup() { maps.forEach(m => { try { m.remove(); } catch (e) { /* 已移除 */ } }); maps = []; if (game) game.dead = true; game = null; }

  async function getCenter(mode) {
    if (mode === 'world') { const q = WT.PLACES[(Math.random() * WT.PLACES.length) | 0]; return { lat: q[1], lon: q[2], spread: q[3] }; }
    return { lat: game.home.lat, lon: game.home.lon, spread: 9 };
  }
  async function makeRound(mode) {
    const useG = S.source === 'google' && WT.googleKey();
    for (let k = 0; k < 10; k++) {
      const c = await getCenter(mode);
      let r = null;
      try { r = useG ? await WT.googleRound(c, c.spread) : await WT.wikiRound(c, c.spread); }
      catch (e) { if (useG) { WT.toast('Google 街景失敗：' + e.message + '，改用實景照片'); S.source = 'wiki'; } else if (k >= 6) throw e; }
      if (r) { if (r.photos) await new Promise(res => { const im = new Image(); im.onload = im.onerror = res; im.src = r.photos[0].url; setTimeout(res, 8000); }); return r; }
    }
    throw new Error('找不到可以出題的地點');
  }
  function locate() {
    return new Promise((res, rej) => {
      if (!navigator.geolocation) return rej(new Error('這個瀏覽器不能取得位置'));
      navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lon: p.coords.longitude }), e => rej(new Error(e.code === 1 ? '沒有允許取得位置' : '取得位置失敗')), { timeout: 15000, maximumAge: 600000 });
    });
  }

  async function play(mode) {
    cleanup();
    game = { mode, round: 0, total: 0, results: [], next: null, home: null };
    const g = game;
    app.innerHTML = '';
    const root = el('div', 'play'); app.appendChild(root);
    const load = el('div', 'loading', '<div class="spin"></div><div class="msg">' + (mode === 'home' ? '正在取得你的位置…' : '正在挑選地點…') + '</div>'); root.appendChild(load);
    if (mode === 'home') {
      try { g.home = WT._fakeHome || await locate(); }
      catch (e) { load.querySelector('.msg').innerHTML = esc(e.message) + '<br><br><button onclick="location.hash=\'#home\'">回首頁</button>'; load.querySelector('.spin').remove(); return; }
      load.querySelector('.msg').textContent = '正在你附近挑選地點…';
    }
    g.next = makeRound(mode);
    nextRound(root);
  }

  async function nextRound(root) {
    const g = game; if (!g || g.dead) return;
    // 上一題的地圖先好好收掉，免得它的動畫還在跑
    maps.forEach(m => { try { m.stop(); m.remove(); } catch (e) { /* 已移除 */ } }); maps = [];
    root.innerHTML = '';
    const load = el('div', 'loading', '<div class="spin"></div><div class="msg">正在前往第 ' + (g.round + 1) + ' 個地點…</div>'); root.appendChild(load);
    let r;
    try { r = await g.next; } catch (e) { load.querySelector('.msg').innerHTML = '出題失敗：' + esc(e.message) + '<br><br><button id="retry">再試一次</button> <button onclick="location.hash=\'#home\'">回首頁</button>'; load.querySelector('#retry').onclick = () => { g.next = makeRound(g.mode); nextRound(root); }; return; }
    if (g.dead) return;
    g.round++; g.cur = r;
    g.next = g.round < ROUNDS ? makeRound(g.mode) : null;   // 背景先準備下一題
    root.innerHTML = '';
    const view = el('div', 'view'); root.appendChild(view);
    const gs = el('div', 'guess'), md = el('div', 'map'), btns = el('div', 'btns'), size = el('button', 'size', '⤢ 放大'), btn = el('button', 'go', '📍 就是這裡！'); btn.disabled = true;
    if (r.kind === 'google') {
      const pd = el('div', 'pano'); view.appendChild(pd);
      new google.maps.StreetViewPanorama(pd, { pano: r.pano, addressControl: false, showRoadLabels: false, fullscreenControl: false, motionTracking: false, motionTrackingControl: false, zoomControl: true, linksControl: true, clickToGo: true, panControl: false });
    } else {
      const blur = el('div', 'blur'), img = el('img', 'main'); img.alt = ''; img.draggable = false;
      view.appendChild(blur); view.appendChild(img);
      const strip = el('div', 'strip', r.photos.length > 1 ? '<span class="lab">附近的景色</span>' : '');
      let show = i => { img.style.opacity = 0; const u = r.photos[i].url; const im = new Image(); im.onload = () => { img.src = u; blur.style.backgroundImage = `url("${u}")`; img.style.opacity = 1; }; im.src = u; strip.querySelectorAll('img').forEach((t, j) => t.classList.toggle('on', j === i)); g.photo = i; };
      if (r.photos.length > 1) r.photos.forEach((p, i) => { const t = el('img'); t.src = p.url; t.alt = ''; t.onclick = () => show(i); strip.appendChild(t); });
      view.appendChild(strip);
      const unz = el('button', 'unzoom', '⟲ 復原照片'); view.appendChild(unz);
      const hint = el('div', 'hint', r.photos.length > 1 ? '兩指放大・雙擊放大／復原・左右滑動換一張' : '兩指放大・雙擊放大／復原'); view.appendChild(hint);
      setTimeout(() => { hint.style.opacity = 0; }, 3500);
      const zoom = photoZoom(view, img, d => show((g.photo + (d > 0 ? 1 : r.photos.length - 1)) % r.photos.length), () => gs.classList.remove('big'));
      unz.onclick = e => { e.stopPropagation(); zoom.reset(); };
      const show0 = show; show = i => { zoom.reset(true); show0(i); };
      show(0);
      g.keys = e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') show((g.photo + (e.key === 'ArrowRight' ? 1 : r.photos.length - 1)) % r.photos.length); };
    }
    const top = el('div', 'top', `<button onclick="location.hash='#home'">✕</button><span class="chip"><small>地點</small>${g.round} / ${ROUNDS}</span><span class="chip"><small>分數</small>${g.total.toLocaleString()}</span><span class="sp"></span><span class="chip"><small>🏅 範圍</small>${fmtKm(RANGE[g.mode][S.range])}</span>`);
    root.appendChild(top);
    btns.appendChild(size); btns.appendChild(btn); gs.appendChild(md); gs.appendChild(btns); root.appendChild(gs);
    const m = baseMap(md); maps.push(m);
    if (g.mode === 'home') homeView(m, () => m.setView([g.home.lat, g.home.lon], 12)); else homeView(m, () => m.setView([20, 10], 1));
    // 放大／縮小猜測地圖（觸控裝置沒有「滑鼠移上去」，所以用按鈕）
    const sizeLabel = () => { size.textContent = gs.classList.contains('big') ? '⤡ 縮小' : '⤢ 放大'; };
    size.onclick = () => { gs.classList.toggle('big'); sizeLabel(); };
    new MutationObserver(sizeLabel).observe(gs, { attributes: true, attributeFilter: ['class'] });
    let mk = null;
    m.on('click', e => { const p = e.latlng.wrap(); g.guess = { lat: p.lat, lon: p.lng }; if (mk) mk.setLatLng(p); else mk = L.marker(p, { icon: pinIcon('📍') }).addTo(m); btn.disabled = false; });
    setTimeout(() => fit(m), 250); gs.addEventListener('transitionend', () => fit(m));
    btn.onclick = () => reveal(root);
    WT._round = { truth: { lat: r.lat, lon: r.lon }, map: m, guessAt: (lat, lon) => m.fire('click', { latlng: L.latLng(lat, lon) }), submit: () => btn.click() };
  }

  function reveal(root) {
    const g = game, r = g.cur, truth = { lat: r.lat, lon: r.lon }, d = WT.dist(g.guess, truth);
    const range = RANGE[g.mode][S.range], score = Math.round(5000 * Math.exp(-d / SCALE[g.mode])), honor = d <= range;
    g.total += score;
    const place = g.mode === 'home' ? '你家附近' : nearestPlace(truth).name + (nearestPlace(truth).d > 30 ? ' 一帶' : ' 附近');
    const res = { round: g.round, d, score, honor, place, truth, guess: g.guess };
    g.results.push(res);
    if (honor) WT.addHonor({ lat: truth.lat, lon: truth.lon, glat: g.guess.lat, glon: g.guess.lon, d, place, mode: g.mode, range: S.range, img: r.photos ? r.photos[g.photo || 0].url : null, page: r.photos ? r.photos[g.photo || 0].page : null, at: Date.now() });
    const ov = el('div', 'result'), md = el('div', 'map'); ov.appendChild(md);
    const p0 = r.photos ? r.photos[g.photo || 0] : null;
    const bar = el('div', 'bar', `<div class="num">${fmtKm(d)}<small>距離真正的地點</small></div><div class="num">+${score.toLocaleString()}<small>分數</small></div>
      <div>${honor ? `<div class="honor pop-in">🏅 獲得榮譽點！</div><div class="note">已經插在你的榮譽地圖上（${esc(place)}）</div>` : `<div class="miss">差一點！要在 ${fmtKm(range)} 內才有榮譽點</div><div class="note">答案：${esc(place)}</div>`}</div>
      <div class="credit">${p0 ? `照片：<a href="${esc(p0.page)}" target="_blank" rel="noopener">${esc(p0.title)}</a>（Wikimedia Commons）` : 'Google 街景'}</div>
      <span class="sp"></span><button class="go" id="nx">${g.round < ROUNDS ? '下一個地點 ▶' : '看總成績'}</button>`);
    ov.appendChild(bar); root.appendChild(ov);
    root.querySelector('.guess').style.display = 'none';
    const m = baseMap(md); maps.push(m);
    const a = L.latLng(g.guess.lat, g.guess.lon), b = L.latLng(truth.lat, truth.lon);
    let bb = b.lng; while (bb - a.lng > 180) bb -= 360; while (a.lng - bb > 180) bb += 360;   // 線走比較短的那一邊
    const b2 = L.latLng(truth.lat, bb);
    L.marker(a, { icon: pinIcon('📍') }).addTo(m).bindTooltip('你猜的', { permanent: true, direction: 'top', offset: [0, -24] });
    L.marker(b2, { icon: honor ? medalIcon(g.mode) : pinIcon('🚩') }).addTo(m).bindTooltip('真正的地點', { permanent: true, direction: 'top', offset: [0, -24] });
    L.polyline([a, b2], { color: '#c0634f', weight: 3, dashArray: '8 8' }).addTo(m);
    if (honor) L.circle(b2, { radius: range * 1000, color: '#d9b45a', weight: 1, fillOpacity: .08 }).addTo(m);
    homeView(m, () => m.fitBounds(L.latLngBounds([a, b2]).pad(.35), { maxZoom: g.mode === 'home' ? 15 : 9 }));
    setTimeout(() => fit(m), 200);
    ov.querySelector('#nx').onclick = () => { if (g.round < ROUNDS) nextRound(root); else summary(); };
    WT._lastResult = res;
  }

  function summary() {
    const g = game, got = g.results.filter(r => r.honor).length;
    const s = el('div', 'summary', `<div class="card"><h2>${g.mode === 'home' ? '🏠 我家附近' : '🌏 環遊世界'}　總成績</h2>
      <div class="num" style="font-size:44px;font-weight:900">${g.total.toLocaleString()}<span style="font-size:16px;color:var(--dim)"> / ${(5000 * ROUNDS).toLocaleString()}</span></div>
      <div class="honor" style="color:var(--gold);font-size:20px;margin-top:6px">${got ? `這局得到 ${got} 枚榮譽點 🏅` : '這局沒有榮譽點，再接再厲！'}</div>
      <div class="rounds">${g.results.map(r => `${r.honor ? '🏅' : '・'} 第 ${r.round} 題　${esc(r.place)}　差 ${fmtKm(r.d)}　+${r.score}`).join('<br>')}</div>
      <button class="go" id="again">再玩一局</button> <button class="gold" id="hon">看榮譽地圖</button> <button onclick="location.hash='#home'">首頁</button></div>`);
    document.body.appendChild(s);
    const close = () => s.remove();
    s.querySelector('#again').onclick = () => { close(); play(g.mode); };
    s.querySelector('#hon').onclick = () => { close(); location.hash = '#honors'; };
    s.querySelectorAll('button').forEach(b => b.addEventListener('click', close));
  }

  // ══════ 榮譽地圖 ══════
  function honors() {
    cleanup();
    const list = WT.honors().slice().reverse();
    app.innerHTML = '';
    const root = el('div', 'honors'), md = el('div', 'map'), side = el('aside');
    const w = list.filter(h => h.mode !== 'home').length;
    side.innerHTML = `<header><h2>🏅 我的榮譽地圖</h2><div class="note">共 ${list.length} 枚：環遊世界 ${w}、我家附近 ${list.length - w}</div></header><div class="list"></div>
      <footer><button onclick="location.hash='#home'">← 首頁</button><button class="go" onclick="location.hash='#play/world'">再去探險</button><span style="flex:1"></span><button id="clr" title="清除全部">🗑</button></footer>`;
    root.appendChild(md); root.appendChild(side); app.appendChild(root);
    const m = baseMap(md); maps.push(m); homeView(m, () => m.setView([22, 20], 2));
    const lb = side.querySelector('.list'), pts = [];
    if (!list.length) lb.innerHTML = '<div class="note" style="padding:18px">還沒有榮譽點。猜得夠近，就會在這張地圖上插上一枚。</div>';
    list.forEach(h => {
      const ll = L.latLng(h.lat, h.lon); pts.push(ll);
      const date = new Date(h.at).toLocaleDateString('zh-TW');
      const mk = L.marker(ll, { icon: medalIcon(h.mode) }).addTo(m).bindPopup(`${h.img ? `<img src="${esc(h.img)}" alt="">` : ''}<b>${esc(h.place)}</b><br>差 ${fmtKm(h.d)}・${RANGE_NAME[h.range] || ''}・${date}${h.page ? `<br><a href="${esc(h.page)}" target="_blank" rel="noopener">照片來源</a>` : ''}`);
      const it = el('div', 'item', `${h.img ? `<img src="${esc(h.img)}" alt="" loading="lazy">` : '<img alt="">'}<div><b>${esc(h.place)}</b><small>${h.mode === 'home' ? '🏠' : '🌏'} 差 ${fmtKm(h.d)}・${date}</small></div>`);
      it.onclick = () => { m.flyTo(ll, Math.max(m.getZoom(), h.mode === 'home' ? 13 : 6)); mk.openPopup(); };
      lb.appendChild(it);
    });
    if (pts.length > 1) homeView(m, () => m.fitBounds(L.latLngBounds(pts).pad(.3), { maxZoom: 6 })); else if (pts.length) homeView(m, () => m.setView(pts[0], 5));
    side.querySelector('#clr').onclick = () => { if (list.length && confirm('確定要清除全部 ' + list.length + ' 枚榮譽點嗎？')) { ls.set('wt-honors', []); honors(); } };
  }

  // ══════ 照片：兩指縮放、拖曳、雙擊、滑動換張、滾輪 ══════
  function photoZoom(view, img, swipe, onTap) {
    let s = 1, tx = 0, ty = 0, start = null, lastTap = 0, moved = false;
    const pts = new Map();
    const apply = (anim) => { img.style.transition = anim ? 'transform .2s, opacity .25s' : 'opacity .25s'; img.style.transform = `translate(${tx}px,${ty}px) scale(${s})`; view.classList.toggle('zoomed', s > 1.01); };
    const clamp = () => { const w = view.clientWidth, h = view.clientHeight; s = Math.min(6, Math.max(1, s)); if (s <= 1.01) { s = 1; tx = 0; ty = 0; return; } tx = Math.min(0, Math.max(w - w * s, tx)); ty = Math.min(0, Math.max(h - h * s, ty)); };
    const zoomAt = (x, y, ns) => { const r = view.getBoundingClientRect(), px = x - r.left, py = y - r.top; tx = px - (px - tx) * ns / s; ty = py - (py - ty) * ns / s; s = ns; clamp(); };
    const ui = e => e.target.closest('.strip, .unzoom, .guess, .top');
    view.addEventListener('pointerdown', e => {
      if (ui(e)) return;
      view.setPointerCapture && view.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = false;
      if (pts.size === 1) start = { x: e.clientX, y: e.clientY, tx, ty, t: Date.now() };
      if (pts.size === 2) { const [a, b] = [...pts.values()]; start = { d: Math.hypot(a.x - b.x, a.y - b.y), s, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, tx, ty }; }
    });
    view.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId) || !start) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size >= 2 && start.d) {
        const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
        s = start.s; tx = start.tx + (cx - start.cx); ty = start.ty + (cy - start.cy);
        zoomAt(cx, cy, start.s * d / start.d); moved = true; apply(false);
      } else if (pts.size === 1 && !start.d) {
        const dx = e.clientX - start.x, dy = e.clientY - start.y;
        if (Math.abs(dx) + Math.abs(dy) > 8) moved = true;
        if (s > 1) { tx = start.tx + dx; ty = start.ty + dy; clamp(); apply(false); }
      }
    });
    const end = e => {
      if (!pts.has(e.pointerId)) return;
      const p = pts.get(e.pointerId); pts.delete(e.pointerId);
      if (pts.size === 1) { const [q] = [...pts.values()]; start = { x: q.x, y: q.y, tx, ty, t: Date.now() }; return; }   // 兩指放開一指：繼續拖曳
      if (pts.size) return;
      const st = start; start = null;
      if (!st || st.d) return;
      const dx = p.x - st.x, dy = p.y - st.y;
      if (s === 1 && moved && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - st.t < 700) { swipe(dx < 0 ? 1 : -1); return; }
      if (moved) return;
      const now = Date.now();
      if (now - lastTap < 320) { lastTap = 0; if (s > 1) reset(); else { zoomAt(p.x, p.y, 2.5); apply(true); } return; }
      lastTap = now;
      onTap();
    };
    view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
    view.addEventListener('wheel', e => { if (ui(e)) return; e.preventDefault(); zoomAt(e.clientX, e.clientY, s * Math.exp(-e.deltaY * 0.0015)); apply(false); }, { passive: false });
    const reset = (quiet) => { s = 1; tx = 0; ty = 0; apply(!quiet); };
    return { reset };
  }
  // iPad／iPhone 的 Safari：不讓整個頁面被兩指放大或雙擊放大（地圖和照片各自有自己的縮放）
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(t => document.addEventListener(t, e => e.preventDefault(), { passive: false }));
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 && !e.target.closest('.leaflet-container, .view')) e.preventDefault(); }, { passive: false });

  // ══════ 路由 ══════
  function route() {
    const h = location.hash.slice(1), [p, a] = h.split('/');
    document.querySelectorAll('.summary').forEach(x => x.remove());
    if (p === 'play' && (a === 'world' || a === 'home')) play(a);
    else if (p === 'honors') honors();
    else home();
  }
  window.addEventListener('hashchange', route);
  document.addEventListener('keydown', e => { if (game && game.keys && !document.querySelector('.result')) game.keys(e); });
  route();
})();
