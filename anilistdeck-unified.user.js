// ==UserScript==
// @name         AniList Deck – Unified (Overview + Lists + Favorites + Stats)
// @namespace    anilist.co
// @match        https://anilist.co/*
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      awc.moe
// @connect      api.awc.moe
// @version      1.0
// ==/UserScript==
(() => {
  const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
  const inFrame = window.top !== window;
  document.documentElement.dataset.aeroJs = '3.6';

  const clean = el => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function syncNavHeight() {
    const h = document.querySelector('#nav')?.offsetHeight;
    if (h && h >= 50) document.documentElement.style.setProperty('--af-topnav', h + 'px');
  }
  syncNavHeight();
  window.addEventListener('resize', syncNavHeight);

  function ensureStageBg() {
    if (inFrame || document.getElementById('af-stage-bg')) return;
    const bg = document.createElement('div');
    bg.id = 'af-stage-bg';
    document.body.appendChild(bg);
  }
  ensureStageBg();
  document.head.appendChild(Object.assign(document.createElement('link'), {
    rel: 'stylesheet',
    href: 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;600;700&family=Gaegu:wght@400;700&family=Inter:wght@400;600;700&family=Mali:wght@400;600;700&family=Patrick+Hand&family=Roboto:wght@400;500;700&family=Yomogi&display=swap'
  }));

  /* =========================================================================
     AWC (ANIME WATCHING CLUB) STATS FETCHER
     ========================================================================= */
  const awcCache = new Map();
  const gmGet = url => new Promise(resolve => {
    if (typeof GM_xmlhttpRequest !== 'function') return resolve(null);
    GM_xmlhttpRequest({
      method: 'GET',
      url,
      headers: { accept: 'application/json,text/html,*/*' },
      onload: res => resolve(res.status === 200 ? res.responseText : null),
      onerror: () => resolve(null)
    });
  });

  function extractAwcStats(raw, username) {
    if (!raw) return null;
    const uEsc = username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const objRe = new RegExp(`\\{"name"\\s*:\\s*"${uEsc}"[^}]*\\}`, 'i');
    const hit = raw.match(objRe)?.[0];
    if (hit) {
      try {
        const d = JSON.parse(hit);
        return {
          pos: d.place != null ? `#${d.place}` : '—',
          pts: d.points != null ? `${d.points} pts` : '0 pts',
          rank: d.rank || 'Challenger'
        };
      } catch {}
    }
    return null;
  }

  function fetchAwc(username) {
    const key = username.toLowerCase();
    if (awcCache.has(key)) return awcCache.get(key);
    const enc = encodeURIComponent(username);
    const urls = [
      `https://awc.moe/api/challenger/${enc}`,
      `https://awc.moe/api/v1/challenger/${enc}`,
      `https://api.awc.moe/challenger/${enc}`,
      `https://awc.moe/challenger/${enc}`
    ];
    const p = (async () => {
      for (const u of urls) {
        const raw = await gmGet(u);
        const parsed = extractAwcStats(raw, username);
        if (parsed) return parsed;
      }
      return null;
    })();
    awcCache.set(key, p);
    return p;
  }

  /* =========================================================================
     SHARED STUDIO LOGO PIPELINE
     ========================================================================= */
  const MY_LOGOS = {};
  const logoCache = (() => { try { return JSON.parse(localStorage.getItem('af-logos')) || {}; } catch { return {}; } })();
  const logoRequests = new Map();
  const same = (a, b) => a.toLowerCase().replace(/[^a-z0-9]/g, '') === b.toLowerCase().replace(/[^a-z0-9]/g, '');
  const getJson = url => fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });

  async function fromWikidata(name) {
    const api = 'https://www.wikidata.org/w/api.php?format=json&origin=*&';
    const hits = (await getJson(api + 'action=wbsearchentities&language=en&type=item&limit=7&search=' + encodeURIComponent(name))).search
      .filter(h => /studio|animation|anime|company/i.test(h.description ?? ''));
    if (!hits.length) return '';
    const found = (await getJson(api + 'action=wbgetentities&props=claims&ids=' + hits.map(h => h.id).join('|'))).entities;
    const file = hits.map(h => found[h.id]?.claims?.P154?.[0]?.mainsnak?.datavalue?.value).find(Boolean);
    return file ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=300` : '';
  }
  async function fromJikanProducer(name) {
    const hits = (await getJson('https://api.jikan.moe/v4/producers?limit=5&q=' + encodeURIComponent(name))).data;
    const url = hits.find(p => p.titles.some(t => same(t.title, name)))?.images?.jpg?.image_url ?? '';
    return /company_no_picture|questionmark/.test(url) ? '' : url;
  }
  async function findStudioLogo(name) {
    if (MY_LOGOS[name]) return MY_LOGOS[name];
    if (logoCache[name]) return logoCache[name];
    let url = '';
    for (const fn of [() => fromWikidata(name), () => fromJikanProducer(name)]) {
      try { url = await fn(); } catch {}
      if (url) break;
    }
    if (url) { logoCache[name] = url; try { localStorage.setItem('af-logos', JSON.stringify(logoCache)); } catch {} }
    return url;
  }
  function getStudioLogo(name) {
    if (!logoRequests.has(name)) logoRequests.set(name, findStudioLogo(name));
    return logoRequests.get(name);
  }

  /* =========================================================================
     PART 1: SETTINGS, PALETTES & OVERVIEW DECK
     ========================================================================= */
  const store = {
    get: (k, d) => { try { return localStorage.getItem('af-' + k) ?? d; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem('af-' + k, v); } catch { alert('Too large to save; it will reset on refresh.'); } }
  };
  let currentPhoto = store.get('photo', '');
  function applySettings(photo = currentPhoto) {
    currentPhoto = photo;
    const r = document.documentElement;
    r.dataset.afPalette = store.get('palette', 'orange');
    r.dataset.afFont = store.get('font', 'default');
    r.dataset.afHasPhoto = photo ? '1' : '0';
    const op = Number(store.get('cardOpacity', '96'));
    r.style.setProperty('--af-card-alpha', (Math.max(0, Math.min(100, isNaN(op) ? 96 : op)) / 100).toFixed(2));
    r.style.setProperty('--af-photo', photo ? `url("${photo.replace(/"/g, '%22')}")` : 'none');
    r.style.setProperty('--af-blur', store.get('blur', '8') + 'px');
  }
  applySettings();
  window.addEventListener('storage', ev => {
    if (ev.key?.startsWith('af-')) applySettings(store.get('photo', ''));
  });

  function syncProfileHead() {
    const av = document.querySelector('.user .header-wrap img.avatar');
    const nm = document.querySelector('.user .header-wrap h1.name');
    if (!av || !nm) return;
    let head = document.querySelector('.af-sb-head');
    if (!head) {
      head = document.createElement('div');
      head.className = 'af-sb-head';
      head.innerHTML = `<div class="af-av-wrap">
          <div class="af-av-flip" title="Click for AWC stats">
            <div class="af-av-inner">
              <div class="af-av-front"><img></div>
              <div class="af-av-back"><span class="af-awc-none">Loading…</span></div>
            </div>
          </div>
          <a class="af-awc-btn" target="_blank" rel="noopener" title="Open AWC.moe profile">
            <svg viewBox="0 0 24 24"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
          </a>
        </div><h1></h1>`;
      head.querySelector('.af-av-flip').addEventListener('click', async function () {
        const flipped = this.classList.toggle('flipped');
        if (!flipped) return;
        const uname = head.querySelector('h1')?.textContent?.trim();
        const back = this.querySelector('.af-av-back');
        if (!uname || this.dataset.awcLoaded === uname) return;
        back.innerHTML = '<span class="af-awc-none">Loading…</span>';
        const stats = await fetchAwc(uname);
        this.dataset.awcLoaded = uname;
        back.innerHTML = stats
          ? `<span class="af-awc-rank">${esc(stats.rank)}</span><span class="af-awc-pos">${esc(stats.pos)}</span><span class="af-awc-pts">${esc(stats.pts)}</span>`
          : '<span class="af-awc-none">NO AWC PROFILE</span>';
      });
      document.body.appendChild(head);
    }
    const img = head.querySelector('.af-av-front img'), h1 = head.querySelector('h1'), awcBtn = head.querySelector('.af-awc-btn');
    if (av.src && img.src !== av.src) img.src = av.src;
    const nameTxt = clean(nm);
    if (nameTxt && h1.textContent !== nameTxt) {
      h1.textContent = nameTxt;
      if (awcBtn) awcBtn.href = `https://awc.moe/challenger/${encodeURIComponent(nameTxt)}`;
      const flip = head.querySelector('.af-av-flip');
      flip.classList.remove('flipped');
      delete flip.dataset.awcLoaded;
      flip.dataset.awcLoaded = nameTxt;
      fetchAwc(nameTxt).then(stats => {
        if (flip.dataset.awcLoaded !== nameTxt) return;
        flip.querySelector('.af-av-back').innerHTML = stats
          ? `<span class="af-awc-rank">${esc(stats.rank)}</span><span class="af-awc-pos">${esc(stats.pos)}</span><span class="af-awc-pts">${esc(stats.pts)}</span>`
          : '<span class="af-awc-none">NO AWC PROFILE</span>';
      });
      if (document.documentElement.dataset.afSbOut === '1') {
        requestAnimationFrame(() => delete document.documentElement.dataset.afSbOut);
      }
    }

    const bio = document.querySelector('.user .overview [data-af="bio"]');
    if (bio && !head.contains(bio)) {
      head.querySelectorAll('[data-af="bio"]').forEach(old => old.remove());
      head.appendChild(bio);
    }

    const h = head.offsetHeight;
    if (h > 100) document.documentElement.style.setProperty('--af-sb-top', h + 'px');
  }

  function kind(el) {
    const text = clean(el);
    if (el.matches('.about') || el.querySelector('.about')) return 'bio';
    if (/^activity history/i.test(text) || el.querySelector('.activity-history')) return 'history';
    if (/^genre overview/i.test(text)) return 'genres';
    if (/total (anime|manga)/i.test(text)) return 'stats';
    if (el.querySelector('.favourite') || /^(anime|manga|characters|staff|studios)\b/i.test(text)) return 'favs';
    return null;
  }

  function fitHistory(panel) {
    panel.querySelectorAll(':scope > :not(.section-header)').forEach(box => {
      if (box.scrollWidth <= box.clientWidth + 1) return;
      const current = parseFloat(box.style.zoom) || 1;
      box.style.zoom = (current * box.clientWidth / box.scrollWidth * 0.96).toFixed(3);
    });
  }

  function decorateGenrePie() {
    const panel = document.querySelector('.user .overview [data-af="genres"]');
    if (!panel || panel.querySelector('.af-genre-pie')) return;
    const box = panel.querySelector(':scope > :not(.section-header)');
    if (!box) return;
    const genreEls = [...box.querySelectorAll('.genre')];
    if (!genreEls.length) return;

    const FALLBACK = ['#68d639', '#02a9ff', '#9256f3', '#f779a4', '#e85d75', '#f79a63'];
    const items = genreEls.map((el, i) => {
      const nameEl = el.querySelector('.name');
      const amtEl = el.querySelector('.amount');
      const name = clean(nameEl) || `Genre ${i + 1}`;
      const count = parseInt(clean(amtEl).replace(/[^0-9]/g, ''), 10) || 0;
      const bg = nameEl ? getComputedStyle(nameEl).backgroundColor : '';
      const color = (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') ? bg : FALLBACK[i % FALLBACK.length];
      return { name, count, color };
    }).filter(x => x.count > 0);
    if (!items.length) return;

    const total = items.reduce((s, x) => s + x.count, 0);
    const R = 42, C = 2 * Math.PI * R;
    let offset = 0;
    const arcs = items.map((it, i) => {
      const len = (it.count / total) * C;
      const arc = `<circle class="af-g-slice" data-idx="${i}" cx="56" cy="56" r="${R}" fill="none" stroke="${it.color}" stroke-width="18" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"><title>${esc(it.name)}: ${it.count}</title></circle>`;
      offset += len;
      return arc;
    }).join('');

    const pie = document.createElement('div');
    pie.className = 'af-genre-pie';
    pie.innerHTML = `<svg viewBox="0 0 112 112">${arcs}</svg><div class="af-genre-legend">${items.map((it, i) =>
      `<div class="af-genre-row" data-idx="${i}"><span class="af-genre-dot" style="background:${it.color}"></span><span class="af-genre-name">${esc(it.name)}</span><span class="af-genre-cnt">${it.count}</span></div>`
    ).join('')}</div>`;
    pie.addEventListener('mouseover', ev => {
      const row = ev.target.closest?.('.af-genre-row');
      if (row) pie.querySelector(`.af-g-slice[data-idx="${row.dataset.idx}"]`)?.classList.add('lit');
    });
    pie.addEventListener('mouseout', ev => {
      const row = ev.target.closest?.('.af-genre-row');
      if (row) pie.querySelector(`.af-g-slice[data-idx="${row.dataset.idx}"]`)?.classList.remove('lit');
    });
    box.style.display = 'none';
    box.after(pie);
  }

  function upgradeCover(cover) {
    if (cover.dataset.afHi) return;
    const bg = cover.style.backgroundImage;
    const m = bg.match(/url\(["']?([^"')]+)["']?\)/);
    if (!m || !/\/cover\/(small|medium)\//.test(m[1])) return;
    cover.dataset.afHi = '1';
    const bigUrl = m[1].replace(/\/cover\/(small|medium)\//, '/cover/large/');
    const probe = new Image();
    probe.onload = () => { if (cover.isConnected) cover.style.backgroundImage = `url("${bigUrl}")`; };
    probe.src = bigUrl;
  }

  function updateOverview() {
    syncNavHeight();
    document.querySelectorAll('.user .overview > .section > *').forEach(el => {
      const k = kind(el);
      if (!k) return;
      if (el.dataset.af !== k) el.dataset.af = k;
      if (k === 'history') fitHistory(el);
    });
    syncProfileHead();
    decorateGenrePie();
    document.querySelectorAll('.user .activity-entry .cover').forEach(upgradeCover);
  }

  const SMOOTH = 140, SEL = '.user .activity-feed';
  let feed = null, pos = 0, target = 0, last = 0, running = false, idle, lastLoad = 0;
  const cards = f => [...f.querySelectorAll(':scope > .activity-entry, :scope > .af-compose')];
  const centerOf = (f, c) => c.offsetLeft + c.offsetWidth / 2 - f.clientWidth / 2;
  const nearest = (f, x) => cards(f).reduce((best, c, i, all) =>
    Math.abs(centerOf(f, c) - x) < Math.abs(centerOf(f, all[best]) - x) ? i : best, 0);

  function frame(now) {
    if (!feed?.isConnected) { running = false; return; }
    const dt = Math.min(now - last, 50);
    last = now;
    pos += (target - pos) * (1 - Math.exp(-dt / SMOOTH));
    feed.scrollLeft = pos;
    if (feed.scrollLeft + feed.clientWidth > feed.scrollWidth - 600 && Date.now() - lastLoad > 1500) {
      const btn = feed.closest('.activity-feed-wrap')?.querySelector('.load-more');
      if (btn) { lastLoad = Date.now(); btn.click(); }
    }
    if (Math.abs(target - pos) > 0.5) requestAnimationFrame(frame);
    else { feed.scrollLeft = target; running = false; }
  }
  function glide(f, x) {
    if (feed !== f || !running) { feed = f; pos = f.scrollLeft; }
    target = Math.max(0, Math.min(f.scrollWidth - f.clientWidth, x));
    if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  }
  function moveOverview(dir) {
    const f = document.querySelector(SEL);
    if (!f) return;
    const all = cards(f);
    const i = nearest(f, running && feed === f ? target : f.scrollLeft);
    const next = all[Math.max(0, Math.min(all.length - 1, i + dir))];
    if (next) glide(f, centerOf(f, next));
  }

  document.addEventListener('wheel', e => {
    if (document.querySelector('[data-af-focus]')) return;
    const f = e.target.closest?.(SEL);
    if (!f || e.ctrlKey || document.documentElement.dataset.afView) return;
    const inner = e.target.closest('.activity-markdown, .activity-replies, textarea');
    if (inner && inner.scrollHeight > inner.clientHeight) return;
    e.preventDefault();
    const raw = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    const from = running && feed === f ? target : f.scrollLeft;
    glide(f, from + raw * (e.deltaMode === 1 ? 40 : 1) * 1.2);
    clearTimeout(idle);
    idle = setTimeout(() => {
      const c = cards(f)[nearest(f, target)];
      if (c) glide(f, centerOf(f, c));
    }, 220);
  }, { passive: false });

  function addSettings() {
    ensureStageBg();
    if (inFrame || document.querySelector('.af-gear')) return;
    const gear = document.createElement('button');
    gear.className = 'af-gear';
    gear.textContent = '⚙';
    gear.title = 'Theme settings';
    const panel = document.createElement('div');
    panel.className = 'af-settings';
    panel.hidden = true;
    panel.innerHTML = `<label>Palette<select>
        <option value="orange">Orange</option>
        <option value="blue">Aero Blue</option>
        <option value="steel">Steel</option>
        <option value="xbox">Xbox 360</option>
        <option value="matrix">AMOLED Matrix</option>
      </select></label>
      <label>Font<select data-af-set="font">
        <option value="default">Default (Segoe UI)</option>
        <option value="helvetica">Helvetica Neue</option>
        <option value="roboto">Roboto</option>
        <option value="inter">Inter</option>
        <option value="dmsans">DM Sans</option>
        <option value="inkfree">Ink Free</option>
        <option value="yomogi">Yomogi</option>
        <option value="gaegu">Gaegu</option>
        <option value="mali">Mali</option>
        <option value="patrick">Patrick Hand</option>
      </select></label>
      <label>Card Opacity<input type="range" min="0" max="100"></label>
      <label>Background image file<input type="file" accept="image/*"></label>
      <label>…or image link<input type="url" placeholder="https://"></label>
      <label>Blur<input type="range" min="0" max="30"></label>
      <button type="button">Remove background</button>`;
    const select = panel.querySelector('select');
    const [cardOp, file, link, blur] = panel.getElementsByTagName('input');
    select.value = store.get('palette', 'orange');
    cardOp.value = store.get('cardOpacity', '96');
    blur.value = store.get('blur', '8');
    const setPhoto = v => { store.set('photo', v); applySettings(v); };
    select.onchange = () => { store.set('palette', select.value); applySettings(); };
    const fontSel = panel.querySelector('[data-af-set="font"]');
    fontSel.value = store.get('font', 'default');
    fontSel.onchange = () => { store.set('font', fontSel.value); applySettings(); };
    cardOp.oninput = () => {
      store.set('cardOpacity', cardOp.value);
      document.documentElement.style.setProperty('--af-card-alpha', (Number(cardOp.value) / 100).toFixed(2));
    };
    blur.oninput = () => { store.set('blur', blur.value); document.documentElement.style.setProperty('--af-blur', blur.value + 'px'); };
    link.onchange = () => setPhoto(link.value.trim());
    panel.querySelector('button').onclick = () => setPhoto('');
    file.onchange = async () => {
      if (!file.files[0]) return;
      const img = await createImageBitmap(file.files[0]);
      const k = Math.min(1, 1920 / img.width);
      const c = Object.assign(document.createElement('canvas'), { width: img.width * k, height: img.height * k });
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      setPhoto(c.toDataURL('image/jpeg', 0.85));
    };
    gear.onclick = () => { panel.hidden = !panel.hidden; };
    document.body.append(gear, panel);
  }

  function tidyTimes() {
    document.querySelectorAll('.user .activity-entry > .wrap > .time > :not(.actions)').forEach(el => {
      if (el.matches('.extras-dropdown')) return;
      const keep = el.matches('time, .fa-bell') || el.querySelector('time, .fa-bell') || /ago|now/i.test(el.textContent);
      if (!keep) el.dataset.af = 'junk';
    });
    document.querySelectorAll('.user .activity-entry').forEach(card => {
      const stTxt = clean(card.querySelector('.status'));
      if (/^completed\b/i.test(stTxt)) {
        card.dataset.afCompleted = '1';
      } else {
        delete card.dataset.afCompleted;
      }
      const rangeM = stTxt.match(/(?:watched|rewatched|read|reread)\s+(?:episodes?|chapters?)\s+(\d+)\s*[-–]\s*(\d+)/i);
      if (rangeM) {
        const cnt = Math.abs(Number(rangeM[2]) - Number(rangeM[1])) + 1;
        const stTier = cnt >= 1000 ? 8 : cnt >= 500 ? 7 : cnt >= 200 ? 6 : cnt >= 100 ? 5
          : cnt >= 50 ? 4 : cnt >= 24 ? 3 : cnt >= 12 ? 2 : cnt >= 6 ? 1 : 0;
        if (stTier) card.dataset.afStreak = String(stTier);
        else delete card.dataset.afStreak;
      } else {
        delete card.dataset.afStreak;
      }
      const cover = card.querySelector('.cover');
      if (!cover) return;
      let wrap = cover.closest('.af-cover-wrap');
      if (!wrap) {
        wrap = document.createElement('div');
        wrap.className = 'af-cover-wrap';
        cover.before(wrap);
        wrap.appendChild(cover);
      }
      const statusDrop = card.querySelector('.wrap > .list > .el-dropdown, .wrap > .list > .list-editor, .wrap > .list > .details > .el-dropdown');
      if (statusDrop && statusDrop.parentElement !== wrap) {
        statusDrop.dataset.afStatusDrop = '';
        wrap.appendChild(statusDrop);
      }
      if (card.dataset.afCompleted === '1' && !card.dataset.afTiltWired) {
        card.dataset.afTiltWired = '1';
        card.addEventListener('mousemove', ev => {
          if ('afFocus' in card.dataset) return;
          const r = card.getBoundingClientRect();
          const px = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
          const py = Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height));
          const rx = (0.5 - py) * 14;
          const ry = (px - 0.5) * 16;
          card.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
          card.style.setProperty('--my', (py * 100).toFixed(1) + '%');
          const wrap = card.querySelector(':scope > .wrap');
          if (wrap) wrap.style.transform = `rotateX(${rx.toFixed(1)}deg) rotateY(${ry.toFixed(1)}deg) scale(1.02)`;
        });
        card.addEventListener('mouseleave', () => {
          const wrap = card.querySelector(':scope > .wrap');
          if (wrap) wrap.style.transform = '';
        });
      }
    });
  }

  const ICONS = {
    overview: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>',
    'anime list': '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9l5 3-5 3z"/>',
    'manga list': '<path d="M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zv14"/>',
    favorites: '<path d="M12 20S3 14.500 3 8.500A4.500 4.500 0 0 1 12 6a4.500 4.500 0 0 1 9 2.500C21 14.500 12 20 12 20z"/>',
    stats: '<path d="M5 20v-8M12 20V4M19 20v-11"/>',
    social: '<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M18 14a6 6 0 0 1 3 6"/>',
    reviews: '<path d="M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3"/>',
    submissions: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>'
  };

  function syncNavHighlight() {
    const view = (inFrame ? window.top.document.documentElement.dataset.afView : document.documentElement.dataset.afView) || 'OVERVIEW';
    document.querySelectorAll('.af-nav button').forEach(b => {
      const t = b.title.toLowerCase();
      const on = (view === 'OVERVIEW' && t === 'overview')
        || (view === 'ANIME' && t === 'anime list')
        || (view === 'MANGA' && t === 'manga list')
        || (view === 'FAVORITES' && t === 'favorites')
        || (view === 'STATS' && t === 'stats');
      b.classList.toggle('on', on);
    });
    if (!inFrame) {
      document.querySelectorAll('.prof iframe').forEach(f => {
        try { f.contentWindow?.postMessage({ afSyncNav: true }, location.origin); } catch {}
      });
    }
  }

  function addNavButtons() {
    const head = document.querySelector('.af-sb-head');
    const links = [...document.querySelectorAll('.user .nav-wrap .link')];
    if (!head || !links.length) return;
    let bar = head.querySelector('.af-nav');
    if (bar && bar.children.length === links.length) { syncNavHighlight(); return; }
    bar?.remove();
    bar = document.createElement('div');
    bar.className = 'af-nav';
    bar.dataset.af = 'navbtns';
    links.forEach(link => {
      const name = clean(link), low = name.toLowerCase();
      const b = document.createElement('button');
      b.type = 'button'; b.title = name; b.setAttribute('aria-label', name);
      b.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[low] ?? '<circle cx="12" cy="12" r="7"/>'}</svg>`;
      b.onclick = ev => {
        const u = location.pathname.match(/^\/user\/([^/]+)/)?.[1];
        const isSpace = low === 'overview' || low === 'anime list' || low === 'manga list' || low === 'favorites' || low === 'stats';
        const nextView = low === 'overview' ? 'OVERVIEW' : low === 'anime list' ? 'ANIME' : low === 'manga list' ? 'MANGA' : low === 'favorites' ? 'FAVORITES' : 'STATS';
        if (inFrame) {
          ev.preventDefault(); ev.stopPropagation();
          if (isSpace && low !== 'overview') {
            window.top.postMessage({ afNav: nextView, user: u }, location.origin);
          } else {
            const suffix = low === 'overview' ? '' : low.replace(/\s+/g, '');
            window.top.location.assign(`/user/${encodeURIComponent(u)}/${suffix}`);
          }
          return;
        }
        if (u && isSpace) {
          ev.preventDefault(); ev.stopPropagation();
          switchSpace(u, nextView, true);
        } else {
          closeListDeck(false);
          closeFavDeck(false);
          closeStatsDeck(false);
          link.click();
        }
      };
      bar.appendChild(b);
    });
    const h1 = head.querySelector('h1');
    if (h1) h1.after(bar);
    else head.appendChild(bar);
    syncNavHighlight();
    syncProfileHead();
  }

  function decorateFavoriteStudios() {
    document.querySelectorAll('.user .overview [data-af="favs"]').forEach(block => {
      const links = [...block.querySelectorAll('a[href*="/studio/"]')];
      if (!links.length) return;
      const box = links[0].parentElement;
      if (box) box.dataset.afStudios = '';
      links.forEach(link => {
        if (link.dataset.afLogoDone) return;
        const name = clean(link);
        if (!name) return;
        link.dataset.afLogoDone = '1';
        getStudioLogo(name).then(url => {
          if (!url || !link.isConnected) return;
          const img = new Image(); img.alt = img.title = name;
          img.onload = () => link.replaceChildren(img);
          img.src = url;
        });
      });
    });
  }

  const isReplyButton = a => a.matches('.replies') || a.querySelector('.fa-comments, [data-icon="comments"]');
  function openFocus(card) {
    const f = card.closest('.activity-feed'), wrap = card.closest('.activity-feed-wrap');
    const spacer = document.createElement('div');
    spacer.className = 'af-spacer';
    card.before(spacer);
    card.dataset.afFocus = '';
    const backdrop = document.createElement('div');
    backdrop.className = 'af-backdrop';
    backdrop.onclick = closeFocus;
    const closeBtn = document.createElement('button');
    closeBtn.className = 'af-close';
    closeBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    closeBtn.onclick = closeFocus;
    wrap.append(backdrop, closeBtn);
    f.afCard = card;
  }
  function closeFocus() {
    const card = document.querySelector('[data-af-focus]');
    if (card) delete card.dataset.afFocus;
    const comp = document.querySelector('[data-af-compose-open]');
    if (comp) delete comp.dataset.afComposeOpen;
    document.querySelectorAll('.af-spacer, .af-backdrop, .af-close').forEach(n => n.remove());
  }
  function openComposeModal(box, wrap) {
    closeFocus();
    box.dataset.afComposeOpen = '';
    const backdrop = document.createElement('div');
    backdrop.className = 'af-backdrop';
    backdrop.onclick = closeFocus;
    const closeBtn = document.createElement('button');
    closeBtn.className = 'af-close';
    closeBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    closeBtn.onclick = closeFocus;
    wrap.append(backdrop, closeBtn);
    box.querySelector('textarea')?.focus();
    if (!box.dataset.afModalWired) {
      box.dataset.afModalWired = '1';
      box.addEventListener('click', ev => {
        const btn = ev.target.closest('button, .button, .el-button');
        if (btn && /^(cancel|publish|post)$/i.test(btn.textContent.trim())) {
          setTimeout(closeFocus, 250);
        }
      });
    }
  }
  document.addEventListener('click', e => {
    const action = e.target.closest?.('.user .activity-entry > .wrap .action');
    if (!action || !isReplyButton(action)) return;
    const card = action.closest('.activity-entry');
    const open = card.querySelector('.activity-replies');
    if (!('afFocus' in card.dataset)) openFocus(card);
    if (open) { e.stopPropagation(); e.preventDefault(); }
  }, true);

  function decorateOverview() {
    syncProfileHead();
    addNavButtons();
    tidyTimes();
    decorateFavoriteStudios();
    decorateGenrePie();
    const wrap = document.querySelector('.user .activity-feed-wrap');
    const f = wrap?.querySelector('.activity-feed');
    if (wrap) addSettings();

    const actHdr = wrap?.querySelector(':scope > .section-header');
    if (actHdr && !actHdr.querySelector('.af-hdr-bar')) {
      const txtNode = [...actHdr.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
      const label = txtNode ? txtNode.textContent.trim() : 'Activity';
      if (txtNode) txtNode.remove();
      const bar = document.createElement('span');
      bar.className = 'af-hdr-bar';
      const mask = document.createElement('span');
      mask.className = 'af-hdr-mask';
      mask.innerHTML = `<span class="af-hdr-txt">${esc(label)}</span>`;
      actHdr.prepend(bar, mask);
    }

    if (wrap && f) {
      if (!wrap.dataset.afZoneWired) {
        wrap.dataset.afZoneWired = '1';
        wrap.addEventListener('mousemove', ev => {
          const r = wrap.getBoundingClientRect();
          const rel = (ev.clientX - r.left) / r.width;
          if (rel < 0.33) wrap.dataset.afZone = 'left';
          else if (rel > 0.67) wrap.dataset.afZone = 'right';
          else delete wrap.dataset.afZone;
        });
        wrap.addEventListener('mouseleave', () => { delete wrap.dataset.afZone; });
      }
      if (!wrap.querySelector('.af-arrow')) {
        const ARROWS = [
          ['af-prev', '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>', -1],
          ['af-next', '<svg viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg>', 1]
        ];
        for (const [cls, svg, dir] of ARROWS) {
          const b = document.createElement('button');
          b.className = 'af-arrow ' + cls; b.innerHTML = svg;
          b.onclick = () => moveOverview(dir);
          wrap.appendChild(b);
        }
      }
      const real = [...wrap.querySelectorAll('textarea')].find(t => !t.closest('.activity-feed'));
      let box = real;
      while (box && box.parentElement !== wrap) box = box.parentElement;
      if (box && !f.querySelector('.af-compose')) {
        box.dataset.afSource = '';
        const card = document.createElement('div');
        card.className = 'af-compose';
        card.innerHTML = '<span class="af-plus">+</span><span>NEW STATUS</span>';
        card.onclick = () => openComposeModal(box, wrap);
        f.prepend(card);
      }
      if (!f.dataset.afInit && f.querySelector('.activity-entry')) {
        f.dataset.afInit = '1';
        f.scrollLeft = centerOf(f, f.querySelector('.activity-entry'));
      }
    }
    const hasArt = el => /url\(/.test(el.style.backgroundImage) || el.querySelector('[style*="url("], img');
    document.querySelectorAll('.user .overview > .section > :not(.activity-feed-wrap, [data-af="genres"], [data-af="history"], [data-af="navbtns"]) *').forEach(el => {
      if (el.dataset.afStudios !== undefined) return;
      if (el.children.length >= 2 && [...el.children].every(hasArt)) el.dataset.afRow = '';
    });
  }

  let queued = false;
  new MutationObserver(() => {
    if (document.documentElement.dataset.afView || queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; updateOverview(); decorateOverview(); });
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
  updateOverview();
  decorateOverview();

  if (inFrame) {
    window.addEventListener('message', ev => {
      if (ev.origin === location.origin && ev.data?.afSyncNav) syncNavHighlight();
    });
    return;
  }

  /* =========================================================================
     PART 2: UNIFIED ANIME & MANGA LIST DECK + FAVORITES + STATS 1.3
     ========================================================================= */
  const listCss = `
  /* Themed scrollbars for list, favorites & stats panels */
  #afl .box, #af-favs .fav-scroll, #af-stats .st-scroll { scrollbar-width: thin; scrollbar-color: rgba(var(--af-accent,255,150,70),.48) transparent; }
  #afl .box::-webkit-scrollbar, #af-favs .fav-scroll::-webkit-scrollbar, #af-stats .st-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
  #afl .box::-webkit-scrollbar-track, #af-favs .fav-scroll::-webkit-scrollbar-track, #af-stats .st-scroll::-webkit-scrollbar-track { background: transparent; margin: 8px 0; }
  #afl .box::-webkit-scrollbar-thumb, #af-favs .fav-scroll::-webkit-scrollbar-thumb, #af-stats .st-scroll::-webkit-scrollbar-thumb {
    background: rgba(var(--af-accent,255,150,70),.42); border-radius: 999px;
    border: 2px solid transparent; background-clip: content-box;
  }
  #afl .box::-webkit-scrollbar-thumb:hover, #af-favs .fav-scroll::-webkit-scrollbar-thumb:hover, #af-stats .st-scroll::-webkit-scrollbar-thumb:hover {
    background: rgba(var(--af-accent,255,150,70),.75); border: 2px solid transparent; background-clip: content-box;
  }

  .af-mag-word{font-size:1.85rem;font-weight:900;font-style:italic;line-height:1.05;text-transform:uppercase;letter-spacing:.02em;color:#fff;-webkit-text-stroke:4px #000;paint-order:stroke fill}

  #afl{position:fixed;top:var(--af-topnav,75px);left:var(--af-sb,380px);right:0;bottom:0;z-index:30;display:flex;overflow:hidden;background:transparent;color:rgb(var(--color-text,230,230,230));font-size:1.3rem;opacity:0;pointer-events:none;transition:opacity .25s ease}
  #afl.open{opacity:1;pointer-events:auto}
  #afl.full{left:0;z-index:90;display:grid;grid-template-columns:var(--af-sb,380px) 1fr}
  #afl *{box-sizing:border-box}
  #afl input[type=number]::-webkit-inner-spin-button,#afl input[type=number]::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
  #afl input[type=number]{-moz-appearance:textfield}
  #afl input,#afl select,#afl textarea{width:100%;background:rgba(0,0,0,.42);color:inherit;border:var(--af-border,1px solid rgba(255,255,255,.14));box-shadow:inset 0 2px 5px rgba(0,0,0,.55);border-radius:8px;padding:8px 10px;font:inherit;outline:none;transition:border-color .15s}
  #afl input:focus,#afl textarea:focus{border-color:rgba(var(--af-accent,255,150,70),.65)}
  #afl button{background:linear-gradient(180deg,rgba(255,255,255,.07),transparent),var(--af-btn,#4a2814);color:inherit;border:0;border-radius:8px;padding:8px 12px;cursor:pointer;font:inherit;box-shadow:inset 0 1px 0 var(--af-spec,rgba(255,255,255,.16))}
  #afl button.on{background:linear-gradient(180deg,rgba(255,255,255,.14),transparent),var(--af-hi,#8f4718);color:#fff}
  #afl main{position:relative;flex:1;display:grid;grid-template-rows:50% 50%;min-width:0;min-height:0;overflow:hidden}
  #afl .stage{position:relative;overflow:hidden;perspective:1100px}
  #afl .item{position:absolute;left:50%;top:5%;height:70%;aspect-ratio:2/3;margin-left:calc(var(--w) / -2);width:var(--w);cursor:pointer;transition:transform .38s cubic-bezier(.2,.8,.2,1),filter .35s,opacity .35s}
  #afl .item.af-shuffle-out{transition:transform .85s cubic-bezier(.55,.05,.75,.15),opacity .75s ease-in}
  #afl .item img{width:100%;height:100%;object-fit:cover;border-radius:10px;display:block;box-shadow:0 10px 26px rgba(0,0,0,.6)}
  #afl .item img+img{transform:scaleY(-1);height:36%;object-position:bottom;margin-top:4px;opacity:.26;box-shadow:none;-webkit-mask-image:linear-gradient(to top,rgba(0,0,0,.9),transparent 78%);mask-image:linear-gradient(to top,rgba(0,0,0,.9),transparent 78%);transition:opacity .22s ease}
  #afl:not(.ui-ready) .item img+img{opacity:0}
  #afl .caption{position:absolute;bottom:8px;width:100%;text-align:center;font-size:1.75rem;font-weight:800;z-index:100;text-shadow:0 2px 10px #000;letter-spacing:.01em;opacity:0;transition:opacity .4s ease}
  #afl.ui-ready .caption{opacity:1}
  #afl .bottom{display:grid;grid-template-columns:2fr 1fr;gap:14px;padding:0 14px 14px;min-height:0;transform:translateY(105%);opacity:0;transition:transform .62s cubic-bezier(.22,1,.36,1),opacity .45s ease}
  #afl.ui-ready .bottom{transform:translateY(0);opacity:1}
  #afl .box{overflow-y:auto;overflow-x:hidden;min-height:0;padding:16px;background:color-mix(in srgb,var(--af-panel,#21120a) calc(var(--af-card-alpha,0.96) * 100%),transparent);backdrop-filter:blur(10px);border:var(--af-border,1px solid rgba(255,255,255,.14));box-shadow:var(--af-shine);border-radius:14px}
  #afl h3{margin:18px 0 10px;font-size:1.35rem;font-weight:800;text-transform:uppercase;letter-spacing:.12em;color:rgb(var(--af-accent,255,150,70));border-left:3px solid rgb(var(--af-accent,255,150,70));padding-left:10px}
  #afl .descwrap + h3{margin-top:8px}

  #afl .info{padding:0}
  #afl .info .body{padding:10px 24px 28px;transition:opacity .24s ease}
  #afl .info.fading .body{opacity:0}
  #afl .descwrap{position:relative;z-index:10;display:flex;flex-direction:column;align-items:center}
  #afl .more{width:100%;height:26px;padding:0;margin:0;display:grid;place-items:center;background:none;box-shadow:none;color:rgb(var(--af-accent,255,150,70));border-radius:8px;opacity:.78;transition:background .15s,opacity .15s}
  #afl .more:hover{background:rgba(var(--af-accent,255,150,70),.12);opacity:1}
  #afl .more .chev{width:16px;height:10px;transition:transform .25s ease}
  #afl .more.open .chev{transform:rotate(180deg)}
  #afl .desc{display:none;width:100%;margin-top:10px;margin-bottom:6px;font-size:1.7rem;font-weight:500;line-height:1.68;color:rgb(var(--color-text-bright,245,248,255));letter-spacing:.005em}
  #afl .desc.open{display:block}

  #afl .strip{display:flex;overflow-x:auto;overflow-y:visible;scrollbar-width:none}
  #afl .strip::-webkit-scrollbar{display:none}
  #afl .strip[data-fade="right"]{-webkit-mask-image:linear-gradient(to right,#000 0%,#000 calc(100% - 34px),transparent 100%);mask-image:linear-gradient(to right,#000 0%,#000 calc(100% - 34px),transparent 100%)}
  #afl .strip[data-fade="left"]{-webkit-mask-image:linear-gradient(to right,transparent 0%,#000 34px,#000 100%);mask-image:linear-gradient(to right,transparent 0%,#000 34px,#000 100%)}
  #afl .strip[data-fade="both"]{-webkit-mask-image:linear-gradient(to right,transparent 0%,#000 34px,#000 calc(100% - 34px),transparent 100%);mask-image:linear-gradient(to right,transparent 0%,#000 34px,#000 calc(100% - 34px),transparent 100%)}
  #afl .strip[data-fade="none"]{-webkit-mask-image:none;mask-image:none}

  #afl .strip.rel-strip{gap:14px;padding:18px 24px 36px;margin:-10px -24px -22px}
  #afl .rel-card{position:relative;flex:0 0 112px;height:158px;display:flex;overflow:hidden;border-radius:10px;background:rgba(0,0,0,.38);border:var(--af-border);box-shadow:0 6px 16px rgba(0,0,0,.55);text-decoration:none;color:rgb(var(--color-text-bright));transition:flex-basis .28s cubic-bezier(.22,1,.36,1),border-color .2s,box-shadow .2s}
  #afl .strip.rel-strip:not(.scrolling) .rel-card:hover{flex-basis:285px;border-color:rgba(var(--af-accent),.6);box-shadow:0 12px 24px rgba(0,0,0,.72);z-index:10}
  #afl .rel-cover{position:relative;flex:0 0 112px;width:112px;height:158px}
  #afl .rel-cover img{width:100%;height:100%;object-fit:cover;display:block}
  #afl .rel-badge{position:absolute;left:0;right:0;bottom:0;padding:7px 6px;text-align:center;font-size:1.02rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#fff;background:rgba(0,0,0,.76);backdrop-filter:blur(4px);transition:opacity .18s ease}
  #afl .strip.rel-strip:not(.scrolling) .rel-card:hover .rel-badge{opacity:0}
  #afl .rel-meta{flex:1;min-width:160px;padding:12px 14px;display:flex;flex-direction:column;justify-content:space-between;opacity:0;transition:opacity .22s ease .06s}
  #afl .strip.rel-strip:not(.scrolling) .rel-card:hover .rel-meta{opacity:1}
  #afl .rel-type{font-size:1.05rem;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:rgb(var(--af-accent))}
  #afl .rel-title{font-size:1.25rem;font-weight:700;line-height:1.3;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
  #afl .rel-sub{font-size:1.02rem;color:rgb(var(--color-text-light));text-transform:uppercase;letter-spacing:.04em}

  #afl .strip.staff-strip{gap:20px;padding:18px 24px 28px;margin:-10px -24px -14px}
  #afl .staff-card{flex:0 0 108px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px;text-decoration:none;color:rgb(var(--color-text-bright));transition:transform .22s cubic-bezier(.22,1,.36,1)}
  #afl .staff-card:hover{transform:translateY(-4px);z-index:10}
  #afl .staff-card img{width:104px;height:104px;object-fit:cover;border-radius:50%;display:block;border:2px solid rgba(255,255,255,.16);box-shadow:0 6px 16px rgba(0,0,0,.55);transition:border-color .2s,box-shadow .2s}
  #afl .staff-card:hover img{border-color:rgba(var(--af-accent),.75);box-shadow:0 10px 22px rgba(0,0,0,.75),0 0 12px rgba(var(--af-accent),.3)}
  #afl .staff-card span{font-size:1.12rem;font-weight:700;line-height:1.2}
  #afl .staff-card small{font-size:.98rem;color:rgb(var(--color-text-light))}

  #afl .strip.char-strip{gap:22px;padding:92px 24px 26px;margin:-72px -24px -10px}
  #afl .char-card{position:relative;flex:0 0 128px;display:flex;flex-direction:column;gap:8px;text-decoration:none;color:rgb(var(--color-text-bright))}
  #afl .char-card:hover{z-index:20}
  #afl .char-frame{position:relative;width:128px;height:180px;border-radius:12px;padding:2px;background:rgba(255,255,255,.14);box-shadow:0 8px 18px rgba(0,0,0,.55);transform-style:preserve-3d;transition:transform .22s cubic-bezier(.22,1,.36,1);will-change:transform}
  #afl .char-card:not([data-tier="0"]) .char-frame{background:transparent;box-shadow:none}
  #afl .char-frame img{position:relative;z-index:2;width:100%;height:100%;object-fit:cover;border-radius:10px;display:block}
  #afl .char-card:not([data-tier="0"]) .char-frame img{
    -webkit-mask-image:radial-gradient(ellipse 96% 96% at 50% 50%,#000 84%,rgba(0,0,0,.55) 95%,transparent 100%);
    mask-image:radial-gradient(ellipse 96% 96% at 50% 50%,#000 84%,rgba(0,0,0,.55) 95%,transparent 100%);
  }
  #afl .char-frame::after{content:"";position:absolute;inset:0;z-index:3;border-radius:12px;pointer-events:none;opacity:0;background:radial-gradient(circle at var(--mx,50%) var(--my,50%),rgba(255,255,255,.4),rgba(255,255,255,.06) 44%,transparent 72%);mix-blend-mode:overlay;transition:opacity .2s ease}
  #afl .char-card:hover .char-frame::after{opacity:1}
  #afl .char-fav{position:absolute;right:7px;bottom:7px;z-index:4;padding:2px 7px;border-radius:999px;background:rgba(0,0,0,.8);backdrop-filter:blur(4px);border:1px solid rgba(255,255,255,.18);font-size:1rem;font-weight:700;color:#fff;letter-spacing:.02em}
  #afl .char-name{font-size:1.18rem;font-weight:700;line-height:1.25}
  #afl .char-card[data-tier="1"] .char-fav{border-color:#d68c54;color:#ffd8b8}
  #afl .char-card[data-tier="2"] .char-fav{border-color:#cbd5e1;color:#f1f5f9}
  #afl .char-card[data-tier="3"] .char-fav{border-color:#ffd43b;color:#fff3bf}
  #afl .char-card[data-tier="4"] .char-fav{background:#422c00;border-color:#fde047;color:#fef08a}
  #afl .char-card[data-tier="5"] .char-fav{background:linear-gradient(135deg,#664100,#c28515);border-color:#ffe985;color:#fffbe0}
  #afl .char-card[data-tier="6"] .char-fav{background:linear-gradient(135deg,#7f1d1d,#dc2626);border-color:#fde047;color:#fef08a}
  #afl .char-card[data-tier="7"] .char-fav{background:linear-gradient(135deg,#1e3a8a,#0284c7);border-color:#bae6fd;color:#ffffff}
  #afl .char-card[data-tier="8"] .char-fav{background:linear-gradient(135deg,#4c1d95,#be185d,#d97706);border-color:#fff;color:#fff}

  /* 1-Column Frosted Console Dock */
  #afl aside{position:absolute;left:0;top:12px;z-index:200;width:294px;height:calc(50% - 26px);display:flex;flex-direction:column;gap:10px}
  #afl aside h2{margin:0;width:100%;display:flex;align-items:center;font-size:2.6rem;font-weight:900;text-transform:uppercase;letter-spacing:.1em;white-space:nowrap;color:rgb(var(--af-accent,255,150,70))}
  #afl .af-lbar{width:3px;height:2.4rem;border-radius:0;flex:none;background:rgb(var(--af-accent,255,150,70));transform:scaleY(0);opacity:0;transition:transform .24s ease .22s,opacity .2s ease .22s}
  #afl .af-lmask{overflow:hidden;display:inline-flex;align-items:center;flex:1;padding:26px 32px 26px 14px;margin:-26px -32px -26px 0}
  #afl .af-ltxt{display:inline-block;text-shadow:0 0 12px rgba(var(--af-accent,255,150,70),.65),0 0 28px rgba(var(--af-accent,255,150,70),.35);transform:translateX(-115%);opacity:0;transition:transform .34s cubic-bezier(.55,.05,.67,.19) 0s,opacity .24s ease 0s}
  #afl.aside-in .af-lbar{transform:scaleY(1);opacity:1;transition:transform .26s ease 0s,opacity .22s ease 0s}
  #afl.aside-in .af-ltxt{transform:translateX(0);opacity:1;transition:transform .48s cubic-bezier(.22,1,.36,1) .16s,opacity .35s ease .16s}

  #afl .af-controls{flex:1;min-height:0;margin-left:14px;display:flex;flex-direction:column;gap:7px;padding:12px;border-radius:14px;background:color-mix(in srgb,var(--af-panel,#21120a) calc(var(--af-card-alpha,0.96) * 100%),transparent);backdrop-filter:blur(12px);border:var(--af-border);box-shadow:var(--af-shine);overflow-y:auto;scrollbar-width:none;transform:translateX(-320px);opacity:0;transition:transform .42s cubic-bezier(.55,.05,.67,.19),opacity .3s ease}
  #afl .af-controls::-webkit-scrollbar{display:none}
  #afl.aside-in .af-controls{transform:translateX(0);opacity:1;transition:transform .52s cubic-bezier(.22,1,.36,1) .14s,opacity .4s ease .14s}
  #afl .af-controls input[data-f="q"]{height:36px;font-size:1.3rem;padding:0 12px;border-radius:8px;flex:none}
  #afl .af-pills{display:flex;flex-wrap:wrap;gap:5px;flex:none}
  #afl .af-pills button{padding:4px 9px;border-radius:999px;font-size:1.1rem;background:rgba(0,0,0,.38);border:var(--af-border);box-shadow:none}
  #afl .af-pills button.on{background:var(--af-hi,#8f4718);border-color:rgba(var(--af-accent),.55);color:#fff}
  #afl .af-stack{display:flex;flex-direction:column;gap:6px;flex:none}
  #afl .af-stack .pick{height:32px;padding:0 10px;font-size:1.18rem;border-radius:7px;background:rgba(0,0,0,.44);border:var(--af-border);box-shadow:inset 0 1px 4px rgba(0,0,0,.5)}

  #afl .af-yr-wrap{display:flex;flex-direction:column;gap:5px;padding:6px 4px 2px;flex:none}
  #afl .af-yr-head{display:flex;justify-content:space-between;font-size:1.1rem;color:rgb(var(--color-text-light));font-weight:600}
  #afl .af-yr-head b{color:rgb(var(--af-accent,255,150,70))}
  #afl .af-dual{position:relative;height:20px;display:flex;align-items:center}
  #afl .af-dual-track{position:absolute;left:0;right:0;height:4px;border-radius:999px;background:rgba(255,255,255,.14)}
  #afl .af-dual-fill{position:absolute;height:4px;border-radius:999px;background:rgb(var(--af-accent,255,150,70));box-shadow:0 0 8px rgba(var(--af-accent,255,150,70),.6)}
  #afl .af-dual input[type=range]{position:absolute;left:0;right:0;width:100%;margin:0;padding:0;background:none;border:0;box-shadow:none;pointer-events:none;-webkit-appearance:none;appearance:none}
  #afl .af-dual input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;pointer-events:auto;width:14px;height:14px;border-radius:50%;background:rgb(var(--af-accent,255,150,70));border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.7);cursor:pointer}
  #afl .af-dual input[type=range]::-moz-range-thumb{pointer-events:auto;width:14px;height:14px;border-radius:50%;background:rgb(var(--af-accent,255,150,70));border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.7);cursor:pointer}

  #afl .af-foot{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:auto;padding-top:4px;flex:none}
  #afl .af-foot button{padding:6px 10px;font-size:1.15rem;text-align:center;border-radius:7px}

  #afl .chev{width:12px;height:8px;flex:none;fill:none;stroke:currentColor;stroke-width:1.6}
  #afl .pick span:first-child{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  #afl .box.form{padding:0;font-size:1.3rem;container-type:inline-size}
  #afl .head{position:relative;display:flex;align-items:flex-end;gap:14px;padding:0 24px;height:170px}
  #afl .head .art{position:absolute;inset:0;background:center/cover;filter:brightness(.58);-webkit-mask-image:linear-gradient(#000 55%,transparent);mask-image:linear-gradient(#000 55%,transparent)}
  #afl .head>:not(.art){position:relative}
  #afl .head .studio{flex:1;min-width:0;display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:18px}
  #afl .studio a{display:flex;align-items:center;padding:12px 18px;margin:-12px -18px;color:#fff;font-size:1.7rem;font-weight:800;text-shadow:0 2px 10px #000;text-decoration:none;background:radial-gradient(ellipse 68% 64% at 50% 50%,rgba(255,255,255,.16),transparent 72%)}
  #afl .studio img{max-width:100%;max-height:70px;width:auto;height:auto;object-fit:contain;filter:drop-shadow(0 2px 8px rgba(0,0,0,.9))}
  #afl .head button{margin-bottom:18px;border-radius:6px}
  #afl .heart{background:#555;color:#eee}
  #afl .heart.on{background:#e8294c;color:#fff}
  #afl button.save{background:rgb(var(--af-accent,255,150,70));color:#0a0a0a;font-weight:700;padding:8px 18px}
  #afl .fields{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) minmax(120px,.9fr);gap:22px 18px;padding:34px 24px 24px;align-items:start}
  #afl .field{display:flex;flex-direction:column;gap:7px;position:relative;font-size:1.18rem;color:rgb(var(--color-text-light,190,170,150))}
  #afl .field input,#afl .field textarea,#afl .pick{width:100%;height:38px;padding:0 12px;border-radius:6px;background:rgba(0,0,0,.44);color:rgb(var(--color-text,230,230,230))}
  #afl .field textarea{height:auto;padding:10px 12px;resize:vertical}
  #afl .pick{display:flex;align-items:center;gap:8px;text-align:left;box-shadow:inset 0 2px 5px rgba(0,0,0,.5);border:var(--af-border)}
  #afl .pick.end{justify-content:space-between}
  #afl .date{position:relative}
  #afl .date .x{position:absolute;right:4px;top:4px;background:none;box-shadow:none;opacity:0}
  #afl .date:hover .x,#afl .date .x:focus-visible{opacity:1}
  #afl .lists{grid-column:4;grid-row:1/span 3;display:flex;flex-direction:column;gap:11px}
  #afl .lists hr{width:100%;margin:0;border:0;border-top:1px solid rgba(255,255,255,.15)}
  #afl .check{display:flex;gap:8px;align-items:center;cursor:pointer}
  #afl .check input{width:14px;height:14px;accent-color:rgb(var(--af-accent,255,150,70));box-shadow:none}
  #afl .notes{grid-column:1/span 3}
  #afl .del{grid-column:4;justify-self:end;background:rgba(0,0,0,.42)}
  @container (max-width:540px){
    #afl .fields{grid-template-columns:repeat(2,minmax(0,1fr))}
    #afl .lists{grid-column:1/-1;grid-row:auto;order:1}
    #afl .notes{grid-column:1/-1}
    #afl .del{grid-column:2;order:2}
  }
  #afl .pop{position:fixed;z-index:300;overflow-y:auto;padding:6px 0;border-radius:10px;background:var(--af-panel,#21120a);border:var(--af-border);box-shadow:0 12px 32px rgba(0,0,0,.8),inset 0 1px 0 var(--af-spec);display:flex;flex-direction:column}
  #afl .pop button{background:none;box-shadow:none;border-radius:0;text-align:left;padding:9px 18px}
  #afl .pop button:hover{background:rgba(255,255,255,.07)}
  #afl .pop button.on{color:rgb(var(--af-accent,255,150,70));font-weight:700}
  #afl .pop.cal{display:grid;grid-template-columns:repeat(7,38px);padding:12px;gap:2px;text-align:center}
  #afl .cal .top{grid-column:1/-1;display:flex;align-items:center}
  #afl .cal .top b{flex:1;font-size:1.5rem}
  #afl .cal small{padding:8px 0;border-bottom:1px solid rgba(255,255,255,.3);margin-bottom:6px}
  #afl .pop.cal button{padding:9px 0;text-align:center}
  #afl .cal .top button{padding:6px 8px}
  #afl .pop.cal button.dim{opacity:.4}
  #afl .pop.cal button.today{color:rgb(var(--af-accent,255,150,70));font-weight:700}
  #afl .pop.cal button.on{background:rgb(var(--af-accent,255,150,70));color:#0a0a0a;border-radius:4px}
  #afl .prof, #af-favs .prof, #af-stats .prof{position:relative;overflow:hidden;z-index:45;background:var(--af-bg1,#06142e)}
  #afl .prof iframe, #af-favs .prof iframe, #af-stats .prof iframe{position:absolute;left:0;border:0;max-width:none;opacity:0;transition:opacity .3s}
  #afl .prof p, #af-favs .prof p, #af-stats .prof p{position:absolute;top:40%;width:100%;text-align:center}
  html.afl-cold{overflow:hidden!important}
  html.afl-cold .medialist,html.afl-cold .favourites,html.afl-cold .stats-wrap,html.afl-cold .user .nav-wrap,html.afl-cold .user .header-wrap,html.afl-cold .el-slider__button-wrapper,html.afl-cold .el-tooltip__popper{display:none!important}
  #afl-open{position:fixed;right:16px;bottom:16px;z-index:91;padding:10px 16px;border:0;border-radius:10px;background:var(--af-hi,#8f4718);color:#fff;cursor:pointer}

  /* ===== FAVORITES 5-CAROUSEL DECK ===== */
  #af-favs{position:fixed;top:var(--af-topnav,75px);left:var(--af-sb,380px);right:0;bottom:0;z-index:30;display:flex;overflow:hidden;opacity:0;pointer-events:none;transition:opacity .25s ease}
  #af-favs.open{opacity:1;pointer-events:auto}
  #af-favs.full{left:0;z-index:90;display:grid;grid-template-columns:var(--af-sb,380px) 1fr}
  #af-favs .fav-scroll{flex:1;min-width:0;height:100%;overflow-y:auto;overflow-x:hidden;padding:12px 0 70px;box-sizing:border-box}
  #af-favs h2{margin:0 0 8px;width:100%;display:flex;align-items:center;font-size:2.6rem;font-weight:900;text-transform:uppercase;letter-spacing:.1em;white-space:nowrap;color:rgb(var(--af-accent,255,150,70))}
  #af-favs .af-lbar{width:3px;height:2.4rem;border-radius:0;flex:none;background:rgb(var(--af-accent,255,150,70));transform:scaleY(0);opacity:0;transition:transform .24s ease .22s,opacity .2s ease .22s}
  #af-favs .af-lmask{overflow:hidden;display:inline-flex;align-items:center;flex:1;padding:26px 32px 26px 14px;margin:-26px -32px -26px 0}
  #af-favs .af-ltxt{display:inline-block;text-shadow:0 0 12px rgba(var(--af-accent,255,150,70),.65),0 0 28px rgba(var(--af-accent,255,150,70),.35);transform:translateX(-115%);opacity:0;transition:transform .34s cubic-bezier(.55,.05,.67,.19) 0s,opacity .24s ease 0s}
  #af-favs.hdr-in .af-lbar{transform:scaleY(1);opacity:1;transition:transform .26s ease 0s,opacity .22s ease 0s}
  #af-favs.hdr-in .af-ltxt{transform:translateX(0);opacity:1;transition:transform .48s cubic-bezier(.22,1,.36,1) .16s,opacity .35s ease .16s}

  #af-favs .fav-sec{margin-bottom:26px;padding:0;background:none;border:0;box-shadow:none}
  #af-favs .fav-div{height:1px;margin:6px 48px 12px;background:linear-gradient(to right,transparent,rgba(var(--af-accent,255,150,70),.42) 18%,rgba(var(--af-accent,255,150,70),.42) 82%,transparent);opacity:0;transform:scaleX(.6);transition:opacity .45s ease,transform .55s cubic-bezier(.22,1,.36,1)}
  #af-favs .fav-sec.sec-in .fav-div{opacity:1;transform:scaleX(1)}
  #af-favs .fav-sec h3{margin:0 0 8px 18px;display:inline-flex;align-items:center;gap:10px;font-size:1.55rem;font-weight:900;text-transform:uppercase;letter-spacing:.12em;color:rgb(var(--af-accent,255,150,70));text-shadow:0 0 10px rgba(var(--af-accent,255,150,70),.55),0 0 22px rgba(var(--af-accent,255,150,70),.28);border-left:3px solid rgb(var(--af-accent,255,150,70));padding-left:10px;opacity:0;transform:translateX(-14px);transition:opacity .42s ease .08s,transform .45s cubic-bezier(.22,1,.36,1) .08s}
  #af-favs .fav-sec.sec-in h3{opacity:1;transform:translateX(0)}

  #af-favs .fav-stage{position:relative;height:420px;overflow:hidden;perspective:1200px}
  #af-favs .fav-item{position:absolute;left:50%;top:12px;height:294px;width:196px;margin-left:-98px;cursor:pointer;transition:transform .38s cubic-bezier(.2,.8,.2,1),filter .35s,opacity .35s}
  #af-favs .fav-item.af-shuffle-out{transition:transform .82s cubic-bezier(.55,.05,.75,.15),opacity .72s ease-in}
  #af-favs .fav-item img{width:100%;height:100%;object-fit:cover;border-radius:10px;display:block;box-shadow:0 10px 26px rgba(0,0,0,.6)}
  #af-favs .fav-item img+img{transform:scaleY(-1);height:36%;object-position:bottom;margin-top:4px;opacity:.26;box-shadow:none;-webkit-mask-image:linear-gradient(to top,rgba(0,0,0,.9),transparent 78%);mask-image:linear-gradient(to top,rgba(0,0,0,.9),transparent 78%)}

  #af-favs .fav-item.staff-card{width:234px;height:234px;margin-left:-117px;top:40px}
  #af-favs .fav-item.staff-card img{border-radius:50%;border:2px solid rgba(255,255,255,.18)}
  #af-favs .fav-item.staff-card img+img{border-radius:50%;border:0;height:42%;margin-top:6px}

  #af-favs .fav-item.studio-card{width:348px;height:228px;margin-left:-174px;top:44px}
  #af-favs .fav-item.studio-card .st-box{position:relative;width:100%;height:100%;border-radius:12px;overflow:hidden;display:grid;place-items:center;background:var(--af-deep);border:var(--af-border);box-shadow:0 10px 26px rgba(0,0,0,.6)}
  #af-favs .fav-item.studio-card .st-bg{position:absolute;inset:-14px;background:center/cover no-repeat;filter:blur(7px) brightness(.55);z-index:1}
  #af-favs .fav-item.studio-card .st-fg{position:relative;z-index:2;width:100%;height:100%;display:grid;place-items:center;text-align:center;color:#fff;font-size:2rem;font-weight:900;text-shadow:0 2px 10px #000;background:radial-gradient(ellipse 68% 64% at 50% 50%,rgba(255,255,255,.16),transparent 72%)}
  #af-favs .fav-item.studio-card .st-fg img{max-width:78%;max-height:98px;width:auto;height:auto;object-fit:contain;box-shadow:none;border-radius:0;filter:drop-shadow(0 2px 8px rgba(0,0,0,.9))}
  #af-favs .fav-item.studio-card .st-ref{width:100%;height:36%;margin-top:4px;border-radius:12px;background:center bottom/cover no-repeat;transform:scaleY(-1);filter:blur(7px) brightness(.55);opacity:.26;-webkit-mask-image:linear-gradient(to top,rgba(0,0,0,.9),transparent 78%);mask-image:linear-gradient(to top,rgba(0,0,0,.9),transparent 78%)}

  #af-favs .fav-cap{position:absolute;bottom:10px;left:0;right:0;text-align:center;font-size:1.65rem;font-weight:800;color:rgb(var(--color-text-bright));text-shadow:0 2px 10px #000;z-index:30;pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 24px;opacity:0;transition:opacity .4s ease}
  #af-favs .fav-sec.sec-in .fav-cap{opacity:1}
  html[data-af-palette="xbox"] #af-favs .fav-cap{text-shadow:0 1px 8px #fff,0 0 4px #fff}
  #af-favs .fav-empty{padding:40px 0;text-align:center;color:rgb(var(--color-text-light));font-size:1.3rem}

  /* ===== STATS 1.3 DECK ===== */
  #af-stats{position:fixed;top:var(--af-topnav,75px);left:var(--af-sb,380px);right:0;bottom:0;z-index:30;display:flex;overflow:hidden;opacity:0;pointer-events:none;transition:opacity .28s ease}
  #af-stats.open{opacity:1;pointer-events:auto}
  #af-stats.full{left:0;z-index:90;display:grid;grid-template-columns:var(--af-sb,380px) 1fr}
  #af-stats .st-scroll{flex:1;min-width:0;height:100%;display:flex;flex-direction:column;overflow-y:auto;overflow-x:hidden;padding:12px 24px 20px 0;box-sizing:border-box}
  #af-stats.is-overview .st-scroll{overflow:hidden;padding-bottom:14px}

  #af-stats .st-top{display:flex;align-items:center;gap:14px;margin-bottom:10px;flex:none}
  #af-stats h2{margin:0;display:flex;align-items:center;font-size:2.6rem;font-weight:900;text-transform:uppercase;letter-spacing:.1em;white-space:nowrap;color:rgb(var(--af-accent,255,150,70))}
  #af-stats .af-lbar{width:3px;height:2.4rem;flex:none;background:rgb(var(--af-accent,255,150,70));transform:scaleY(0);opacity:0;transition:transform .24s ease .22s,opacity .2s ease .22s}
  #af-stats .af-lmask{overflow:hidden;display:inline-flex;align-items:center;padding:20px 26px 20px 14px;margin:-20px -26px -20px 0}
  #af-stats .af-ltxt{display:inline-block;text-shadow:0 0 12px rgba(var(--af-accent,255,150,70),.65),0 0 28px rgba(var(--af-accent,255,150,70),.35);transform:translateX(-115%);opacity:0;transition:transform .34s cubic-bezier(.55,.05,.67,.19),opacity .24s ease}
  #af-stats.hdr-in .af-lbar{transform:scaleY(1);opacity:1}
  #af-stats.hdr-in .af-ltxt{transform:translateX(0);opacity:1;transition:transform .48s cubic-bezier(.22,1,.36,1) .14s,opacity .35s ease .14s}

  #af-stats .st-bar{margin-left:auto;display:flex;align-items:center;gap:10px}
  #af-stats .st-seg{display:inline-flex;align-items:center;padding:4px;border-radius:10px;background:color-mix(in srgb,var(--af-panel,#21120a) 86%,transparent);border:var(--af-border);backdrop-filter:blur(10px)}
  #af-stats .st-seg button{padding:6px 13px;margin:0 2px;border:0;border-radius:7px;background:transparent;color:rgb(var(--color-text-light));font-size:1.18rem;font-weight:700;white-space:nowrap;overflow:hidden;cursor:pointer;max-width:130px;opacity:1;transition:max-width .34s cubic-bezier(.22,1,.36,1),padding .34s cubic-bezier(.22,1,.36,1),margin .34s cubic-bezier(.22,1,.36,1),opacity .22s ease,background .15s,color .15s}
  #af-stats .st-seg button:hover{color:rgb(var(--color-text-bright))}
  #af-stats .st-seg button.on{background:var(--af-hi,#8f4718);color:#fff;box-shadow:inset 0 1px 0 var(--af-spec)}
  #af-stats[data-skind="manga"] .st-tabs button.anime-only{max-width:0;padding-left:0;padding-right:0;margin:0;opacity:0;pointer-events:none}

  #af-stats .st-body{flex:1;min-height:0;padding-left:24px;display:flex;flex-direction:column;gap:14px;opacity:0;transform:translateX(36px);transition:opacity .32s ease,transform .42s cubic-bezier(.22,1,.36,1)}
  #af-stats.is-overview .st-body{display:grid;grid-template-rows:minmax(240px,40%) 1fr;gap:14px}
  #af-stats.ready .st-body{opacity:1;transform:translateX(0)}

  #af-stats .st-ov-top{min-height:0;display:grid;grid-template-columns:minmax(320px,1fr) 2.35fr;gap:22px;align-items:stretch}
  #af-stats .st-kpis{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:12px;min-height:0}
  #af-stats .st-kpi{position:relative;padding:12px 10px 28px;border-radius:14px;background:color-mix(in srgb,var(--af-panel,#21120a) calc(var(--af-card-alpha,0.96) * 100%),transparent);backdrop-filter:blur(10px);border:var(--af-border);box-shadow:var(--af-shine);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;overflow:hidden}
  #af-stats .st-kpi b{font-size:clamp(3.6rem,4.6vw,5.2rem);font-weight:900;color:rgb(var(--af-accent,255,150,70));line-height:1}
  #af-stats .st-kpi span{position:absolute;bottom:10px;left:8px;right:8px;text-align:center;font-size:1.05rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:rgb(var(--color-text-light))}
  #af-stats .st-kpi.has-alt .kpi-main,#af-stats .st-kpi.has-alt .kpi-alt{position:absolute;inset:0;padding:12px 10px 28px;display:flex;flex-direction:column;align-items:center;justify-content:center;transition:opacity .2s ease,transform .22s ease}
  #af-stats .st-kpi.has-alt .kpi-alt{opacity:0;transform:translateY(6px);pointer-events:none}
  #af-stats .st-kpi.has-alt:hover .kpi-main{opacity:0;transform:translateY(-6px)}
  #af-stats .st-kpi.has-alt:hover .kpi-alt{opacity:1;transform:translateY(0)}

  #af-stats .st-pies{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;min-height:0;align-items:center}
  #af-stats .st-pie-card{padding:4px 6px;background:none;border:0;box-shadow:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;height:100%}
  #af-stats .st-pie-card h4{margin:0;font-size:1.2rem;font-weight:800;text-transform:uppercase;letter-spacing:.14em;color:rgb(var(--af-accent,255,150,70));text-shadow:0 0 12px rgba(var(--af-accent,255,150,70),.35)}
  #af-stats .st-pie-inner{display:flex;align-items:center;justify-content:center;gap:16px;width:100%;min-height:0}
  #af-stats .st-pie-inner svg{width:clamp(144px,13.5vw,192px);height:clamp(144px,13.5vw,192px);flex:none;transform:rotate(-90deg);overflow:visible;filter:drop-shadow(0 6px 14px rgba(0,0,0,.55))}
  #af-stats .st-slice{cursor:pointer;transition:filter .18s ease,stroke-width .18s ease}
  #af-stats .st-slice:hover,#af-stats .st-slice.lit{stroke-width:21;filter:drop-shadow(0 0 7px rgba(255,255,255,.95))}
  #af-stats .st-pie-leg{flex:1;min-width:0;max-width:150px;display:flex;flex-direction:column;gap:7px;font-size:1.12rem}
  #af-stats .st-pie-row{display:flex;align-items:center;gap:7px;cursor:pointer}
  #af-stats .st-pie-dot{width:10px;height:10px;border-radius:50%;flex:none;box-shadow:0 0 6px rgba(0,0,0,.5)}
  #af-stats .st-pie-lbl{flex:1;font-weight:700;color:rgb(var(--color-text-bright));overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-shadow:0 1px 4px rgba(0,0,0,.6)}
  #af-stats .st-pie-pct{color:rgb(var(--color-text-light));font-weight:700}

  #af-stats .st-charts{min-height:0;display:grid;grid-template-rows:repeat(4,1fr);gap:8px}
  #af-stats .st-chart{padding:6px 16px 4px;border-radius:12px;background:color-mix(in srgb,var(--af-panel,#21120a) calc(var(--af-card-alpha,0.96) * 100%),transparent);backdrop-filter:blur(8px);border:var(--af-border);box-shadow:var(--af-shine);display:flex;flex-direction:column;min-height:0}
  #af-stats .st-chart-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:2px;flex:none}
  #af-stats .st-chart-head h4{margin:0;font-size:1rem;font-weight:800;text-transform:uppercase;letter-spacing:.1em;color:rgb(var(--af-accent,255,150,70));border-left:3px solid rgb(var(--af-accent,255,150,70));padding-left:8px}
  #af-stats .st-svg-wrap{position:relative;flex:1;min-height:0;width:100%}
  #af-stats .st-svg-wrap svg{position:absolute;inset:0;width:100%;height:100%;display:block}
  #af-stats .st-pt{position:absolute;width:24px;height:24px;transform:translate(-50%,-50%);display:grid;place-items:center;cursor:pointer;z-index:2}
  #af-stats .st-dot{width:8px;height:8px;border-radius:50%;background:rgb(var(--af-accent,255,150,70));border:1.5px solid var(--af-panel);transition:transform .16s cubic-bezier(.22,1,.36,1),background .16s,box-shadow .16s}
  #af-stats .st-pt:hover .st-dot{transform:scale(1.85);background:#fff;box-shadow:0 0 10px rgb(var(--af-accent,255,150,70))}
  #af-stats .st-val{position:absolute;transform:translate(-50%,-100%) translateY(-7px);font-size:1.05rem;font-weight:700;color:rgb(var(--color-text-bright));pointer-events:none;white-space:nowrap}
  #af-stats .st-xlbl{position:absolute;bottom:0;transform:translateX(-50%);font-size:1.02rem;font-weight:700;color:rgb(var(--color-text-light));pointer-events:none;white-space:nowrap}

  #af-st-tip{position:fixed;z-index:400;pointer-events:none;padding:6px 13px;border-radius:9px;background:color-mix(in srgb,var(--af-panel,#21120a) 95%,transparent);backdrop-filter:blur(10px);border:1px solid rgba(var(--af-accent,255,150,70),.55);box-shadow:0 8px 22px rgba(0,0,0,.65),inset 0 1px 0 var(--af-spec);display:flex;flex-direction:column;align-items:center;gap:2px;white-space:nowrap;transform:translate(-50%,-100%) translateY(-12px);opacity:0;transition:opacity .14s ease}
  #af-st-tip.on{opacity:1}
  #af-st-tip span{font-size:1.02rem;font-weight:700;color:rgb(var(--color-text-light));text-transform:uppercase;letter-spacing:.05em}
  #af-st-tip b{font-size:1.35rem;font-weight:900;color:rgb(var(--af-accent,255,150,70));line-height:1.1}

  #af-stats .st-sort{display:flex;justify-content:flex-end;margin-bottom:-4px}
  #af-stats .st-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:16px;padding-bottom:140px}
  #af-stats .st-card{position:relative;z-index:1;padding:16px 18px;border-radius:14px;background:color-mix(in srgb,var(--af-panel,#21120a) calc(var(--af-card-alpha,0.96) * 100%),transparent);backdrop-filter:blur(10px);border:var(--af-border);box-shadow:var(--af-shine);display:flex;flex-direction:column;gap:12px;transition:border-color .18s,border-radius .18s}
  #af-stats .st-card:hover{z-index:40;border-color:rgba(var(--af-accent,255,150,70),.55)}
  #af-stats .st-card.has-drawer:hover{border-bottom-left-radius:0;border-bottom-right-radius:0}
  #af-stats .st-drawer{position:absolute;left:-1px;right:-1px;top:100%;z-index:41;padding:10px 16px 14px;border-radius:0 0 14px 14px;background:color-mix(in srgb,var(--af-panel,#21120a) 96%,transparent);backdrop-filter:blur(14px);border:1px solid rgba(var(--af-accent,255,150,70),.55);border-top:0;box-shadow:0 16px 32px rgba(0,0,0,.78);display:grid;grid-template-columns:repeat(4,1fr);gap:8px;opacity:0;pointer-events:none;transform:translateY(-6px);transition:opacity .2s ease,transform .22s cubic-bezier(.22,1,.36,1)}
  #af-stats .st-card:hover .st-drawer{opacity:1;pointer-events:auto;transform:translateY(0)}
  #af-stats .st-drawer a{aspect-ratio:2/3;border-radius:7px;overflow:hidden;border:var(--af-border);transition:transform .16s}
  #af-stats .st-drawer a:hover{transform:translateY(-3px)}
  #af-stats .st-drawer img{width:100%;height:100%;object-fit:cover;display:block}

  #af-stats .st-chead{display:flex;align-items:center;gap:12px}
  #af-stats .st-avatar{width:54px;height:54px;border-radius:50%;object-fit:cover;flex:none;border:2px solid rgba(var(--af-accent,255,150,70),.45)}
  #af-stats .st-ctitle{font-size:1.5rem;font-weight:800;color:rgb(var(--color-text-bright));text-decoration:none;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #af-stats .st-rank{width:28px;height:28px;border-radius:50%;flex:none;display:grid;place-items:center;background:rgb(var(--af-accent,255,150,70));color:#0a0a0a;font-size:1.15rem;font-weight:900}
  #af-stats .st-cnums{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
  #af-stats .st-cnums div{display:flex;flex-direction:column}
  #af-stats .st-cnums b{font-size:1.35rem;font-weight:800;color:rgb(var(--color-text-bright))}
  #af-stats .st-cnums small{font-size:1rem;color:rgb(var(--color-text-light));text-transform:uppercase;letter-spacing:.05em}

  #af-stats .st-card.is-studio{min-height:114px;padding:12px 16px;flex-direction:row;align-items:center;gap:12px;background:var(--af-deep)}
  #af-stats .st-sbg-wrap{position:absolute;inset:0;border-radius:inherit;overflow:hidden;pointer-events:none;z-index:0}
  #af-stats .st-sbg{position:absolute;inset:-14px;background:center/cover no-repeat;filter:blur(7px) brightness(.45)}
  #af-stats .st-card.is-studio > :not(.st-sbg-wrap):not(.st-drawer){position:relative;z-index:2}
  #af-stats .st-slogo{flex:1;min-width:0;display:grid;place-items:center;padding:12px 8px;margin:-12px -8px;text-decoration:none;color:#fff;font-size:1.7rem;font-weight:900;text-align:center;text-shadow:0 2px 10px #000;background:radial-gradient(ellipse 68% 64% at 50% 50%,rgba(255,255,255,.16),transparent 72%)}
  #af-stats .st-slogo img{max-width:100%;max-height:54px;width:auto;height:auto;object-fit:contain;filter:drop-shadow(0 2px 8px rgba(0,0,0,.9))}
  #af-stats .st-sstats{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:3px;text-align:right;text-shadow:0 1px 6px #000}
  #af-stats .st-sstats span{font-size:1.05rem;font-weight:800;color:rgb(var(--color-text-bright));white-space:nowrap}
  #af-stats .st-sstats small{font-size:.9rem;font-weight:700;color:rgb(var(--af-accent,255,150,70));margin-left:4px;text-transform:uppercase}
  #af-stats .st-panel{padding:18px 22px;border-radius:14px;background:color-mix(in srgb,var(--af-panel,#21120a) calc(var(--af-card-alpha,0.96) * 100%),transparent);border:var(--af-border);box-shadow:var(--af-shine)}`;
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: listCss }));

  const CHEVRON = '<svg class="chev" viewBox="0 0 12 8"><path d="M1 1.500l5 5 5-5"/></svg>';
  async function gql(query, variables) {
    const res = await fetch('/graphql', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        schema: 'default',
        'x-csrf-token': pageWin.al_token ?? ''
      },
      body: JSON.stringify({ query, variables })
    });
    const json = await res.json();
    if (json.errors) throw new Error(json.errors[0].message);
    return json.data;
  }

  const LIST_Q = `query($name:String,$type:MediaType){MediaListCollection(userName:$name,type:$type){user{mediaListOptions{scoreFormat}} lists{name isCustomList entries{id mediaId status score progress progressVolumes repeat private hiddenFromStatusLists notes customLists(asArray:true) startedAt{year month day} completedAt{year month day} updatedAt media{siteUrl studios{edges{isMain node{name siteUrl isAnimationStudio}}} title{userPreferred} coverImage{extraLarge} bannerImage format seasonYear startDate{year} genres countryOfOrigin isFavourite episodes chapters volumes}}}}}`;
  const DETAIL_Q = `query($id:Int){Media(id:$id){description(asHtml:true) siteUrl bannerImage relations{edges{relationType(version:2) node{siteUrl format status title{userPreferred} coverImage{extraLarge}}}} characters(sort:[ROLE,RELEVANCE],perPage:12){edges{role node{siteUrl name{userPreferred} image{large} favourites} voiceActors(language:JAPANESE){name{userPreferred}}}} staff(perPage:9,sort:[RELEVANCE]){edges{role node{siteUrl name{userPreferred} image{large}}}}}}`;
  const FAVS_Q = `query($name:String){User(name:$name){favourites{
    anime(perPage:25){nodes{siteUrl title{userPreferred} coverImage{extraLarge}}}
    manga(perPage:25){nodes{siteUrl title{userPreferred} coverImage{extraLarge}}}
    characters(perPage:25){nodes{siteUrl name{userPreferred} image{large}}}
    staff(perPage:25){nodes{siteUrl name{userPreferred} image{large}}}
    studios(perPage:25){nodes{siteUrl name media(sort:POPULARITY_DESC,perPage:1){nodes{coverImage{extraLarge} bannerImage}}}}
  }}}`;
  const STATS_Q = `query($name:String){User(name:$name){statistics{
    anime{count meanScore standardDeviation minutesWatched episodesWatched
      scores{score count meanScore minutesWatched}
      lengths{length count meanScore minutesWatched}
      formats{format count meanScore minutesWatched}
      statuses{status count meanScore minutesWatched}
      countries{country count meanScore minutesWatched}
      releaseYears{releaseYear count meanScore minutesWatched}
      startYears{startYear count meanScore minutesWatched}
      genres{genre count meanScore minutesWatched mediaIds}
      tags{tag{name} count meanScore minutesWatched mediaIds}
      voiceActors{voiceActor{name{userPreferred} image{large} siteUrl} count meanScore minutesWatched mediaIds}
      studios{studio{name siteUrl} count meanScore minutesWatched mediaIds}
      staff{staff{name{userPreferred} image{large} siteUrl} count meanScore minutesWatched mediaIds}}
    manga{count meanScore standardDeviation chaptersRead volumesRead
      scores{score count meanScore chaptersRead}
      lengths{length count meanScore chaptersRead}
      formats{format count meanScore chaptersRead}
      statuses{status count meanScore chaptersRead}
      countries{country count meanScore chaptersRead}
      releaseYears{releaseYear count meanScore chaptersRead}
      startYears{startYear count meanScore chaptersRead}
      genres{genre count meanScore chaptersRead mediaIds}
      tags{tag{name} count meanScore chaptersRead mediaIds}
      staff{staff{name{userPreferred} image{large} siteUrl} count meanScore chaptersRead mediaIds}}
  }}}`;
  const TYPES = { status: 'MediaListStatus', score: 'Float', progress: 'Int', progressVolumes: 'Int', repeat: 'Int', private: 'Boolean', hiddenFromStatusLists: 'Boolean', notes: 'String', customLists: '[String]', startedAt: 'FuzzyDateInput', completedAt: 'FuzzyDateInput' };

  let root = null, favRoot = null, statsRoot = null, statsUser = null, listUser = null, favUser = null, mediaType = 'ANIME', currentView = 'OVERVIEW', data = null, mine = false, activeList = null;
  let shown = [], index = 0, infoTimer = null, logoTimer = null, seqTimers = [], closing = false, off = false, menus = {}, popAnchor = null;
  let yrBoundMin = 1970, yrBoundMax = new Date().getFullYear();
  const nodes = new Map(), details = new Map(), drafts = new Map(), listCache = new Map(), favCache = new Map(), statsCache = new Map();
  const filters = { q: '', format: '', genres: '', countryOfOrigin: '', status: '', yearMin: 0, yearMax: 9999, sort: 'score' };
  const $l = s => root?.querySelector(s);
  const allEntries = () => [...new Map(data.lists.flatMap(l => l.entries).map(e => [e.id, e])).values()];
  const clearSeq = () => { seqTimers.forEach(clearTimeout); seqTimers = []; };

  function mountColdSidebar(host, user) {
    document.documentElement.classList.add('afl-cold');
    const navH = document.querySelector('#nav')?.offsetHeight || 75;
    const frame = document.createElement('iframe');
    frame.style.cssText = `top:-${navH}px;width:${innerWidth}px;height:${innerHeight}px`;
    frame.src = `/user/${encodeURIComponent(user)}/`;
    host.replaceChildren(Object.assign(document.createElement('p'), { textContent: 'Loading profile…' }), frame);
    const watch = setInterval(() => {
      if (!frame.isConnected) return clearInterval(watch);
      try {
        if (frame.contentDocument?.querySelector('.overview')) {
          host.querySelector('p')?.remove();
          frame.style.opacity = 1;
          clearInterval(watch);
        }
      } catch {}
    }, 250);
  }

  function mainStudio(media) {
    const all = media.studios?.edges || [];
    return (all.find(x => x.isMain && x.node.isAnimationStudio) ?? all.find(x => x.node.isAnimationStudio) ?? all.find(x => x.isMain) ?? all[0])?.node;
  }
  function preloadEntryLogo(e) {
    if (!e || mediaType !== 'ANIME') return;
    const name = mainStudio(e.media)?.name;
    if (name) getStudioLogo(name).then(url => { if (url) new Image().src = url; });
  }
  function addLogos(e) {
    if (!root || !e || mediaType !== 'ANIME') return;
    root.querySelectorAll('[data-studio]').forEach(async link => {
      if (link.querySelector('img')) return;
      const name = link.dataset.studio;
      const url = await getStudioLogo(name);
      if (!url || !link.isConnected) return;
      const img = new Image(); img.alt = img.title = name;
      img.onload = () => link.replaceChildren(img);
      img.src = url;
    });
  }

  async function loadList(keep, enterFromRight = false) {
    const cacheKey = `${listUser}:${mediaType}`;
    if (!keep && listCache.has(cacheKey)) {
      ({ data, mine } = listCache.get(cacheKey));
    } else {
      data = (await gql(LIST_Q, { name: listUser, type: mediaType })).MediaListCollection;
      mine = await gql('{Viewer{name}}').then(d => d.Viewer.name.toLowerCase() === listUser.toLowerCase(), () => false);
      listCache.set(cacheKey, { data, mine });
    }
    if (!root) return;
    const yrs = allEntries().map(e => e.media.seasonYear ?? e.media.startDate?.year).filter(Boolean);
    yrBoundMin = yrs.length ? Math.min(...yrs) : 1970;
    yrBoundMax = yrs.length ? Math.max(...yrs) : new Date().getFullYear();
    filters.yearMin = yrBoundMin;
    filters.yearMax = yrBoundMax;
    drawSidebar();
    applyFilters(keep, enterFromRight);
  }

  function applyFilters(keep, enterFromRight = false) {
    const source = activeList ? data.lists.find(l => l.name === activeList)?.entries ?? [] : allEntries();
    const yMin = filters.yearMin || yrBoundMin;
    const yMax = filters.yearMax || yrBoundMax;
    const yrFiltered = yMin > yrBoundMin || yMax < yrBoundMax;
    shown = source.filter(e => {
      const m = e.media, yr = m.seasonYear ?? m.startDate?.year ?? 0;
      return m.title.userPreferred.toLowerCase().includes(filters.q.toLowerCase())
        && (!filters.format || String(m.format) === filters.format)
        && (!filters.countryOfOrigin || String(m.countryOfOrigin) === filters.countryOfOrigin)
        && (!yrFiltered || (yr && yr >= yMin && yr <= yMax))
        && (!filters.genres || m.genres.includes(filters.genres))
        && (!filters.status || e.status === filters.status);
    }).sort((a, b) => filters.sort === 'title'
      ? a.media.title.userPreferred.localeCompare(b.media.title.userPreferred)
      : (b[filters.sort] ?? 0) - (a[filters.sort] ?? 0));
    index = Math.max(0, shown.findIndex(e => e.mediaId === keep));
    for (const el of nodes.values()) el.remove();
    nodes.clear();
    if (!$l('.stage .caption')) {
      const cap = document.createElement('div');
      cap.className = 'caption';
      $l('.stage').appendChild(cap);
    }
    showCarousel(enterFromRight);
  }

  function updateYearFill() {
    const fill = $l('.af-dual-fill'), lbl = $l('.af-yr-val');
    if (!fill || !lbl) return;
    const span = Math.max(1, yrBoundMax - yrBoundMin);
    const p1 = ((filters.yearMin - yrBoundMin) / span) * 100;
    const p2 = ((filters.yearMax - yrBoundMin) / span) * 100;
    fill.style.left = p1 + '%';
    fill.style.right = (100 - p2) + '%';
    lbl.textContent = `${filters.yearMin} – ${filters.yearMax}`;
  }

  function drawSidebar() {
    const all = allEntries();
    const list_ = values => [...new Set(values)].filter(Boolean).sort().map(v => [String(v), String(v).replace(/_/g, ' ')]);
    menus = {
      format: ['Format', list_(all.map(e => e.media.format))],
      status: ['Status', list_(all.map(e => e.status))],
      genres: ['Genre', list_(all.flatMap(e => e.media.genres))],
      countryOfOrigin: ['Country', list_(all.map(e => e.media.countryOfOrigin))],
      sort: ['Sort', [['score', 'Score'], ['title', 'Title'], ['progress', 'Progress'], ['updatedAt', 'Updated']]]
    };
    const drop = ([key, [label, values]]) => `<button class="pick end" data-menu="${key}"><span>${esc(values.find(v => v[0] === filters[key])?.[1] ?? label)}</span>${CHEVRON}</button>`;
    const controls = $l('.af-controls');
    if (controls) {
      controls.innerHTML = `<input data-f="q" placeholder="Search..." value="${esc(filters.q)}">
        <div class="af-pills">${['', ...data.lists.map(l => l.name)].map(n => `<button data-list="${esc(n)}" class="${n === (activeList ?? '') ? 'on' : ''}">${esc(n || 'All')}</button>`).join('')}</div>
        <div class="af-stack">${Object.entries(menus).map(drop).join('')}</div>
        <div class="af-yr-wrap">
          <div class="af-yr-head"><span>Year Range</span><b class="af-yr-val">${filters.yearMin} – ${filters.yearMax}</b></div>
          <div class="af-dual">
            <div class="af-dual-track"></div><div class="af-dual-fill"></div>
            <input type="range" data-yr="min" min="${yrBoundMin}" max="${yrBoundMax}" value="${filters.yearMin}">
            <input type="range" data-yr="max" min="${yrBoundMin}" max="${yrBoundMax}" value="${filters.yearMax}">
          </div>
        </div>
        <div class="af-foot"><button data-act="shuffle">Shuffle</button><button data-act="normal">Normal list</button></div>`;
      updateYearFill();
    }
  }

  function showCarousel(enterFromRight = false) {
    const stage = $l('.stage');
    const w = (stage.clientHeight || 320) * 0.7 * 2 / 3;
    stage.style.setProperty('--w', w + 'px');
    const keep = new Set();
    const entering = [];
    let order = 0;

    for (let i = Math.max(0, index - 7); i <= Math.min(shown.length - 1, index + 7); i++) {
      const e = shown[i];
      keep.add(e.id);
      let el = nodes.get(e.id);
      const d = i - index, s = Math.sign(d), n = Math.abs(d);
      const targetTf = d ? `translateX(${s * (w * 0.95 + (n - 1) * w * 0.34)}px) translateZ(-170px) rotateY(${-s * 58}deg)` : 'translateZ(60px)';
      const targetFilter = d ? `brightness(${Math.max(0.15, 0.45 - n * 0.05)}) blur(${Math.min(3, n * 0.7)}px)` : 'none';
      const targetOp = n > 6 ? 0 : 1;

      if (!el) {
        el = document.createElement('div');
        el.className = 'item';
        el.innerHTML = `<img src="${esc(e.media.coverImage.extraLarge)}"><img src="${esc(e.media.coverImage.extraLarge)}">`;
        el.style.zIndex = 20 - n;
        if (enterFromRight) {
          el.style.transition = 'none';
          el.style.transform = `translateX(${w * 5.6 + order * w * 0.45}px) translateZ(-170px) rotateY(-58deg)`;
          el.style.opacity = 0;
          stage.appendChild(el);
          nodes.set(e.id, el);
          entering.push({ el, delay: order * 45, targetTf, targetFilter, targetOp });
          order++;
        } else {
          el.style.opacity = 0;
          stage.appendChild(el);
          nodes.set(e.id, el);
          el.offsetWidth;
          el.style.transform = targetTf;
          el.style.filter = targetFilter;
          el.style.opacity = targetOp;
        }
      } else {
        el.style.transition = '';
        el.style.transitionDelay = '';
        el.style.transform = targetTf;
        el.style.filter = targetFilter;
        el.style.opacity = targetOp;
        el.style.zIndex = 20 - n;
      }
      el.onclick = () => i === index ? window.open(e.media.siteUrl, '_blank', 'noopener') : go(i);
    }

    if (entering.length) {
      stage.offsetWidth;
      requestAnimationFrame(() => {
        entering.forEach(({ el, delay, targetTf, targetFilter, targetOp }) => {
          el.style.transition = `transform .95s cubic-bezier(.16, 1, .3, 1) ${delay}ms, filter .75s ease-out ${delay}ms, opacity .65s ease-out ${delay}ms`;
          el.style.transform = targetTf;
          el.style.filter = targetFilter;
          el.style.opacity = targetOp;
          setTimeout(() => { if (el.isConnected) { el.style.transition = ''; el.style.transitionDelay = ''; } }, 1100 + delay);
        });
      });
    }

    for (const [id, el] of nodes) if (!keep.has(id)) { el.remove(); nodes.delete(id); }
    const e = shown[index];
    $l('.caption').textContent = e ? `${e.media.title.userPreferred}  (${index + 1}/${shown.length})` : 'Nothing here';
    drawEditor(e);
    drawInfo(e);
    [-2, -1, 1, 2].forEach(offset => preloadEntryLogo(shown[index + offset]));
  }
  function go(i) {
    const next = Math.max(0, Math.min(shown.length - 1, i));
    if (next !== index) { index = next; showCarousel(false); }
  }

  function cleanHtml(html) {
    const doc = new DOMParser().parseFromString(html ?? '', 'text/html');
    doc.querySelectorAll('script,style,iframe,object,embed,form,link,meta').forEach(n => n.remove());
    doc.body.querySelectorAll('*').forEach(el => [...el.attributes].forEach(a => {
      if (/^on|^style$/i.test(a.name) || /^\s*(javascript|data):/i.test(a.value)) el.removeAttribute(a.name);
    }));
    return doc.body.innerHTML;
  }
  function drawInfo(e) {
    clearTimeout(infoTimer);
    const box = $l('.info');
    if (!e) return (box.innerHTML = '');
    const cached = details.get(e.mediaId);
    if (cached) return renderInfo(cached);
    box.innerHTML = '<div class="body">Rest here to load details…</div>';
    infoTimer = setTimeout(async () => {
      try {
        const m = (await gql(DETAIL_Q, { id: e.mediaId })).Media;
        details.set(e.mediaId, m);
        if (root && shown[index]?.id === e.id) renderInfo(m);
      } catch (err) { if (shown[index]?.id === e.id) box.textContent = 'Could not load: ' + err.message; }
    }, 900);
  }

  function favTier(n) {
    if (n >= 30000) return 8;
    if (n >= 20000) return 7;
    if (n >= 15000) return 6;
    if (n >= 10000) return 5;
    if (n >= 9000) return 4;
    if (n >= 7000) return 3;
    if (n >= 6000) return 2;
    if (n >= 5000) return 1;
    return 0;
  }
  const fmtFav = n => n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(n);

  function wireStripScroll(strip) {
    let cur = strip.scrollLeft, tgt = strip.scrollLeft, anim = false, lastT = 0, scrollEndTimer = null;

    const syncFade = () => {
      const max = strip.scrollWidth - strip.clientWidth;
      if (max <= 4) { strip.dataset.fade = 'none'; return; }
      const atL = strip.scrollLeft <= 4;
      const atR = strip.scrollLeft >= max - 4;
      strip.dataset.fade = atL && atR ? 'none' : atL ? 'right' : atR ? 'left' : 'both';
    };
    syncFade();
    strip.addEventListener('scroll', syncFade, { passive: true });

    const step = now => {
      if (!strip.isConnected) { anim = false; return; }
      const dt = Math.min(now - lastT, 50);
      lastT = now;
      cur += (tgt - cur) * (1 - Math.exp(-dt / 120));
      strip.scrollLeft = cur;
      syncFade();
      if (Math.abs(tgt - cur) > 0.6) requestAnimationFrame(step);
      else { strip.scrollLeft = tgt; anim = false; syncFade(); }
    };

    strip.addEventListener('wheel', ev => {
      const max = strip.scrollWidth - strip.clientWidth;
      if (max <= 4) return;
      const delta = (Math.abs(ev.deltaY) > Math.abs(ev.deltaX) ? ev.deltaY : ev.deltaX) * (ev.deltaMode === 1 ? 40 : 1);
      if (!delta) return;
      ev.preventDefault();
      ev.stopPropagation();

      strip.classList.add('scrolling');
      clearTimeout(scrollEndTimer);
      scrollEndTimer = setTimeout(() => strip.classList.remove('scrolling'), 220);

      if (!anim) { cur = strip.scrollLeft; tgt = cur; }
      tgt = Math.max(0, Math.min(max, tgt + delta * 1.15));
      if (!anim) { anim = true; lastT = performance.now(); requestAnimationFrame(step); }
    }, { passive: false });
  }

  function renderInfo(m) {
    const descHtml = cleanHtml(m.description).replace(/(<br\s*\/?>\s*){3,}/g, '<br><br>').replace(/(\s|&nbsp;|<br\s*\/?>)+$/, '');
    const descBlock = descHtml
      ? `<div class="descwrap"><button class="more" data-act="more" title="Show description">${CHEVRON}</button><div class="desc">${descHtml}</div></div>`
      : '';

    const charStrip = m.characters.edges.length
      ? `<h3>Characters</h3><div class="strip char-strip">${m.characters.edges.map(x => {
          const favs = x.node.favourites ?? 0;
          const tier = favTier(favs);
          const sub = x.voiceActors[0]?.name.userPreferred ?? x.role;
          return `<a class="char-card" data-tier="${tier}" href="${esc(x.node.siteUrl)}" target="_blank">
            <div class="char-frame"><img loading="lazy" src="${esc(x.node.image.large)}">${favs ? `<span class="char-fav">♥ ${fmtFav(favs)}</span>` : ''}</div>
            <span class="char-name">${esc(x.node.name.userPreferred)}</span><small>${esc(sub)}</small></a>`;
        }).join('')}</div>` : '';

    const relStrip = m.relations.edges.length
      ? `<h3>Relations</h3><div class="strip rel-strip">${m.relations.edges.map(x => {
          const type = x.relationType.replace(/_/g, ' ');
          const sub = [x.node.format, x.node.status].filter(Boolean).map(s => s.replace(/_/g, ' ')).join(' · ');
          return `<a class="rel-card" href="${esc(x.node.siteUrl)}" target="_blank">
            <div class="rel-cover"><img loading="lazy" src="${esc(x.node.coverImage.extraLarge)}"><span class="rel-badge">${esc(type)}</span></div>
            <div class="rel-meta"><span class="rel-type">${esc(type)}</span><span class="rel-title">${esc(x.node.title.userPreferred)}</span><span class="rel-sub">${esc(sub)}</span></div>
          </a>`;
        }).join('')}</div>` : '';

    const staffStrip = m.staff.edges.length
      ? `<h3>Staff</h3><div class="strip staff-strip">${m.staff.edges.map(x =>
          `<a class="staff-card" href="${esc(x.node.siteUrl)}" target="_blank"><img loading="lazy" src="${esc(x.node.image.large)}"><span>${esc(x.node.name.userPreferred)}</span><small>${esc(x.role)}</small></a>`
        ).join('')}</div>` : '';

    const box = $l('.info');
    box.classList.add('fading');
    const html = `<div class="body">${descBlock}${charStrip}${relStrip}${staffStrip}</div>`;
    setTimeout(() => {
      if (!box.isConnected) return;
      box.innerHTML = html;
      box.querySelectorAll('.strip').forEach(wireStripScroll);
      root.querySelectorAll('.char-card').forEach(card => {
        const frame = card.querySelector('.char-frame');
        if (!frame) return;
        card.addEventListener('mousemove', ev => {
          const r = frame.getBoundingClientRect();
          const px = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
          const py = Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height));
          frame.style.transform = `perspective(700px) rotateX(${((0.5 - py) * 24).toFixed(1)}deg) rotateY(${((px - 0.5) * 26).toFixed(1)}deg) scale(1.06)`;
          frame.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
          frame.style.setProperty('--my', (py * 100).toFixed(1) + '%');
        });
        card.addEventListener('mouseleave', () => { frame.style.transform = ''; });
      });
      box.scrollTop = 0;
      requestAnimationFrame(() => box.classList.remove('fading'));
    }, 120);
  }

  const STATUSES_A = { CURRENT: 'Watching', PLANNING: 'Plan to watch', COMPLETED: 'Completed', REPEATING: 'Rewatching', PAUSED: 'Paused', DROPPED: 'Dropped' };
  const STATUSES_M = { CURRENT: 'Reading', PLANNING: 'Plan to read', COMPLETED: 'Completed', REPEATING: 'Rereading', PAUSED: 'Paused', DROPPED: 'Dropped' };
  const statusMap = () => mediaType === 'ANIME' ? STATUSES_A : STATUSES_M;
  const closePops = () => root?.querySelectorAll('.pop').forEach(n => n.remove());
  const toDate = d => d?.year && d.month && d.day ? `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}` : '';
  const parseDate = iso => { const [year, month, day] = iso ? iso.split('-').map(Number) : [null, null, null]; return { year, month, day }; };

  function setValue(k, value) {
    const e = shown[index];
    drafts.set(e.id, { ...drafts.get(e.id), [k]: value });
    drawEditor(e);
  }
  function popup(anchor, cls) {
    closePops(); popAnchor = anchor;
    const pop = Object.assign(document.createElement('div'), { className: 'pop ' + cls });
    root.appendChild(pop);
    requestAnimationFrame(() => place(pop, anchor));
    return pop;
  }
  function place(pop, anchor) {
    const a = anchor.getBoundingClientRect(), below = innerHeight - a.bottom - 14, above = a.top - 14;
    const up = below < Math.min(pop.scrollHeight, 320) && above > below;
    pop.style.maxHeight = Math.max(below, above) + 'px';
    pop.style.minWidth = a.width + 'px';
    pop.style.left = Math.min(a.left, innerWidth - pop.offsetWidth - 8) + 'px';
    pop.style.top = (up ? Math.max(8, a.top - pop.offsetHeight - 6) : a.bottom + 6) + 'px';
  }
  function filterMenu(anchor) {
    const key = anchor.dataset.menu, [label, values] = menus[key];
    const all = key === 'sort' ? values : [['', 'Any ' + label.toLowerCase()], ...values];
    const pop = popup(anchor, '');
    pop.innerHTML = all.map(([v, n]) => `<button data-filter="${key}" data-to="${esc(v)}" class="${v === filters[key] ? 'on' : ''}">${esc(n)}</button>`).join('');
    place(pop, anchor);
  }
  function statusMenu(anchor) {
    const e = shown[index], now = drafts.get(e.id)?.status ?? e.status;
    popup(anchor, '').innerHTML = Object.entries(statusMap()).map(([k, n]) => `<button data-val="${k}" class="${k === now ? 'on' : ''}">${n}</button>`).join('');
  }
  function calendar(anchor, k, year, month) {
    const e = shown[index], value = toDate((drafts.get(e.id) ?? {})[k] ?? e[k]);
    const base = value ? new Date(value + 'T12:00') : new Date();
    const first = new Date(year ?? base.getFullYear(), month ?? base.getMonth(), 1);
    const y = first.getFullYear(), m = first.getMonth();
    const iso = d => toDate({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() });
    const nav = (label, ny, nm) => `<button data-go="${ny},${nm}" data-key="${k}">${label}</button>`;
    let days = '';
    for (let i = 0; i < 42; i++) {
      const d = new Date(y, m, 1 - first.getDay() + i);
      const cls = [d.getMonth() !== m && 'dim', iso(d) === iso(new Date()) && 'today', iso(d) === value && 'on'].filter(Boolean).join(' ');
      days += `<button data-day="${iso(d)}" data-key="${k}" class="${cls}">${d.getDate()}</button>`;
    }
    popup(anchor, 'cal').innerHTML = `<div class="top">${nav('«', y - 1, m)}${nav('‹', y, m - 1)}<b>${y}&emsp;${first.toLocaleString('en', { month: 'long' })}</b>${nav('›', y, m + 1)}${nav('»', y + 1, m)}</div>`
      + ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => `<small>${d}</small>`).join('') + days;
  }

  function drawEditor(e) {
    const form = $l('.form');
    if (!e) return (form.innerHTML = '');
    const v = { ...e, ...drafts.get(e.id) };
    const lists = drafts.get(e.id)?.customLists ?? e.customLists?.filter(c => c.enabled).map(c => c.name) ?? [];
    const max = { POINT_100: 100, POINT_10_DECIMAL: 10, POINT_10: 10, POINT_5: 5, POINT_3: 3 }[data.user.mediaListOptions.scoreFormat];
    const dis = mine ? '' : 'disabled';
    const date = (k, label) => `<div class="field">${label}<div class="date"><button class="pick" data-cal="${k}" ${dis}><span>▦</span>${toDate(v[k])}</button>${mine && toDate(v[k]) ? `<button class="x" data-day="" data-key="${k}" title="Clear">×</button>` : ''}</div></div>`;
    const num = (k, label, extra) => `<label class="field">${label}<input type="number" min="0" ${extra} data-k="${k}" value="${v[k] ?? 0}" ${dis}></label>`;
    const check = (attr, label, on) => `<label class="check"><input type="checkbox" ${attr} ${on ? 'checked' : ''} ${dis}>${esc(label)}</label>`;
    const banner = e.media.bannerImage, studio = mediaType === 'ANIME' ? mainStudio(e.media) : null;

    let headBrand = '';
    let needsAsyncLogo = false;
    if (mediaType === 'ANIME' && studio) {
      const cachedUrl = MY_LOGOS[studio.name] || logoCache[studio.name];
      if (cachedUrl) {
        headBrand = `<a href="${esc(studio.siteUrl)}" target="_blank" data-studio="${esc(studio.name)}"><img src="${esc(cachedUrl)}" alt="${esc(studio.name)}" title="${esc(studio.name)}"></a>`;
      } else {
        headBrand = `<a href="${esc(studio.siteUrl)}" target="_blank" data-studio="${esc(studio.name)}"><span class="af-mag-word">${esc(studio.name)}</span></a>`;
        needsAsyncLogo = true;
      }
    }

    const progLabel = mediaType === 'ANIME' ? 'Episode Progress' : 'Chapter Progress';
    const progMax = mediaType === 'ANIME' ? e.media.episodes : e.media.chapters;
    const repLabel = mediaType === 'ANIME' ? 'Total Rewatches' : 'Total Rereads';

    form.innerHTML = `<div class="head"><div class="art" ${banner ? `style="background-image:url('${esc(banner)}')"` : ''}></div>
        <div class="studio">${headBrand}</div>
        ${mine ? `<button class="heart ${e.media.isFavourite ? 'on' : ''}" data-act="fav" title="Favorite">♥</button><button class="save" data-act="save">Save</button>` : ''}</div>
      <div class="fields">
        <div class="field">Status<button class="pick end" data-act="status" ${dis}>${statusMap()[v.status]}${CHEVRON}</button></div>
        ${num('score', 'Score', `max="${max}" step="${max === 10 ? 0.1 : 1}"`)}
        ${num('progress', progLabel, progMax ? `max="${progMax}"` : '')}
        <div class="lists">Custom Lists${(e.customLists ?? []).map(c => check(`data-custom="${esc(c.name)}"`, c.name, lists.includes(c.name))).join('')}<hr>
          ${check('data-k="hiddenFromStatusLists"', 'Hide from status lists', v.hiddenFromStatusLists)}${check('data-k="private"', 'Private', v.private)}</div>
        ${date('startedAt', 'Start Date')}${date('completedAt', 'Finish Date')}${num('repeat', repLabel, '')}
        <label class="field notes">Notes<textarea rows="3" data-k="notes" ${dis}>${esc(v.notes)}</textarea></label>
        ${mine ? '<button class="del" data-act="delete">Delete</button>' : '<p class="del">Read only</p>'}
      </div>`;
    clearTimeout(logoTimer);
    if (needsAsyncLogo) logoTimer = setTimeout(() => addLogos(e), 120);
  }

  function editEntry(t) {
    const e = shown[index], k = t.dataset.k;
    const draft = drafts.get(e.id) ?? {};
    if (t.dataset.custom !== undefined) draft.customLists = [...root.querySelectorAll('[data-custom]:checked')].map(x => x.dataset.custom);
    else draft[k] = t.type === 'checkbox' ? t.checked : t.type === 'number' ? Number(t.value) : t.value;
    drafts.set(e.id, draft);
    $l('[data-act="save"]').textContent = 'Save changes';
  }

  async function actList(name) {
    if (name === 'normal') { off = true; closeListDeck(true); return; }
    if (name === 'shuffle') return go(Math.floor(Math.random() * shown.length));
    const e = shown[index];
    try {
      if (name === 'save') {
        const draft = drafts.get(e.id);
        if (!draft) return;
        const keys = Object.keys(draft);
        await gql(`mutation($mediaId:Int,${keys.map(k => `$${k}:${TYPES[k]}`).join(',')}){SaveMediaListEntry(mediaId:$mediaId,${keys.map(k => `${k}:$${k}`).join(',')}){id}}`, { mediaId: e.mediaId, ...draft });
        drafts.delete(e.id);
      } else if (name === 'fav') {
        const arg = mediaType === 'ANIME' ? 'animeId' : 'mangaId';
        await gql(`mutation($id:Int){ToggleFavourite(${arg}:$id){${mediaType.toLowerCase()}{pageInfo{total}}}}`, { id: e.mediaId });
      } else if (name === 'delete') {
        if (!confirm(`Remove "${e.media.title.userPreferred}" from your list?`)) return;
        await gql('mutation($id:Int){DeleteMediaListEntry(id:$id){deleted}}', { id: e.id });
        drafts.delete(e.id);
      }
      await loadList(e.mediaId);
    } catch (err) { alert('AniList said: ' + err.message); }
  }

  let lastStep = 0, wheelSum = 0;
  function ensureDeck(cold) {
    addSettings();
    if (root) {
      if (!!root.querySelector('.prof') === cold) return;
      root.remove(); root = null; nodes.clear();
    }
    root = document.createElement('div');
    root.id = 'afl';
    if (cold) root.classList.add('full');
    const initTitle = mediaType === 'ANIME' ? 'ANIME LIST' : 'MANGA LIST';
    root.innerHTML = `${cold ? '<div class="prof"></div>' : ''}<main><aside><h2><span class="af-lbar"></span><span class="af-lmask"><span class="af-ltxt">${initTitle}</span></span></h2><div class="af-controls">Loading…</div></aside><div class="stage"><div class="caption"></div></div><div class="bottom"><div class="box info"></div><div class="box form"></div></div></main>`;
    document.body.appendChild(root);

    root.addEventListener('click', ev => {
      const b = ev.target.closest('button');
      if (!b) return ev.target.closest('.pop') ? undefined : closePops();
      const d = b.dataset;
      if (d.list !== undefined) { activeList = d.list || null; drawSidebar(); applyFilters(); }
      else if (d.act === 'status') statusMenu(b);
      else if (d.menu) filterMenu(b);
      else if (d.filter) { filters[d.filter] = d.to; closePops(); drawSidebar(); applyFilters(); }
      else if (d.act === 'more') {
        const open = $l('.desc')?.classList.toggle('open');
        b.classList.toggle('open', !!open);
        b.title = open ? 'Hide description' : 'Show description';
      }
      else if (d.val) setValue('status', d.val);
      else if (d.cal) calendar(b, d.cal);
      else if (d.go) { const [y, m] = d.go.split(',').map(Number); calendar(popAnchor, d.key, y, m); }
      else if (d.day !== undefined) setValue(d.key, parseDate(d.day));
      else if (d.act) actList(d.act);
    });
    root.addEventListener('input', ev => {
      const t = ev.target;
      if (t.dataset.yr) {
        const v = Number(t.value);
        if (t.dataset.yr === 'min') { filters.yearMin = Math.min(v, filters.yearMax); t.value = filters.yearMin; }
        else { filters.yearMax = Math.max(v, filters.yearMin); t.value = filters.yearMax; }
        updateYearFill();
        applyFilters();
      } else if (t.dataset.f) { filters[t.dataset.f] = t.value; applyFilters(); }
      else if (t.dataset.k || t.dataset.custom !== undefined) editEntry(t);
    });
    $l('.stage').addEventListener('wheel', ev => {
      ev.preventDefault();
      wheelSum += ev.deltaY * (ev.deltaMode === 1 ? 40 : 1);
      if (Math.abs(wheelSum) < 30 || Date.now() - lastStep < 90) return;
      lastStep = Date.now();
      go(index + Math.sign(wheelSum));
      wheelSum = 0;
    }, { passive: false });

    if (cold) mountColdSidebar($l('.prof'), listUser);
  }

  /* ===== FAVORITES 5-CAROUSEL DECK ===== */
  let favTimers = [];
  const clearFavTimers = () => { favTimers.forEach(clearTimeout); favTimers = []; };

  function buildFavCarousel(title, items, mode = 'cover', showDivider = true) {
    const isStudio = mode === 'studio';
    const isStaff = mode === 'staff';
    const sec = document.createElement('section');
    sec.className = 'fav-sec';
    sec.innerHTML = `${showDivider ? '<div class="fav-div"></div>' : ''}<h3>${esc(title)}</h3>`;
    if (!items.length) {
      sec.innerHTML += '<div class="fav-empty">No favorites yet</div>';
      sec.afAnimateIn = delay => favTimers.push(setTimeout(() => sec.classList.add('sec-in'), delay));
      sec.afAnimateOut = () => sec.classList.remove('sec-in');
      return sec;
    }

    const stage = document.createElement('div');
    stage.className = 'fav-stage';
    const cap = document.createElement('div');
    cap.className = 'fav-cap';
    stage.appendChild(cap);
    sec.appendChild(stage);

    let idx = 0, wSum = 0, lastW = 0;
    const w = isStudio ? 348 : isStaff ? 234 : 196;

    const targetOf = i => {
      const d = i - idx, s = Math.sign(d), n = Math.abs(d);
      const shift = isStudio ? (w * 0.86 + (n - 1) * w * 0.44) : (w * 1.16 + (n - 1) * w * 0.50);
      return {
        tf: d ? `translateX(${s * shift}px) translateZ(-170px) rotateY(${-s * 54}deg)` : 'translateZ(60px)',
        flt: d ? `brightness(${Math.max(0.18, 0.52 - n * 0.05)}) blur(${Math.min(2.8, n * 0.55)}px)` : 'none',
        op: n > 8 ? 0 : 1,
        z: 20 - n,
        pe: n > 8 ? 'none' : 'auto'
      };
    };

    const els = items.map((it, i) => {
      const el = document.createElement('div');
      el.className = 'fav-item' + (isStudio ? ' studio-card' : isStaff ? ' staff-card' : '');
      if (isStudio) {
        const bgUrl = it.media?.nodes?.[0]?.coverImage?.extraLarge || it.media?.nodes?.[0]?.bannerImage || '';
        el.innerHTML = `<div class="st-box"><div class="st-bg" ${bgUrl ? `style="background-image:url('${esc(bgUrl)}')"` : ''}></div><div class="st-fg"><span class="af-mag-word">${esc(it.name)}</span></div></div><div class="st-ref" ${bgUrl ? `style="background-image:url('${esc(bgUrl)}')"` : ''}></div>`;
        getStudioLogo(it.name).then(url => {
          if (!url || !el.isConnected) return;
          const img = new Image(); img.alt = it.name;
          img.onload = () => el.querySelector('.st-fg')?.replaceChildren(img);
          img.src = url;
        });
      } else {
        const imgUrl = it.coverImage?.extraLarge || it.image?.large || '';
        el.innerHTML = `<img loading="lazy" src="${esc(imgUrl)}"><img loading="lazy" src="${esc(imgUrl)}">`;
      }
      el.onclick = () => i === idx ? window.open(it.siteUrl, '_blank', 'noopener') : render(i);
      stage.appendChild(el);
      return el;
    });

    function render(nextIdx) {
      idx = Math.max(0, Math.min(items.length - 1, nextIdx));
      els.forEach((el, i) => {
        const t = targetOf(i);
        el.classList.remove('af-shuffle-out');
        el.style.transition = '';
        el.style.transitionDelay = '';
        el.style.transform = t.tf;
        el.style.filter = t.flt;
        el.style.opacity = t.op;
        el.style.zIndex = t.z;
        el.style.pointerEvents = t.pe;
      });
      const cur = items[idx];
      cap.textContent = cur?.title?.userPreferred || cur?.name?.userPreferred || cur?.name || '';
    }

    sec.afPrepRight = () => {
      sec.classList.remove('sec-in');
      els.forEach((el, i) => {
        const t = targetOf(i);
        el.classList.remove('af-shuffle-out');
        el.style.transition = 'none';
        el.style.transform = `translateX(${w * 6.2 + i * w * 0.45}px) translateZ(-170px) rotateY(-54deg)`;
        el.style.opacity = 0;
        el.style.zIndex = t.z;
      });
    };

    sec.afAnimateIn = baseDelay => {
      sec.afPrepRight();
      const cur = items[idx];
      cap.textContent = cur?.title?.userPreferred || cur?.name?.userPreferred || cur?.name || '';
      favTimers.push(setTimeout(() => {
        if (!sec.isConnected) return;
        sec.classList.add('sec-in');
        stage.offsetWidth;
        els.forEach((el, i) => {
          const t = targetOf(i);
          const d = Math.min(i, 8) * 45;
          el.style.transition = `transform .95s cubic-bezier(.16, 1, .3, 1) ${d}ms, filter .75s ease-out ${d}ms, opacity .65s ease-out ${d}ms`;
          el.style.transform = t.tf;
          el.style.filter = t.flt;
          el.style.opacity = t.op;
          el.style.pointerEvents = t.pe;
          favTimers.push(setTimeout(() => {
            if (el.isConnected) { el.style.transition = ''; el.style.transitionDelay = ''; }
          }, 1100 + d));
        });
      }, baseDelay));
    };

    sec.afAnimateOut = (dir = 1) => {
      sec.classList.remove('sec-in');
      els.forEach((el, i) => {
        el.classList.add('af-shuffle-out');
        el.style.transitionDelay = `${Math.min(i, 8) * 35}ms`;
        el.style.transform = `translateX(${dir * (w * 6.2 + i * w * 0.45)}px) translateZ(-170px) rotateY(${-dir * 54}deg)`;
        el.style.opacity = 0;
      });
    };

    stage.addEventListener('wheel', ev => {
      const sr = stage.getBoundingClientRect();
      const relX = (ev.clientX - sr.left) / sr.width;
      if (relX < 0.25 || relX > 0.75) return;
      if (items.length <= 1) return;
      const dy = (Math.abs(ev.deltaY) > Math.abs(ev.deltaX) ? ev.deltaY : ev.deltaX) * (ev.deltaMode === 1 ? 40 : 1);
      if (!dy) return;
      ev.preventDefault();
      ev.stopPropagation();
      wSum += dy;
      if (Math.abs(wSum) < 28 || Date.now() - lastW < 85) return;
      lastW = Date.now();
      render(idx + Math.sign(wSum));
      wSum = 0;
    }, { passive: false });

    return sec;
  }

  async function openFavDeck(u, baseDelay = 0, cold = false) {
    addSettings();
    clearFavTimers();
    if (favRoot && !!favRoot.querySelector('.prof') !== cold) {
      favRoot.remove(); favRoot = null;
    }
    if (!favRoot) {
      favRoot = document.createElement('div');
      favRoot.id = 'af-favs';
      if (cold) favRoot.classList.add('full');
      favRoot.innerHTML = `${cold ? '<div class="prof"></div>' : ''}<div class="fav-scroll"></div>`;
      document.body.appendChild(favRoot);
      if (cold) mountColdSidebar(favRoot.querySelector('.prof'), u);
    }

    const scroller = favRoot.querySelector('.fav-scroll');
    const headerHtml = '<h2><span class="af-lbar"></span><span class="af-lmask"><span class="af-ltxt">FAVORITES</span></span></h2>';
    if (favUser !== u || !scroller.querySelector('.fav-sec')) {
      favUser = u;
      scroller.innerHTML = headerHtml + '<div class="fav-empty">Loading favorites…</div>';
      try {
        let favs = favCache.get(u.toLowerCase());
        if (!favs) {
          favs = (await gql(FAVS_Q, { name: u })).User?.favourites;
          if (favs) favCache.set(u.toLowerCase(), favs);
        }
        if (favUser !== u || !favRoot.isConnected) return;
        scroller.innerHTML = headerHtml;
        if (!favs) { scroller.innerHTML += '<div class="fav-empty">Could not load favorites.</div>'; return; }
        scroller.append(
          buildFavCarousel('Anime', favs.anime?.nodes || [], 'cover', true),
          buildFavCarousel('Manga', favs.manga?.nodes || [], 'cover', true),
          buildFavCarousel('Characters', favs.characters?.nodes || [], 'cover', true),
          buildFavCarousel('Staff', favs.staff?.nodes || [], 'staff', true),
          buildFavCarousel('Studios', favs.studios?.nodes || [], 'studio', true)
        );
      } catch (err) {
        if (scroller) scroller.innerHTML = `${headerHtml}<div class="fav-empty">Error: ${esc(err.message)}</div>`;
        return;
      }
    }

    const secs = [...scroller.querySelectorAll('.fav-sec')];
    secs.forEach(s => s.afPrepRight?.());
    scroller.scrollTop = 0;
    favTimers.push(setTimeout(() => {
      if (!favRoot || currentView !== 'FAVORITES') return;
      favRoot.classList.add('open', 'hdr-in');
      secs.forEach((s, i) => s.afAnimateIn?.(i * 500));
    }, baseDelay));
  }

  function closeFavDeck(hard = false, dir = 1, onDone = null) {
    clearFavTimers();
    if (!favRoot) { onDone?.(); return; }
    if (hard) {
      favRoot.classList.remove('open', 'hdr-in');
      favRoot.remove(); favRoot = null;
      onDone?.();
      return;
    }
    favRoot.classList.remove('hdr-in');
    favRoot.querySelectorAll('.fav-sec').forEach(s => s.afAnimateOut?.(dir));
    favTimers.push(setTimeout(() => {
      favRoot?.classList.remove('open');
      onDone?.();
    }, 680));
  }

  /* ===== STATS 1.3 DECK ===== */
  let stKind = 'anime', stTab = 'overview', stSort = 'count', statsTimers = [];
  const clearStatsTimers = () => { statsTimers.forEach(clearTimeout); statsTimers = []; };
  const fmtMins = m => { const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60); return d ? `${d}d ${h}h` : `${h}h`; };
  const PIE_COLORS = ['#f97316', '#38bdf8', '#a855f7', '#22c55e', '#f43f5e', '#eab308'];

  function mediaLookup(u, type) {
    const map = new Map();
    const cached = listCache.get(`${u}:${type.toUpperCase()}`)?.data;
    cached?.lists?.forEach(l => l.entries.forEach(e => map.set(e.mediaId, e.media)));
    return map;
  }

  function buildPieCard(title, rows, key) {
    const tot = Math.max(1, rows.reduce((a, b) => a + b.count, 0));
    const sorted = [...rows].sort((a, b) => b.count - a.count);
    const R = 36, C = 2 * Math.PI * R;
    let off = 0;
    const arcs = sorted.map((r, i) => {
      const len = (r.count / tot) * C;
      const col = PIE_COLORS[i % PIE_COLORS.length];
      const lbl = String(r[key]).replace(/_/g, ' ');
      const pct = Math.round((r.count / tot) * 100);
      const el = `<circle class="st-slice" data-idx="${i}" data-lbl="${esc(lbl)}" data-val="${pct}% (${r.count})" cx="48" cy="48" r="${R}" fill="none" stroke="${col}" stroke-width="18" stroke-dasharray="${(len + 0.4).toFixed(2)} ${Math.max(0, C - len - 0.4).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"/>`;
      off += len;
      return el;
    }).join('');
    const leg = sorted.slice(0, 4).map((r, i) => {
      const col = PIE_COLORS[i % PIE_COLORS.length];
      const lbl = String(r[key]).replace(/_/g, ' ');
      return `<div class="st-pie-row" data-idx="${i}"><span class="st-pie-dot" style="background:${col}"></span><span class="st-pie-lbl">${esc(lbl)}</span><span class="st-pie-pct">${Math.round((r.count / tot) * 100)}%</span></div>`;
    }).join('');
    return `<div class="st-pie-card"><h4>${title}</h4><div class="st-pie-inner"><svg viewBox="0 0 96 96">${arcs}</svg><div class="st-pie-leg">${leg}</div></div></div>`;
  }

  function buildLineChart(title, points, id) {
    if (!points.length) return `<div class="st-chart"><div class="st-chart-head"><h4>${title}</h4></div><div class="st-svg-wrap"></div></div>`;
    const W = 1000, H = 100, px = 30, pyTop = 22, pyBot = 22;
    const maxV = Math.max(1, ...points.map(p => p.v));
    const coords = points.map((p, i) => {
      const x = points.length === 1 ? W / 2 : px + (i / (points.length - 1)) * (W - px * 2);
      const y = pyTop + (1 - p.v / maxV) * (H - pyTop - pyBot);
      return { x, y, xp: (x / W * 100).toFixed(2), yp: (y / H * 100).toFixed(2), ...p };
    });

    let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 0; i < coords.length - 1; i++) {
      const a = coords[i], b = coords[i + 1], mx = ((a.x + b.x) / 2).toFixed(1);
      d += ` C ${mx} ${a.y.toFixed(1)}, ${mx} ${b.y.toFixed(1)}, ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
    }
    const baseY = H - pyBot;
    const areaD = `${d} L ${coords[coords.length - 1].x.toFixed(1)} ${baseY} L ${coords[0].x.toFixed(1)} ${baseY} Z`;
    const step = points.length > 18 ? Math.ceil(points.length / 14) : 1;

    const overlay = coords.map((c, i) => {
      const showLbl = i % step === 0 || i === coords.length - 1;
      return `<div class="st-pt" style="left:${c.xp}%;top:${c.yp}%" data-lbl="${esc(c.l)}" data-val="${c.v}"><span class="st-dot"></span></div>`
        + (showLbl ? `<span class="st-val" style="left:${c.xp}%;top:${c.yp}%">${c.v}</span>` : '')
        + (showLbl ? `<span class="st-xlbl" style="left:${c.xp}%">${esc(c.l)}</span>` : '');
    }).join('');

    return `<div class="st-chart"><div class="st-chart-head"><h4>${title}</h4></div><div class="st-svg-wrap">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <defs><linearGradient id="afg-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="rgb(var(--af-accent,255,150,70))" stop-opacity=".35"/><stop offset="100%" stop-color="rgb(var(--af-accent,255,150,70))" stop-opacity="0"/></linearGradient></defs>
        <path d="${areaD}" fill="url(#afg-${id})"/>
        <path d="${d}" fill="none" stroke="rgb(var(--af-accent,255,150,70))" stroke-width="2.4" vector-effect="non-scaling-stroke"/>
      </svg>${overlay}</div></div>`;
  }

  function renderStatsView() {
    if (!statsRoot) return;
    const all = statsCache.get(statsUser?.toLowerCase());
    const body = statsRoot.querySelector('.st-body');
    if (!all || !body) return;
    const s = all[stKind];
    const isA = stKind === 'anime';
    if (!isA && (stTab === 'voiceActors' || stTab === 'studios')) stTab = 'overview';

    statsRoot.dataset.skind = stKind;
    statsRoot.classList.toggle('is-overview', stTab === 'overview');
    statsRoot.querySelectorAll('.st-kind button').forEach(b => b.classList.toggle('on', b.dataset.skind === stKind));
    statsRoot.querySelectorAll('.st-tabs button').forEach(b => b.classList.toggle('on', b.dataset.stab === stTab));

    if (stTab === 'overview') {
      const k1 = isA ? [s.count, 'Total Anime'] : [s.count, 'Total Manga'];
      const k2 = isA ? [s.episodesWatched, 'Episodes Watched'] : [s.chaptersRead, 'Chapters Read'];
      const k3 = isA ? [(s.minutesWatched / 1440).toFixed(1), 'Days Watched'] : [s.volumesRead, 'Volumes Read'];

      const scores = [...(s.scores || [])].sort((a, b) => a.score - b.score).map(x => ({ l: String(x.score), v: x.count }));
      const lenOrder = ['1', '2-6', '7-16', '17-28', '29-55', '56-100', '101+'];
      const lengths = [...(s.lengths || [])].filter(x => x.length)
        .sort((a, b) => (lenOrder.indexOf(a.length) + 99) - (lenOrder.indexOf(b.length) + 99))
        .map(x => ({ l: x.length, v: x.count }));
      const relYrs = [...(s.releaseYears || [])].filter(x => x.releaseYear).sort((a, b) => a.releaseYear - b.releaseYear).map(x => ({ l: String(x.releaseYear), v: x.count }));
      const watchYrs = [...(s.startYears || [])].filter(x => x.startYear).sort((a, b) => a.startYear - b.startYear).map(x => ({ l: String(x.startYear), v: x.count }));

      body.innerHTML = `<div class="st-ov-top">
          <div class="st-kpis">
            <div class="st-kpi"><b>${esc(k1[0])}</b><span>${k1[1]}</span></div>
            <div class="st-kpi"><b>${esc(k2[0])}</b><span>${k2[1]}</span></div>
            <div class="st-kpi"><b>${esc(k3[0])}</b><span>${k3[1]}</span></div>
            <div class="st-kpi has-alt">
              <div class="kpi-main"><b>${(s.meanScore || 0).toFixed(2)}</b><span>Mean Score</span></div>
              <div class="kpi-alt"><b>${(s.standardDeviation || 0).toFixed(2)}</b><span>Std Deviation</span></div>
            </div>
          </div>
          <div class="st-pies">
            ${buildPieCard('Format', s.formats || [], 'format')}
            ${buildPieCard('Status', s.statuses || [], 'status')}
            ${buildPieCard('Country', s.countries || [], 'country')}
          </div>
        </div>
        <div class="st-charts">
          ${buildLineChart('Score Distribution', scores, 'sc')}
          ${buildLineChart(isA ? 'Episode Count' : 'Chapter Count', lengths, 'len')}
          ${buildLineChart('Release Year', relYrs, 'rel')}
          ${buildLineChart(isA ? 'Watch Year' : 'Read Year', watchYrs, 'wt')}
        </div>`;
    } else {
      const typeKey = `${statsUser}:${stKind.toUpperCase()}`;
      if (!listCache.has(typeKey)) {
        gql(LIST_Q, { name: statsUser, type: stKind.toUpperCase() }).then(d => {
          if (d.MediaListCollection) {
            listCache.set(typeKey, { data: d.MediaListCollection, mine });
            if (currentView === 'STATS' && stTab !== 'overview') renderStatsView();
          }
        }).catch(() => {});
      }

      const mMap = mediaLookup(statsUser, stKind);
      const thirdKey = isA ? 'minutesWatched' : 'chaptersRead';
      const thirdLbl = isA ? 'Time Watched' : 'Chapters Read';
      const rows = [...(s[stTab] || [])].sort((a, b) => (b[stSort] ?? 0) - (a[stSort] ?? 0)).slice(0, 30);

      body.innerHTML = `<div class="st-sort"><div class="st-seg">
          <button data-ssort="count" class="${stSort === 'count' ? 'on' : ''}">Count</button>
          <button data-ssort="meanScore" class="${stSort === 'meanScore' ? 'on' : ''}">Mean Score</button>
          <button data-ssort="${thirdKey}" class="${stSort === thirdKey ? 'on' : ''}">${thirdLbl}</button>
        </div></div>
        <div class="st-cards">${rows.map((r, i) => {
          const name = r.genre || r.tag?.name || r.voiceActor?.name?.userPreferred || r.studio?.name || r.staff?.name?.userPreferred || '';
          const url = r.voiceActor?.siteUrl || r.studio?.siteUrl || r.staff?.siteUrl || '';
          const av = r.voiceActor?.image?.large || r.staff?.image?.large || '';
          const covers = (r.mediaIds || []).map(id => mMap.get(id)).filter(Boolean).slice(0, 4);
          const thirdVal = isA ? fmtMins(r.minutesWatched || 0) : (r.chaptersRead || 0);
          const drawer = covers.length ? `<div class="st-drawer">${covers.map(m => `<a href="${esc(m.siteUrl)}" target="_blank" title="${esc(m.title.userPreferred)}"><img loading="lazy" src="${esc(m.coverImage.extraLarge)}"></a>`).join('')}</div>` : '';

          if (stTab === 'studios') {
            const bgUrl = covers[0]?.coverImage?.extraLarge || covers[0]?.bannerImage || '';
            const studioDrawer = covers.length
              ? `<div class="st-drawer st-d-studio">${covers.map(m => `<a href="${esc(m.siteUrl)}" target="_blank" title="${esc(m.title.userPreferred)}"><img loading="lazy" src="${esc(m.coverImage.extraLarge)}"></a>`).join('')}</div>`
              : '';
            return `<div class="st-card is-studio ${covers.length ? 'has-drawer' : ''}">
              <div class="st-sbg-wrap"><div class="st-sbg" ${bgUrl ? `style="background-image:url('${esc(bgUrl)}')"` : ''}></div></div>
              <span class="st-rank">${i + 1}</span>
              <a class="st-slogo" href="${esc(url)}" target="_blank" data-st-studio="${esc(name)}"><span class="af-mag-word">${esc(name)}</span></a>
              <div class="st-sstats">
                <span>${r.count}<small>cnt</small></span>
                <span>${(r.meanScore || 0).toFixed(1)}%<small>avg</small></span>
                <span>${esc(thirdVal)}</span>
              </div>
              ${studioDrawer}
            </div>`;
          }

          return `<div class="st-card ${covers.length ? 'has-drawer' : ''}">
            <div class="st-chead">
              ${av ? `<img class="st-avatar" loading="lazy" src="${esc(av)}">` : ''}
              ${url ? `<a class="st-ctitle" href="${esc(url)}" target="_blank">${esc(name)}</a>` : `<span class="st-ctitle">${esc(name)}</span>`}
              <span class="st-rank">${i + 1}</span>
            </div>
            <div class="st-cnums">
              <div><b>${r.count}</b><small>Count</small></div>
              <div><b>${(r.meanScore || 0).toFixed(1)}%</b><small>Mean Score</small></div>
              <div><b>${esc(thirdVal)}</b><small>${thirdLbl}</small></div>
            </div>
            ${drawer}
          </div>`;
        }).join('')}</div>`;

      if (stTab === 'studios') {
        body.querySelectorAll('[data-st-studio]').forEach(async a => {
          const url = await getStudioLogo(a.dataset.stStudio);
          if (!url || !a.isConnected) return;
          const img = Object.assign(new Image(), { alt: a.dataset.stStudio, src: url });
          img.onload = () => a.replaceChildren(img);
        });
      }
    }
    requestAnimationFrame(() => statsRoot?.classList.add('ready'));
  }

  async function openStatsDeck(u, baseDelay = 0, cold = false) {
    addSettings();
    clearStatsTimers();
    if (statsRoot && !!statsRoot.querySelector('.prof') !== cold) { statsRoot.remove(); statsRoot = null; }
    if (!statsRoot) {
      statsRoot = document.createElement('div');
      statsRoot.id = 'af-stats';
      if (cold) statsRoot.classList.add('full');
      statsRoot.innerHTML = `${cold ? '<div class="prof"></div>' : ''}<div class="st-scroll">
        <div class="st-top">
          <h2><span class="af-lbar"></span><span class="af-lmask"><span class="af-ltxt">STATS</span></span></h2>
          <div class="st-bar">
            <div class="st-seg st-kind"><button data-skind="anime">Anime</button><button data-skind="manga">Manga</button></div>
            <div class="st-seg st-tabs">
              <button data-stab="overview">Overview</button>
              <button data-stab="genres">Genres</button>
              <button data-stab="tags">Tags</button>
              <button data-stab="voiceActors" class="anime-only">Voice Actors</button>
              <button data-stab="studios" class="anime-only">Studios</button>
              <button data-stab="staff">Staff</button>
            </div>
          </div>
        </div>
        <div class="st-body"></div>
      </div>`;
      statsRoot.addEventListener('click', ev => {
        const b = ev.target.closest('button');
        if (!b) return;
        if (b.dataset.skind) { stKind = b.dataset.skind; renderStatsView(); }
        else if (b.dataset.stab) { stTab = b.dataset.stab; renderStatsView(); }
        else if (b.dataset.ssort) { stSort = b.dataset.ssort; renderStatsView(); }
      });
      const tip = Object.assign(document.createElement('div'), { id: 'af-st-tip' });
      statsRoot.appendChild(tip);
      statsRoot.addEventListener('mouseover', ev => {
        const row = ev.target.closest?.('.st-pie-row');
        if (row) {
          row.closest('.st-pie-card')?.querySelector(`.st-slice[data-idx="${row.dataset.idx}"]`)?.classList.add('lit');
          return;
        }
        const hit = ev.target.closest?.('.st-pt, .st-slice');
        if (!hit) return;
        tip.innerHTML = `<span>${esc(hit.dataset.lbl)}</span><b>${esc(hit.dataset.val)}</b>`;
        if (hit.classList.contains('st-pt')) {
          const r = hit.getBoundingClientRect();
          tip.style.left = (r.left + r.width / 2) + 'px';
          tip.style.top = (r.top + r.height / 2) + 'px';
        } else {
          tip.style.left = ev.clientX + 'px';
          tip.style.top = (ev.clientY - 8) + 'px';
        }
        tip.classList.add('on');
      });
      statsRoot.addEventListener('mousemove', ev => {
        if (!ev.target.closest?.('.st-slice')) return;
        tip.style.left = ev.clientX + 'px';
        tip.style.top = (ev.clientY - 8) + 'px';
      });
      statsRoot.addEventListener('mouseout', ev => {
        const row = ev.target.closest?.('.st-pie-row');
        if (row) row.closest('.st-pie-card')?.querySelector(`.st-slice[data-idx="${row.dataset.idx}"]`)?.classList.remove('lit');
        if (ev.target.closest?.('.st-pt, .st-slice')) tip.classList.remove('on');
      });
      document.body.appendChild(statsRoot);
      if (cold) mountColdSidebar(statsRoot.querySelector('.prof'), u);
    }
    statsRoot.classList.remove('ready', 'hdr-in');
    statsUser = u;
    const fetchP = statsCache.has(u.toLowerCase()) ? Promise.resolve() : gql(STATS_Q, { name: u })
      .then(d => { if (d.User?.statistics) statsCache.set(u.toLowerCase(), d.User.statistics); })
      .catch(err => { if (statsRoot) statsRoot.querySelector('.st-body').innerHTML = `<div class="st-panel">Error: ${esc(err.message)}</div>`; });

    statsTimers.push(setTimeout(async () => {
      if (!statsRoot || currentView !== 'STATS') return;
      statsRoot.classList.add('open', 'hdr-in');
      await fetchP;
      if (currentView === 'STATS') renderStatsView();
    }, baseDelay));
  }

  function closeStatsDeck(hard = false, onDone = null) {
    clearStatsTimers();
    if (!statsRoot) { onDone?.(); return; }
    if (hard) {
      statsRoot.classList.remove('open', 'hdr-in', 'ready');
      statsRoot.remove(); statsRoot = null;
      onDone?.();
      return;
    }
    statsRoot.classList.remove('hdr-in', 'ready');
    statsTimers.push(setTimeout(() => {
      statsRoot?.classList.remove('open');
      onDone?.();
    }, 340));
  }

  function closeListDeck(hard = false) {
    if (closing && !hard) return;
    clearTimeout(infoTimer);
    clearSeq();
    if (!root) {
      closing = false;
      if (currentView === 'OVERVIEW') {
        delete document.documentElement.dataset.afView;
        document.documentElement.classList.remove('afl-cold');
      }
      syncNavHighlight();
      return;
    }
    if (hard) {
      closing = false;
      if (currentView === 'OVERVIEW') {
        delete document.documentElement.dataset.afView;
        document.documentElement.classList.remove('afl-cold');
      }
      syncNavHighlight();
      root.remove(); root = null; nodes.clear();
      return;
    }
    closing = true;
    root.classList.remove('ui-ready', 'aside-in');
    seqTimers.push(setTimeout(() => {
      const stage = $l('.stage');
      const w = (stage?.clientHeight || 300) * 0.7 * 2 / 3;
      [...(stage?.querySelectorAll('.item') || [])].forEach((el, idx) => {
        el.classList.add('af-shuffle-out');
        el.style.transitionDelay = `${idx * 40}ms`;
        el.style.transform = `translateX(${w * 5.6 + idx * w * 0.45}px) translateZ(-170px) rotateY(-58deg)`;
        el.style.opacity = 0;
      });
    }, 200));
    seqTimers.push(setTimeout(() => {
      root?.classList.remove('open');
      if (currentView === 'OVERVIEW') {
        const actWrap = document.querySelector('.user .activity-feed-wrap');
        const actFeed = actWrap?.querySelector('.activity-feed');
        if (actWrap && actFeed) {
          actWrap.classList.add('af-from-right');
          actFeed.classList.add('af-prep-right');
          actFeed.offsetWidth;
        }
        delete document.documentElement.dataset.afView;
        document.documentElement.classList.remove('afl-cold');
        syncNavHighlight();
        if (actWrap && actFeed) {
          setTimeout(() => {
            actFeed.classList.remove('af-prep-right');
            setTimeout(() => actWrap.classList.remove('af-from-right'), 1150);
          }, 35);
        }
      }
      closing = false;
    }, 820));
  }

  function switchSpace(u, view, push) {
    const hasOverview = !!document.querySelector('.user .overview .activity-feed-wrap');
    if (view === 'OVERVIEW' && !hasOverview) {
      location.assign(`/user/${encodeURIComponent(u)}/`);
      return;
    }

    if (push) {
      const suffix = view === 'OVERVIEW' ? '' : view === 'ANIME' ? 'animelist' : view === 'MANGA' ? 'mangalist' : view === 'FAVORITES' ? 'favorites' : 'stats/anime/overview';
      history.pushState({ afView: view }, '', `/user/${encodeURIComponent(u)}/${suffix}`);
    }
    const wasFavOpen = currentView === 'FAVORITES' && favRoot?.classList.contains('open');
    const wasStatsOpen = currentView === 'STATS' && statsRoot?.classList.contains('open');

    if (view === 'OVERVIEW') {
      currentView = 'OVERVIEW';
      const revealOverview = () => {
        const actWrap = document.querySelector('.user .activity-feed-wrap');
        const actFeed = actWrap?.querySelector('.activity-feed');
        if (actWrap && actFeed) {
          actWrap.classList.add('af-from-right');
          actFeed.classList.add('af-prep-right');
          actFeed.offsetWidth;
        }
        delete document.documentElement.dataset.afView;
        document.documentElement.classList.remove('afl-cold');
        syncNavHighlight();
        if (actWrap && actFeed) {
          setTimeout(() => {
            actFeed.classList.remove('af-prep-right');
            setTimeout(() => actWrap.classList.remove('af-from-right'), 1150);
          }, 35);
        }
      };
      if (wasFavOpen) closeFavDeck(false, 1, revealOverview);
      else if (wasStatsOpen) closeStatsDeck(false, revealOverview);
      else if (root?.classList.contains('open')) closeListDeck(false);
      else {
        delete document.documentElement.dataset.afView;
        document.documentElement.classList.remove('afl-cold');
        syncNavHighlight();
      }
      return;
    }

    if (view === 'FAVORITES') {
      const hadList = root?.classList.contains('open');
      currentView = 'FAVORITES';
      document.documentElement.dataset.afView = 'FAVORITES';
      syncNavHighlight();
      if (wasStatsOpen) {
        closeStatsDeck(false);
        openFavDeck(u, 360, !hasOverview);
      } else if (hadList) {
        closeListDeck(false);
        openFavDeck(u, 650, !hasOverview);
      } else {
        openFavDeck(u, hasOverview ? 420 : 0, !hasOverview);
      }
      return;
    }

    if (view === 'STATS') {
      const hadList = root?.classList.contains('open');
      currentView = 'STATS';
      document.documentElement.dataset.afView = 'STATS';
      syncNavHighlight();
      if (hadList) {
        closeListDeck(false);
        openStatsDeck(u, 650, !hasOverview);
      } else if (wasFavOpen) {
        closeFavDeck(false, -1);
        openStatsDeck(u, 520, !hasOverview);
      } else {
        openStatsDeck(u, hasOverview ? 420 : 0, !hasOverview);
      }
      return;
    }

    const wasListOpen = currentView === 'ANIME' || currentView === 'MANGA';
    const changingType = wasListOpen && mediaType !== view;
    closing = false;
    clearSeq();
    currentView = view;
    const targetTitle = view === 'ANIME' ? 'ANIME LIST' : 'MANGA LIST';
    listUser = u;
    mediaType = view;
    activeList = null;
    ensureDeck(!hasOverview);
    document.documentElement.dataset.afView = view;
    syncNavHighlight();

    if (wasFavOpen) {
      root.classList.remove('open', 'ui-ready', 'aside-in');
      const ltxt = $l('.af-ltxt');
      if (ltxt) ltxt.textContent = targetTitle;
      closeFavDeck(false, -1, () => {
        if (currentView !== view) return;
        root.classList.add('open');
        loadList(null, true).then(() => root?.classList.add('aside-in', 'ui-ready'))
          .catch(err => { if (root) $l('.af-controls').textContent = 'Could not load: ' + err.message; });
      });
    } else if (wasStatsOpen) {
      root.classList.remove('open', 'ui-ready', 'aside-in');
      const ltxt = $l('.af-ltxt');
      if (ltxt) ltxt.textContent = targetTitle;
      closeStatsDeck(false, () => {
        if (currentView !== view) return;
        root.classList.add('open');
        loadList(null, true).then(() => root?.classList.add('aside-in', 'ui-ready'))
          .catch(err => { if (root) $l('.af-controls').textContent = 'Could not load: ' + err.message; });
      });
    } else if (changingType) {
      root.classList.remove('aside-in');
      const stage = $l('.stage');
      const w = (stage.clientHeight || 300) * 0.7 * 2 / 3;
      const oldItems = [...stage.querySelectorAll('.item')];
      oldItems.forEach((el, idx) => {
        el.style.pointerEvents = 'none';
        el.classList.add('af-shuffle-out');
        el.style.transitionDelay = `${idx * 42}ms`;
        el.style.transform = `translateX(${-(w * 5.6 + idx * w * 0.45)}px) translateZ(-170px) rotateY(58deg)`;
        el.style.opacity = 0;
      });
      nodes.clear();
      seqTimers.push(setTimeout(() => oldItems.forEach(el => el.remove()), 1200));
      seqTimers.push(setTimeout(() => {
        const ltxt = $l('.af-ltxt');
        if (ltxt) ltxt.textContent = targetTitle;
        loadList(null, true).then(() => root?.classList.add('aside-in'))
          .catch(err => { if (root) $l('.af-controls').textContent = 'Could not load: ' + err.message; });
      }, 650));
    } else if (!hasOverview) {
      const ltxt = $l('.af-ltxt');
      if (ltxt) ltxt.textContent = targetTitle;
      root.classList.add('open', 'aside-in', 'ui-ready');
      loadList(null, false).catch(err => { if (root) $l('.af-controls').textContent = 'Could not load: ' + err.message; });
    } else {
      root.classList.remove('ui-ready', 'aside-in');
      const ltxt = $l('.af-ltxt');
      if (ltxt) ltxt.textContent = targetTitle;
      seqTimers.push(setTimeout(() => {
        root.classList.add('open');
        loadList(null, true).catch(err => { if (root) $l('.af-controls').textContent = 'Could not load: ' + err.message; });
      }, 420));
      seqTimers.push(setTimeout(() => {
        root?.classList.add('aside-in', 'ui-ready');
      }, 780));
    }
  }

  document.addEventListener('click', ev => {
    const a = ev.target.closest?.('#nav a[href*="/user/"]');
    if (!a || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
    const url = new URL(a.href, location.origin);
    const m = url.pathname.match(/^\/user\/([^/]+)\/?(animelist|mangalist|favorites|stats)?(?:\/.*)?$/i);
    if (!m) return;
    const curUser = location.pathname.match(/^\/user\/([^/]+)/)?.[1];
    if (!curUser) return;
    const targetUser = decodeURIComponent(m[1]);
    const seg = m[2]?.toLowerCase();
    const targetView = !seg ? 'OVERVIEW' : seg === 'animelist' ? 'ANIME' : seg === 'mangalist' ? 'MANGA' : seg === 'favorites' ? 'FAVORITES' : 'STATS';

    if (targetUser.toLowerCase() === decodeURIComponent(curUser).toLowerCase()) {
      ev.preventDefault();
      ev.stopPropagation();
      switchSpace(targetUser, targetView, true);
    } else {
      ev.preventDefault();
      ev.stopPropagation();
      document.documentElement.dataset.afSbOut = '1';
      closeListDeck(true);
      closeFavDeck(true);
      closeStatsDeck(true);
      setTimeout(() => { location.assign(url.pathname); }, 360);
    }
  }, true);

  setTimeout(async () => {
    const u = location.pathname.match(/^\/user\/([^/]+)\/?$/)?.[1];
    if (!u || document.documentElement.dataset.afView) return;
    for (const type of ['ANIME', 'MANGA']) {
      try {
        const key = `${u}:${type}`;
        let col = listCache.get(key)?.data;
        if (!col) {
          col = (await gql(LIST_Q, { name: u, type })).MediaListCollection;
          const isMine = await gql('{Viewer{name}}').then(d => d.Viewer.name.toLowerCase() === u.toLowerCase(), () => false);
          listCache.set(key, { data: col, mine: isMine });
        }
        const first = [...new Map(col.lists.flatMap(l => l.entries).map(e => [e.id, e])).values()]
          .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0];
        if (first && !details.has(first.mediaId)) {
          details.set(first.mediaId, (await gql(DETAIL_Q, { id: first.mediaId })).Media);
        }
      } catch {}
    }
  }, 1200);

  window.addEventListener('message', ev => {
    if (ev.origin === location.origin && ev.data?.afNav) {
      switchSpace(ev.data.user, ev.data.afNav, true);
    }
  });

  window.addEventListener('popstate', () => {
    const m = location.pathname.match(/^\/user\/([^/]+)\/?(animelist|mangalist|favorites|stats)?/i);
    if (!m) { closeListDeck(true); closeFavDeck(true); closeStatsDeck(true); return; }
    const seg = m[2]?.toLowerCase();
    const view = !seg ? 'OVERVIEW' : seg === 'animelist' ? 'ANIME' : seg === 'mangalist' ? 'MANGA' : seg === 'favorites' ? 'FAVORITES' : 'STATS';
    switchSpace(m[1], view, false);
  });

  const reopen = Object.assign(document.createElement('button'), { id: 'afl-open', textContent: 'Deck view', onclick: () => { off = false; } });
  setInterval(() => {
    const m = location.pathname.match(/^\/user\/([^/]+)\/(animelist|mangalist|favorites|stats)/i);
    if (m && !off) {
      reopen.remove();
      const seg = m[2].toLowerCase();
      const targetType = seg === 'animelist' ? 'ANIME' : seg === 'mangalist' ? 'MANGA' : seg === 'favorites' ? 'FAVORITES' : 'STATS';
      const curU = targetType === 'FAVORITES' ? favUser : targetType === 'STATS' ? statsUser : listUser;
      if (m[1] !== curU || currentView !== targetType) {
        switchSpace(m[1], targetType, false);
      }
    } else if (m && off) {
      document.body.appendChild(reopen);
    } else {
      reopen.remove();
      off = false;
      if (currentView !== 'OVERVIEW' && !closing) {
        currentView = 'OVERVIEW';
        closeFavDeck(false, 1);
        closeStatsDeck(false);
        closeListDeck(document.documentElement.classList.contains('afl-cold'));
      }
    }
  }, 300);

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { closeFocus(); closePops(); }
    if (e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (document.documentElement.dataset.afView && root?.classList.contains('open')) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1); }
      return;
    }
    if (!document.querySelector('[data-af-focus]') && document.querySelector(SEL)) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); moveOverview(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); moveOverview(1); }
    }
  });
})();

/* ===== add-ons: flames (no-clip margins + balanced intensity) ===== */
(() => {
  if (window.top !== window) return;
  const W = 200, H = 350, TOP = 128, LEFT = 36, SCALE = Math.min(devicePixelRatio || 1, 1.5);
  const gl = Object.assign(document.createElement('canvas'), { width: W * SCALE, height: H * SCALE }).getContext('webgl');
  if (!gl) return;

  const TIERS = [null,
    [18, 5.5, .8,  0, '#7a2200', '#e85d04', '#ffb703'],
    [23, 6.8, .95, 0, '#9d2b00', '#ff7b00', '#ffd166'],
    [28, 8.0, 1.1, 1, '#b83b00', '#ff9500', '#ffe885'],
    [33, 9.0, 1.25,1, '#cc4b00', '#ffae00', '#fff3b0'],
    [39, 10.2,1.45,1, '#7f0000', '#ff1e1e', '#ffc266'],
    [45, 11.4,1.65,1, '#0c27b8', '#1ca3ff', '#e8fcff'],
    [51, 12.6,1.85,1, '#4c0099', '#e024d6', '#fff5ff'],
    [58, 13.8,2.1, 1, '#00d4ff', '#a855f7', '#ffffff']];

  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, `precision highp float;
    uniform float t,seed,scale,height,width,speed,sparks;uniform vec3 c0,c1,c2;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
    float fbm(vec2 p){return .55*noise(p)+.3*noise(p*2.1)+.15*noise(p*4.3);}
    float box(vec2 p){vec2 q=abs(p)-vec2(52.,78.);return length(max(q,0.))+min(max(q.x,q.y),0.)-12.;}
    void main(){
      vec2 p=gl_FragCoord.xy/scale-vec2(100.,132.);
      float bd=box(p);
      if(bd<-10.)discard;
      float T=t*speed;
      vec2 wp=p+seed;
      float sway=(fbm(vec2(wp.x*.05+3.,wp.y*.05-T*3.))-.5)*13.*smoothstep(-40.,160.,p.y);
      float x=p.x+sway;
      float r=noise(vec2((x+seed)*.11,wp.y*.018-T*2.2));
      float lift=height*(.18+1.2*pow(r,2.2));
      vec2 s=vec2(x,p.y-clamp(p.y,0.,lift));
      float d=box(s);
      float n=fbm(vec2(wp.x*.12,wp.y*.042-T*3.4));
      float m=noise(vec2(wp.x*.2+9.,wp.y*.075-T*5.5));
      float above=clamp((p.y-90.)/(lift+width),0.,1.);
      float topSeal=smoothstep(80.,89.,p.y)*(1.-smoothstep(91.,104.,p.y))*(1.-smoothstep(52.,65.,abs(p.x)));
      float f=1.-max(d,0.)/(width*1.55)+(n-.52)*1.32+(m-.5)*.28+topSeal*.45;
      f=clamp(f-above*(1.-n)*.85,0.,1.)*(1.-pow(above,1.5))*(1.-smoothstep(178.,212.,p.y));
      f*=1.-smoothstep(width*.85,width*1.65,d);
      vec3 col=mix(mix(c0,c1,.75),c1,smoothstep(.24,.64,f));
      col=mix(col,c2,smoothstep(.76,1.,f)*(1.-smoothstep(1.,width*.8,d)));
      float a=smoothstep(.22,.72,f);
      float glow=.34*exp(-max(d,0.)/(width*1.1))*(1.-above)*(.8+.2*noise(vec2(t*6.,seed)));
      col=mix(c1,col,a/max(a+glow*(1.-a),.001));
      a=a+glow*(1.-a);
      vec2 g=vec2(wp.x/9.,wp.y/11.-T*4.);
      float spark=sparks*step(.93,hash(floor(g)))*smoothstep(.22,.05,length(fract(g)-.5))
        *step(55.,p.y)*(1.-smoothstep(130.,204.,p.y))*step(abs(p.x),92.);
      col=mix(col,c2,spark);a=max(a,spark);
      float bounds=(1.-smoothstep(84.,98.,abs(p.x)))*(1.-smoothstep(182.,214.,p.y))*smoothstep(-130.,-112.,p.y);
      float engulf=smoothstep(-8.5,1.8,bd+(n-.5)*4.8);
      a*=engulf*bounds;
      gl_FragColor=vec4(col*a,a);
    }`));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return console.warn('Flames:', gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const U = Object.fromEntries(['t', 'seed', 'scale', 'height', 'width', 'speed', 'sparks', 'c0', 'c1', 'c2'].map(n => [n, gl.getUniformLocation(prog, n)]));
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: `
    html body #afl .char-frame canvas{position:absolute;z-index:3;left:-${LEFT}px;top:-${TOP}px;width:${W}px;height:${H}px;pointer-events:none}
    html body #afl .char-fav{z-index:5 !important}` }));

  const flames = new Map();
  function attachFlame(host, tierIdx, cls, kind) {
    const tier = TIERS[tierIdx];
    if (!tier || host.querySelector('canvas' + (cls ? '.' + cls : ''))) return;
    const canvas = Object.assign(document.createElement('canvas'), { width: W * SCALE, height: H * SCALE, className: cls });
    host.appendChild(canvas);
    flames.set(canvas, { tier, ctx: canvas.getContext('2d'), seed: Math.random() * 500, kind });
  }
  function scan() {
    document.querySelectorAll('#afl .char-card:not([data-tier="0"]) .char-frame').forEach(frame => {
      attachFlame(frame, Number(frame.parentElement.dataset.tier), '', 'char');
    });
    document.querySelectorAll('.user .activity-entry[data-af-streak]:not([data-af-focus])').forEach(card => {
      const host = card.querySelector('.af-cover-wrap');
      if (host) attachFlame(host, Number(card.dataset.afStreak), 'af-streak-flame', 'activity');
    });
  }
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; scan(); });
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-af-streak'] });

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (now - last < 32 || !flames.size) return;
    last = now;
    const listOpen = !!document.querySelector('#afl.open');
    const overviewOpen = !document.documentElement.dataset.afView;
    for (const [canvas, f] of flames) {
      if (!canvas.isConnected) { flames.delete(canvas); continue; }
      if ((f.kind === 'char' && !listOpen) || (f.kind === 'activity' && !overviewOpen)) continue;
      const r = canvas.getBoundingClientRect();
      if (r.right < 0 || r.left > innerWidth || r.top > innerHeight || r.bottom < 0 || (still && f.drawn)) continue;
      const [height, width, speed, sparks, c0, c1, c2] = f.tier;
      gl.uniform1f(U.t, now / 1000); gl.uniform1f(U.seed, f.seed); gl.uniform1f(U.scale, SCALE);
      gl.uniform1f(U.height, height); gl.uniform1f(U.width, width); gl.uniform1f(U.speed, speed); gl.uniform1f(U.sparks, sparks);
      gl.uniform3fv(U.c0, rgb(c0)); gl.uniform3fv(U.c1, rgb(c1)); gl.uniform3fv(U.c2, rgb(c2));
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      f.ctx.clearRect(0, 0, canvas.width, canvas.height);
      f.ctx.drawImage(gl.canvas, 0, 0);
      f.drawn = true;
    }
  }
  scan();
  requestAnimationFrame(frame);
})();

/* ===== add-ons: UI fixes, settings menu, favorites, magazine logos ===== */
(() => {
  const isFrame = window.top !== window;
  const read = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  const loadJson = k => { try { return JSON.parse(read(k)) || {}; } catch { return {}; } };

  const BAR = 'html body .user [data-af-source][data-af-compose-open] .markdown-editor';
  const BELL = 'html body .user:has(.overview) .activity-entry:not([data-af-focus]) > .wrap > .time > :has(.fa-bell):not(.actions):not(.extras-dropdown)';
  const MODAL_BELL = 'html body .user:has(.overview) [data-af-focus] > .wrap > .time >';
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: `
    .el-dropdown-menu { background: var(--af-panel) !important; border: var(--af-border) !important; border-radius: 12px !important;
      padding: 6px !important; box-shadow: 0 12px 32px rgba(0,0,0,.6), inset 0 1px 0 var(--af-spec) !important; }
    .el-dropdown-menu .popper__arrow { display: none !important; }
    .el-dropdown-menu__item { border-radius: 8px !important; margin: 0 !important; padding: 0 16px !important; line-height: 34px !important;
      font-weight: 700 !important; color: rgb(var(--color-text)) !important; background: transparent !important; }
    .el-dropdown-menu__item:hover, .el-dropdown-menu__item:focus { background: var(--af-hi) !important; color: #fff !important; }
    .el-dropdown-menu__item:hover * { color: #fff !important; }
    .user .activity-entry, .user .af-compose { --color-blue: var(--af-accent) !important; --color-blue-dim: var(--af-accent) !important; }
    html[data-af-seam="off"] .user .header-wrap::after { display: none !important; }
    html[data-af-seam="off"] .user .header-wrap .banner { -webkit-mask-image: none !important; mask-image: none !important; }

    html body .af-gear, html body .af-settings { left: auto; right: 16px; }
    html body .af-settings label.af-check { display: flex; }

    html body .user .af-backdrop { left: var(--af-sb) !important; }
    html body .user .overview:has([data-af-compose-open]), html body .user .activity-feed-wrap:has([data-af-compose-open]) { z-index: 100 !important; }

    html body .user [data-af-source][data-af-compose-open] { padding-top: 60px !important; }
    html body .user:has([data-af-compose-open]) .af-close { top: calc(var(--af-topnav) + 60px) !important; right: calc(50% - min(380px, 45vw) + 12px) !important; }
    ${BAR} { display: flex !important; flex-wrap: wrap; justify-content: center; gap: 6px; padding: 0 0 12px !important; background: none !important; }
    ${BAR} > div, ${BAR} .button { width: 36px !important; height: 36px !important; padding: 0 !important; margin: 0 !important;
      display: grid !important; place-items: center !important; border-radius: 10px !important; border: var(--af-border) !important;
      background: linear-gradient(180deg, rgba(255,255,255,.06), transparent), var(--af-panel) !important;
      color: rgb(var(--color-text)) !important; box-shadow: inset 0 1px 0 var(--af-spec) !important; }
    ${BAR} > div:hover, ${BAR} .button:hover { background: linear-gradient(180deg, rgba(255,255,255,.16), transparent), var(--af-hi) !important; color: #fff !important; }
    html[data-af-palette="xbox"] body .user [data-af-source][data-af-compose-open] .markdown-editor > div:not(:hover) { color: rgb(var(--af-accent)) !important; }

    ${MODAL_BELL} :has(.fa-bell):not(.actions):not(.extras-dropdown),
    ${MODAL_BELL} .fa-bell:not(.actions):not(.extras-dropdown) { right: 64px !important; }
    ${BELL} { left: auto !important; right: 12px !important; width: 14px !important; min-width: 0 !important;
      margin: 0 !important; padding: 0 !important; justify-content: flex-end; transform: none !important; }
    ${BELL} :not(.label):not([class*="tooltip"]) { margin: 0 !important; padding: 0 !important; }

    html body .af-sb-head .af-av-back :is(.af-awc-pts, .af-awc-none, .af-awc-pos) { color: #fff !important; }
    html body .af-sb-head .af-av-back span { text-shadow: 0 1px 2px #000, 0 0 4px #000, 0 0 10px #000 !important; }

    html body .user .overview [data-af-row] { padding-left: calc(50% - 131px) !important; padding-right: calc(50% + 49px) !important; }
    html body .user .overview [data-af-row] > * { animation-timeline: view(inline 0px 180px) !important; }

    #afl .studio a .af-mag-word { font-size: 2.1rem; font-weight: 900; font-style: italic; line-height: 1.05;
      text-transform: uppercase; letter-spacing: .02em; color: #fff; -webkit-text-stroke: 4px #000; paint-order: stroke fill; }` }));

  // ---- favorites scrolling ----
  window.addEventListener('wheel', e => {
    const row = e.target.closest?.('.user [data-af-row]');
    if (!row) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (Date.now() - (row.afAt || 0) < 130) return;
    row.afAt = Date.now();
    const items = [...row.children];
    row.style.position = 'relative';
    const spot = c => c.offsetLeft + c.offsetWidth / 2 - row.clientWidth / 2 + 90;
    const now = items.reduce((best, c, i) => Math.abs(spot(c) - row.scrollLeft) < Math.abs(spot(items[best]) - row.scrollLeft) ? i : best, 0);
    const from = Date.now() - (row.afSet || 0) < 500 ? row.afIndex : now;
    row.afIndex = Math.max(0, Math.min(items.length - 1, from + Math.sign(e.deltaY || e.deltaX)));
    row.afSet = Date.now();
    row.scrollTo({ left: spot(items[row.afIndex]), behavior: 'smooth' });
  }, { capture: true, passive: false });

  // ---- never show previous profile's AWC stats ----
  let awcName = '';
  function resetAwc() {
    const name = document.querySelector('.af-sb-head h1')?.textContent ?? '';
    if (!name || name === awcName) return;
    if (awcName) {
      const back = document.querySelector('.af-av-back');
      if (back) back.innerHTML = '<span class="af-awc-none">Loading…</span>';
    }
    awcName = name;
  }
  new MutationObserver(resetAwc).observe(document.body, { childList: true, subtree: true });

  if (isFrame) return;

  // ---- settings menu ----
  document.documentElement.dataset.afSeam = read('af-seam') || 'on';
  const FONTS = {
    helvetica: '"Helvetica Neue", Helvetica, Arial, sans-serif',
    roboto: '"Roboto", sans-serif',
    inter: '"Inter", sans-serif',
    dmsans: '"DM Sans", sans-serif',
    inkfree: '"Ink Free", "Segoe Print", cursive',
    yomogi: 'Yomogi', gaegu: 'Gaegu', mali: 'Mali', patrick: '"Patrick Hand"'
  };
  const CHEV = '<svg viewBox="0 0 12 8"><path d="M1 1.5l5 5 5-5"/></svg>';
  function themeDropdown(select) {
    const dd = document.createElement('div');
    dd.className = 'af-set-dd';
    dd.innerHTML = `<button type="button" class="af-set-pick"><span></span>${CHEV}</button><div class="af-set-menu" hidden></div>`;
    const [pick, menu] = dd.children;
    const font = v => select.dataset.afSet === 'font' ? FONTS[v] ?? '"Segoe UI", sans-serif' : '';
    const sync = () => {
      pick.firstChild.textContent = select.selectedOptions[0]?.text ?? '';
      pick.style.setProperty('font-family', font(select.value), 'important');
      [...menu.children].forEach(b => b.classList.toggle('on', b.dataset.v === select.value));
    };
    for (const o of select.options) {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: o.text });
      b.dataset.v = o.value;
      b.style.setProperty('font-family', font(o.value), 'important');
      b.onclick = e => { e.preventDefault(); e.stopPropagation(); select.value = o.value; select.onchange?.(); menu.hidden = true; sync(); };
      menu.appendChild(b);
    }
    pick.onclick = e => {
      e.preventDefault();
      e.stopPropagation();
      const open = menu.hidden;
      document.querySelectorAll('.af-set-menu').forEach(m => { m.hidden = true; });
      menu.hidden = !open;
    };
    select.style.display = 'none';
    select.after(dd);
    sync();
  }
  document.addEventListener('click', () => document.querySelectorAll('.af-set-menu').forEach(m => { m.hidden = true; }));
  function upgradeSettings() {
    const panel = document.querySelector('.af-settings');
    if (!panel || panel.querySelector('.af-check')) return;
    const first = panel.querySelector('label')?.firstChild;
    if (first?.nodeType === 3) first.textContent = 'Theme';
    panel.querySelectorAll('select').forEach(themeDropdown);
    const label = document.createElement('label');
    label.className = 'af-check';
    label.innerHTML = '<input type="checkbox">Blur under the banner';
    const box = label.firstChild;
    box.checked = document.documentElement.dataset.afSeam !== 'off';
    box.onchange = () => {
      document.documentElement.dataset.afSeam = box.checked ? 'on' : 'off';
      write('af-seam', document.documentElement.dataset.afSeam);
    };
    panel.appendChild(label);
  }

  // ---- manga magazine logos ----
  const MY_SERIES = { "JoJo's Bizarre Adventure: Steel Ball Run": 'Ultra Jump' };
  const MY_MAGAZINES = {};
  const series = loadJson('af-mag3');
  const logos = loadJson('af-logo3');
  const WEEK = 6048e5;
  const flat = t => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const WIKI = 'https://en.wikipedia.org/w/api.php?format=json&origin=*&';
  const JAWIKI = 'https://ja.wikipedia.org/w/api.php?format=json&origin=*&';
  const DATA = 'https://www.wikidata.org/w/api.php?format=json&origin=*&';
  const BAD = /commons|wiki|wikt|oojs|flag|icon|stub|edit|symbol|ambox|question|crystal|padlock|folder|book|portal|disambig|cover|issue|vol\d|tankobon/i;
  const getJson = async url => {
    for (let go = 0; ; go++) {
      const r = await fetch(url);
      if (r.ok) return r.json();
      if (go === 2 || (r.status !== 429 && r.status < 500)) throw new Error(r.status);
      await new Promise(done => setTimeout(done, 900 * (go + 1)));
    }
  };
  let jikanAt = 0;
  async function jikan(url) {
    const turn = Math.max(Date.now(), jikanAt + 1100);
    jikanAt = turn;
    await new Promise(r => setTimeout(r, turn - Date.now()));
    return getJson(url);
  }
  async function anilist(query, variables) {
    const res = await fetch('/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', schema: 'default', 'x-csrf-token': (typeof unsafeWindow !== 'undefined' ? unsafeWindow : window).al_token ?? '' },
      body: JSON.stringify({ query, variables })
    });
    return (await res.json()).data;
  }
  const tidy = name => {
    const often = name.match(/\((Weekly|Monthly)\)/)?.[1];
    return ((often ? often + ' ' : '') + name.replace(/\s*\(.*?\)/g, '')).replace(/Shounen/g, 'Shonen').replace(/Shoujo/g, 'Shojo').trim();
  };

  async function nameFromJikan(m) {
    const all = (await jikan('https://api.jikan.moe/v4/manga/' + m.idMal)).data?.serializations ?? [];
    return all.length ? tidy(all[all.length - 1].name) : '';
  }
  async function nameFromWikipedia(m) {
    const title = m.title.english || m.title.romaji;
    const hit = (await getJson(WIKI + 'action=query&list=search&srlimit=1&srsearch=' + encodeURIComponent(title + ' manga'))).query.search[0];
    if (!hit) return '';
    const a = flat(hit.title.replace(/\(.*?\)/g, '')), b = flat(title);
    if (!a.includes(b) && !b.includes(a)) return '';
    const page = (await getJson(WIKI + 'action=parse&prop=wikitext&page=' + encodeURIComponent(hit.title))).parse.wikitext['*'];
    const line = page.match(/\|\s*magazine\s*=([^\n]*(?:\n\s*\*[^\n]*)*)/i)?.[1] ?? '';
    const links = [...line.matchAll(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g)];
    const last = links[links.length - 1];
    return last ? (last[2] ?? last[1]).replace(/'/g, '').replace(/ō/g, 'o').replace(/ū/g, 'u').trim() : '';
  }
  async function nameFromWikidata(m) {
    const hit = (await getJson(DATA + 'action=query&list=search&srsearch=' + encodeURIComponent('haswbstatement:P4087=' + m.idMal))).query.search[0];
    if (!hit) return '';
    const claims = (await getJson(DATA + 'action=wbgetentities&props=claims&ids=' + hit.title)).entities[hit.title].claims;
    const id = (claims.P1433 ?? claims.P123)?.[0]?.mainsnak.datavalue?.value.id;
    if (!id) return '';
    return (await getJson(DATA + 'action=wbgetentities&props=labels&languages=en&ids=' + id)).entities[id].labels.en?.value ?? '';
  }

  async function wikiFile(api, search, words) {
    const hit = (await getJson(api + 'action=query&list=search&srlimit=1&srsearch=' + encodeURIComponent(search))).query.search[0];
    if (!hit) return '';
    const page = Object.values((await getJson(api + 'action=query&prop=images&imlimit=60&titles=' + encodeURIComponent(hit.title))).query.pages)[0];
    const file = (page.images ?? []).map(i => i.title).find(t => !BAD.test(t) && (/logo|ロゴ/i.test(t)
      ? !words.length || words.some(w => flat(t).includes(w)) || /[^\x00-\x7f]/.test(t.split(':')[1])
      : /\.svg$/i.test(t) && words.some(w => flat(t).includes(w))));
    if (!file) return '';
    const pic = Object.values((await getJson(api + 'action=query&prop=imageinfo&iiprop=url&iiurlwidth=320&titles=' + encodeURIComponent(file))).query.pages)[0];
    return pic.imageinfo?.[0]?.thumburl ?? '';
  }
  async function wikidataEntity(name) {
    const hits = (await getJson(DATA + 'action=wbsearchentities&language=en&type=item&limit=6&search=' + encodeURIComponent(name))).search;
    const hit = hits.find(h => /magazine|manga|anthology|periodical|imprint/i.test(h.description ?? ''));
    if (!hit) return null;
    return (await getJson(DATA + 'action=wbgetentities&props=claims|sitelinks&ids=' + hit.id)).entities[hit.id];
  }
  async function findLogo(name) {
    if (MY_MAGAZINES[name]) return MY_MAGAZINES[name];
    const item = await wikidataEntity(name).catch(() => null);
    const file = item?.claims?.P154?.[0]?.mainsnak.datavalue?.value;
    if (file && !BAD.test(file)) return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=320`;
    const words = name.toLowerCase().split(/\W+/).filter(w => w.length > 2 && !['weekly', 'monthly', 'magazine', 'comic', 'comics'].includes(w));
    return await wikiFile(WIKI, name + ' manga magazine', words).catch(() => '')
      || (item?.sitelinks?.jawiki ? wikiFile(JAWIKI, item.sitelinks.jawiki.title, words).catch(() => '') : '');
  }

  const running = new Map();
  function once(key, job) {
    if (!running.has(key)) running.set(key, job().finally(() => running.delete(key)));
    return running.get(key);
  }
  const logoFor = name => {
    const key = flat(name), old = logos[key];
    if (old && (old.url || Date.now() - old.at < WEEK)) return Promise.resolve(old.url);
    return once('logo:' + key, async () => {
      const url = await findLogo(name).catch(() => '');
      logos[key] = { url, at: Date.now() };
      write('af-logo3', JSON.stringify(logos));
      if (url) new Image().src = url;
      return url;
    });
  };
  const seriesFor = media => {
    const old = series[media.id];
    if (old && (old.name || Date.now() - old.at < WEEK)) return Promise.resolve(old);
    return once('series:' + media.id, async () => {
      let name = MY_SERIES[media.title.english] || MY_SERIES[media.title.romaji] || '';
      let failed = false;
      for (const source of [nameFromJikan, nameFromWikipedia, nameFromWikidata]) {
        if (name || (source !== nameFromWikipedia && !media.idMal)) continue;
        name = await source(media).catch(() => { failed = true; return ''; });
      }
      const result = { name, page: media.siteUrl, at: Date.now() };
      if (name || !failed) { series[media.id] = result; write('af-mag3', JSON.stringify(series)); }
      return result;
    });
  };

  const library = new Map();
  let loadedFor = '';
  async function prefetch(user) {
    if (loadedFor === user) return;
    loadedFor = user;
    const data = await anilist('query($n:String){MediaListCollection(userName:$n,type:MANGA){lists{entries{media{id idMal siteUrl title{romaji english}}}}}}', { n: user }).catch(() => null);
    data?.MediaListCollection.lists.forEach(l => l.entries.forEach(e => library.set(String(e.media.id), e.media)));
    for (const media of library.values()) {
      const found = await seriesFor(media);
      if (found.name) await logoFor(found.name);
    }
  }

  const idOf = item => item?.querySelector('img')?.src.match(/\/(?:[bn]x?)?(\d+)-/)?.[1];
  function paint(holder, found, url) {
    const link = Object.assign(document.createElement('a'), { href: found.page, target: '_blank', title: found.name });
    const word = Object.assign(document.createElement('span'), { className: 'af-mag-word', textContent: found.name });
    if (url) {
      const img = Object.assign(new Image(), { alt: found.name, src: url });
      img.onerror = () => img.replaceWith(word);
      link.appendChild(img);
    } else link.appendChild(word);
    holder.replaceChildren(link);
  }
  async function drawMagazine() {
    const user = location.pathname.match(/^\/user\/([^/]+)\/mangalist/)?.[1];
    if (!user) return;
    prefetch(decodeURIComponent(user));
    const holder = document.querySelector('#afl .head .studio');
    const id = idOf([...document.querySelectorAll('#afl .stage .item:not(.af-shuffle-out)')].find(i => i.style.zIndex === '20'));
    if (!holder || !id || holder.dataset.mag === id) return;
    holder.dataset.mag = id;
    holder.replaceChildren();
    const cached = series[id];
    if (cached?.name) paint(holder, cached, logos[flat(cached.name)]?.url);
    const media = library.get(id) ?? (await anilist('query($i:Int){Media(id:$i){id idMal siteUrl title{romaji english}}}', { i: Number(id) }))?.Media;
    if (!media) return;
    const found = await seriesFor(media);
    if (holder.dataset.mag !== id || !found.name) return;
    paint(holder, found, logos[flat(found.name)]?.url);
    const url = await logoFor(found.name);
    if (holder.dataset.mag === id && url) paint(holder, found, url);
  }

  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    setTimeout(() => { queued = false; upgradeSettings(); drawMagazine(); }, 80);
  }).observe(document.body, { childList: true, subtree: true });
  upgradeSettings();
})();