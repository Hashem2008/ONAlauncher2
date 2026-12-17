/* =====================================================================
 * VOID BETRAYAL - shared/core.js
 * The authoritative game rules. The same code runs:
 *   - on the Node server for online rooms
 *   - in the browser for LOCAL / PRACTICE games with bots
 * Clients only ever see a filtered "view" (viewFor) so roles stay secret.
 * ===================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./map.js'));
  else root.VBCore = factory(root.VBMap);
})(typeof self !== 'undefined' ? self : this, function (VBMap) {
  'use strict';

  const COLORS = [
    { id: 'crimson', hex: '#e23a4e', ar: 'قرمزي', en: 'Crimson' }, { id: 'azure', hex: '#2f6bff', ar: 'أزرق', en: 'Azure' },
    { id: 'jade', hex: '#1fae5b', ar: 'زمردي', en: 'Jade' }, { id: 'rose', hex: '#ff5fb7', ar: 'وردي', en: 'Rose' },
    { id: 'amber', hex: '#ff9a1f', ar: 'كهرماني', en: 'Amber' }, { id: 'sun', hex: '#f5e04a', ar: 'شمسي', en: 'Sun' },
    { id: 'onyx', hex: '#3b3f4a', ar: 'فحمي', en: 'Onyx' }, { id: 'pearl', hex: '#e8ecf5', ar: 'لؤلؤي', en: 'Pearl' },
    { id: 'violet', hex: '#8b4dff', ar: 'بنفسجي', en: 'Violet' }, { id: 'cocoa', hex: '#8a5a3c', ar: 'بني', en: 'Cocoa' },
    { id: 'aqua', hex: '#3fe3e6', ar: 'سماوي', en: 'Aqua' }, { id: 'lime', hex: '#9cf03a', ar: 'ليموني', en: 'Lime' },
    { id: 'plum', hex: '#7a2a5c', ar: 'برقوقي', en: 'Plum' }, { id: 'sand', hex: '#d9c49a', ar: 'رملي', en: 'Sand' },
    { id: 'steel', hex: '#7f93ad', ar: 'فولاذي', en: 'Steel' }, { id: 'coral', hex: '#ff7a6b', ar: 'مرجاني', en: 'Coral' },
    { id: 'navy', hex: '#24307a', ar: 'كحلي', en: 'Navy' }, { id: 'mint', hex: '#9ff2c8', ar: 'نعناعي', en: 'Mint' }
  ];
  const COLOR_HEX = {}; COLORS.forEach(c => (COLOR_HEX[c.id] = c.hex));

  const DEFAULTS = {
    mode: 'classic',      // classic | hns
    map: 'aurora',
    maxPlayers: 10, traitors: 1,
    tag: 'none', region: 'local', chatType: 'free', chatLang: 'ar', public: true,
    killCd: 25, killDist: 125, discussTime: 15, voteTime: 45, emergencies: 1,
    confirmEjects: true, tasks: 5, speed: 1, crewVision: 1, traitorVision: 1.5, anonVotes: false
  };

  const R = 22;              // player radius
  const BASE_SPEED = 230;    // px/s
  const BASE_VISION = 330;   // px
  const USE_DIST = 140;

  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function cleanText(t) { return String(t || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140); }

  class Game {
    constructor(settings) {
      this.settings = Object.assign({}, DEFAULTS);
      this.applySettings(settings || {});
      this.players = new Map();
      this.phase = 'lobby';
      this.lobbyChat = [];
      this.events = [];
      this.hooks = {};        // server/bots can listen: kill, chat, meeting
      this.hostId = null;
      this.autoLobby = false; // server: go back to lobby after the end screen
      this.time = 0;
      this.resetRound();
    }

    applySettings(s) {
      const d = this.settings;
      for (const k in s) if (k in DEFAULTS) d[k] = s[k];
      d.maxPlayers = clamp(+d.maxPlayers || 10, 4, 15);
      d.traitors = clamp(+d.traitors || 1, 1, 3);
      d.killCd = clamp(+d.killCd || 25, 5, 60);
      d.discussTime = clamp(+d.discussTime || 0, 0, 120);
      d.voteTime = clamp(+d.voteTime || 45, 15, 180);
      d.emergencies = clamp(+d.emergencies || 0, 0, 9);
      d.tasks = clamp(+d.tasks || 5, 1, 10);
      d.speed = clamp(+d.speed || 1, 0.5, 2);
      d.crewVision = clamp(+d.crewVision || 1, 0.25, 3);
      d.traitorVision = clamp(+d.traitorVision || 1.5, 0.25, 3);
      if (!['classic', 'hns'].includes(d.mode)) d.mode = 'classic';
      if (!VBMap.list.find(m => m.id === d.map)) d.map = 'aurora';
      this.map = VBMap.get(d.map);
    }

    resetRound() {
      this.bodies = []; this.sab = null; this.sabCd = 0; this.doors = {}; this.doorCd = {};
      this.meeting = null; this.eject = null; this.result = null; this.btnCd = 0; this.hns = null; this.endTimer = 0;
    }

    emit(to, type, data) { this.events.push({ to, type, data: data || {} }); }
    drain() { const e = this.events; this.events = []; return e; }
    hook(name, ...args) { if (this.hooks[name]) try { this.hooks[name](...args); } catch (e) { /* ignore */ } }

    // ---------------- players ----------------
    freeColor(pref) {
      const used = new Set([...this.players.values()].map(p => p.color));
      if (pref && COLOR_HEX[pref] && !used.has(pref)) return pref;
      const free = COLORS.find(c => !used.has(c.id));
      return free ? free.id : 'crimson';
    }
    addPlayer(id, prof, bot) {
      if (this.players.has(id)) return this.players.get(id);
      if (this.players.size >= this.settings.maxPlayers) return null;
      prof = prof || {};
      const p = {
        id, bot: !!bot, name: cleanText(prof.name).slice(0, 14) || 'Player',
        color: this.freeColor(prof.color),
        cos: { hat: prof.hat || 'none', skin: prof.skin || 'none', visor: prof.visor || 'cyan', pet: prof.pet || 'none' },
        level: prof.level || 1,
        x: 0, y: 0, dir: 1, moving: false, alive: true, role: 'crew',
        tasks: [], killCd: 0, inVent: null, ventCd: 0, emergencies: 0, tp: 0, scanning: false, lastMove: 0,
        lastChat: -9, ejected: false, st: null
      };
      this.players.set(id, p);
      this.toLobbySpot(p);
      if (!this.hostId || !this.players.has(this.hostId)) this.hostId = id;
      if (this.phase !== 'lobby') { p.alive = false; p.spectator = true; } // joined mid-game: spectate
      return p;
    }
    removePlayer(id) {
      const p = this.players.get(id);
      if (!p) return;
      this.players.delete(id);
      if (this.hostId === id) {
        const next = [...this.players.values()].find(q => !q.bot) || [...this.players.values()][0];
        this.hostId = next ? next.id : null;
      }
      if (this.meeting) delete this.meeting.votes[id];
      if (this.sab && this.sab.holders) for (const k in this.sab.holders) this.sab.holders[k] = this.sab.holders[k].filter(h => h !== id);
      if (this.phase === 'playing' || this.phase === 'meeting') this.checkWin();
    }
    humans() { return [...this.players.values()].filter(p => !p.bot); }

    // ---------------- start ----------------
    minPlayers() { return this.settings.mode === 'hns' ? 2 : Math.max(3, this.settings.traitors * 2 + 1); }
    start(opts) {
      opts = opts || {};
      const list = [...this.players.values()];
      if (!opts.freeplay && list.length < this.minPlayers()) return { ok: false, err: 'notEnough' };
      this.freeplay = !!opts.freeplay;
      this.resetRound();
      const s = this.settings, hns = s.mode === 'hns';
      const nTraitors = opts.freeplay ? 0 : hns ? 1 : Math.min(s.traitors, Math.floor((list.length - 1) / 2));
      let pool = shuffle(list.slice());
      if (opts.forceRole) { // local practice: let the player choose a role
        const me = pool.find(p => p.id === opts.forceRole.id);
        pool = pool.filter(p => p !== me);
        if (opts.forceRole.role === 'traitor') pool.unshift(me); else pool.push(me);
      }
      pool.forEach((p, i) => {
        p.role = i < nTraitors ? 'traitor' : 'crew';
        p.alive = true; p.spectator = false; p.ejected = false; p.inVent = null; p.scanning = false;
        p.killCd = hns ? 10 : 10; p.emergencies = 0; p.tp++;
        p.st = { kills: 0, tasks: 0, reports: 0, emergencies: 0, sabFixed: 0, ejected: 0, murdered: 0 };
        const ids = shuffle(this.map.tasks.map(t => t.id)).slice(0, s.tasks);
        p.tasks = ids.map(id => ({ id, step: 0, done: false }));
      });
      this.placeAround(list);
      this.phase = 'playing';
      this.intro = 7.5; // cinematic role reveal: nobody moves until it ends
      this.btnCd = 15;
      this.sabCd = 12;
      if (hns) this.hns = { timer: 150 + list.length * 6 };
      for (const p of list) this.emit(p.id, 'start', { role: p.role, mates: p.role === 'traitor' ? list.filter(q => q.role === 'traitor').map(q => q.id) : [] });
      return { ok: true };
    }
    placeAround(list) {
      const b = this.map.button;
      list.forEach((p, i) => {
        const a = (i / list.length) * Math.PI * 2;
        p.x = b.x + Math.cos(a) * 170; p.y = b.y + Math.sin(a) * 150; p.tp++; p.moving = false;
      });
    }
    toLobbySpot(p) {
      const L = VBMap.lobby, pt = L.randomPoint();
      p.x = pt.x; p.y = pt.y; p.tp++; p.moving = false;
    }
    /** Host pressed START: 5 second countdown in the dropship, then start(). */
    beginCountdown(opts) {
      if (this.phase !== 'lobby' || this.countdown != null) return { ok: false, err: 'started' };
      if (!(opts && opts.freeplay) && this.players.size < this.minPlayers()) return { ok: false, err: 'notEnough' };
      this.countdown = 5; this.startOpts = opts || {};
      this.emit('all', 'countdown', {});
      return { ok: true };
    }
    toLobby() {
      this.resetRound();
      this.phase = 'lobby'; this.countdown = null;
      for (const p of this.players.values()) { p.alive = true; p.role = 'crew'; p.tasks = []; p.inVent = null; p.spectator = false; this.toLobbySpot(p); }
      this.emit('all', 'lobby', {});
    }

    // ---------------- helpers ----------------
    vision(p) {
      const s = this.settings;
      if (!p.alive) return 9999;
      if (p.role === 'traitor') return BASE_VISION * s.traitorVision;
      let v = BASE_VISION * s.crewVision;
      if (this.sab && this.sab.kind === 'lights') v *= 0.32;
      return v;
    }
    alivePlayers() { return [...this.players.values()].filter(p => p.alive && !p.spectator); }
    taskTotals() {
      let total = 0, done = 0;
      for (const p of this.players.values()) {
        if (p.role !== 'crew' || p.spectator) continue;
        for (const t of p.tasks) { total++; if (t.done) done++; }
      }
      return { total, done };
    }
    criticalActive() { return this.sab && (this.sab.kind === 'reactor' || this.sab.kind === 'o2'); }

    // ---------------- main loop ----------------
    tick(dt) {
      this.time += dt;
      if (this.phase === 'lobby' && this.countdown != null) {
        if (this.players.size < this.minPlayers() && !(this.startOpts && this.startOpts.freeplay)) { this.countdown = null; this.emit('all', 'countdownStop', {}); return; }
        this.countdown -= dt;
        if (this.countdown <= 0) { this.countdown = null; const r = this.start(this.startOpts); if (!r.ok) this.emit('all', 'countdownStop', {}); }
        return;
      }
      if (this.phase === 'playing' && this.intro > 0) { this.intro -= dt; return; }
      if (this.phase === 'playing') {
        for (const p of this.players.values()) {
          if (p.killCd > 0 && !p.inVent) p.killCd = Math.max(0, p.killCd - dt);
          if (p.ventCd > 0) p.ventCd -= dt;
        }
        if (this.btnCd > 0) this.btnCd -= dt;
        if (this.sabCd > 0 && !this.sab) this.sabCd -= dt;
        for (const k in this.doors) { this.doors[k] -= dt; if (this.doors[k] <= 0) delete this.doors[k]; }
        for (const k in this.doorCd) { this.doorCd[k] -= dt; if (this.doorCd[k] <= 0) delete this.doorCd[k]; }
        const sab = this.sab;
        if (sab) {
          if (sab.kind === 'reactor') {
            // a holder must stay close and alive
            for (const part of ['A', 'B']) sab.holders[part] = sab.holders[part].filter(id => {
              const p = this.players.get(id);
              return p && p.alive && dist(p, this.map.sabotage.reactor[part]) < USE_DIST + 30;
            });
            if (sab.holders.A.length && sab.holders.B.length) this.resolveSab([...sab.holders.A, ...sab.holders.B]);
          }
          if (this.sab && this.sab.timer != null) {
            this.sab.timer -= dt;
            if (this.sab.timer <= 0) return this.end('traitors', 'sabotage');
          }
        }
        if (this.hns) {
          this.hns.timer -= dt;
          if (this.hns.timer <= 0) return this.end('crew', 'time');
        }
      } else if (this.phase === 'meeting') {
        const m = this.meeting;
        m.timer -= dt;
        if (m.timer <= 0) {
          if (m.stage === 'discuss') { m.stage = 'vote'; m.timer = this.settings.voteTime; this.emit('all', 'voteStart', {}); }
          else if (m.stage === 'vote') this.tally();
          else if (m.stage === 'result') this.startEject();
        }
      } else if (this.phase === 'eject') {
        this.eject.timer -= dt;
        if (this.eject.timer <= 0) {
          this.eject = null; this.meeting = null; this.phase = 'playing';
          for (const p of this.players.values()) if (p.role === 'traitor') p.killCd = this.settings.killCd;
          this.btnCd = 15; this.sabCd = 10;
          this.checkWin();
        }
      } else if (this.phase === 'ended' && this.autoLobby) {
        this.endTimer -= dt;
        if (this.endTimer <= 0) this.toLobby();
      }
    }

    checkWin() {
      if (this.phase !== 'playing' && this.phase !== 'meeting') return;
      if (this.freeplay) { const t0 = this.taskTotals(); if (t0.total && t0.done >= t0.total) this.end('crew', 'tasks'); return; }
      const alive = this.alivePlayers();
      const tr = alive.filter(p => p.role === 'traitor').length, crew = alive.length - tr;
      if (tr === 0) return this.end('crew', 'eliminated');
      if (this.settings.mode === 'hns' ? crew === 0 : tr >= crew) return this.end('traitors', 'kills');
      const t = this.taskTotals();
      if (t.total > 0 && t.done >= t.total) return this.end('crew', 'tasks');
    }

    end(winner, reason) {
      if (this.phase === 'ended') return;
      this.phase = 'ended'; this.endTimer = 9; this.sab = null; this.meeting = null; this.eject = null;
      const roles = [...this.players.values()].filter(p => !p.spectator).map(p => ({ id: p.id, name: p.name, color: p.color, cos: p.cos, role: p.role, alive: p.alive }));
      this.result = { winner, reason, roles };
      for (const p of this.players.values()) {
        if (p.spectator) continue;
        this.emit(p.id, 'end', { winner, reason, role: p.role, won: (winner === 'traitors') === (p.role === 'traitor'), stats: p.st, roles });
      }
    }

    // ---------------- actions ----------------
    action(pid, type, d) {
      const p = this.players.get(pid);
      if (!p) return;
      d = d || {};
      const fn = this['a_' + type];
      if (this.phase === 'playing' && this.intro > 0 && type !== 'chat') return;
      if (typeof fn === 'function') return fn.call(this, p, d);
    }

    a_move(p, d) {
      const x = +d.x, y = +d.y;
      if (!isFinite(x) || !isFinite(y)) return;
      if (this.phase === 'lobby') { // walking around the dropship
        const L = VBMap.lobby, dt = Math.max(0.03, this.time - p.lastMove);
        p.lastMove = this.time;
        if (Math.hypot(x - p.x, y - p.y) > BASE_SPEED * L.scale * dt * 1.6 + 40 || !L.canStand(x, y, R * 0.7)) { p.tp++; return; }
        p.x = x; p.y = y; p.dir = d.dir < 0 ? -1 : 1; p.moving = !!d.moving;
        return;
      }
      if (this.phase !== 'playing' || p.inVent || p.spectator) return;
      const dt = Math.max(0.03, this.time - p.lastMove);
      p.lastMove = this.time;
      const maxd = BASE_SPEED * this.settings.speed * dt * 1.6 + 40;
      const okPos = p.alive ? this.map.canStand(x, y, R * 0.7) : (x > -200 && y > -200 && x < this.map.w + 200 && y < this.map.h + 200);
      if (Math.hypot(x - p.x, y - p.y) > maxd || !okPos) { p.tp++; return; } // reject -> client snaps back
      p.x = x; p.y = y; p.dir = d.dir < 0 ? -1 : 1; p.moving = !!d.moving;
    }

    a_kill(p, d) {
      const t = this.players.get(d.target);
      if (this.phase !== 'playing' || p.role !== 'traitor' || !p.alive || p.inVent || p.killCd > 0) return;
      if (!t || !t.alive || t.role === 'traitor' || t.inVent || dist(p, t) > this.settings.killDist + 15) return;
      t.alive = false; t.scanning = false;
      t.st.murdered++; p.st.kills++;
      this.bodies.push({ id: t.id, x: t.x, y: t.y, color: t.color, room: this.map.roomAt(t.x, t.y) });
      p.x = t.x; p.y = t.y; p.tp++;
      p.killCd = this.settings.mode === 'hns' ? 8 : this.settings.killCd;
      if (this.sab && this.sab.holders) for (const k in this.sab.holders) this.sab.holders[k] = this.sab.holders[k].filter(h => h !== t.id);
      this.emit(t.id, 'killed', { killer: p.id });
      this.emit(p.id, 'didKill', { victim: t.id });
      this.emit('all', 'thud', { x: t.x, y: t.y });
      this.hook('kill', p, t);
      this.checkWin();
    }

    a_report(p, d) {
      if (this.phase !== 'playing' || !p.alive || p.inVent || this.settings.mode === 'hns') return;
      const b = this.bodies.find(b => b.id === d.body) || this.bodies.find(b => dist(b, p) < USE_DIST + 20);
      if (!b || dist(b, p) > USE_DIST + 40) return;
      p.st.reports++;
      this.startMeeting(p, b);
    }
    a_emergency(p) {
      if (this.phase !== 'playing' || !p.alive || p.inVent || this.settings.mode === 'hns') return;
      if (this.btnCd > 0 || p.emergencies >= this.settings.emergencies || this.criticalActive()) return;
      if (dist(p, this.map.button) > USE_DIST + 20) return;
      p.emergencies++; p.st.emergencies++;
      this.startMeeting(p, null);
    }
    startMeeting(caller, body) {
      this.phase = 'meeting';
      const victim = body ? this.players.get(body.id) : null;
      this.meeting = {
        caller: caller.id, body: body ? { color: body.color, name: victim ? victim.name : '?' } : null,
        stage: this.settings.discussTime > 0 ? 'discuss' : 'vote',
        timer: this.settings.discussTime > 0 ? this.settings.discussTime : this.settings.voteTime,
        votes: {}, chat: [], tally: null
      };
      this.bodies = []; this.sab = null; this.doors = {};
      for (const p of this.players.values()) { p.inVent = null; p.scanning = false; }
      this.placeAround(this.alivePlayers());
      this.emit('all', 'meeting', { caller: caller.id, body: !!body });
      this.hook('meeting', this.meeting);
    }
    a_vote(p, d) {
      const m = this.meeting;
      if (this.phase !== 'meeting' || !m || m.stage !== 'vote' || !p.alive || p.spectator || m.votes[p.id]) return;
      const target = d.target === 'skip' ? 'skip' : this.players.get(d.target);
      if (target !== 'skip' && (!target || !target.alive)) return;
      m.votes[p.id] = target === 'skip' ? 'skip' : target.id;
      this.emit('all', 'voted', { id: p.id });
      if (this.alivePlayers().every(q => m.votes[q.id])) this.tally();
    }
    tally() {
      const m = this.meeting, counts = {};
      for (const k in m.votes) counts[m.votes[k]] = (counts[m.votes[k]] || 0) + 1;
      let best = null, bestN = 0, tie = false;
      for (const k in counts) {
        if (counts[k] > bestN) { best = k; bestN = counts[k]; tie = false; }
        else if (counts[k] === bestN) tie = true;
      }
      m.tally = { counts, ejected: (!tie && best && best !== 'skip') ? best : null };
      m.stage = 'result'; m.timer = 4.5;
      this.emit('all', 'tally', {});
    }
    startEject() {
      const m = this.meeting, id = m.tally && m.tally.ejected, p = id ? this.players.get(id) : null;
      this.phase = 'eject';
      if (p) { p.alive = false; p.ejected = true; p.st.ejected++; }
      const traitorsLeft = this.alivePlayers().filter(q => q.role === 'traitor').length;
      this.eject = {
        id: p ? p.id : null, name: p ? p.name : null, color: p ? p.color : null, cos: p ? p.cos : null,
        wasTraitor: p ? p.role === 'traitor' : null, confirm: this.settings.confirmEjects, traitorsLeft, timer: 7
      };
      this.emit('all', 'eject', {});
    }

    a_chat(p, d) {
      const text = cleanText(d.text);
      if (!text || this.time - p.lastChat < 0.6) return;
      p.lastChat = this.time;
      const msg = { id: p.id, name: p.name, color: p.color, text, dead: !p.alive && this.phase !== 'lobby', t: Date.now() };
      if (this.phase === 'lobby' || this.phase === 'ended') { this.lobbyChat.push(msg); if (this.lobbyChat.length > 60) this.lobbyChat.shift(); }
      else if (this.phase === 'meeting' && this.meeting) { this.meeting.chat.push(msg); if (this.meeting.chat.length > 80) this.meeting.chat.shift(); }
      else return;
      this.hook('chat', p, text);
    }

    a_vent(p, d) {
      if (this.phase !== 'playing' || p.role !== 'traitor' || !p.alive || p.ventCd > 0) return;
      const m = this.map;
      if (d.act === 'enter' && !p.inVent) {
        const v = m.vents.find(v => dist(v, p) < 110);
        if (!v) return;
        p.inVent = v.id; p.x = v.x; p.y = v.y; p.tp++; p.ventCd = 0.4; p.scanning = false;
        this.emit('all', 'vent', { x: v.x, y: v.y });
      } else if (d.act === 'move' && p.inVent) {
        const cur = m.ventById[p.inVent];
        if (!cur.links.includes(d.to)) return;
        const v = m.ventById[d.to];
        p.inVent = v.id; p.x = v.x; p.y = v.y; p.tp++; p.ventCd = 0.25;
      } else if (d.act === 'exit' && p.inVent) {
        const v = m.ventById[p.inVent];
        p.inVent = null; p.x = v.x; p.y = v.y; p.tp++; p.ventCd = 0.4;
        this.emit('all', 'vent', { x: v.x, y: v.y });
      }
    }

    a_task(p, d) {
      if ((this.phase !== 'playing') || p.role !== 'crew' || p.spectator) return;
      const t = p.tasks[d.i];
      if (!t || t.done) return;
      const def = this.map.taskById[t.id], step = def.steps[t.step];
      if (dist(p, step) > USE_DIST + 40) return;
      t.step++;
      if (t.step >= def.steps.length) { t.done = true; p.st.tasks++; if (this.hns) this.hns.timer = Math.max(5, this.hns.timer - 4); }
      p.scanning = false;
      this.emit(p.id, 'taskDone', { i: d.i, done: t.done });
      this.checkWin();
    }
    a_scan(p, d) { if (this.phase === 'playing' && p.alive) p.scanning = !!d.on; }

    a_sabotage(p, d) {
      if (this.phase !== 'playing' || p.role !== 'traitor' || this.settings.mode === 'hns') return;
      const kind = d.kind;
      if (kind === 'doors') {
        if (!this.map.doorRooms.includes(d.room) || this.doorCd[d.room] > 0) return;
        this.doors[d.room] = 10; this.doorCd[d.room] = 30;
        this.emit('all', 'doors', { room: d.room });
        return;
      }
      if (this.sab || this.sabCd > 0 || !this.map.sabotage[kind]) return;
      this.sab = { kind, timer: (kind === 'reactor' || kind === 'o2') ? 45 : null, A: false, B: false, holders: { A: [], B: [] }, t0: this.time, code: String(10000 + Math.floor(Math.random() * 89999)) };
      this.emit('all', 'sabotage', { kind });
    }
    a_fix(p, d) {
      const sab = this.sab;
      if (this.phase !== 'playing' || !sab || !p.alive || sab.kind !== d.kind) return;
      const part = d.part === 'B' ? 'B' : 'A', spot = this.map.sabotage[sab.kind][part];
      if (!spot || dist(p, spot) > USE_DIST + 40) return;
      if (sab.kind === 'reactor') {
        const h = sab.holders[part].filter(id => id !== p.id);
        if (d.on) h.push(p.id);
        sab.holders[part] = h;
      } else if (sab.kind === 'o2') {
        if (String(d.code) !== sab.code) return;
        sab[part] = true;
        if (sab.A && sab.B) this.resolveSab([p.id]);
      } else this.resolveSab([p.id]);
    }
    resolveSab(fixers) {
      const kind = this.sab.kind;
      for (const id of fixers) { const q = this.players.get(id); if (q && q.st) q.st.sabFixed++; }
      this.sab = null; this.sabCd = 30;
      this.emit('all', 'fixed', { kind });
    }

    // lobby only
    a_color(p, d) {
      if (this.phase !== 'lobby' || !COLOR_HEX[d.color]) return;
      if ([...this.players.values()].some(q => q !== p && q.color === d.color)) return;
      p.color = d.color;
    }
    a_cosmetics(p, d) {
      if (this.phase !== 'lobby') return;
      ['hat', 'skin', 'visor', 'pet'].forEach(k => { if (typeof d[k] === 'string') p.cos[k] = d[k].slice(0, 24); });
      if (d.name) p.name = cleanText(d.name).slice(0, 14) || p.name;
    }

    // ---------------- view (what one client is allowed to see) ----------------
    viewFor(pid) {
      const me = this.players.get(pid);
      const ended = this.phase === 'ended';
      const meTraitor = me && me.role === 'traitor';
      const meAlive = me && me.alive && !me.spectator;
      const players = [];
      for (const p of this.players.values()) {
        if (this.phase === 'playing' && p.id !== pid) {
          if (!p.alive && meAlive) continue;                     // living players don't see ghosts
          if (p.inVent && !(meTraitor && p.role === 'traitor')) continue; // hidden inside a vent
        }
        if (p.spectator && p.id !== pid && this.phase !== 'lobby') continue;
        const showRole = p.id === pid || ended || (meTraitor && p.role === 'traitor') || (this.settings.mode === 'hns' && p.role === 'traitor' && this.phase !== 'lobby');
        players.push({
          id: p.id, name: p.name, color: p.color, cos: p.cos, lvl: p.level, bot: p.bot,
          x: Math.round(p.x), y: Math.round(p.y), dir: p.dir, mv: p.moving, alive: p.alive, scan: p.scanning,
          role: showRole ? p.role : null, vent: (p.inVent && (p.id === pid || meTraitor)) ? p.inVent : null,
          host: p.id === this.hostId, spec: !!p.spectator
        });
      }
      const v = { phase: this.phase, code: this.roomCode || null, you: pid, host: this.hostId, settings: this.settings, players, t: this.time,
        countdown: this.countdown, intro: this.phase === 'playing' ? this.intro : 0, minPlayers: this.minPlayers() };
      if (this.phase === 'lobby' || ended) v.lobbyChat = this.lobbyChat.slice(-40);
      if (me) {
        v.me = {
          role: me.role, alive: me.alive, tp: me.tp, x: me.x, y: me.y, killCd: me.killCd, vent: me.inVent, spec: !!me.spectator,
          emergencies: Math.max(0, this.settings.emergencies - me.emergencies), vision: this.vision(me),
          tasks: me.tasks.map(t => ({ id: t.id, step: t.step, done: t.done }))
        };
      }
      if (this.phase !== 'lobby') {
        v.bodies = this.bodies.map(b => ({ id: b.id, x: b.x, y: b.y, color: b.color }));
        v.doors = Object.assign({}, this.doors);
        v.doorCd = meTraitor ? Object.assign({}, this.doorCd) : {};
        v.sabCd = meTraitor ? this.sabCd : 0;
        v.btnCd = this.btnCd;
        const comms = this.sab && this.sab.kind === 'comms';
        if (this.sab) v.sab = { kind: this.sab.kind, timer: this.sab.timer, A: this.sab.A, B: this.sab.B, hA: this.sab.holders.A.length, hB: this.sab.holders.B.length, code: this.sab.code };
        const tt = this.taskTotals();
        v.progress = comms ? null : (tt.total ? tt.done / tt.total : 0);
        if (this.hns) v.hns = { timer: this.hns.timer };
      }
      if (this.meeting) {
        const m = this.meeting, showTargets = m.stage === 'result';
        v.meeting = {
          caller: m.caller, body: m.body, stage: m.stage, timer: m.timer,
          voted: Object.keys(m.votes),
          votes: showTargets ? Object.assign({}, m.votes) : (me && m.votes[pid] ? { [pid]: m.votes[pid] } : {}),
          anon: this.settings.anonVotes,
          chat: m.chat.filter(c => !c.dead || (me && !me.alive)).slice(-50),
          ejected: m.tally ? m.tally.ejected : undefined
        };
      }
      if (this.eject) v.eject = this.eject;
      if (this.result) v.result = this.result;
      return v;
    }
  }

  return { VBMap, Game, COLORS, COLOR_HEX, DEFAULTS, R, BASE_SPEED, BASE_VISION, USE_DIST, dist };
});
