/* =====================================================================
 * VOID BETRAYAL - shared/bots.js
 * Bot AI used in LOCAL / PRACTICE and when an online host adds bots.
 * Crew bots: walk to tasks, report bodies, fix sabotage, remember what
 * they saw and vote. Traitor bots: fake tasks, hunt lonely targets,
 * vent away, sabotage, lie in meetings.
 * ===================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core.js'));
  else root.VBBots = factory(root.VBCore);
})(typeof self !== 'undefined' ? self : this, function (VBCore) {
  'use strict';
  const { dist, R, BASE_SPEED, USE_DIST } = VBCore;

  const NAMES = ['Nova', 'Orion', 'Zed', 'Luna', 'Rex', 'Kai', 'Mira', 'Taro', 'زياد', 'سارة', 'عمر', 'لينا', 'يوسف', 'هدى', 'Vega', 'Ixa', 'ريم', 'Atlas'];
  const COS = { hat: ['none', 'cap', 'crown', 'antenna2', 'halo', 'tophat', 'headphones', 'none'], skin: ['none', 'none', 'stripes', 'suit', 'labcoat'], visor: ['cyan', 'amber', 'pink', 'green'], pet: ['none', 'none', 'orb', 'drone'] };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const rnd = (a, b) => a + Math.random() * (b - a);

  const LINES = {
    ar: {
      found: (n, r) => `وجدت جثة ${n} في ${r}!`, witness: (n) => `${n} هو الخائن! شفته يقتل`,
      where: () => pick(['وين كانت الجثة؟', 'مين كان قريب؟', 'أنا كنت أعمل مهامي', 'ما شفت شي']),
      was: (r) => `كنت في ${r}`, sus: (n) => pick([`${n} مشبوه شوي`, `شفت ${n} يمشي لحاله`, `${n} وين كنت؟`]),
      skip: () => pick(['سكب، ما في دليل', 'خلونا نسكب', 'ما بعرف، سكب']), defend: () => pick(['مش أنا! كنت بعمل مهمة', 'والله مش أنا'])
    },
    en: {
      found: (n, r) => `Found ${n}'s body in ${r}!`, witness: (n) => `${n} is the traitor! I saw the kill`,
      where: () => pick(['where was the body?', 'who was near?', 'I was doing tasks', 'didn\'t see anything']),
      was: (r) => `I was in ${r}`, sus: (n) => pick([`${n} is kinda sus`, `saw ${n} alone`, `${n} where were you?`]),
      skip: () => pick(['skip, no proof', 'let\'s skip', 'idk, skip']), defend: () => pick(['not me! I was on a task', 'wasn\'t me'])
    }
  };
  const ACCUSE_WORDS = ['خائن', 'مشبوه', 'قتل', 'صوتوا', 'sus', 'traitor', 'kill', 'vote', 'impostor'];

  class Brain {
    constructor(mgr, id) {
      this.mgr = mgr; this.g = mgr.g; this.id = id;
      this.path = null; this.goal = null; this.wait = 0; this.mode = 'idle';
      this.sus = {};          // suspicion per player id
      this.seen = {};         // id -> {room, t}
      this.witness = null;    // id of a killer we saw
      this.stuckT = 0; this.lastPos = null;
      this.nextSab = rnd(18, 40); this.thinkT = 0; this.chatPlan = []; this.voteAt = null;
    }
    me() { return this.g.players.get(this.id); }
    act(type, d) { this.g.action(this.id, type, d); }
    roomName(rid) { const r = rid && this.g.map.roomById[rid]; return r ? r[this.mgr.lang] : (this.mgr.lang === 'ar' ? 'الممر' : 'a hallway'); }
    canSee(p, q) {
      const v = this.g.vision(p);
      return dist(p, q) <= v && this.g.map.los(p.x, p.y, q.x, q.y, this.g.doors);
    }
    goTo(x, y) {
      const p = this.me();
      this.goal = { x, y };
      this.path = this.g.map.findPath(p.x, p.y, x, y) || [{ x, y }];
    }
    arrived(r) { const p = this.me(); return this.goal && dist(p, this.goal) < (r || 30); }

    step(dt) {
      const p = this.me(), g = this.g;
      if (!this.path || !this.path.length) { if (p.moving) { p.moving = false; } return; }
      // look ahead for the furthest waypoint we can walk to directly (smoother paths)
      let target = this.path[0];
      for (let k = Math.min(this.path.length - 1, 5); k > 0; k--) {
        const w = this.path[k];
        if (dist(p, w) < 260 && g.map.clear(p.x, p.y, w.x, w.y, R + 2, g.doors)) { this.path.splice(0, k); target = w; break; }
      }
      const sp = BASE_SPEED * g.settings.speed * dt * 0.95;
      const dx = target.x - p.x, dy = target.y - p.y, d = Math.hypot(dx, dy);
      if (d < sp + 2) {
        this.path.shift();
        const np = p.alive ? g.map.move(p.x, p.y, dx, dy, R, g.doors) : { x: target.x, y: target.y };
        p.x = np.x; p.y = np.y;
      } else {
        const np = p.alive ? g.map.move(p.x, p.y, dx / d * sp, dy / d * sp, R, g.doors) : { x: p.x + dx / d * sp, y: p.y + dy / d * sp };
        p.x = np.x; p.y = np.y; p.dir = dx < 0 ? -1 : 1;
      }
      p.moving = true; p.lastMove = g.time;
      // stuck detection (closed doors etc.)
      this.stuckT += dt;
      if (this.stuckT > 1.5) {
        if (this.lastPos && dist(this.lastPos, p) < 20 && this.goal) {
          this.stuckN = (this.stuckN || 0) + 1;
          if (Object.keys(g.doors).length && this.stuckN < 4) { this.path = null; this.wait = rnd(1, 2.5); this.mode = 'idle'; }
          else if (this.stuckN > 2) { this.path = null; this.mode = 'idle'; this.taskIdx = null; this.stuckN = 0; } // give up, pick something else
          else this.goTo(this.goal.x, this.goal.y);
        } else this.stuckN = 0;
        this.lastPos = { x: p.x, y: p.y }; this.stuckT = 0;
      }
    }

    // ---------------- playing ----------------
    update(dt) {
      const g = this.g, p = this.me();
      if (!p) return;
      if (g.phase === 'meeting') return this.meetingUpdate(dt);
      if (g.phase === 'lobby') return this.lobbyWander(dt);
      if (g.phase === 'playing' && g.intro > 0) { p.moving = false; return; }
      if (g.phase !== 'playing') { this.path = null; p.moving = false; this.voteAt = null; this.chatPlan = []; return; }
      this.observe();
      if (p.inVent) { this.wait -= dt; if (this.wait <= 0) { if (Math.random() < 0.5) { const v = g.map.ventById[p.inVent]; this.act('vent', { act: 'move', to: pick(v.links) }); this.wait = rnd(0.6, 1.4); if (Math.random() < 0.6) this.act('vent', { act: 'exit' }); } else this.act('vent', { act: 'exit' }); this.path = null; } return; }
      if (this.wait > 0) { this.wait -= dt; p.moving = false; if (this.wait <= 0) this.onWaitDone(); return; }
      if (p.role === 'traitor' && p.alive) this.traitorThink(dt); else this.crewThink(dt);
      this.step(dt);
    }

    /** Pre-game dropship: stroll between random spots, pause, sometimes look at the laptop. */
    lobbyWander(dt) {
      const g = this.g, p = this.me(), L = VBCore.VBMap.lobby;
      if (this.wait > 0) { this.wait -= dt; p.moving = false; return; }
      if (!this.lobbyGoal || Math.hypot(this.lobbyGoal.x - p.x, this.lobbyGoal.y - p.y) < 12) {
        if (this.lobbyGoal) { this.lobbyGoal = null; this.wait = rnd(1.5, 5); return; }
        this.lobbyGoal = Math.random() < 0.15 ? { x: L.laptop.x + rnd(-30, 30), y: L.laptop.y + 80 } : L.randomPoint();
      }
      const sp = BASE_SPEED * L.scale * 0.55 * dt, dx = this.lobbyGoal.x - p.x, dy = this.lobbyGoal.y - p.y, d = Math.hypot(dx, dy);
      const np = L.move(p.x, p.y, dx / d * Math.min(sp, d), dy / d * Math.min(sp, d), R);
      if (Math.hypot(np.x - p.x, np.y - p.y) < sp * 0.2) { this.lobbyGoal = null; this.wait = rnd(0.5, 2); }
      p.x = np.x; p.y = np.y; p.dir = dx < 0 ? -1 : 1; p.moving = true; p.lastMove = g.time;
    }

    observe() {
      const g = this.g, p = this.me();
      if (!p.alive) return;
      for (const q of g.players.values()) {
        if (q === p || !q.alive || q.inVent) continue;
        if (dist(p, q) < g.vision(p) && g.map.los(p.x, p.y, q.x, q.y, g.doors)) this.seen[q.id] = { room: g.map.roomAt(q.x, q.y), t: g.time, x: q.x, y: q.y };
      }
    }

    crewThink() {
      const g = this.g, p = this.me();
      if (p.alive) {
        // 1) bodies -> report (traitors sometimes self-report too, handled elsewhere)
        const body = g.bodies.find(b => dist(b, p) < g.vision(p) && g.map.los(p.x, p.y, b.x, b.y, g.doors));
        if (body && g.settings.mode !== 'hns') {
          if (dist(body, p) < USE_DIST - 10) {
            // anyone seen near the body recently becomes suspicious
            for (const id in this.seen) { const s = this.seen[id]; if (g.time - s.t < 8 && dist(s, body) < 400) this.sus[id] = (this.sus[id] || 0) + 25; }
            this.reportedBody = body; this.act('report', { body: body.id }); return;
          }
          if (this.mode !== 'body') { this.mode = 'body'; this.goTo(body.x, body.y); }
          return;
        }
        // 2) witnessed a kill -> rush to the emergency button
        if (this.witness && g.settings.mode !== 'hns') {
          const b = g.map.button;
          if (dist(p, b) < USE_DIST - 20 && p.emergencies < g.settings.emergencies && g.btnCd <= 0 && !g.criticalActive()) { this.act('emergency'); return; }
          if (p.emergencies < g.settings.emergencies && this.mode !== 'button') { this.mode = 'button'; this.goTo(b.x, b.y + 60); }
          if (this.mode === 'button') return;
        }
        // 3) sabotage
        if (g.sab && this.handleSab()) return;
      }
      if (p.role === 'traitor') return; // dead traitor: idle
      // 4) tasks
      if (this.mode === 'task' && this.path && this.path.length) return;
      if (this.mode === 'task' && this.taskIdx != null && this.arrived(60)) { this.startTaskWait(); return; }
      this.pickTask();
    }
    pickTask() {
      const p = this.me(), g = this.g;
      const todo = p.tasks.map((t, i) => ({ t, i })).filter(o => !o.t.done);
      if (!todo.length) { this.mode = 'wander'; if (!this.path || !this.path.length) { const r = pick(g.map.rooms); this.goTo(r.x + r.w / 2, r.y + r.h / 2); } return; }
      todo.sort((a, b) => dist(p, this.stepOf(a.t)) - dist(p, this.stepOf(b.t)));
      const o = Math.random() < 0.7 ? todo[0] : pick(todo);
      this.taskIdx = o.i; this.mode = 'task';
      const s = this.stepOf(o.t); this.goTo(s.x, s.y);
    }
    stepOf(t) { const def = this.g.map.taskById[t.id]; return def.steps[Math.min(t.step, def.steps.length - 1)]; }
    startTaskWait() {
      const p = this.me(), t = p.tasks[this.taskIdx];
      if (!t || t.done) { this.mode = 'idle'; return; }
      const type = this.stepOf(t).type;
      this.wait = type === 'scan' ? 8 : type === 'download' || type === 'upload' ? 7 : rnd(2.5, 5.5);
      this.waitFor = 'task';
      if (type === 'scan') this.act('scan', { on: true });
    }
    onWaitDone() {
      const p = this.me();
      if (this.waitFor === 'task' && this.taskIdx != null) {
        if (p.role === 'crew') this.act('task', { i: this.taskIdx });
        this.taskIdx = null; this.mode = 'idle';
      } else if (this.waitFor === 'o2') {
        this.act('fix', { kind: 'o2', part: this.sabPart, code: this.g.sab && this.g.sab.code });
      } else if (this.waitFor === 'fix') {
        if (this.g.sab) this.act('fix', { kind: this.g.sab.kind, part: 'A' });
      }
      this.waitFor = null;
    }
    handleSab() {
      const g = this.g, p = this.me(), sab = g.sab, spots = g.map.sabotage[sab.kind];
      // only some bots react to lights/comms; everybody near-ish reacts to critical ones
      if (!this.sabRole || this.sabRole.kind !== sab.kind || this.sabRole.t !== g.sabStamp) {
        let part = null;
        if (sab.kind === 'reactor' || sab.kind === 'o2') {
          const cnt = { A: 0, B: 0 };
          for (const b of this.mgr.brains.values()) if (b !== this && b.sabRole && b.sabRole.t === g.sabStamp && b.sabRole.part) cnt[b.sabRole.part]++;
          part = cnt.A === cnt.B ? (dist(p, spots.A) < dist(p, spots.B) ? 'A' : 'B') : (cnt.A < cnt.B ? 'A' : 'B');
        }
        else if (Math.random() < 0.45) part = 'A';
        this.sabRole = { kind: sab.kind, part, t: g.sabStamp };
      }
      // nobody fixed lights/comms for a while (few crew left): everybody goes
      if (!this.sabRole.part && sab.t0 != null && g.time - sab.t0 > 20) this.sabRole.part = 'A';
      const part = this.sabRole.part;
      if (!part) return false;
      if (sab.kind === 'o2' && sab[part]) { const other = part === 'A' ? 'B' : 'A'; if (sab[other]) return false; this.sabRole.part = other; return true; }
      const spot = spots[part];
      if (dist(p, spot) < USE_DIST - 30) {
        p.moving = false; this.path = null;
        if (sab.kind === 'reactor') { if (!sab.holders[part].includes(p.id)) this.act('fix', { kind: 'reactor', part, on: true }); }
        else if (sab.kind === 'o2') { this.sabPart = part; this.wait = rnd(2, 4); this.waitFor = 'o2'; }
        else { this.wait = rnd(2, 4); this.waitFor = 'fix'; }
        return true;
      }
      if (this.mode !== 'sab' || !this.path || !this.path.length) { this.mode = 'sab'; this.goTo(spot.x, spot.y); }
      return true;
    }

    traitorThink(dt) {
      const g = this.g, p = this.me();
      // sabotage from time to time
      this.nextSab -= dt;
      if (this.nextSab <= 0 && g.settings.mode !== 'hns') {
        this.nextSab = rnd(25, 50);
        if (!g.sab && g.sabCd <= 0) {
          const r = Math.random();
          if (r < 0.2) { const rooms = g.map.doorRooms.filter(rr => !g.doorCd[rr]); if (rooms.length) this.act('sabotage', { kind: 'doors', room: pick(rooms) }); }
          else this.act('sabotage', { kind: r < 0.5 ? 'lights' : r < 0.65 ? 'comms' : r < 0.83 ? 'reactor' : 'o2' });
        }
      }
      // a body we can see: sometimes self-report, otherwise leave
      const body = g.bodies.find(b => dist(b, p) < 220);
      if (body && this.mode !== 'flee' && g.settings.mode !== 'hns') {
        if (Math.random() < 0.004 && dist(body, p) < USE_DIST - 10) { this.act('report', { body: body.id }); return; }
      }
      if (p.killCd <= 0) {
        const vis = [...g.players.values()].filter(q => q !== p && q.alive && !q.inVent && q.role !== 'traitor' && dist(p, q) < 520 && g.map.los(p.x, p.y, q.x, q.y, g.doors));
        for (const t of vis.sort((a, b) => dist(p, a) - dist(p, b))) {
          const witnesses = [...g.players.values()].filter(w => w !== p && w !== t && w.alive && !w.inVent && w.role !== 'traitor' && dist(w, t) < 480 && g.map.los(w.x, w.y, t.x, t.y, g.doors));
          if (witnesses.length && g.settings.mode !== 'hns') continue;
          if (dist(p, t) < g.settings.killDist - 10) {
            this.act('kill', { target: t.id });
            this.mode = 'flee';
            const v = g.map.vents.find(v => dist(v, p) < 300);
            if (v && Math.random() < 0.6) { this.goTo(v.x, v.y); this.fleeVent = v.id; }
            else { const r = pick(g.map.rooms); this.goTo(r.x + r.w / 2, r.y + r.h / 2); this.fleeVent = null; }
            return;
          }
          this.mode = 'hunt'; this.path = [{ x: t.x, y: t.y }]; this.goal = { x: t.x, y: t.y };
          if (!g.map.los(p.x, p.y, t.x, t.y, g.doors)) this.goTo(t.x, t.y);
          return;
        }
      }
      if (this.mode === 'flee') {
        if (this.fleeVent && dist(p, g.map.ventById[this.fleeVent]) < 90) { this.act('vent', { act: 'enter' }); this.wait = rnd(1, 2.5); this.fleeVent = null; this.mode = 'idle'; return; }
        if (this.path && this.path.length) return;
        this.mode = 'idle';
      }
      if (this.mode === 'hunt') this.mode = 'idle';
      // fake tasks
      if (this.mode === 'fake' && this.path && this.path.length) return;
      if (this.mode === 'fake' && this.arrived(60)) { this.wait = rnd(2, 5); this.waitFor = null; this.mode = 'idle'; return; }
      const def = pick(g.map.tasks), s = def.steps[0];
      this.mode = 'fake'; this.goTo(s.x, s.y);
    }

    // ---------------- meetings ----------------
    onMeeting(m) {
      const g = this.g, p = this.me(), L = LINES[this.mgr.lang];
      this.chatPlan = []; this.voteAt = null; this.path = null; this.mode = 'idle'; this.wait = 0;
      if (!p.alive) return;
      const say = (t, txt) => this.chatPlan.push({ t: g.time + t, txt });
      if (m.caller === p.id && this.reportedBody) {
        const b = this.reportedBody, victim = g.players.get(b.id);
        say(rnd(1, 2.5), L.found(victim ? victim.name : '?', this.roomName(b.room)));
      }
      if (this.witness && g.players.get(this.witness)) say(rnd(1.5, 4), L.witness(g.players.get(this.witness).name));
      else if (p.role === 'traitor' && Math.random() < 0.35) {
        const t = pick([...g.players.values()].filter(q => q.alive && q.role !== 'traitor' && q !== p));
        if (t) { say(rnd(3, 8), L.sus(t.name)); this.mgr.frame = t.id; }
      } else if (Math.random() < 0.6) say(rnd(2, 9), Math.random() < 0.5 ? L.where() : L.was(this.roomName(g.map.roomAt(p.x, p.y))));
      this.reportedBody = null;
    }
    onChat(from, text) {
      const g = this.g, p = this.me();
      if (!p || from.id === p.id) return;
      const low = text.toLowerCase();
      if (!ACCUSE_WORDS.some(w => low.includes(w))) return;
      for (const q of g.players.values()) {
        if (q.id === from.id || !q.name || !low.includes(q.name.toLowerCase())) continue;
        if (q.id === p.id) { if (Math.random() < 0.7) this.chatPlan.push({ t: g.time + rnd(1, 3), txt: LINES[this.mgr.lang].defend() }); continue; }
        const trust = (this.sus[from.id] || 0) > 40 ? 0.3 : 1;
        this.sus[q.id] = (this.sus[q.id] || 0) + 35 * trust;
      }
    }
    meetingUpdate() {
      const g = this.g, p = this.me(), m = g.meeting;
      p.moving = false;
      if (!m || !p.alive) return;
      while (this.chatPlan.length && this.chatPlan[0].t <= g.time) this.act('chat', { text: this.chatPlan.shift().txt });
      if (m.stage === 'vote' && !m.votes[p.id]) {
        if (this.voteAt == null) this.voteAt = g.time + rnd(2, Math.max(3, Math.min(g.settings.voteTime - 3, 14)));
        if (g.time >= this.voteAt) {
          let target = 'skip';
          const alive = [...g.players.values()].filter(q => q.alive && q !== p);
          if (p.role === 'traitor') {
            const crewOnly = alive.filter(q => q.role !== 'traitor');
            const scores = crewOnly.map(q => [q, this.mgr.accused(q.id)]).sort((a, b) => b[1] - a[1]);
            if (scores.length && scores[0][1] >= 30) target = scores[0][0].id;
            else if (this.mgr.frame && Math.random() < 0.6) target = this.mgr.frame;
          } else {
            if (this.witness && g.players.get(this.witness) && g.players.get(this.witness).alive) target = this.witness;
            else {
              const best = alive.map(q => [q, this.sus[q.id] || 0]).sort((a, b) => b[1] - a[1])[0];
              if (best && best[1] >= 40) target = best[0].id;
            }
          }
          this.act('vote', { target });
          this.witness = null; // keep the suspicion, stop rushing to the button
          if (target === 'skip' && Math.random() < 0.3) this.act('chat', { text: LINES[this.mgr.lang].skip() });
        }
      }
    }
  }

  class BotManager {
    constructor(game, lang) {
      this.g = game; this.lang = lang === 'en' ? 'en' : 'ar'; this.brains = new Map(); this.n = 0; this.frame = null;
      game.sabStamp = 0;
      const prevHooks = Object.assign({}, game.hooks);
      game.hooks.kill = (killer, victim) => {
        for (const b of this.brains.values()) {
          const me = b.me();
          if (!me || !me.alive || me === killer || me.role === 'traitor') continue;
          if (dist(me, killer) < game.vision(me) && game.map.los(me.x, me.y, killer.x, killer.y, game.doors)) { b.witness = killer.id; b.sus[killer.id] = 100; }
        }
        prevHooks.kill && prevHooks.kill(killer, victim);
      };
      game.hooks.meeting = (m) => { this.frame = null; for (const b of this.brains.values()) b.onMeeting(m); prevHooks.meeting && prevHooks.meeting(m); };
      game.hooks.chat = (p, text) => { for (const b of this.brains.values()) b.onChat(p, text); prevHooks.chat && prevHooks.chat(p, text); };
    }
    accused(id) { let s = 0; for (const b of this.brains.values()) s = Math.max(s, b.sus[id] || 0); return s; }
    addBot() {
      const g = this.g;
      if (g.players.size >= g.settings.maxPlayers) return null;
      const used = new Set([...g.players.values()].map(p => p.name));
      const name = NAMES.find(n => !used.has(n)) || ('Bot' + (++this.n));
      const id = 'bot_' + Math.random().toString(36).slice(2, 8);
      const p = g.addPlayer(id, { name, hat: pick(COS.hat), skin: pick(COS.skin), visor: pick(COS.visor), pet: pick(COS.pet), level: 1 + Math.floor(Math.random() * 40) }, true);
      if (!p) return null;
      this.brains.set(id, new Brain(this, id));
      return p;
    }
    removeBot(id) { if (!id) id = [...this.brains.keys()].pop(); if (!id) return; this.brains.delete(id); this.g.removePlayer(id); }
    resetRound() { for (const b of this.brains.values()) { b.sus = {}; b.witness = null; b.seen = {}; b.path = null; b.mode = 'idle'; b.wait = 0; b.sabRole = null; } }
    update(dt) {
      const g = this.g;
      if (g.sab && !this._sab) g.sabStamp++;
      this._sab = !!g.sab;
      if (g.phase !== this._phase) { if (g.phase === 'playing' && this._phase !== 'eject') this.resetRound(); this._phase = g.phase; }
      for (const [id, b] of this.brains) { if (!g.players.has(id)) { this.brains.delete(id); continue; } b.update(dt); }
    }
  }

  return { BotManager };
});
