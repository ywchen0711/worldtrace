// 題目來源：
//   wiki   ：Wikimedia Commons 有座標的實景照片（免金鑰）。一題會拿同一地點附近的幾張照片，讓玩家「四處看看」
//   google ：Google 街景（玩家在設定裡貼上自己的 Google Maps API 金鑰才會用）
(function () {
  const WT = window.WT;
  const R = 6371;
  WT.dist = function (a, b) {          // 兩點距離（公里）
    const t = Math.PI / 180, dLat = (b.lat - a.lat) * t, dLon = (b.lon - a.lon) * t;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  WT.offset = function (p, km) {       // 往隨機方向移動最多 km 公里
    const d = Math.sqrt(Math.random()) * km, a = Math.random() * Math.PI * 2;
    return { lat: p.lat + d / 111 * Math.cos(a), lon: p.lon + d / (111 * Math.max(.2, Math.cos(p.lat * Math.PI / 180))) * Math.sin(a) };
  };

  // ── Wikimedia Commons ──
  const API = 'https://commons.wikimedia.org/w/api.php';
  // 這些多半不是實景（地圖、標誌、文件、室內、畫作……），或是一看標題形狀就太好猜
  const BAD = /\b(map|maps|karte|carte|mapa|plan|logo|flag|coat of arms|wappen|blason|escudo|diagram|chart|scan|document|seal|signature|portrait|painting|drawing|museum|interior|inside|stamp|coin|banknote|poster|screenshot|aerial|satellite|food|dish|insect|butterfly|bird|flower|specimen|label|sign|menu|ticket|book|page|archive|arquivo|archivo|archiv|letter|manuscript|carta|oficio|record|exhibit|exhibition|showcase|vitrine|close up|closeup|macro)\b/i;
  const GOOD = /\b(panoramio|geograph|streetview|street view|lane|alley|neighbou?rhood|district|quarter|suburb|park|lake|coast|hill|countryside|rural|road|highway|crossing|intersection|building|buildings|houses|cityscape|townscape|seen from|looking|view of|vista|street|road|avenue|square|plaza|town|village|city|view|panorama|skyline|market|bridge|harbou?r|port|beach|river|mountain|valley|landscape|rue|strasse|straße|calle|rua|via|piazza|platz|plein|centro|downtown|old town|temple|church|station)\b/i;
  async function geo(p, radius, limit) {
    const q = new URLSearchParams({
      action: 'query', format: 'json', origin: '*', generator: 'geosearch', ggscoord: p.lat.toFixed(5) + '|' + p.lon.toFixed(5),
      ggsradius: String(Math.round(Math.min(10000, radius))), ggslimit: String(limit || 50), ggsnamespace: '6', colimit: 'max',
      prop: 'imageinfo|coordinates', iiprop: 'url|mime|size', iiurlwidth: '1600',
    });
    const r = await fetch(API + '?' + q); if (!r.ok) throw new Error('wiki ' + r.status);
    const j = await r.json(), out = [];
    for (const pg of Object.values((j.query && j.query.pages) || {})) {
      const ii = pg.imageinfo && pg.imageinfo[0], c = pg.coordinates && pg.coordinates[0];
      if (!ii || !c || ii.mime !== 'image/jpeg' || ii.width < 1000 || ii.height < 500 || ii.width / ii.height < 1.25 || ii.width / ii.height > 3.2) continue;
      if (BAD.test(pg.title.replace(/[_\-.]/g, ' '))) continue;
      out.push({ lat: c.lat, lon: c.lon, url: ii.thumburl || ii.url, page: ii.descriptionurl, title: pg.title.replace(/^File:/, '').replace(/\.jpe?g$/i, '') });
    }
    return out;
  }
  WT.wikiRound = async function (center, spread) {
    for (let k = 0; k < 4; k++) {
      const p = WT.offset(center, spread * (k < 2 ? 1 : .4));
      let list; try { list = await geo(p, 10000, 50); } catch (e) { if (k > 4) throw e; continue; }
      if (!list.length) continue;
      // 標題像街景、風景的優先（標題本身不會給玩家看）
      const good = list.filter(x => GOOD.test(x.title.replace(/[_\-.]/g, ' ')));
      if (!good.length) continue;                     // 這一帶沒有像街景的照片：換個地方
      const c = good[(Math.random() * good.length) | 0];
      let near; try { near = await geo(c, 900, 60); } catch (e) { near = []; }
      near = near.filter(x => GOOD.test(x.title.replace(/[_\-.]/g, ' ')) || WT.dist(c, x) < .25);   // 附近的照片也要像街景
      const seen = new Set([c.url]), photos = [c];
      near.map(x => Object.assign(x, { d: WT.dist(c, x) })).sort((a, b) => a.d - b.d).forEach(x => { if (photos.length < 6 && !seen.has(x.url)) { seen.add(x.url); photos.push(x); } });
      return { kind: 'wiki', lat: c.lat, lon: c.lon, photos };
    }
    return null;
  };

  // ── Google 街景 ──
  let gReady = null;
  WT.googleKey = () => { try { return localStorage.getItem('wt-gkey') || ''; } catch (e) { return ''; } };
  WT.loadGoogle = function (key) {
    if (gReady) return gReady;
    gReady = new Promise((res, rej) => {
      window.__wtGoogle = () => res(window.google);
      window.gm_authFailure = () => { gReady = null; rej(new Error('金鑰無效或沒有開啟 Maps JavaScript API')); };
      const s = document.createElement('script');
      s.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(key) + '&v=weekly&callback=__wtGoogle';
      s.onerror = () => { gReady = null; rej(new Error('載入 Google 地圖失敗')); };
      document.head.appendChild(s);
    });
    return gReady;
  };
  WT.googleRound = async function (center, spread) {
    const g = await WT.loadGoogle(WT.googleKey()), sv = new g.maps.StreetViewService();
    for (let k = 0; k < 10; k++) {
      const p = WT.offset(center, spread);
      try {
        const r = await sv.getPanorama({ location: { lat: p.lat, lng: p.lon }, radius: Math.max(500, spread * 400), source: g.maps.StreetViewSource.OUTDOOR, preference: g.maps.StreetViewPreference.NEAREST });
        const ll = r.data.location.latLng;
        return { kind: 'google', lat: ll.lat(), lon: ll.lng(), pano: r.data.location.pano };
      } catch (e) { /* 這附近沒有街景，換一個點 */ }
    }
    return null;
  };
})();
