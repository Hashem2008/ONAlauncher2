/* =====================================================================
 * VOID BETRAYAL - ui.js
 * Menus: top bar, PLAY (local / online: create, code, find), INVENTORY,
 * SHOP, MY ACCOUNT (account, stats, redeem), SETTINGS (general, graphics,
 * data), NEWS, CREDITS, FRIENDS, the online lobby and the pause menu.
 * Also the network connection (Socket.io) and the animated menu background.
 * ===================================================================== */
'use strict';

// ---------------------------------------------------------------- network
const Net = {
  socket: null,
  available() { return typeof io !== 'undefined'; },
  connect() {
    if (!this.available()) return null;
    if (!this.socket) {
      this.socket = io({ transports: ['websocket', 'polling'], reconnectionAttempts: 20 });
      this.socket.on('connect', () => UI.refreshTop());
      this.socket.on('disconnect', () => { UI.refreshTop(); if (UI.current() !== 'menu' && Play.session && !Play.session.local) { UI.toast(t('serverDown')); Play.leaveToMenu(); } });
    }
    return this.socket;
  },
  get online() { return !!(this.socket && this.socket.connected); },
  /** emit with acknowledgement -> Promise */
  ask(name, data, ms) {
    const s = this.connect();
    if (!s) return Promise.resolve({ ok: false, err: 'serverDown' });
    return new Promise((res) => {
      const to = setTimeout(() => res({ ok: false, err: 'serverDown' }), ms || 6000);
      s.emit(name, data, (r) => { clearTimeout(to); res(r || { ok: false }); });
    });
  }
};

const UI = (() => {
  const $ = (id) => document.getElementById(id);
  const P = () => Store.p;
  const hex = (c) => VBCore.COLOR_HEX[c] || '#888';
  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  let screen = 'menu', panel = 'home', lastLocal = null, findTimer = null, previewRaf = 0;
  const createCfg = { mode: 'classic', map: 'aurora', maxPlayers: 10, traitors: 1, tag: 'none', region: 'local', chatType: 'free', chatLang: 'ar', public: true };
  const localCfg = { mode: 'classic', map: 'aurora', bots: 7, traitors: 1, role: 'random', killCd: 25, discussTime: 15, voteTime: 45 };

  // ---------------------------------------------------------------- basics
  function init() {
    setLang(P().settings.lang);
    Sfx.setVolume(P().settings.sfx, P().settings.music);
    createCfg.chatLang = LANG;
    // browsers need a user gesture before audio can start
    const unlock = () => { Sfx.init(); Sfx.startMusic(); };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    document.addEventListener('click', (e) => { if (e.target.closest('button')) Sfx.play('click'); });
    Play.init();
    Background.start();
    Net.connect();
    buildStatic();
    showScreen('menu');
    go('home');
  }
  function buildStatic() {
    document.title = 'VOID BETRAYAL';
    const side = $('side-menu');
    side.innerHTML = `
      <button class="menu-big" data-go="play"><span class="mi">🚀</span><span>${t('play')}</span></button>
      <button class="menu-big" data-go="inventory"><span class="mi">🎒</span><span>${t('inventory')}</span></button>
      <button class="menu-big" data-go="shop"><span class="mi">🛒</span><span>${t('shop')}</span><i class="badge" id="shop-badge">!</i></button>
      <div class="menu-sep"></div>
      <button class="menu-small" data-act="news"><span class="mi">📣</span><span>${t('news')}</span><i class="badge" id="news-badge">9+</i></button>
      <button class="menu-small" data-go="account"><span class="mi">🪪</span><span>${t('account')}</span></button>
      <button class="menu-small" data-act="settings"><span class="mi">⚙</span><span>${t('settings')}</span></button>
      <button class="menu-credits" data-act="credits">${t('credits')}</button>`;
    side.querySelectorAll('[data-go]').forEach(b => (b.onclick = () => go(b.dataset.go)));
    side.querySelectorAll('[data-act]').forEach(b => (b.onclick = () => ACT[b.dataset.act]()));
    $('btn-friends').textContent = t('friends');
    $('btn-friends').onclick = () => ACT.friends();
    // in-game static labels
    $('btn-use').querySelector('span').textContent = t('use');
    $('btn-report').querySelector('span').textContent = t('report');
    $('btn-kill').querySelector('span').textContent = t('kill');
    $('btn-vent').querySelector('span').textContent = t('vent');
    $('btn-sab').querySelector('span').textContent = t('sabotage');
    ['map-panel', 'cams-panel', 'admin-panel'].forEach(id => { const x = $(id).querySelector('.close-x'); if (x) x.onclick = () => Play.closePanels(); });
    $('cams-title').textContent = t('cams'); $('admin-title').textContent = t('admin'); $('map-title').textContent = t('mapBtn');
    refreshTop();
  }
  function refreshTop() {
    const p = P();
    $('status-dot').className = 'status-dot ' + (Net.online ? 'on' : 'off');
    $('status-dot').title = Net.online ? t('online') : t('offline');
    $('top-name').textContent = p.name;
    $('top-coins').textContent = '🌟 ' + p.coins;
    $('top-level').textContent = t('level') + ' ' + p.level;
    $('news-badge').classList.toggle('hidden', p.newsSeen >= NEWS.length);
    $('shop-badge').classList.toggle('hidden', !Avatar.CATALOG.some(i => !p.owned.includes(i.id) && i.price <= p.coins));
  }
  function showScreen(name) {
    screen = name;
    $('screen-menu').classList.toggle('hidden', name !== 'menu');
    $('screen-lobby').classList.toggle('hidden', name !== 'lobby');
    $('game-layer').classList.toggle('hidden', name !== 'game');
    $('bg-canvas').classList.toggle('hidden', name === 'game');
    if (name === 'lobby') lobbyBuilt = false;
    if (name === 'menu') refreshTop();
  }
  function toast(msg) {
    const tEl = $('toast'), d = document.createElement('div');
    d.className = 'toast-item'; d.textContent = msg; tEl.append(d);
    setTimeout(() => d.classList.add('out'), 2200); setTimeout(() => d.remove(), 2700);
  }
  /** Generic modal dialog. content = HTML string or element. */
  function modal(title, content, opts) {
    opts = opts || {};
    const m = $('modal');
    m.innerHTML = `<div class="modal-box ${opts.cls || ''}"><button class="icon-btn close-x" id="modal-x">✕</button>${title ? `<div class="modal-title">${title}</div>` : ''}<div class="modal-body" id="modal-body"></div></div>`;
    const body = $('modal-body');
    if (typeof content === 'string') body.innerHTML = content; else if (content) body.append(content);
    m.classList.remove('hidden');
    const close = () => { m.classList.add('hidden'); m.innerHTML = ''; opts.onClose && opts.onClose(); };
    $('modal-x').onclick = close;
    m.onclick = (e) => { if (e.target === m) close(); };
    return { body, close };
  }
  function tabs(container, names, render) {
    const bar = document.createElement('div'); bar.className = 'tabs';
    const body = document.createElement('div'); body.className = 'tab-body';
    names.forEach(([id, label], i) => {
      const b = document.createElement('button'); b.className = 'tab' + (i ? '' : ' active'); b.textContent = label;
      b.onclick = () => { bar.querySelectorAll('.tab').forEach(x => x.classList.remove('active')); b.classList.add('active'); body.innerHTML = ''; render(id, body); };
      bar.append(b);
    });
    container.append(bar, body);
    render(names[0][0], body);
  }
  /** Row of choice buttons; returns element. */
  function choice(options, value, onPick, cls) {
    const row = document.createElement('div'); row.className = 'choice ' + (cls || '');
    options.forEach(([v, label]) => {
      const b = document.createElement('button'); b.className = 'chip' + (v === value ? ' sel' : ''); b.innerHTML = label;
      b.onclick = () => { row.querySelectorAll('.chip').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); onPick(v); };
      row.append(b);
    });
    return row;
  }
  function field(label, el) { const r = document.createElement('div'); r.className = 'field'; const l = document.createElement('div'); l.className = 'field-label'; l.textContent = label; r.append(l, el); return r; }
  function stepper(value, min, max, step, onChange, fmt) {
    const w = document.createElement('div'); w.className = 'stepper';
    const minus = document.createElement('button'); minus.textContent = '−';
    const val = document.createElement('span');
    const plus = document.createElement('button'); plus.textContent = '+';
    const show = () => (val.textContent = fmt ? fmt(value) : value);
    minus.onclick = () => { value = Math.max(min, +(value - step).toFixed(2)); show(); onChange(value); };
    plus.onclick = () => { value = Math.min(max, +(value + step).toFixed(2)); show(); onChange(value); };
    show(); w.append(minus, val, plus); return w;
  }
  function toggle(label, on, onChange) {
    const b = document.createElement('button'); b.className = 'toggle' + (on ? ' on' : '');
    const show = () => { b.textContent = `${label}: ${on ? t('on') : t('off')}`; b.classList.toggle('on', on); };
    b.onclick = () => { on = !on; show(); onChange(on); };
    show(); return b;
  }
  function slider(value, onChange, min, max, step) {
    const s = document.createElement('input'); s.type = 'range'; s.min = min == null ? 0 : min; s.max = max == null ? 1 : max; s.step = step || 0.05; s.value = value;
    s.oninput = () => onChange(+s.value); return s;
  }

  // ---------------------------------------------------------------- panels
  function setPanel(title, backTo) {
    const head = $('panel-head'), body = $('panel-body');
    cancelAnimationFrame(previewRaf); clearInterval(findTimer);
    head.innerHTML = backTo ? `<button class="btn back" id="panel-back">◀ ${t('back')}</button><div class="panel-title">${title}</div>` : `<div class="panel-title">${title}</div>`;
    if (backTo) $('panel-back').onclick = () => go(backTo);
    body.innerHTML = '';
    body.className = 'panel-body';
    return body;
  }
  function go(name) {
    panel = name;
    document.querySelectorAll('#side-menu [data-go]').forEach(b => b.classList.toggle('active', b.dataset.go === name || (name.startsWith('online') && b.dataset.go === 'play') || (['create', 'code', 'find', 'local'].includes(name) && b.dataset.go === 'play')));
    (PANELS[name] || PANELS.home)();
    refreshTop();
  }

  /** Procedural card art (no images). */
  function cardArt(kind) {
    const cv = document.createElement('canvas'); cv.width = 360; cv.height = 240; cv.className = 'card-art';
    const c = cv.getContext('2d');
    const g = c.createLinearGradient(0, 0, 360, 240);
    const pal = { local: ['#3b1d6e', '#14324f'], online: ['#6e1d3b', '#1d2a6e'], create: ['#1d5e4f', '#18223f'], code: ['#5e4a1d', '#1a1a33'], find: ['#1d3f6e', '#2a1745'], practice: ['#1d4a2a', '#13202e'] }[kind] || ['#222', '#111'];
    g.addColorStop(0, pal[0]); g.addColorStop(1, pal[1]); c.fillStyle = g; c.fillRect(0, 0, 360, 240);
    for (let i = 0; i < 50; i++) { c.fillStyle = `rgba(255,255,255,${Math.random() * 0.7})`; c.fillRect(Math.random() * 360, Math.random() * 240, 2, 2); }
    const cols = VBCore.COLORS;
    const put = (x, y, s, ci, o) => Avatar.draw(c, x, y, s, Object.assign({ color: cols[ci].hex, dir: 1, time: 1 }, o || {}));
    if (kind === 'local') { c.fillStyle = '#5a3b2a'; c.fillRect(60, 150, 240, 50); put(120, 140, 1.3, 10); put(200, 140, 1.3, 8, { dir: -1, hat: 'headphones' }); put(260, 160, 0.9, 5, { hat: 'cap' }); }
    else if (kind === 'online') { c.strokeStyle = '#ffd23f'; c.lineWidth = 8; c.beginPath(); c.moveTo(150, 20); c.lineTo(190, 110); c.lineTo(160, 120); c.lineTo(210, 220); c.stroke(); put(90, 130, 1.5, 0, { hat: 'headphones' }); put(280, 140, 1.5, 1, { dir: -1, hat: 'crown' }); }
    else if (kind === 'create') { put(120, 130, 1.5, 2, { hat: 'chef' }); c.fillStyle = '#5ff3ff'; c.fillRect(200, 80, 110, 80); c.fillStyle = '#123'; c.fillRect(210, 90, 90, 60); }
    else if (kind === 'code') { c.fillStyle = '#111'; c.fillRect(30, 30, 300, 60); c.fillStyle = '#fff'; c.font = 'bold 36px monospace'; c.fillText('V O I D', 90, 75); put(180, 170, 1.3, 13, { hat: 'tophat' }); }
    else if (kind === 'find') { for (let i = 0; i < 5; i++) put(60 + i * 60, 150 + (i % 2) * 15, 1.1, (i * 3) % 18, { dir: i % 2 ? -1 : 1, hat: ['none', 'cap', 'halo', 'horns', 'flower'][i] }); }
    else if (kind === 'practice') { put(180, 140, 1.6, 7, { hat: 'wizard', skin: 'labcoat' }); }
    return cv;
  }
  function bigCard(kind, label, sub, onClick, extra) {
    const b = document.createElement('button'); b.className = 'big-card ' + kind;
    b.append(cardArt(kind));
    const l = document.createElement('div'); l.className = 'card-label'; l.innerHTML = `<b>${label}</b>${sub ? `<small>${sub}</small>` : ''}${extra || ''}`;
    b.append(l); b.onclick = onClick; return b;
  }

  const PANELS = {
    home() {
      const body = setPanel('', null);
      body.innerHTML = `<div class="home-hero"><div class="hero-title">VOID<br>BETRAYAL</div><div class="hero-sub">${LANG === 'ar' ? 'خيانة الفراغ — من هو الخائن بيننا؟' : 'Who is the traitor among the crew?'}</div>
        <button class="btn primary big" id="hero-play">▶ ${t('play')}</button></div>`;
      $('hero-play').onclick = () => go('play');
      $('panel-head').innerHTML = '';
    },
    play() {
      const body = setPanel(t('play'), 'home');
      const row = document.createElement('div'); row.className = 'cards two';
      row.append(bigCard('local', t('local'), t('localSub'), () => go('local')), bigCard('online', t('online'), t('onlineSub'), () => go('online')));
      const subs = document.createElement('div'); subs.className = 'sub-btns';
      subs.innerHTML = `<button class="btn" id="b-howto">${t('howTo')}</button><button class="btn" id="b-practice">${t('practice')}</button>`;
      body.append(row, subs);
      $('b-howto').onclick = () => ACT.howto();
      $('b-practice').onclick = () => startLocal({ settings: { map: 'aurora', tasks: 10, mode: 'classic' }, bots: 0, role: 'crew', freeplay: true });
    },
    local() {
      const body = setPanel(t('local'), 'play');
      body.classList.add('form');
      const c = localCfg;
      body.append(
        field(t('gameType'), choice([['classic', t('classic')], ['hns', t('hns')]], c.mode, v => (c.mode = v))),
        field(t('map'), choice(VBMap.list.map(m => [m.id, `${m.icon} ${m[LANG]}`]), c.map, v => (c.map = v))),
        field(t('bots'), stepper(c.bots, 3, 14, 1, v => (c.bots = v))),
        field(t('traitors'), stepper(c.traitors, 1, 3, 1, v => (c.traitors = v))),
        field(t('yourRole'), choice([['random', t('random')], ['crew', t('crew')], ['traitor', t('traitor')]], c.role, v => (c.role = v))),
        field(t('killCd'), stepper(c.killCd, 10, 60, 5, v => (c.killCd = v), v => v + 's')),
        field(t('discussTime'), stepper(c.discussTime, 0, 60, 5, v => (c.discussTime = v), v => v + 's')),
        field(t('voteTime'), stepper(c.voteTime, 15, 120, 15, v => (c.voteTime = v), v => v + 's'))
      );
      const go2 = document.createElement('button'); go2.className = 'btn primary big'; go2.textContent = '▶ ' + t('start');
      go2.onclick = () => startLocal({ settings: { mode: c.mode, map: c.map, traitors: c.traitors, killCd: c.killCd, discussTime: c.discussTime, voteTime: c.voteTime, maxPlayers: 15, chatLang: LANG }, bots: c.bots, role: c.role });
      body.append(go2);
    },
    online() {
      const body = setPanel(t('online'), 'play');
      const grid = document.createElement('div'); grid.className = 'cards online-grid';
      const left = document.createElement('div'); left.className = 'col';
      left.append(bigCard('create', t('createGame'), '', () => go('create')), bigCard('code', t('enterCode'), '', () => go('code')));
      const find = bigCard('find', t('findGame'), '', () => go('find'), `<span class="live-count" id="live-count"></span>`);
      find.classList.add('tall');
      grid.append(left, find);
      body.append(grid);
      if (!Net.available()) body.append(note(t('serverDown')));
      else Net.ask('room:list', {}).then(r => { const el = $('live-count'); if (el && r.ok) el.textContent = `🟢 ${r.online}`; });
    },
    create() {
      const body = setPanel(t('createGame'), 'online');
      const wrap = document.createElement('div'); wrap.className = 'create-wrap';
      const preview = document.createElement('div'); preview.className = 'map-preview';
      const drawPrev = () => { preview.innerHTML = ''; preview.append(mapThumb(createCfg.map, 260, 190)); const n = document.createElement('div'); n.className = 'map-name'; const m = VBMap.list.find(x => x.id === createCfg.map); n.textContent = m.icon + ' ' + m[LANG]; preview.append(n); };
      drawPrev();
      const right = document.createElement('div'); right.className = 'create-right';
      wrap.append(preview, right); body.append(wrap);
      tabs(right, [['general', t('general')], ['chat', t('chat')]], (id, tb) => {
        const c = createCfg;
        if (id === 'general') {
          tb.append(note(t('customizeLobby')),
            field(t('gameType'), choice([['classic', t('classic')], ['hns', t('hns')]], c.mode, v => (c.mode = v))),
            field(t('map'), choice(VBMap.list.map(m => [m.id, m.icon]), c.map, v => { c.map = v; drawPrev(); }, 'icons')),
            field(t('capacity'), stepper(c.maxPlayers, 4, 15, 1, v => (c.maxPlayers = v), v => '👤 ' + v)),
            field(t('traitors'), stepper(c.traitors, 1, 3, 1, v => (c.traitors = v))),
            field(t('tag'), choice([['none', t('none')], ['beginner', t('beginner')], ['intermediate', t('intermediate')], ['expert', t('expert')]], c.tag, v => (c.tag = v))),
            field(t('region'), select(REGIONS.map(([k, n]) => [k, n[LANG]]), c.region, v => (c.region = v))),
            toggle(t('publicRoom'), c.public, v => (c.public = v)));
        } else {
          const info = note(c.chatType === 'free' ? t('freeChatInfo') : t('quickChatInfo'));
          tb.append(note(t('customizeChat')),
            field(t('chatType'), choice([['free', t('freeChat')], ['quick', t('quickChat')]], c.chatType, v => { c.chatType = v; info.textContent = v === 'free' ? t('freeChatInfo') : t('quickChatInfo'); })), info,
            field(t('chatLang'), choice(CHAT_LANGS, c.chatLang, v => (c.chatLang = v), 'langs')));
        }
      });
      const btn = document.createElement('button'); btn.className = 'btn primary big'; btn.textContent = t('createGame');
      btn.onclick = async () => {
        btn.disabled = true; btn.textContent = t('connecting');
        const r = await Net.ask('room:create', { settings: createCfg, profile: profileForNet() });
        btn.disabled = false; btn.textContent = t('createGame');
        if (!r.ok) return toast(t(r.err || 'serverDown'));
        enterOnline();
      };
      body.append(btn);
    },
    code() {
      const body = setPanel(t('enterCode'), 'online');
      body.innerHTML = `<div class="code-box"><input id="code-in" maxlength="6" placeholder="${t('codeHint')}" autocomplete="off"><button class="btn primary big" id="code-go">${t('join')}</button></div>`;
      const inp = $('code-in');
      inp.oninput = () => (inp.value = inp.value.toUpperCase().replace(/[^A-Z]/g, ''));
      inp.onkeydown = (e) => { if (e.key === 'Enter') $('code-go').click(); };
      $('code-go').onclick = () => joinCode(inp.value);
      setTimeout(() => inp.focus(), 50);
    },
    find() {
      const body = setPanel(t('findGame'), 'online');
      const f = { map: 'any', mode: 'any', tag: 'any', lang: 'any' };
      const bar = document.createElement('div'); bar.className = 'filters';
      bar.append(
        select([['any', t('map') + ': ' + t('any')]].concat(VBMap.list.map(m => [m.id, m[LANG]])), f.map, v => { f.map = v; load(); }),
        select([['any', t('gameType') + ': ' + t('any')], ['classic', t('classic')], ['hns', t('hns')]], f.mode, v => { f.mode = v; load(); }),
        select([['any', t('tag') + ': ' + t('any')], ['none', t('none')], ['beginner', t('beginner')], ['intermediate', t('intermediate')], ['expert', t('expert')]], f.tag, v => { f.tag = v; load(); }),
        select([['any', t('chatLang') + ': ' + t('any')]].concat(CHAT_LANGS), f.lang, v => { f.lang = v; load(); }));
      const ref = document.createElement('button'); ref.className = 'btn'; ref.textContent = '⟳ ' + t('refresh'); ref.onclick = () => load();
      bar.append(ref);
      const list = document.createElement('div'); list.className = 'room-list';
      body.append(bar, list);
      async function load() {
        const r = await Net.ask('room:list', f, 4000);
        if (!r.ok) { list.innerHTML = ''; list.append(note(t('serverDown'))); return; }
        if (!r.rooms.length) { list.innerHTML = ''; list.append(note(t('noRooms'))); return; }
        list.innerHTML = '';
        r.rooms.forEach(rm => {
          const m = VBMap.list.find(x => x.id === rm.map) || VBMap.list[0];
          const row = document.createElement('button'); row.className = 'room-row';
          row.innerHTML = `<span class="rr-map">${m.icon}</span><span class="rr-host"><b>${esc(rm.host)}</b><small>${m[LANG]} • ${t(rm.mode)} • ${t(rm.tag)} • ${(CHAT_LANGS.find(l => l[0] === rm.chatLang) || ['', rm.chatLang])[1]}</small></span><span class="rr-count">👤 ${rm.players}/${rm.max}</span>`;
          row.onclick = () => joinCode(rm.code);
          list.append(row);
        });
      }
      load(); findTimer = setInterval(load, 5000);
    },
    inventory() {
      const body = setPanel(t('inventory'), 'home');
      const wrap = document.createElement('div'); wrap.className = 'inv-wrap';
      const prev = document.createElement('canvas'); prev.className = 'inv-preview'; prev.width = 520; prev.height = 600;
      const right = document.createElement('div'); right.className = 'inv-right';
      wrap.append(prev, right); body.append(wrap);
      animatePreview(prev);
      tabs(right, [['color', t('color')], ['hat', t('hats')], ['skin', t('skins')], ['visor', t('visors')], ['pet', t('pets')]], (id, tb) => {
        const grid = document.createElement('div'); grid.className = 'item-grid';
        if (id === 'color') {
          VBCore.COLORS.forEach(col => {
            const b = document.createElement('button'); b.className = 'swatch' + (P().color === col.id ? ' sel' : '');
            b.style.background = col.hex; b.title = col[LANG];
            if (P().settings.colorblind) b.textContent = col[LANG];
            b.onclick = () => { P().color = col.id; Store.save(); grid.querySelectorAll('.swatch').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); syncCosmetics(); };
            grid.append(b);
          });
          tb.append(grid, toggle(t('colorblind'), P().settings.colorblind, v => { P().settings.colorblind = v; Store.save(); go('inventory'); }));
          return;
        }
        Avatar.CATALOG.filter(i => i.type === id && P().owned.includes(i.id)).forEach(item => grid.append(itemCard(item, () => { P()[id] = item.id; Store.save(); syncCosmetics(); go('inventory'); })));
        const more = document.createElement('button'); more.className = 'btn'; more.textContent = '🛒 ' + t('shop'); more.onclick = () => go('shop');
        tb.append(grid, more);
      });
    },
    shop() {
      const body = setPanel(t('shop'), 'home');
      const coins = document.createElement('div'); coins.className = 'shop-coins'; coins.textContent = `🌟 ${P().coins} ${t('coins')}`;
      body.append(coins);
      tabs(body, [['hat', t('hats')], ['skin', t('skins')], ['visor', t('visors')], ['pet', t('pets')]], (id, tb) => {
        const grid = document.createElement('div'); grid.className = 'item-grid shop';
        Avatar.CATALOG.filter(i => i.type === id && i.id !== 'none').forEach(item => {
          const owned = P().owned.includes(item.id);
          grid.append(itemCard(item, () => {
            if (owned) { P()[id] = item.id; Store.save(); syncCosmetics(); toast(t('equipped')); return; }
            if (P().coins < item.price) { Sfx.play('error'); return toast(t('notEnough')); }
            P().coins -= item.price; P().owned.push(item.id); P()[id] = item.id; Store.save(); Sfx.play('coin'); toast(t('bought')); syncCosmetics(); go('shop');
          }, owned ? t('owned') : `🌟 ${item.price}`));
        });
        tb.append(grid);
      });
    },
    account() {
      const body = setPanel(t('account'), 'home');
      const btns = document.createElement('div'); btns.className = 'acc-btns';
      [['account', ACT.accountCard], ['stats', ACT.stats], ['redeem', ACT.redeem]].forEach(([k, fn]) => { const b = document.createElement('button'); b.className = 'menu-big'; b.innerHTML = `<span>${t(k === 'account' ? 'account' : k)}</span>`; b.onclick = fn; btns.append(b); });
      body.append(btns);
    }
  };
  function note(txt) { const d = document.createElement('div'); d.className = 'note'; d.textContent = txt; return d; }
  function select(opts, value, onChange) {
    const s = document.createElement('select');
    opts.forEach(([v, l]) => { const o = document.createElement('option'); o.value = v; o.textContent = l; if (v === value) o.selected = true; s.append(o); });
    s.onchange = () => onChange(s.value); return s;
  }
  function itemCard(item, onClick, priceLabel) {
    const b = document.createElement('button');
    const equipped = P()[item.type] === item.id;
    b.className = 'item-card' + (equipped ? ' sel' : '');
    const o = { color: hex(P().color), hat: P().hat, skin: P().skin, visor: P().visor };
    o[item.type] = item.id;
    if (item.type === 'pet') {
      const cv = document.createElement('canvas'); cv.width = cv.height = 140; cv.style.width = cv.style.height = '70px';
      const x = cv.getContext('2d'); x.scale(2, 2); Avatar.drawPet(x, item.id, 35, 35, 2, 0, 1); if (item.id === 'none') { x.fillStyle = '#888'; x.font = '30px system-ui'; x.textAlign = 'center'; x.fillText('∅', 35, 45); }
      b.append(cv);
    } else b.append(Avatar.portrait(70, o));
    const l = document.createElement('div'); l.className = 'item-name'; l.textContent = item[LANG]; b.append(l);
    const pr = document.createElement('div'); pr.className = 'item-price'; pr.textContent = priceLabel || (equipped ? t('equipped') : t('equip')); b.append(pr);
    b.onclick = onClick; return b;
  }
  function animatePreview(cv) {
    const c = cv.getContext('2d');
    const loop = (now) => {
      const tt = now / 1000, p = P();
      c.clearRect(0, 0, cv.width, cv.height);
      const g = c.createRadialGradient(260, 420, 20, 260, 420, 260); g.addColorStop(0, 'rgba(95,243,255,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.fillRect(0, 0, cv.width, cv.height);
      c.fillStyle = 'rgba(95,243,255,0.15)'; c.beginPath(); c.ellipse(260, 470, 150, 30, 0, 0, 7); c.fill();
      const dir = Math.sin(tt * 0.5) > 0 ? 1 : -1;
      Avatar.drawPet(c, p.pet, 260 - dir * 150, 350, 3, tt, dir);
      Avatar.draw(c, 260, 330, 4.3, { color: hex(p.color), hat: p.hat, skin: p.skin, visor: p.visor, dir, walk: tt * 1.6, moving: true, time: tt });
      previewRaf = requestAnimationFrame(loop);
    };
    previewRaf = requestAnimationFrame(loop);
  }
  function mapThumb(id, w, h) {
    const m = VBMap.get(id), cv = document.createElement('canvas'); cv.width = w * 2; cv.height = h * 2; cv.style.width = w + 'px'; cv.style.height = h + 'px';
    const c = cv.getContext('2d'), s = Math.min(w * 2 / m.w, h * 2 / m.h);
    c.scale(s, s); c.fillStyle = '#4a5275'; m.areas.forEach(a => c.fillRect(a.x - 20, a.y - 20, a.w + 40, a.h + 40));
    m.areas.forEach(a => { c.fillStyle = a.c || '#2b3150'; c.fillRect(a.x, a.y, a.w, a.h); });
    c.fillStyle = '#e23a4e'; c.beginPath(); c.arc(m.button.x, m.button.y, 40, 0, 7); c.fill();
    return cv;
  }
  function profileForNet() { const p = P(); return { name: p.name, color: p.color, hat: p.hat, skin: p.skin, visor: p.visor, pet: p.pet, level: p.level }; }
  function syncCosmetics() {
    const s = Play.session;
    if (s && !s.local && Play.view && Play.view.phase === 'lobby') { s.send('color', { color: P().color }); s.send('cosmetics', profileForNet()); }
  }

  // ---------------------------------------------------------------- local + online
  function startLocal(cfg) { lastLocal = cfg; if (Play.startLocal(cfg)) showScreen('game'); }
  function restartLocal() { if (lastLocal) startLocal(lastLocal); }
  async function joinCode(code) {
    code = String(code || '').toUpperCase();
    if (code.length !== 6) return toast(t('codeHint'));
    const r = await Net.ask('room:join', { code, profile: profileForNet() });
    if (!r.ok) return toast(t(r.err || 'serverDown'));
    enterOnline();
  }
  function enterOnline() { Play.attachOnline(Net.socket); showScreen('lobby'); }

  // ---------------------------------------------------------------- lobby
  let lobbyBuilt = false;
  function buildLobby() {
    const L = $('screen-lobby');
    L.innerHTML = `<div class="lobby">
      <div class="lobby-top"><button class="btn back" id="lb-leave">◀ ${t('leave')}</button>
        <div class="lobby-code"><small>${t('roomCode')}</small><b id="lb-code">------</b><button class="btn" id="lb-copy">${t('copy')}</button><button class="btn" id="lb-hide">👁</button></div>
        <div class="lobby-sum" id="lb-sum"></div></div>
      <div class="lobby-main">
        <div class="lobby-players" id="lb-players"></div>
        <div class="lobby-side"><div class="lobby-settings" id="lb-settings"></div>
          <div class="host-ctl" id="lb-host"><button class="btn" id="lb-addbot">${t('addBot')}</button><button class="btn" id="lb-rmbot">${t('removeBot')}</button><button class="btn" id="lb-edit">⚙ ${t('gameSettings')}</button>
            <button class="btn primary big" id="lb-start">▶ ${t('startGame')}</button></div>
          <div class="note" id="lb-wait">${t('waitingHost')}</div>
          <div class="lobby-colors" id="lb-colors"></div></div>
        <div class="lobby-chat"><div class="chat-log" id="lb-log"></div><div class="chat-input" id="lb-input"></div></div>
      </div></div>`;
    const s = () => Play.session;
    $('lb-leave').onclick = () => Play.leaveToMenu();
    let hidden = false;
    $('lb-hide').onclick = () => { hidden = !hidden; $('lb-code').classList.toggle('blur', hidden); };
    $('lb-copy').onclick = () => { navigator.clipboard && navigator.clipboard.writeText($('lb-code').textContent); toast(t('copied')); };
    $('lb-addbot').onclick = () => Net.socket.emit('room:addBot');
    $('lb-rmbot').onclick = () => Net.socket.emit('room:removeBot');
    $('lb-edit').onclick = () => ACT.lobbySettings();
    $('lb-start').onclick = async () => { const r = await Net.ask('room:start', {}); if (!r.ok) toast(t(r.err === 'notEnough' ? 'notEnoughPlayers' : r.err || 'serverDown')); };
    const inp = $('lb-input');
    inp.innerHTML = `<input id="lb-text" maxlength="120" placeholder="${t('typeHere')}"><button class="btn primary" id="lb-send">➤</button>`;
    const send = () => { const x = $('lb-text'); if (x.value.trim()) { s().send('chat', { text: x.value }); x.value = ''; } };
    $('lb-send').onclick = send; $('lb-text').onkeydown = (e) => { if (e.key === 'Enter') send(); };
    lobbyBuilt = true; lobbyCache = {};
  }
  let lobbyCache = {};
  function renderLobby(v) {
    if (screen !== 'lobby') showScreen('lobby');
    if (!lobbyBuilt) buildLobby();
    const st = v.settings, isHost = v.host === v.you;
    $('lb-host').classList.toggle('hidden', !isHost);
    $('lb-wait').classList.toggle('hidden', isHost);
    const m = VBMap.list.find(x => x.id === st.map);
    const sum = `${m.icon} ${m[LANG]} • ${t(st.mode)} • ${t(st.tag)} • ${st.chatType === 'free' ? t('freeChat') : t('quickChat')}`;
    if (lobbyCache.sum !== sum) { $('lb-sum').textContent = sum; lobbyCache.sum = sum; }
    const setHtml = [['capacity', st.maxPlayers], ['traitors', st.traitors], ['killCd', st.killCd + 's'], ['discussTime', st.discussTime + 's'], ['voteTime', st.voteTime + 's'], ['emergencies', st.emergencies], ['taskCount', st.tasks], ['speed', st.speed + 'x'], ['crewVision', st.crewVision + 'x'], ['traitorVision', st.traitorVision + 'x'], ['confirmEjects', st.confirmEjects ? t('yes') : t('no')], ['anonVotes', st.anonVotes ? t('yes') : t('no')]]
      .map(([k, val]) => `<div><span>${t(k)}</span><b>${val}</b></div>`).join('');
    if (lobbyCache.set !== setHtml) { $('lb-settings').innerHTML = `<div class="ls-title">${t('gameSettings')}</div>` + setHtml; lobbyCache.set = setHtml; }
    // players
    const pkey = JSON.stringify(v.players.map(p => [p.id, p.name, p.color, p.cos, p.host])) + isHost;
    if (lobbyCache.p !== pkey) {
      lobbyCache.p = pkey;
      const box = $('lb-players'); box.innerHTML = `<div class="ls-title">${t('players')} ${v.players.length}/${st.maxPlayers}</div>`;
      v.players.forEach(p => {
        const card = document.createElement('div'); card.className = 'lp-card' + (p.id === v.you ? ' me' : '');
        card.append(Avatar.portrait(64, { color: hex(p.color), hat: p.cos.hat, skin: p.cos.skin, visor: p.cos.visor }));
        const n = document.createElement('div'); n.className = 'lp-name';
        n.innerHTML = `${p.host ? '👑 ' : ''}${esc(p.name)}${p.bot ? ' <small>BOT</small>' : ''}<small>${t('level')} ${p.lvl || 1}</small>`;
        card.append(n);
        if (isHost && p.id !== v.you) { const k = document.createElement('button'); k.className = 'icon-btn'; k.textContent = '✕'; k.onclick = () => p.bot ? Net.socket.emit('room:removeBot', p.id) : Net.socket.emit('room:kick', p.id); card.append(k); }
        box.append(card);
      });
      // colors
      const used = new Set(v.players.filter(p => p.id !== v.you).map(p => p.color));
      const cbox = $('lb-colors'); cbox.innerHTML = '';
      VBCore.COLORS.forEach(col => {
        const b = document.createElement('button'); b.className = 'swatch small' + (used.has(col.id) ? ' taken' : '') + (v.players.find(p => p.id === v.you) && v.players.find(p => p.id === v.you).color === col.id ? ' sel' : '');
        b.style.background = col.hex; b.title = col[LANG];
        b.onclick = () => { if (used.has(col.id)) return; P().color = col.id; Store.save(); Play.session.send('color', { color: col.id }); };
        cbox.append(b);
      });
    }
    // chat
    const chat = v.lobbyChat || [];
    const ckey = chat.length + ':' + (chat.length ? chat[chat.length - 1].t : 0);
    if (lobbyCache.c !== ckey) {
      lobbyCache.c = ckey;
      const log = $('lb-log');
      log.innerHTML = chat.map(m => `<div class="msg ${m.id === v.you ? 'mine' : ''}"><span class="dot" style="background:${hex(m.color)}"></span><b>${esc(m.name)}</b> ${esc(Play.censor(m.text))}</div>`).join('');
      log.scrollTop = log.scrollHeight;
    }
    if (lobbyCache.codeShown !== v.code) { $('lb-code').textContent = v.code || '------'; lobbyCache.codeShown = v.code; }
  }

  // ---------------------------------------------------------------- actions (modals)
  const NEWS = [
    { v: '1.0.0', ar: 'الإطلاق الأول: محطة أورورا، 13 مهمة تفاعلية، 5 أنواع تخريب، بوتات ذكية، لعب أونلاين.', en: 'First release: Aurora Station, 13 interactive tasks, 5 sabotages, smart bots, online play.' },
    { v: '1.0.1', ar: 'خريطة أورورا المعكوسة + وضع اختبئ وابحث.', en: 'Aurora Mirror map + Hide n Seek mode.' },
    { v: '1.0.2', ar: 'متجر جديد: شماغ، قنديل فضائي، بدلة النجوم. جرب كود VOID2026!', en: 'New shop items: keffiyeh, space jelly, star suit. Try code VOID2026!' }
  ];
  const ACT = {
    news() {
      P().newsSeen = NEWS.length; Store.save(); refreshTop();
      modal(t('newsTitle'), NEWS.slice().reverse().map(n => `<div class="news-item"><b>v${n.v}</b><p>${n[LANG]}</p></div>`).join(''));
    },
    credits() {
      modal(t('credits'), `<div class="credits"><div class="hero-title small">VOID BETRAYAL</div><p>${LANG === 'ar' ? 'لعبة استنتاج اجتماعي أصلية. كل الرسومات والأصوات مولدة برمجياً.' : 'An original social deduction game. All art and sound are generated in code.'}</p>
        <p>Design & Code — VOID Team</p><p>Engine — HTML5 Canvas • Web Audio • Node.js • Socket.io</p><p>${LANG === 'ar' ? 'شكراً لكل من يلعب ❤' : 'Thanks for playing ❤'}</p></div>`);
    },
    howto() { modal(t('howTo'), `<p class="howto">${t('howToText')}</p>`); },
    friends() {
      const box = document.createElement('div');
      const render = () => {
        box.innerHTML = `<div class="field"><div class="field-label">${t('friendCode')}</div><b>${esc(P().friendCode)}</b></div>
          <div class="code-box small"><input id="fr-in" placeholder="name#1234"><button class="btn primary" id="fr-add">${t('add')}</button></div>
          <div class="fr-list">${P().friends.length ? P().friends.map(f => `<div class="fr-row">🛰 ${esc(f)}</div>`).join('') : `<div class="note">${t('friendNone')}</div>`}</div>`;
        box.querySelector('#fr-add').onclick = () => { const v = box.querySelector('#fr-in').value.trim(); if (/^.{2,12}#\d{4}$/.test(v) && !P().friends.includes(v)) { P().friends.push(v); Store.save(); toast(t('inviteSent')); render(); } else Sfx.play('error'); };
      };
      render(); modal(t('friends'), box);
    },
    accountCard() {
      const p = P(), box = document.createElement('div');
      let showCode = false, showId = false;
      const render = () => {
        box.innerHTML = `<div class="id-card"><div class="id-pic" id="id-pic"></div><div class="id-info">
          <small>${t('friendCode')} <button class="icon-btn" id="id-eye">${showCode ? '🙈' : '👁'}</button></small><b>${showCode ? esc(p.friendCode) : '••••••••••'}</b>
          <small>${t('username')}</small><b class="big">${esc(p.name)}</b>
          <div class="id-row"><div><small>${t('level')}</small><b>${p.level}</b></div><div class="grow"><small>${t('xp')} ${p.xp}/${Store.xpNeeded(p.level)}</small><div class="xp-bar"><i style="width:${p.xp / Store.xpNeeded(p.level) * 100}%"></i></div></div></div>
          <button class="chip" id="id-show">${showId ? esc(p.accountId) : t('showId')}</button></div></div>
          <div class="acc-actions"><button class="btn" id="id-manage">${t('manageAccount')}</button><button class="btn primary" id="id-name">${t('changeName')}</button></div>`;
        box.querySelector('#id-pic').append(Avatar.portrait(130, { color: hex(p.color), hat: p.hat, skin: p.skin, visor: p.visor }));
        box.querySelector('#id-eye').onclick = () => { showCode = !showCode; render(); };
        box.querySelector('#id-show').onclick = () => { showId = !showId; render(); };
        box.querySelector('#id-name').onclick = () => ACT.changeName(render);
        box.querySelector('#id-manage').onclick = () => ACT.manage();
      };
      render(); modal(t('account'), box, { cls: 'wide' });
    },
    changeName(after) {
      const box = document.createElement('div');
      box.innerHTML = `<div class="code-box small"><input id="nm-in" maxlength="12" value="${esc(P().name)}"><button class="btn primary" id="nm-ok">${t('save')}</button></div>`;
      const m = modal(t('changeName'), box);
      box.querySelector('#nm-ok').onclick = () => {
        const v = box.querySelector('#nm-in').value.replace(/[<>]/g, '').trim().slice(0, 12);
        if (v.length < 2) return Sfx.play('error');
        P().name = v; Store.save(); refreshTop(); syncCosmetics(); m.close(); if (after) ACT.accountCard();
      };
    },
    manage() {
      const box = document.createElement('div');
      box.innerHTML = `<p>${t('accountId')}: <b>${esc(P().accountId)}</b></p><button class="btn danger" id="rst">${t('resetData')}</button>`;
      modal(t('manageAccount'), box);
      box.querySelector('#rst').onclick = () => { if (confirm(t('confirmReset'))) { Store.reset(); location.reload(); } };
    },
    stats() {
      const s = P().stats, box = document.createElement('div');
      const rows = (keys) => `<div class="stats">${keys.map(k => `<div><span>${t('st_' + k)}:</span><b>${s[k]}</b></div>`).join('')}</div>`;
      tabs(box, [['game', t('game')], ['roles', t('roles')]], (id, tb) => {
        tb.innerHTML = id === 'game' ? rows(['reports', 'emergencies', 'tasks', 'allTasks', 'sabFixed', 'murdered', 'ejected', 'gamesStarted', 'gamesFinished', 'hnsSurvived'])
          : rows(['timesCrew', 'timesTraitor', 'crewWins', 'traitorWins', 'kills']);
      });
      modal(t('stats'), box, { cls: 'stats-modal' });
    },
    redeem() {
      const box = document.createElement('div');
      box.innerHTML = `<div class="code-box small"><input id="rd-in" placeholder="${t('redeemHint')}"><button class="btn primary" id="rd-ok">${t('redeem')}</button></div>`;
      const m = modal(t('redeem'), box);
      box.querySelector('#rd-ok').onclick = () => {
        const r = Store.redeem(box.querySelector('#rd-in').value);
        if (!r) { Sfx.play('error'); return toast(t('redeemBad')); }
        Sfx.play('coin'); toast(t('redeemOk') + (r.coins ? ` +${r.coins} 🌟` : ` ${t('unlocked')}: ${(Avatar.CATALOG.find(i => i.id === r.item) || {})[LANG]}`)); refreshTop(); m.close();
      };
    },
    settings() {
      const s = P().settings, box = document.createElement('div');
      const save = () => { Store.save(); Sfx.setVolume(s.sfx, s.music); };
      tabs(box, [['general', t('general')], ['graphics', t('graphics')], ['data', t('data')]], (id, tb) => {
        if (id === 'general') {
          tb.append(field(t('controls'), choice([['joystick', t('joystick')], ['touch', t('touch')]], s.control, v => { s.control = v; save(); })),
            field(t('size'), slider(s.joySize, v => { s.joySize = v; save(); }, 0.6, 1.6, 0.05)),
            field(t('sfx'), slider(s.sfx, v => { s.sfx = v; save(); Sfx.play('beep'); })),
            field(t('music'), slider(s.music, v => { s.music = v; save(); })));
          const row = document.createElement('div'); row.className = 'toggle-grid';
          row.append(toggle(t('censor'), s.censor, v => { s.censor = v; save(); }), toggle(t('invites'), s.invites, v => { s.invites = v; save(); }), toggle(t('colorblind'), s.colorblind, v => { s.colorblind = v; save(); }));
          tb.append(row);
        } else if (id === 'graphics') {
          tb.append(toggle(t('shake'), s.shake, v => { s.shake = v; save(); }),
            field(t('quality'), choice([['high', t('high')], ['low', t('low')]], s.quality, v => { s.quality = v; save(); Play.resize(); })));
        } else {
          tb.append(field(t('language'), select([['ar', 'العربية'], ['en', 'English']], s.lang, v => { s.lang = v; save(); location.reload(); })));
          const b1 = document.createElement('button'); b1.className = 'btn wide'; b1.textContent = t('privacy');
          b1.onclick = () => modal(t('privacy'), `<p class="howto">${LANG === 'ar' ? 'نحفظ بياناتك (الاسم، العملات، الإعدادات) على جهازك فقط في LocalStorage. في اللعب الأونلاين يُرسل اسمك وشكل شخصيتك فقط إلى السيرفر أثناء المباراة ولا يتم تخزينهما.' : 'Your data (name, stars, settings) is stored only on your device (LocalStorage). Online, only your name and look are sent to the server during a match and are not stored.'}</p>`);
          const b2 = document.createElement('button'); b2.className = 'btn wide'; b2.textContent = t('terms');
          b2.onclick = () => modal(t('terms'), `<p class="howto">${LANG === 'ar' ? 'كن محترماً في الدردشة. لا غش ولا إساءة. اللعبة مقدمة كما هي للتسلية.' : 'Be respectful in chat. No cheating or abuse. The game is provided as-is for fun.'}</p>`);
          const sup = document.createElement('p'); sup.className = 'note'; sup.textContent = t('support');
          const b3 = document.createElement('button'); b3.className = 'btn wide'; b3.textContent = t('supportId');
          b3.onclick = () => { b3.textContent = P().supportId; };
          tb.append(b1, b2, sup, b3);
        }
      });
      modal(t('settings'), box, { cls: 'settings-modal' });
    },
    lobbySettings() {
      const st = Object.assign({}, Play.view.settings), box = document.createElement('div'); box.className = 'form';
      const send = () => Net.socket.emit('room:settings', st);
      const yn = (k) => choice([[true, t('yes')], [false, t('no')]], st[k], v => { st[k] = v; send(); });
      box.append(
        field(t('gameType'), choice([['classic', t('classic')], ['hns', t('hns')]], st.mode, v => { st.mode = v; send(); })),
        field(t('map'), choice(VBMap.list.map(m => [m.id, `${m.icon} ${m[LANG]}`]), st.map, v => { st.map = v; send(); })),
        field(t('capacity'), stepper(st.maxPlayers, 4, 15, 1, v => { st.maxPlayers = v; send(); })),
        field(t('traitors'), stepper(st.traitors, 1, 3, 1, v => { st.traitors = v; send(); })),
        field(t('killCd'), stepper(st.killCd, 10, 60, 2.5, v => { st.killCd = v; send(); }, v => v + 's')),
        field(t('discussTime'), stepper(st.discussTime, 0, 120, 15, v => { st.discussTime = v; send(); }, v => v + 's')),
        field(t('voteTime'), stepper(st.voteTime, 15, 180, 15, v => { st.voteTime = v; send(); }, v => v + 's')),
        field(t('emergencies'), stepper(st.emergencies, 0, 9, 1, v => { st.emergencies = v; send(); })),
        field(t('taskCount'), stepper(st.tasks, 1, 10, 1, v => { st.tasks = v; send(); })),
        field(t('speed'), stepper(st.speed, 0.5, 2, 0.25, v => { st.speed = v; send(); }, v => v + 'x')),
        field(t('crewVision'), stepper(st.crewVision, 0.25, 3, 0.25, v => { st.crewVision = v; send(); }, v => v + 'x')),
        field(t('traitorVision'), stepper(st.traitorVision, 0.25, 3, 0.25, v => { st.traitorVision = v; send(); }, v => v + 'x')),
        field(t('confirmEjects'), yn('confirmEjects')), field(t('anonVotes'), yn('anonVotes')),
        field(t('tag'), choice([['none', t('none')], ['beginner', t('beginner')], ['intermediate', t('intermediate')], ['expert', t('expert')]], st.tag, v => { st.tag = v; send(); })),
        field(t('chatType'), choice([['free', t('freeChat')], ['quick', t('quickChat')]], st.chatType, v => { st.chatType = v; send(); })),
        field(t('chatLang'), choice(CHAT_LANGS, st.chatLang, v => { st.chatLang = v; send(); }, 'langs')),
        toggle(t('publicRoom'), st.public, v => { st.public = v; send(); }));
      modal(t('gameSettings'), box, { cls: 'wide' });
    }
  };
  function pauseMenu() {
    const box = document.createElement('div'); box.className = 'pause';
    box.innerHTML = `<button class="btn primary big" id="pz-res">${t('resume')}</button><button class="btn big" id="pz-set">⚙ ${t('settings')}</button><button class="btn danger big" id="pz-leave">${t('leave')}</button>`;
    const m = modal('', box);
    box.querySelector('#pz-res').onclick = m.close;
    box.querySelector('#pz-set').onclick = () => { m.close(); ACT.settings(); };
    box.querySelector('#pz-leave').onclick = () => { m.close(); Play.leaveToMenu(); };
  }

  return { init, go, showScreen, toast, modal, refreshTop, renderLobby, pauseMenu, restartLocal, current: () => screen, ACT };
})();

// ---------------------------------------------------------------- menu background
const Background = (() => {
  let cv, c, W, H, floaters = [], stars = [];
  function start() {
    cv = document.getElementById('bg-canvas'); c = cv.getContext('2d');
    const rs = () => { const d = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; c.setTransform(d, 0, 0, d, 0, 0); };
    addEventListener('resize', rs); rs();
    stars = Array.from({ length: 160 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random() }));
    floaters = VBCore.COLORS.slice(0, 9).map((col, i) => ({
      x: Math.random() * 1.2, y: Math.random(), vx: 0.01 + Math.random() * 0.025, vy: (Math.random() - 0.5) * 0.01, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 1.2,
      s: 0.7 + Math.random() * 0.9, col: col.hex, hat: Avatar.CATALOG.filter(it => it.type === 'hat')[i % 12].id
    }));
    requestAnimationFrame(loop);
  }
  let last = 0;
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!cv.classList.contains('hidden')) {
      const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#070818'); g.addColorStop(1, '#130a2a');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      for (const s of stars) { s.x -= dt * 0.004 * (0.3 + s.z); if (s.x < 0) s.x += 1; c.fillStyle = `rgba(210,220,255,${0.25 + s.z * 0.7})`; c.fillRect(s.x * W, s.y * H, 1 + s.z * 2, 1 + s.z * 2); }
      for (const f of floaters) {
        f.x += f.vx * dt; f.y += f.vy * dt; f.rot += f.vr * dt;
        if (f.x > 1.15) { f.x = -0.15; f.y = Math.random(); }
        if (f.y < -0.1 || f.y > 1.1) f.vy *= -1;
        c.save(); c.translate(f.x * W, f.y * H); c.rotate(f.rot);
        Avatar.draw(c, 0, 0, f.s, { color: f.col, hat: f.hat, time: now / 1000, alpha: 0.85 });
        c.restore();
      }
    }
    requestAnimationFrame(loop);
  }
  return { start };
})();

window.addEventListener('DOMContentLoaded', () => UI.init());
