/* =====================================================================
 * VOID BETRAYAL - game.js
 * In-game client: sessions (local bots / online socket), 60 FPS canvas
 * renderer with raycast fog of war, movement prediction + interpolation,
 * joystick/touch/keyboard input, HUD, map, cameras, admin table,
 * meetings & voting, ejection screen, role reveal and end screen.
 * ===================================================================== */
'use strict';
const Play = (() => {
  const { R, USE_DIST, COLOR_HEX, COLORS } = VBCore;
  const $ = (id) => document.getElementById(id);
  const hex = (c) => COLOR_HEX[c] || '#888';
  const colorName = (c) => { const k = COLORS.find(x => x.id === c); return k ? k[LANG] : c; };
  const BAD = ['fuck', 'shit', 'bitch', 'asshole', 'كلب', 'حمار', 'غبي', 'زبالة', 'تافه', 'حقير'];
  const censor = (s) => Store.p.settings.censor ? BAD.reduce((a, w) => a.replace(new RegExp(w, 'gi'), '*'.repeat(w.length)), s) : s;

  let session = null, view = null, map = null, running = false;
  let cv, c, W = 0, H = 0, DPR = 1, fogCv, fogC;
  const me = { x: 0, y: 0, tp: -1, walk: 0, dir: 1, moving: false };
  const disp = {};           // interpolated display positions of other players
  let lastSend = 0, stepT = 0, shake = 0, camZoom = 1, lastPhase = null, overlayLock = 0;
  const input = { keys: {}, joy: { x: 0, y: 0, active: false }, touchTarget: null };
  const stars = Array.from({ length: 220 }, () => ({ x: Math.random(), y: Math.random(), z: 0.2 + Math.random() * 0.8 }));
  let ui = { mapOpen: false, camsOpen: false, adminOpen: false, sabMap: false, myVote: null, select: null, chatSeen: 0, meetingBuilt: false };

  // ------------------------------------------------------------------ sessions
  class LocalSession {
    constructor(cfg) {
      this.local = true; this.id = 'me';
      this.g = new VBCore.Game(cfg.settings);
      this.bots = new VBBots.BotManager(this.g, LANG);
      this.g.addPlayer('me', gameProfile());
      for (let i = 0; i < cfg.bots; i++) this.bots.addBot();
      this.freeplay = !!cfg.freeplay;
      this.g.freeplay = this.freeplay;
      const res = this.g.start({ forceRole: cfg.role && cfg.role !== 'random' ? { id: 'me', role: cfg.role } : null, freeplay: cfg.freeplay });
      this.ok = res.ok;
    }
    send(type, d) { this.g.action(this.id, type, d); }
    update(dt) {
      // fixed small steps keep the simulation stable on slow frames
      let left = Math.min(dt, 0.1);
      while (left > 0) { const s = Math.min(left, 1 / 30); this.g.tick(s); this.bots.update(s); left -= s; }
      for (const e of this.g.drain()) if (e.to === 'all' || e.to === this.id) onEvent(e);
      view = this.g.viewFor(this.id);
    }
    leave() {}
  }
  class NetSession {
    constructor(socket) {
      this.local = false; this.socket = socket;
      this.onView = (v) => { view = v; };
      this.onEvt = (e) => onEvent(e);
      socket.on('view', this.onView); socket.on('evt', this.onEvt);
    }
    send(type, d) { this.socket.emit('game:action', { type, data: d }); }
    update() {}
    leave() { this.socket.off('view', this.onView); this.socket.off('evt', this.onEvt); this.socket.emit('room:leave'); }
  }
  function gameProfile() { const p = Store.p; return { name: p.name, color: p.color, hat: p.hat, skin: p.skin, visor: p.visor, pet: p.pet, level: p.level }; }

  // ------------------------------------------------------------------ lifecycle
  function init() {
    cv = $('game-canvas'); c = cv.getContext('2d');
    fogCv = document.createElement('canvas'); fogC = fogCv.getContext('2d');
    window.addEventListener('resize', resize); resize();
    bindInput(); bindHud();
  }
  function resize() {
    DPR = Store.p.settings.quality === 'low' ? 1 : Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = W * DPR; cv.height = H * DPR; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    fogCv.width = cv.width; fogCv.height = cv.height;
    camZoom = Math.max(0.55, Math.min(1.25, Math.min(W / 1250, H / 720)));
  }
  function startLocal(cfg) {
    stop();
    session = new LocalSession(cfg);
    if (!session.ok) { session = null; UI.toast(t('notEnoughPlayers')); return false; }
    begin();
    return true;
  }
  function attachOnline(socket) { stop(); session = new NetSession(socket); begin(); }
  function begin() {
    view = null; me.tp = -1; lastPhase = null; resetUi();
    Object.keys(disp).forEach(k => delete disp[k]);
    if (!running) { running = true; requestAnimationFrame(frame); }
  }
  function stop() {
    if (session) session.leave();
    session = null; view = null; Tasks.close(); Sfx.setAlarm(false);
    resetUi(); $('overlay').classList.add('hidden'); $('meeting').classList.add('hidden');
  }
  function leaveToMenu() { stop(); UI.showScreen('menu'); UI.go('play'); }
  function resetUi() { ui = { mapOpen: false, camsOpen: false, adminOpen: false, sabMap: false, myVote: null, select: null, chatSeen: 0, meetingBuilt: false }; closePanels(); }

  // ------------------------------------------------------------------ main loop
  let lastT = performance.now(), lobbyT = 0;
  function frame(now) {
    if (!session) { running = false; return; }
    const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    session.update(dt);
    const v = view;
    if (v) {
      map = VBMap.get(v.settings.map);
      if (v.phase !== lastPhase) onPhase(v.phase, lastPhase);
      if (v.phase === 'lobby') {
        lobbyT -= dt;
        if (lobbyT <= 0) { UI.renderLobby(v); lobbyT = 0.25; }
      } else {
        updateMe(dt, v);
        interpolate(dt, v);
        render(dt, v, now / 1000);
        updateHud(v);
        if (v.phase === 'meeting') updateMeeting(v);
      }
    }
    requestAnimationFrame(frame);
  }
  function onPhase(ph, prev) {
    lastPhase = ph;
    if (ph === 'lobby') { UI.showScreen('lobby'); $('overlay').classList.add('hidden'); $('meeting').classList.add('hidden'); Sfx.setAlarm(false); return; }
    UI.showScreen('game');
    if (ph === 'meeting') { Tasks.close(); closePanels(); ui.meetingBuilt = false; ui.myVote = null; ui.select = null; ui.chatSeen = 0; $('meeting').classList.remove('hidden'); Sfx.setAlarm(false); }
    else $('meeting').classList.add('hidden');
    if (ph === 'eject') showEject();
    if (ph === 'playing' && prev === 'eject') $('overlay').classList.add('hidden');
  }

  // ------------------------------------------------------------------ events
  function onEvent(e) {
    const d = e.data, v = view;
    switch (e.type) {
      case 'start': Store.p.stats.gamesStarted++; Store.save(); showRole(d); break;
      case 'killed': Sfx.play('kill'); doShake(14); Tasks.close(); closePanels(); showKilled(d.killer); break;
      case 'didKill': Sfx.play('kill'); doShake(6); break;
      case 'meeting': Sfx.play(d.body ? 'report' : 'emergency'); showMeetingSplash(d); break;
      case 'voteStart': Sfx.play('beep'); break;
      case 'voted': Sfx.play('vote'); break;
      case 'tally': Sfx.play('beep'); break;
      case 'eject': break;
      case 'sabotage': Sfx.play('sabotage'); if (d.kind === 'reactor' || d.kind === 'o2') { Sfx.setAlarm(true); doShake(5); } break;
      case 'fixed': Sfx.setAlarm(false); Sfx.play('taskStep'); if (Tasks.current() && Tasks.current().startsWith('fix_' + d.kind)) setTimeout(() => Tasks.current() && Tasks.current().startsWith('fix_') && Tasks.close(), 600); break;
      case 'doors': Sfx.play('door'); break;
      case 'vent': if (v && Math.hypot(d.x - me.x, d.y - me.y) < 500) Sfx.play('vent'); break;
      case 'thud': if (v && Math.hypot(d.x - me.x, d.y - me.y) < 600) doShake(3); break;
      case 'taskDone': Sfx.play(d.done ? 'task' : 'taskStep'); if (d.done) UI.toast('✔ ' + t('tasksDone')); break;
      case 'end': Sfx.setAlarm(false); Tasks.close(); closePanels(); showEnd(d); break;
      case 'lobby': break;
      case 'kicked': UI.toast(t('kicked')); leaveToMenu(); break;
    }
  }
  function doShake(n) { if (Store.p.settings.shake) shake = Math.max(shake, n); }

  // ------------------------------------------------------------------ movement
  function inputVec() {
    let x = 0, y = 0;
    const k = input.keys;
    if (k.ArrowLeft || k.KeyA) x -= 1; if (k.ArrowRight || k.KeyD) x += 1;
    if (k.ArrowUp || k.KeyW) y -= 1; if (k.ArrowDown || k.KeyS) y += 1;
    if (input.joy.active) { x += input.joy.x; y += input.joy.y; }
    if (input.touchTarget) { const dx = input.touchTarget.x - W / 2, dy = input.touchTarget.y - H / 2, d = Math.hypot(dx, dy); if (d > 25) { x += dx / d; y += dy / d; } }
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    return { x, y };
  }
  function updateMe(dt, v) {
    const vm = v.me;
    if (!vm) return;
    if (vm.tp !== me.tp) { me.tp = vm.tp; me.x = vm.x; me.y = vm.y; }
    const canMove = v.phase === 'playing' && !vm.vent && !Tasks.isOpen() && !ui.camsOpen && !ui.adminOpen && !vm.spec && overlayLock <= performance.now();
    let { x, y } = canMove ? inputVec() : { x: 0, y: 0 };
    const sp = VBCore.BASE_SPEED * v.settings.speed * dt;
    me.moving = !!(x || y);
    if (me.moving) {
      if (vm.alive) { const p = map.move(me.x, me.y, x * sp, y * sp, R, v.doors); me.x = p.x; me.y = p.y; }
      else { me.x = Math.max(0, Math.min(map.w, me.x + x * sp)); me.y = Math.max(0, Math.min(map.h, me.y + y * sp)); }
      if (x) me.dir = x < 0 ? -1 : 1;
      me.walk += dt * 2.2;
      stepT -= dt; if (stepT <= 0 && vm.alive) { Sfx.play('step'); stepT = 0.32; }
    }
    const now = performance.now();
    if (v.phase === 'playing' && !vm.vent && (session.local || now - lastSend > 50)) {
      lastSend = now;
      session.send('move', { x: me.x, y: me.y, dir: me.dir, moving: me.moving });
    }
  }
  function interpolate(dt, v) {
    const k = 1 - Math.exp(-dt * 14);
    const seen = new Set();
    for (const p of v.players) {
      seen.add(p.id);
      if (p.id === v.you) { disp[p.id] = { x: me.x, y: me.y, walk: me.walk, dir: me.dir, mv: me.moving }; continue; }
      let d = disp[p.id];
      if (!d || Math.hypot(d.x - p.x, d.y - p.y) > 400 || session.local) d = disp[p.id] = Object.assign(d || { walk: 0 }, { x: p.x, y: p.y });
      else { d.x += (p.x - d.x) * k; d.y += (p.y - d.y) * k; }
      d.dir = p.dir; d.mv = p.mv; if (p.mv) d.walk += dt * 2.2;
      // pets lag behind
      d.px = d.px == null ? d.x : d.px + (d.x - d.dir * 34 - d.px) * (1 - Math.exp(-dt * 5));
      d.py = d.py == null ? d.y : d.py + (d.y - 10 - d.py) * (1 - Math.exp(-dt * 5));
    }
    const mine = disp[v.you];
    if (mine) {
      mine.px = me.px = me.px == null ? me.x : me.px + (me.x - me.dir * 34 - me.px) * (1 - Math.exp(-dt * 5));
      mine.py = me.py = me.py == null ? me.y : me.py + (me.y - 10 - me.py) * (1 - Math.exp(-dt * 5));
    }
    for (const id in disp) if (!seen.has(id)) delete disp[id];
  }

  // ------------------------------------------------------------------ rendering
  function visibilityPoly(x, y, r, doors) {
    const n = Store.p.settings.quality === 'low' ? 90 : 180, pts = [];
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, d = map.ray(x, y, a, r, doors, 12); pts.push(x + Math.cos(a) * d, y + Math.sin(a) * d); }
    return pts;
  }
  function canSee(v, x, y) {
    if (!v.me || !v.me.alive || v.me.spec) return true;
    const vis = v.me.vision + 30;
    return Math.hypot(x - me.x, y - me.y) < vis && map.los(me.x, me.y, x, y, v.doors);
  }

  /** Draw the station from a camera. Used by the main view AND the security cameras. */
  function drawWorld(ctx, v, camX, camY, scale, w, h, time, opts) {
    opts = opts || {};
    ctx.save();
    ctx.translate(w / 2, h / 2); ctx.scale(scale, scale); ctx.translate(-camX, -camY);
    const vx0 = camX - w / 2 / scale - 100, vy0 = camY - h / 2 / scale - 100, vx1 = camX + w / 2 / scale + 100, vy1 = camY + h / 2 / scale + 100;
    const vis = (r) => r.x + r.w > vx0 && r.x < vx1 && r.y + r.h > vy0 && r.y < vy1;
    // walls (expanded rects) then floors
    ctx.fillStyle = '#4a5275';
    for (const a of map.areas) if (vis(a)) ctx.fillRect(a.x - 18, a.y - 18, a.w + 36, a.h + 36);
    ctx.fillStyle = '#2a2f4a';
    for (const a of map.areas) if (vis(a)) ctx.fillRect(a.x - 8, a.y - 8, a.w + 16, a.h + 16);
    for (const cr of map.corridors) if (vis(cr)) { ctx.fillStyle = '#2b3150'; ctx.fillRect(cr.x, cr.y, cr.w, cr.h); }
    for (const r of map.rooms) {
      if (!vis(r)) continue;
      ctx.fillStyle = r.c; ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,0.045)'; ctx.lineWidth = 2;
      for (let gx = r.x; gx < r.x + r.w; gx += 50) { ctx.beginPath(); ctx.moveTo(gx, r.y); ctx.lineTo(gx, r.y + r.h); ctx.stroke(); }
      for (let gy = r.y; gy < r.y + r.h; gy += 50) { ctx.beginPath(); ctx.moveTo(r.x, gy); ctx.lineTo(r.x + r.w, gy); ctx.stroke(); }
      ctx.restore();
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.font = 'bold 30px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(r[LANG], r.x + r.w / 2, r.y + r.h - 24);
    }
    // corridor stripes
    ctx.strokeStyle = 'rgba(255,210,63,0.12)'; ctx.lineWidth = 4;
    for (const cr of map.corridors) { if (!vis(cr)) continue; ctx.beginPath(); if (cr.w > cr.h) { ctx.moveTo(cr.x, cr.y + cr.h / 2); ctx.lineTo(cr.x + cr.w, cr.y + cr.h / 2); } else { ctx.moveTo(cr.x + cr.w / 2, cr.y); ctx.lineTo(cr.x + cr.w / 2, cr.y + cr.h); } ctx.setLineDash([20, 20]); ctx.stroke(); ctx.setLineDash([]); }
    // decor
    for (const d of map.decor) {
      ctx.fillStyle = d.c;
      if (d.glow) { ctx.shadowColor = d.c; ctx.shadowBlur = 25 + Math.sin(time * 2) * 8; }
      if (d.t === 'circle') { ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 4; ctx.stroke(); }
      else { ctx.fillRect(d.x, d.y, d.w, d.h); ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 3; ctx.strokeRect(d.x, d.y, d.w, d.h); }
      ctx.shadowBlur = 0;
    }
    // doors
    for (const d of map.doors) {
      const closed = v.doors && v.doors[d.room] > 0;
      ctx.fillStyle = closed ? '#8a93b8' : 'rgba(138,147,184,0.18)';
      if (closed) { ctx.fillRect(d.x, d.y, d.w, d.h); ctx.fillStyle = '#e23a4e'; ctx.fillRect(d.x + d.w / 2 - 3, d.y + d.h / 2 - 3, 6, 6); }
      else if (d.w > d.h) { ctx.fillRect(d.x, d.y, 10, d.h); ctx.fillRect(d.x + d.w - 10, d.y, 10, d.h); } else { ctx.fillRect(d.x, d.y, d.w, 10); ctx.fillRect(d.x, d.y + d.h - 10, d.w, 10); }
    }
    // emergency button, admin table, cams console
    const b = map.button;
    ctx.fillStyle = '#7c8199'; ctx.beginPath(); ctx.arc(b.x, b.y, 30, 0, 7); ctx.fill();
    ctx.fillStyle = '#e23a4e'; ctx.shadowColor = '#ff4a5a'; ctx.shadowBlur = 15; ctx.beginPath(); ctx.arc(b.x, b.y, 20, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = '#5ff3ff'; ctx.globalAlpha = 0.5 + Math.sin(time * 3) * 0.2; ctx.fillRect(map.admin.x - 70, map.admin.y - 40, 140, 80); ctx.globalAlpha = 1;
    ctx.fillStyle = '#1b2a44'; ctx.fillRect(map.camsConsole.x - 60, map.camsConsole.y - 22, 120, 34);
    ctx.fillStyle = '#6dff8e'; for (let i = 0; i < 3; i++) ctx.fillRect(map.camsConsole.x - 52 + i * 36, map.camsConsole.y - 16, 30, 20);
    // vents
    for (const vt of map.vents) {
      ctx.fillStyle = '#1a1d2c'; ctx.fillRect(vt.x - 24, vt.y - 15, 48, 30);
      ctx.strokeStyle = '#6d7491'; ctx.lineWidth = 3; ctx.strokeRect(vt.x - 24, vt.y - 15, 48, 30);
      ctx.lineWidth = 2; for (let i = -16; i <= 16; i += 8) { ctx.beginPath(); ctx.moveTo(vt.x + i, vt.y - 12); ctx.lineTo(vt.x + i, vt.y + 12); ctx.stroke(); }
    }
    // task consoles (all) + highlight my next steps
    const myRole = v.me && v.me.role;
    const mySteps = new Set();
    if (v.me && myRole === 'crew' && !opts.cams) for (const tk of v.me.tasks) if (!tk.done) { const s = map.taskById[tk.id].steps[tk.step]; mySteps.add(s); }
    for (const tk of map.tasks) for (const s of tk.steps) {
      const mine = mySteps.has(s);
      ctx.fillStyle = mine ? '#ffd23f' : '#3d4566';
      if (mine) { ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 18 + Math.sin(time * 5) * 6; }
      ctx.fillRect(s.x - 14, s.y - 14, 28, 28); ctx.shadowBlur = 0;
      ctx.fillStyle = mine ? '#fff7c2' : '#5ff3ff'; ctx.fillRect(s.x - 8, s.y - 8, 16, 10);
    }
    // sabotage spots
    if (v.sab) {
      const spots = map.sabotage[v.sab.kind];
      for (const k in spots) {
        const s = spots[k], fixed = v.sab[k];
        ctx.fillStyle = fixed ? '#6dff8e' : (Math.sin(time * 8) > 0 ? '#ff3b4f' : '#7a1020');
        ctx.shadowColor = '#ff3b4f'; ctx.shadowBlur = fixed ? 0 : 25;
        ctx.fillRect(s.x - 18, s.y - 18, 36, 36); ctx.shadowBlur = 0;
      }
    }
    // bodies
    for (const bd of (v.bodies || [])) if (opts.cams || canSee(v, bd.x, bd.y)) Avatar.drawBody(ctx, bd.x, bd.y, 1, hex(bd.color), time);
    // players (sorted by y for depth)
    const list = v.players.filter(p => !p.spec || p.id === v.you).map(p => ({ p, d: disp[p.id] })).filter(o => o.d).sort((a, b) => a.d.y - b.d.y);
    for (const { p, d } of list) {
      if (p.vent && p.id !== v.you) continue;
      if (p.id === v.you && v.me && v.me.vent) continue;
      if (!opts.cams && p.id !== v.you && !canSee(v, d.x, d.y)) continue;
      if (opts.cams && !p.alive) continue;
      const ghost = !p.alive;
      if (p.scan) { ctx.fillStyle = 'rgba(80,255,140,0.25)'; const yy = d.y - 30 + Math.abs(Math.sin(time * 3)) * 60; ctx.fillRect(d.x - 36, yy - 6, 72, 12); ctx.strokeStyle = '#6dff8e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(d.x, d.y + 28, 34, 10, 0, 0, 7); ctx.stroke(); }
      if (!ghost) Avatar.drawPet(ctx, p.cos.pet, d.px == null ? d.x - 34 : d.px, d.py == null ? d.y : d.py, 1, time, d.dir);
      Avatar.draw(ctx, d.x, d.y, 1, { color: hex(p.color), hat: p.cos.hat, skin: p.cos.skin, visor: p.cos.visor, dir: d.dir, walk: d.walk, moving: d.mv, ghost, alpha: ghost ? 0.5 : 1, time });
      // name tag (traitors see each other's names in red)
      const red = p.role === 'traitor' && ((myRole === 'traitor') || v.phase === 'ended' || v.settings.mode === 'hns');
      ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      const label = p.name + (Store.p.settings.colorblind ? ` (${colorName(p.color)})` : '');
      ctx.strokeText(label, d.x, d.y - 52); ctx.fillStyle = red ? '#ff4a5a' : '#fff'; ctx.fillText(label, d.x, d.y - 52);
    }
    ctx.restore();
  }

  function render(dt, v, time) {
    const scale = camZoom;
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    // background stars (parallax)
    c.fillStyle = '#04050f'; c.fillRect(0, 0, W, H);
    for (const s of stars) {
      const x = ((s.x * 2000 - me.x * 0.08 * s.z) % W + W) % W, y = ((s.y * 1400 - me.y * 0.08 * s.z) % H + H) % H;
      c.fillStyle = `rgba(200,210,255,${0.3 + s.z * 0.6})`; c.fillRect(x, y, s.z * 2.2, s.z * 2.2);
    }
    let sx = 0, sy = 0;
    if (shake > 0) { sx = (Math.random() - 0.5) * shake; sy = (Math.random() - 0.5) * shake; shake = Math.max(0, shake - dt * 30); }
    c.save(); c.translate(sx, sy);
    drawWorld(c, v, me.x, me.y, scale, W, H, time);
    c.restore();
    // fog of war
    const alive = v.me && v.me.alive && !v.me.spec;
    if (alive && v.phase === 'playing') {
      const r = v.me.vision;
      fogC.setTransform(1, 0, 0, 1, 0, 0);
      fogC.globalCompositeOperation = 'source-over'; fogC.clearRect(0, 0, fogCv.width, fogCv.height);
      fogC.fillStyle = 'rgba(2,3,10,0.93)'; fogC.fillRect(0, 0, fogCv.width, fogCv.height);
      fogC.setTransform(DPR * scale, 0, 0, DPR * scale, DPR * (W / 2 + sx) - me.x * DPR * scale, DPR * (H / 2 + sy) - me.y * DPR * scale);
      fogC.globalCompositeOperation = 'destination-out';
      const pts = visibilityPoly(me.x, me.y, r, v.doors);
      const g = fogC.createRadialGradient(me.x, me.y, r * 0.55, me.x, me.y, r);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      fogC.fillStyle = Store.p.settings.quality === 'low' ? '#000' : g;
      fogC.beginPath(); for (let i = 0; i < pts.length; i += 2) i ? fogC.lineTo(pts[i], pts[i + 1]) : fogC.moveTo(pts[i], pts[i + 1]); fogC.closePath(); fogC.fill();
      c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(fogCv, 0, 0);
      c.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    if (v.sab && (v.sab.kind === 'reactor' || v.sab.kind === 'o2')) { c.fillStyle = `rgba(255,30,50,${0.12 + Math.sin(time * 6) * 0.08})`; c.fillRect(0, 0, W, H); }
    // arrows to my next tasks / sabotage
    if (v.phase === 'playing' && v.me && !v.me.vent) {
      const targets = [];
      if (v.sab) { const sp = map.sabotage[v.sab.kind]; for (const k in sp) if (!v.sab[k]) targets.push({ ...sp[k], col: '#ff3b4f' }); }
      for (const tg of targets) {
        const dx = (tg.x - me.x) * scale, dy = (tg.y - me.y) * scale;
        if (Math.abs(dx) < W / 2 - 40 && Math.abs(dy) < H / 2 - 40) continue;
        const a = Math.atan2(dy, dx), rx = Math.min(W / 2 - 50, H / 2 - 50);
        c.save(); c.translate(W / 2 + Math.cos(a) * rx, H / 2 + Math.sin(a) * rx); c.rotate(a);
        c.fillStyle = tg.col; c.beginPath(); c.moveTo(18, 0); c.lineTo(-10, -12); c.lineTo(-10, 12); c.closePath(); c.fill(); c.restore();
      }
    }
    // vent arrows
    updateVentArrows(v, scale);
    if (ui.camsOpen) renderCams(v, time);
    if (ui.adminOpen) renderAdmin(v);
    if (ui.mapOpen) renderMiniMap(v, time);
  }

  // ------------------------------------------------------------------ HUD
  const hudEls = {};
  function bindHud() {
    ['btn-use', 'btn-report', 'btn-kill', 'btn-vent', 'btn-sab', 'btn-map', 'btn-pause', 'task-list', 'sab-banner', 'hns-timer', 'vent-arrows', 'kill-cd', 'joystick', 'joy-knob'].forEach(id => (hudEls[id] = $(id)));
    hudEls['btn-use'].onclick = () => doUse();
    hudEls['btn-report'].onclick = () => doReport();
    hudEls['btn-kill'].onclick = () => doKill();
    hudEls['btn-vent'].onclick = () => doVent();
    hudEls['btn-sab'].onclick = () => openMap(true);
    hudEls['btn-map'].onclick = () => (ui.mapOpen ? closePanels() : openMap(false));
    hudEls['btn-pause'].onclick = () => UI.pauseMenu();
    $('task-list').onclick = () => $('task-list').classList.toggle('collapsed');
  }
  let near = {};
  function computeNear(v) {
    near = {};
    const vm = v.me;
    if (!vm || v.phase !== 'playing' || vm.spec) return;
    const d2 = (o) => Math.hypot(o.x - me.x, o.y - me.y);
    if (vm.vent) { near.vent = true; return; }
    // use targets
    const uses = [];
    if (vm.role === 'crew') vm.tasks.forEach((tk, i) => { if (!tk.done) { const s = map.taskById[tk.id].steps[tk.step]; uses.push({ kind: 'task', i, type: s.type, d: d2(s) }); } });
    if (vm.alive) {
      if (v.settings.mode !== 'hns') uses.push({ kind: 'button', d: d2(map.button) });
      uses.push({ kind: 'admin', d: d2(map.admin) });
      uses.push({ kind: 'cams', d: d2(map.camsConsole) });
      if (v.sab) { const sp = map.sabotage[v.sab.kind]; for (const k in sp) if (!v.sab[k]) uses.push({ kind: 'fix', part: k, d: d2(sp[k]) }); }
    }
    near.use = uses.filter(u => u.d < USE_DIST).sort((a, b) => a.d - b.d)[0] || null;
    if (vm.alive && v.settings.mode !== 'hns') near.body = (v.bodies || []).find(b => d2(b) < USE_DIST && canSee(v, b.x, b.y)) || null;
    if (vm.role === 'traitor' && vm.alive) {
      near.kill = v.players.filter(p => p.id !== v.you && p.alive && p.role !== 'traitor' && !p.vent && disp[p.id] && Math.hypot(disp[p.id].x - me.x, disp[p.id].y - me.y) < v.settings.killDist && canSee(v, disp[p.id].x, disp[p.id].y))
        .sort((a, b) => Math.hypot(disp[a.id].x - me.x, disp[a.id].y - me.y) - Math.hypot(disp[b.id].x - me.x, disp[b.id].y - me.y))[0] || null;
      near.vent = !!map.vents.find(vt => d2(vt) < 100);
    }
  }
  function updateHud(v) {
    computeNear(v);
    const vm = v.me || {}, traitor = vm.role === 'traitor', playing = v.phase === 'playing';
    const show = (id, on) => hudEls[id].classList.toggle('hidden', !on);
    show('btn-kill', traitor && vm.alive && v.phase !== 'ended');
    show('btn-vent', traitor && vm.alive);
    show('btn-sab', traitor && v.settings.mode !== 'hns');
    show('btn-report', vm.alive !== false && v.settings.mode !== 'hns');
    hudEls['btn-use'].classList.toggle('off', !near.use);
    hudEls['btn-report'].classList.toggle('off', !near.body);
    hudEls['btn-kill'].classList.toggle('off', !near.kill || vm.killCd > 0);
    hudEls['btn-vent'].classList.toggle('off', !near.vent);
    hudEls['btn-sab'].classList.toggle('off', false);
    hudEls['kill-cd'].textContent = vm.killCd > 0 ? Math.ceil(vm.killCd) : '';
    hudEls['btn-use'].querySelector('span').textContent = near.use && near.use.kind === 'button' ? t('emergency') : near.use && near.use.kind === 'admin' ? t('admin') : near.use && near.use.kind === 'cams' ? t('cams') : t('use');
    hudEls['btn-vent'].querySelector('span').textContent = vm.vent ? t('exit') : t('vent');
    // task list
    const comms = v.sab && v.sab.kind === 'comms';
    let html = `<div class="tl-bar"><div class="tl-fill" style="width:${v.progress == null ? 0 : v.progress * 100}%"></div><span>${t('totalTasks')}${v.progress == null ? ' — ' + t('commsDown') : ''}</span></div>`;
    if (v.hns) html += `<div class="tl-hns">⏱ ${t('hideTimer')} ${Math.ceil(v.hns.timer)}s</div>`;
    if (traitor) html += `<div class="tl-trait">${t('sabotageAndKill')}<br><small>${t('fakeTasks')}</small></div>`;
    if (!vm.alive && vm.role === 'crew') html += `<div class="tl-ghost">${t('ghostInfo')}</div>`;
    if (comms) html += `<div class="tl-item bad">⚠ ${t('commsDown')}</div>`;
    else for (const tk of (vm.tasks || [])) {
      const def = map.taskById[tk.id], s = def.steps[Math.min(tk.step, def.steps.length - 1)], room = map.roomById[map.roomAt(s.x, s.y)];
      const steps = def.steps.length > 1 ? ` (${tk.step}/${def.steps.length})` : '';
      html += `<div class="tl-item ${tk.done ? 'done' : tk.step ? 'part' : ''}">${room ? room[LANG] : ''}: ${Tasks.title(s.type)}${steps}</div>`;
    }
    if (hudEls['task-list']._h !== html) { hudEls['task-list'].innerHTML = html; hudEls['task-list']._h = html; }
    // sabotage banner
    let sb = '';
    if (v.sab && playing) {
      const k = v.sab.kind, tm = v.sab.timer != null ? ` ${Math.ceil(v.sab.timer)}s` : '';
      sb = (k === 'reactor' ? t('fixReactor') + ` (${v.sab.hA + v.sab.hB}/2)` : k === 'o2' ? t('fixO2') + ` (${(v.sab.A ? 1 : 0) + (v.sab.B ? 1 : 0)}/2)` : k === 'lights' ? t('fixLights') : t('fixComms')) + tm;
    }
    hudEls['sab-banner'].textContent = sb; show('sab-banner', !!sb);
    show('joystick', Store.p.settings.control === 'joystick' && isTouch());
    hudEls['joystick'].style.transform = `scale(${Store.p.settings.joySize})`;
    // close use-panels if we walked away
    if (ui.camsOpen && Math.hypot(map.camsConsole.x - me.x, map.camsConsole.y - me.y) > USE_DIST + 40) closePanels();
    if (ui.adminOpen && Math.hypot(map.admin.x - me.x, map.admin.y - me.y) > USE_DIST + 40) closePanels();
    if (Tasks.isOpen() && !playing) Tasks.close();
  }
  const isTouch = () => matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

  // ------------------------------------------------------------------ actions
  function doUse() {
    const v = view; if (!v || !near.use) return;
    const u = near.use;
    if (u.kind === 'task') {
      const tk = v.me.tasks[u.i];
      Tasks.open(u.type, {
        onDone: () => session.send('task', { i: u.i }),
        data: { scan: (on) => session.send('scan', { on }), me: { color: hex(Store.p.color), hat: Store.p.hat, skin: Store.p.skin, visor: Store.p.visor, name: Store.p.name } }
      });
      void tk;
    } else if (u.kind === 'button') {
      if (v.me.emergencies <= 0 || v.btnCd > 0 || (v.sab && (v.sab.kind === 'reactor' || v.sab.kind === 'o2'))) { Sfx.play('error'); UI.toast(v.btnCd > 0 ? `⏱ ${Math.ceil(v.btnCd)}s` : '✕'); return; }
      session.send('emergency');
    } else if (u.kind === 'admin') { closePanels(); ui.adminOpen = true; $('admin-panel').classList.remove('hidden'); }
    else if (u.kind === 'cams') { closePanels(); ui.camsOpen = true; $('cams-panel').classList.remove('hidden'); }
    else if (u.kind === 'fix') {
      const kind = v.sab.kind, part = u.part;
      Tasks.open('fix_' + kind, {
        data: {
          code: v.sab.code,
          hold: (on) => session.send('fix', { kind, part, on }),
          fix: (code) => session.send('fix', { kind, part, code }),
          getSab: () => view && view.sab && view.sab.kind === kind ? view.sab : null
        }
      });
    }
  }
  function doReport() { if (near.body) session.send('report', { body: near.body.id }); }
  function doKill() { if (near.kill && view.me.killCd <= 0) session.send('kill', { target: near.kill.id }); }
  function doVent() { if (!near.vent) return; session.send('vent', { act: view.me.vent ? 'exit' : 'enter' }); Sfx.play('vent'); }
  function updateVentArrows(v, scale) {
    const box = hudEls['vent-arrows'];
    const vid = v.me && v.me.vent;
    if (!vid) { if (box.childElementCount) box.innerHTML = ''; return; }
    if (box._vid !== vid) {
      box._vid = vid; box.innerHTML = '';
      const cur = map.ventById[vid];
      for (const to of cur.links) {
        const tv = map.ventById[to], a = Math.atan2(tv.y - cur.y, tv.x - cur.x);
        const b = document.createElement('button'); b.className = 'vent-arrow'; b.textContent = '➤';
        b.style.left = (W / 2 + Math.cos(a) * 110 - 28) + 'px'; b.style.top = (H / 2 + Math.sin(a) * 110 - 28) + 'px'; b.style.transform = `rotate(${a}rad)`;
        b.onclick = () => { session.send('vent', { act: 'move', to }); Sfx.play('vent'); };
        box.append(b);
      }
    }
  }

  // ------------------------------------------------------------------ map / cams / admin
  function closePanels() {
    ui.mapOpen = ui.camsOpen = ui.adminOpen = ui.sabMap = false;
    ['map-panel', 'cams-panel', 'admin-panel'].forEach(id => $(id) && $(id).classList.add('hidden'));
  }
  function openMap(sab) {
    closePanels(); ui.mapOpen = true; ui.sabMap = sab;
    const p = $('map-panel'); p.classList.remove('hidden');
    const bar = $('sab-buttons'); bar.innerHTML = '';
    if (sab) {
      [['reactor', '☢'], ['o2', '🫁'], ['lights', '💡'], ['comms', '📡']].forEach(([k, ic]) => {
        const b = document.createElement('button'); b.className = 'sab-btn'; b.innerHTML = `<b>${ic}</b><span>${t(k)}</span>`;
        b.onclick = () => { session.send('sabotage', { kind: k }); closePanels(); };
        bar.append(b);
      });
    }
  }
  function miniTransform(cvs) {
    const w = cvs.clientWidth, h = cvs.clientHeight, s = Math.min(w / map.w, h / map.h) * 0.95;
    return { s, ox: (w - map.w * s) / 2, oy: (h - map.h * s) / 2, w, h };
  }
  function fitCanvas(cvs) { const w = cvs.clientWidth, h = cvs.clientHeight; if (cvs.width !== w * DPR || cvs.height !== h * DPR) { cvs.width = w * DPR; cvs.height = h * DPR; } const x = cvs.getContext('2d'); x.setTransform(DPR, 0, 0, DPR, 0, 0); return x; }
  function drawMiniBase(x, tr) {
    x.clearRect(0, 0, tr.w, tr.h);
    x.save(); x.translate(tr.ox, tr.oy); x.scale(tr.s, tr.s);
    x.fillStyle = 'rgba(95,243,255,0.25)'; x.strokeStyle = '#5ff3ff'; x.lineWidth = 6 / tr.s * 0.5;
    for (const a of map.areas) x.fillRect(a.x, a.y, a.w, a.h);
    for (const r of map.rooms) x.strokeRect(r.x, r.y, r.w, r.h);
    x.fillStyle = '#fff'; x.font = `${Math.round(13 / tr.s)}px system-ui`; x.textAlign = 'center';
    for (const r of map.rooms) x.fillText(r[LANG], r.x + r.w / 2, r.y + r.h / 2);
    return x;
  }
  function renderMiniMap(v, time) {
    const cvs = $('map-canvas'), x = fitCanvas(cvs), tr = miniTransform(cvs);
    drawMiniBase(x, tr);
    const comms = v.sab && v.sab.kind === 'comms';
    if (!comms && v.me && v.me.role === 'crew') for (const tk of v.me.tasks) if (!tk.done) { const s = map.taskById[tk.id].steps[tk.step]; x.fillStyle = '#ffd23f'; x.beginPath(); x.arc(s.x, s.y, 9 / tr.s * 2, 0, 7); x.fill(); }
    if (v.sab) { const sp = map.sabotage[v.sab.kind]; for (const k in sp) { x.fillStyle = Math.sin(time * 8) > 0 ? '#ff3b4f' : '#7a1020'; x.beginPath(); x.arc(sp[k].x, sp[k].y, 24, 0, 7); x.fill(); } }
    if (ui.sabMap) {
      // door buttons per room
      for (const rid of map.doorRooms) {
        const r = map.roomById[rid], cd = v.doorCd && v.doorCd[rid];
        x.fillStyle = cd ? 'rgba(120,120,120,0.8)' : 'rgba(226,58,78,0.9)';
        x.fillRect(r.x + r.w / 2 - 40, r.y + r.h / 2 + 20, 80, 50);
        x.fillStyle = '#fff'; x.font = '40px system-ui'; x.fillText(cd ? Math.ceil(cd) : '🚪', r.x + r.w / 2, r.y + r.h / 2 + 60);
      }
      if (v.sabCd > 0) { x.restore(); x.fillStyle = '#fff'; x.font = 'bold 18px system-ui'; x.textAlign = 'center'; x.fillText(`⏱ ${Math.ceil(v.sabCd)}s`, tr.w / 2, 24); x.save(); }
    }
    x.fillStyle = hex(Store.p.color); x.strokeStyle = '#fff'; x.lineWidth = 8;
    x.beginPath(); x.arc(me.x, me.y, 28, 0, 7); x.fill(); x.stroke();
    x.restore();
  }
  function onMapClick(e) {
    if (!ui.sabMap || !view) return;
    const cvs = $('map-canvas'), tr = miniTransform(cvs), rc = cvs.getBoundingClientRect();
    const wx = (e.clientX - rc.left - tr.ox) / tr.s, wy = (e.clientY - rc.top - tr.oy) / tr.s;
    for (const rid of map.doorRooms) {
      const r = map.roomById[rid];
      if (wx > r.x + r.w / 2 - 50 && wx < r.x + r.w / 2 + 50 && wy > r.y + r.h / 2 + 10 && wy < r.y + r.h / 2 + 80) { session.send('sabotage', { kind: 'doors', room: rid }); Sfx.play('door'); }
    }
  }
  function renderAdmin(v) {
    const cvs = $('admin-canvas'), x = fitCanvas(cvs), tr = miniTransform(cvs);
    drawMiniBase(x, tr);
    if (v.sab && v.sab.kind === 'comms') { x.restore(); x.fillStyle = '#ff4a5a'; x.font = 'bold 22px system-ui'; x.textAlign = 'center'; x.fillText(t('commsDown'), tr.w / 2, tr.h / 2); return; }
    const counts = {};
    for (const p of v.players) { if (!p.alive || p.spec) continue; const d = disp[p.id] || p, r = map.roomAt(d.x, d.y); if (r) (counts[r] = counts[r] || []).push(p); }
    for (const b of (v.bodies || [])) { const r = map.roomAt(b.x, b.y); if (r) (counts[r] = counts[r] || []).push({ body: true }); }
    for (const rid in counts) {
      const r = map.roomById[rid], arr = counts[rid];
      arr.forEach((p, i) => { x.fillStyle = p.body ? '#ff3b4f' : '#e8ecf5'; x.beginPath(); x.arc(r.x + 40 + (i % 6) * 55, r.y + 40 + Math.floor(i / 6) * 55, 20, 0, 7); x.fill(); });
    }
    x.restore();
  }
  function renderCams(v, time) {
    const cvs = $('cams-canvas'), x = fitCanvas(cvs), w = cvs.clientWidth, h = cvs.clientHeight;
    x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
    const comms = v.sab && v.sab.kind === 'comms';
    map.cams.forEach((cam, i) => {
      const cx = (i % 2) * w / 2, cy = Math.floor(i / 2) * h / 2;
      x.save(); x.beginPath(); x.rect(cx + 3, cy + 3, w / 2 - 6, h / 2 - 6); x.clip(); x.translate(cx, cy);
      if (comms) { for (let k = 0; k < 400; k++) { x.fillStyle = Math.random() < 0.5 ? '#222' : '#888'; x.fillRect(Math.random() * w / 2, Math.random() * h / 2, 4, 4); } }
      else drawWorld(x, v, cam.x, cam.y, Math.min(w / 2 / 650, h / 2 / 450), w / 2, h / 2, time, { cams: true });
      x.fillStyle = 'rgba(0,0,0,0.5)'; x.fillRect(0, 0, w / 2, 24); x.fillStyle = Math.sin(time * 4) > 0 ? '#ff3b4f' : '#600'; x.beginPath(); x.arc(14, 12, 6, 0, 7); x.fill();
      x.fillStyle = '#fff'; x.font = '13px system-ui'; x.textAlign = 'left'; x.fillText(cam[LANG], 26, 17);
      x.restore();
    });
  }

  // ------------------------------------------------------------------ input
  function bindInput() {
    window.addEventListener('keydown', (e) => {
      if (UI.current() !== 'game' || document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
      input.keys[e.code] = true;
      if (e.code === 'KeyE' || e.code === 'Space') { e.preventDefault(); doUse(); }
      if (e.code === 'KeyQ') doKill();
      if (e.code === 'KeyR') doReport();
      if (e.code === 'KeyV') doVent();
      if (e.code === 'Tab' || e.code === 'KeyM') { e.preventDefault(); ui.mapOpen ? closePanels() : openMap(false); }
      if (e.code === 'Escape') { if (Tasks.isOpen()) Tasks.close(); else if (ui.mapOpen || ui.camsOpen || ui.adminOpen) closePanels(); else UI.pauseMenu(); }
    });
    window.addEventListener('keyup', (e) => { input.keys[e.code] = false; });
    window.addEventListener('blur', () => { input.keys = {}; input.joy.active = false; input.touchTarget = null; });
    // joystick (left part of the screen) or touch-to-move
    const joy = $('joystick'), knob = $('joy-knob');
    let joyId = null, base = null;
    cv.addEventListener('pointerdown', (e) => {
      if (Store.p.settings.control === 'touch' || !isTouch()) { if (isTouch() || e.button === 0) { input.touchTarget = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); } return; }
      if (e.clientX > W * 0.5) return;
      joyId = e.pointerId; cv.setPointerCapture(e.pointerId);
      base = { x: e.clientX, y: e.clientY };
      joy.style.left = (e.clientX - 70) + 'px'; joy.style.top = (e.clientY - 70) + 'px'; joy.style.bottom = 'auto';
      input.joy.active = true; input.joy.x = input.joy.y = 0;
    });
    cv.addEventListener('pointermove', (e) => {
      if (input.touchTarget) { input.touchTarget = { x: e.clientX, y: e.clientY }; return; }
      if (e.pointerId !== joyId || !base) return;
      const max = 55 * Store.p.settings.joySize; let dx = e.clientX - base.x, dy = e.clientY - base.y; const d = Math.hypot(dx, dy);
      if (d > max) { dx = dx / d * max; dy = dy / d * max; }
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      input.joy.x = dx / max; input.joy.y = dy / max;
      if (Math.hypot(input.joy.x, input.joy.y) < 0.15) input.joy.x = input.joy.y = 0;
    });
    const end = (e) => {
      if (input.touchTarget) input.touchTarget = null;
      if (e.pointerId === joyId) { joyId = null; base = null; input.joy.active = false; knob.style.transform = ''; joy.style.left = ''; joy.style.top = ''; joy.style.bottom = ''; }
    };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    $('map-canvas').addEventListener('pointerdown', onMapClick);
  }

  // ------------------------------------------------------------------ overlays
  function overlay(html, ms, cls) {
    const o = $('overlay');
    o.className = 'overlay ' + (cls || '');
    o.innerHTML = html;
    clearTimeout(o._t);
    if (ms) o._t = setTimeout(() => o.classList.add('hidden'), ms);
    return o;
  }
  function showRole(d) {
    const v = session && session.local ? session.g.viewFor('me') : view;
    const traitor = d.role === 'traitor', hns = v && v.settings.mode === 'hns';
    const k = v ? v.settings.traitors : 1;
    overlayLock = performance.now() + 3200;
    Sfx.play('reveal');
    const o = overlay(`<div class="reveal ${traitor ? 'traitor' : 'crew'}"><div class="reveal-sub">${traitor ? '' : t('shhh')}</div>
      <div class="reveal-title">${traitor ? t('traitor') : t('crew')}</div>
      <div class="reveal-desc">${hns ? (traitor ? t('seekerIntro') : t('hiderIntro')) : traitor ? '' : t('crewIntro', k)}</div>
      <div class="reveal-team" id="reveal-team"></div>${traitor && d.mates.length > 1 ? `<div class="reveal-desc">${t('mates')}</div>` : ''}</div>`, 3500);
    const team = o.querySelector('#reveal-team');
    const ids = traitor ? d.mates : (v ? v.players.map(p => p.id) : []);
    const vp = v ? v.players : [];
    ids.slice(0, 15).forEach(id => { const p = vp.find(q => q.id === id); if (p) team.append(Avatar.portrait(id === (v && v.you) ? 110 : 80, { color: hex(p.color), hat: p.cos.hat, skin: p.cos.skin, visor: p.cos.visor })); });
  }
  function showKilled(killerId) {
    const v = view, k = v && v.players.find(p => p.id === killerId);
    overlayLock = performance.now() + 2200;
    const o = overlay(`<div class="killed"><canvas id="kill-cv" width="600" height="300"></canvas><div class="reveal-title small">${t('killed')}</div></div>`, 2400, 'red');
    const kc = o.querySelector('#kill-cv').getContext('2d'), start = performance.now();
    const meP = v && v.players.find(p => p.id === v.you);
    const anim = () => {
      const tt = (performance.now() - start) / 1000;
      if (tt > 2.4 || !o.querySelector('#kill-cv')) return;
      kc.clearRect(0, 0, 600, 300);
      kc.fillStyle = 'rgba(120,0,20,0.6)'; kc.fillRect(0, 60, 600, 180);
      if (k) Avatar.draw(kc, 200 + Math.min(1, tt * 3) * 60, 150, 2, { color: hex(k.color), hat: k.cos.hat, skin: k.cos.skin, visor: 'red', dir: 1, time: tt });
      if (meP) { if (tt < 0.5) Avatar.draw(kc, 400, 150, 2, { color: hex(meP.color), hat: meP.cos.hat, dir: -1, time: tt }); else Avatar.drawBody(kc, 410, 170, 1.8, hex(meP.color), tt); }
      if (tt > 0.4 && tt < 0.7) { kc.fillStyle = '#fff'; kc.globalAlpha = 1 - (tt - 0.4) / 0.3; kc.fillRect(0, 0, 600, 300); kc.globalAlpha = 1; }
      requestAnimationFrame(anim);
    };
    anim();
  }
  function showMeetingSplash(d) {
    overlay(`<div class="meet-splash"><div class="ms-title">${d.body ? t('bodyReported') : t('meeting')}</div><div class="ms-icon">${d.body ? '☠' : '🚨'}</div></div>`, 1800, 'flash');
  }
  function showEject() {
    const e = view && view.eject; if (!e) return;
    Sfx.play('eject');
    const o = overlay(`<canvas id="eject-cv"></canvas><div class="eject-text" id="eject-text"></div>`, 0, 'eject');
    const ec = o.querySelector('#eject-cv'), ex = ec.getContext('2d');
    const w = ec.width = W * DPR, h = ec.height = H * DPR; ex.scale(DPR, DPR);
    const txt = !e.id ? t('noOneEjected') : e.confirm ? (e.wasTraitor ? t('wasTraitor', e.name) : t('wasNotTraitor', e.name)) : t('wasEjected', e.name);
    const sub = e.confirm ? t('traitorsRemain', e.traitorsLeft) : '';
    const start = performance.now(), el = o.querySelector('#eject-text');
    const anim = () => {
      const tt = (performance.now() - start) / 1000;
      if (!o.querySelector('#eject-cv') || (view && view.phase !== 'eject')) return;
      ex.fillStyle = '#03040c'; ex.fillRect(0, 0, W, H);
      for (const s of stars) { ex.fillStyle = `rgba(220,230,255,${s.z})`; ex.fillRect(((s.x * W * 2 - tt * 200 * s.z) % W + W) % W, s.y * H, s.z * 3, s.z * 3); }
      if (e.id) { const x = -100 + tt * (W + 200) / 5.5; ex.save(); ex.translate(x, H / 2 - 40); ex.rotate(tt * 2); Avatar.draw(ex, 0, 0, 2, { color: hex(e.color), hat: e.cos && e.cos.hat, skin: e.cos && e.cos.skin, visor: e.cos && e.cos.visor, dir: 1, time: tt }); ex.restore(); }
      const n = Math.floor(Math.max(0, tt - 0.8) * 22);
      el.innerHTML = `<div>${txt.slice(0, n)}</div><small>${n >= txt.length ? sub : ''}</small>`;
      requestAnimationFrame(anim);
    };
    void w; void h;
    anim();
  }
  function showEnd(d) {
    const v = view, crewWon = d.winner === 'crew';
    const reward = Store.applyGame(d, v && v.settings.mode);
    Sfx.play(d.won ? 'win' : 'lose');
    const winners = d.roles.filter(p => (p.role === 'traitor') === !crewWon);
    const o = overlay(`<div class="end ${d.won ? 'win' : 'lose'}">
      <div class="reveal-title">${d.won ? t('victory') : t('defeat')}</div>
      <div class="reveal-desc">${crewWon ? t('crewWins') : t('traitorsWin')} — ${t('reason_' + d.reason)}</div>
      <div class="reveal-team" id="end-team"></div>
      <div class="end-reward">🌟 ${t('earned', reward.coins, reward.xp)} ${reward.levelUps ? '<br>⬆ ' + t('levelUp', Store.p.level) : ''}</div>
      <div class="end-btns">${session && session.local ? `<button class="btn primary" id="end-again">${t('playAgain')}</button>` : `<button class="btn primary" id="end-lobby">${t('returnLobby')}</button>`}<button class="btn" id="end-menu">${t('mainMenu')}</button></div></div>`, 0, d.won ? 'win' : 'lose');
    const team = o.querySelector('#end-team');
    winners.forEach(p => { const box = document.createElement('div'); box.className = 'end-p'; box.append(Avatar.portrait(90, { color: hex(p.color), hat: p.cos.hat, skin: p.cos.skin, visor: p.cos.visor, ghost: !p.alive, alpha: p.alive ? 1 : 0.6 })); const n = document.createElement('span'); n.textContent = p.name; box.append(n); team.append(box); });
    const again = o.querySelector('#end-again');
    if (again) again.onclick = () => { o.classList.add('hidden'); UI.restartLocal(); };
    const lob = o.querySelector('#end-lobby');
    if (lob) lob.onclick = () => o.classList.add('hidden');
    o.querySelector('#end-menu').onclick = () => { o.classList.add('hidden'); leaveToMenu(); };
    UI.refreshTop();
  }

  // ------------------------------------------------------------------ meeting UI
  function buildMeeting(v) {
    const m = v.meeting, box = $('meeting');
    const caller = v.players.find(p => p.id === m.caller);
    box.innerHTML = `<div class="meet-panel">
      <div class="meet-head"><div class="meet-title">${t('whoIsTraitor')}</div>
        <div class="meet-sub">${m.body ? '☠ ' + t('bodyReported') + ' — ' + (m.body.name || '') : '🚨 ' + t('meeting')} ${caller ? '• ' + caller.name : ''}</div></div>
      <div class="meet-main"><div class="meet-grid" id="meet-grid"></div>
        <div class="meet-chat"><div class="chat-log" id="meet-log"></div><div class="chat-input" id="meet-input"></div></div></div>
      <div class="meet-foot"><button class="btn skip" id="meet-skip">${t('skipVote')}</button><div id="meet-skipvotes" class="vote-dots"></div><div class="meet-timer" id="meet-timer"></div></div></div>`;
    const grid = box.querySelector('#meet-grid');
    for (const p of v.players.filter(p => !p.spec)) {
      const card = document.createElement('div');
      card.className = 'meet-card' + (p.alive ? '' : ' dead') + (p.id === v.you ? ' me' : '');
      card.dataset.id = p.id;
      const pic = Avatar.portrait(54, { color: hex(p.color), hat: p.cos.hat, skin: p.cos.skin, visor: p.cos.visor, dead: !p.alive });
      card.append(pic);
      const info = document.createElement('div'); info.className = 'mc-info';
      info.innerHTML = `<div class="mc-name" style="color:${p.role === 'traitor' ? '#ff4a5a' : '#fff'}">${escapeHtml(p.name)}${Store.p.settings.colorblind ? ` <small>(${colorName(p.color)})</small>` : ''}</div><div class="vote-dots"></div>`;
      card.append(info);
      const badge = document.createElement('div'); badge.className = 'mc-badge'; card.append(badge);
      if (p.id === m.caller) { const mg = document.createElement('div'); mg.className = 'mc-caller'; mg.textContent = m.body ? '☠' : '📢'; card.append(mg); }
      const conf = document.createElement('div'); conf.className = 'mc-confirm hidden';
      conf.innerHTML = `<button class="ok">✔</button><button class="no">✕</button>`;
      conf.querySelector('.ok').onclick = (e) => { e.stopPropagation(); castVote(p.id); };
      conf.querySelector('.no').onclick = (e) => { e.stopPropagation(); ui.select = null; conf.classList.add('hidden'); };
      card.append(conf);
      card.onclick = () => {
        const vv = view;
        if (!vv.me.alive || ui.myVote || vv.meeting.stage !== 'vote' || !p.alive) return;
        grid.querySelectorAll('.mc-confirm').forEach(x => x.classList.add('hidden'));
        ui.select = p.id; conf.classList.remove('hidden'); Sfx.play('click');
      };
      grid.append(card);
    }
    box.querySelector('#meet-skip').onclick = () => castVote('skip');
    // chat input
    const inp = box.querySelector('#meet-input');
    const canChat = () => view && view.me && (view.me.alive || true);
    if (v.settings.chatType === 'free') {
      inp.innerHTML = `<input id="meet-text" maxlength="120" placeholder="${t('typeHere')}"><button class="btn" id="meet-quick">💬</button><button class="btn primary" id="meet-send">➤</button>`;
      const send = () => { const x = inp.querySelector('#meet-text'); if (x.value.trim() && canChat()) { session.send('chat', { text: x.value }); x.value = ''; } };
      inp.querySelector('#meet-send').onclick = send;
      inp.querySelector('#meet-text').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') send(); };
    } else inp.innerHTML = `<button class="btn primary wide" id="meet-quick">💬 ${t('quickChat')}</button>`;
    inp.querySelector('#meet-quick').onclick = () => quickChatMenu(inp);
    ui.meetingBuilt = true; ui.chatSeen = 0;
  }
  function quickChatMenu(anchor) {
    let menu = document.getElementById('quick-menu');
    if (menu) { menu.remove(); return; }
    menu = document.createElement('div'); menu.id = 'quick-menu'; menu.className = 'quick-menu';
    const v = view;
    const names = v.players.filter(p => p.alive && p.id !== v.you).map(p => p.name);
    t('quick').forEach(q => { const b = document.createElement('button'); b.textContent = q; b.onclick = () => { session.send('chat', { text: q }); menu.remove(); }; menu.append(b); });
    names.forEach(n => { const b = document.createElement('button'); b.className = 'qn'; b.textContent = n + ' ⚠'; b.onclick = () => { session.send('chat', { text: (LANG === 'ar' ? `${n} مشبوه` : `${n} is sus`) }); menu.remove(); }; menu.append(b); });
    anchor.append(menu);
  }
  function castVote(target) {
    const v = view;
    if (!v.me.alive || ui.myVote || v.meeting.stage !== 'vote') return;
    ui.myVote = target; session.send('vote', { target }); Sfx.play('vote');
    document.querySelectorAll('.mc-confirm').forEach(x => x.classList.add('hidden'));
  }
  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
  function updateMeeting(v) {
    const m = v.meeting;
    if (!m) return;
    if (!ui.meetingBuilt) buildMeeting(v);
    const box = $('meeting');
    box.querySelector('#meet-timer').textContent = m.stage === 'discuss' ? `${t('discuss')}: ${Math.ceil(m.timer)}s` : m.stage === 'vote' ? `${t('voting')}: ${Math.ceil(m.timer)}s` : t('proceeding');
    const skip = box.querySelector('#meet-skip');
    skip.disabled = !v.me.alive || !!ui.myVote || m.stage !== 'vote';
    box.classList.toggle('voting', m.stage === 'vote');
    // voted badges
    const voted = new Set(m.voted);
    box.querySelectorAll('.meet-card').forEach(card => {
      const id = card.dataset.id;
      card.querySelector('.mc-badge').textContent = voted.has(id) ? '✔ ' + t('voted') : '';
      card.classList.toggle('selectable', m.stage === 'vote' && v.me.alive && !ui.myVote && !card.classList.contains('dead'));
    });
    // results: show who voted for whom
    if (m.stage === 'result' && !box._results) {
      box._results = true;
      const byTarget = {};
      for (const voter in m.votes) (byTarget[m.votes[voter]] = byTarget[m.votes[voter]] || []).push(voter);
      const dot = (voter) => { const p = v.players.find(q => q.id === voter); const s = document.createElement('i'); s.style.background = m.anon || !p ? '#999' : hex(p.color); return s; };
      box.querySelectorAll('.meet-card').forEach(card => { const dd = card.querySelector('.vote-dots'); (byTarget[card.dataset.id] || []).forEach(vo => dd.append(dot(vo))); });
      const sk = box.querySelector('#meet-skipvotes'); (byTarget.skip || []).forEach(vo => sk.append(dot(vo)));
    }
    if (m.stage !== 'result') box._results = false;
    // chat
    if (m.chat.length !== ui.chatSeen) {
      const log = box.querySelector('#meet-log');
      log.innerHTML = m.chat.map(msg => `<div class="msg ${msg.id === v.you ? 'mine' : ''} ${msg.dead ? 'ghost' : ''}"><span class="dot" style="background:${hex(msg.color)}"></span><b>${escapeHtml(msg.name)}</b> ${escapeHtml(censor(msg.text))}</div>`).join('');
      log.scrollTop = log.scrollHeight;
      if (ui.chatSeen && m.chat.length > ui.chatSeen) Sfx.play('hover');
      ui.chatSeen = m.chat.length;
    }
  }

  return {
    init, startLocal, attachOnline, stop, leaveToMenu, resize, escapeHtml, censor, closePanels,
    get view() { return view; }, get session() { return session; }, hex
  };
})();
