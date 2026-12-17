/* =====================================================================
 * VOID BETRAYAL - server.js
 * Express (static files) + Socket.io (rooms, real-time sync).
 * The game rules live in public/js/shared/core.js and run here for every
 * online room (authoritative server). Each client receives its own
 * filtered "view" 15 times per second and interpolates the others.
 * ===================================================================== */
'use strict';
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const { Game } = require('./public/js/shared/core.js');
const { BotManager } = require('./public/js/shared/bots.js');

const PORT = process.env.PORT || 3000;
const TICK_HZ = 30;          // simulation rate
const SEND_EVERY = 2;        // send views every 2 ticks = 15 Hz
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

const app = express();
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));
app.get('/health', (req, res) => res.json({ ok: true, rooms: rooms.size, players: io.engine.clientsCount }));
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' }, pingInterval: 10000, pingTimeout: 8000 });

/** code -> { code, game, bots, sockets:Set<socketId>, created } */
const rooms = new Map();

function makeCode() {
  let c;
  do { c = Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join(''); } while (rooms.has(c));
  return c;
}
function cleanProfile(p) {
  p = p || {};
  const s = (v, n) => String(v || '').slice(0, n);
  return { name: s(p.name, 14), color: s(p.color, 16), hat: s(p.hat, 24), skin: s(p.skin, 24), visor: s(p.visor, 24), pet: s(p.pet, 24), level: Math.max(1, Math.min(999, +p.level || 1)) };
}
function roomSummary(r) {
  const g = r.game, host = g.players.get(g.hostId);
  return {
    code: r.code, host: host ? host.name : '?', map: g.settings.map, mode: g.settings.mode, tag: g.settings.tag,
    chatType: g.settings.chatType, chatLang: g.settings.chatLang, players: g.players.size, max: g.settings.maxPlayers,
    phase: g.phase, region: g.settings.region
  };
}

function createRoom(settings) {
  const code = makeCode();
  const game = new Game(settings);
  game.autoLobby = true;
  game.roomCode = code;
  const room = { code, game, bots: new BotManager(game, game.settings.chatLang), sockets: new Set(), created: Date.now() };
  rooms.set(code, room);
  return room;
}

function leaveRoom(socket) {
  const code = socket.data.room;
  if (!code) return;
  const r = rooms.get(code);
  socket.leave(code);
  socket.data.room = null;
  if (!r) return;
  r.sockets.delete(socket.id);
  r.game.removePlayer(socket.id);
  // no humans left -> close the room
  if (!r.game.humans().length) rooms.delete(code);
  else if (r.game.players.get(r.game.hostId) && r.game.players.get(r.game.hostId).bot) {
    const h = r.game.humans()[0]; if (h) r.game.hostId = h.id;
  }
}

function joinRoom(socket, r, profile) {
  if (r.game.players.size >= r.game.settings.maxPlayers) return { ok: false, err: 'full' };
  leaveRoom(socket);
  const p = r.game.addPlayer(socket.id, cleanProfile(profile), false);
  if (!p) return { ok: false, err: 'full' };
  socket.join(r.code);
  socket.data.room = r.code;
  r.sockets.add(socket.id);
  return { ok: true, code: r.code };
}

io.on('connection', (socket) => {
  socket.data.room = null;
  const room = () => rooms.get(socket.data.room);
  const isHost = () => { const r = room(); return r && r.game.hostId === socket.id; };

  socket.on('room:create', (d, ack) => {
    if (typeof ack !== 'function') return;
    const r = createRoom((d && d.settings) || {});
    ack(joinRoom(socket, r, d && d.profile));
  });

  socket.on('room:join', (d, ack) => {
    if (typeof ack !== 'function') return;
    const code = String((d && d.code) || '').toUpperCase().trim();
    const r = rooms.get(code);
    if (!r) return ack({ ok: false, err: 'notFound' });
    ack(joinRoom(socket, r, d.profile));
  });

  socket.on('room:list', (f, ack) => {
    if (typeof ack !== 'function') return;
    f = f || {};
    const list = [...rooms.values()]
      .filter(r => r.game.settings.public && r.game.phase === 'lobby' && r.game.players.size < r.game.settings.maxPlayers)
      .map(roomSummary)
      .filter(s => (!f.map || f.map === 'any' || s.map === f.map) && (!f.tag || f.tag === 'any' || s.tag === f.tag) &&
        (!f.lang || f.lang === 'any' || s.chatLang === f.lang) && (!f.mode || f.mode === 'any' || s.mode === f.mode))
      .slice(0, 50);
    ack({ ok: true, rooms: list, online: io.engine.clientsCount });
  });

  socket.on('room:leave', () => leaveRoom(socket));

  socket.on('room:settings', (s) => {
    const r = room();
    if (!r || !isHost() || r.game.phase !== 'lobby' || !s) return;
    r.game.applySettings(s);
    r.bots.lang = r.game.settings.chatLang === 'en' ? 'en' : 'ar';
    while (r.game.players.size > r.game.settings.maxPlayers && r.bots.brains.size) r.bots.removeBot();
  });
  socket.on('room:addBot', () => { const r = room(); if (r && isHost() && r.game.phase === 'lobby') r.bots.addBot(); });
  socket.on('room:removeBot', (id) => { const r = room(); if (r && isHost() && r.game.phase === 'lobby') r.bots.removeBot(typeof id === 'string' && id.startsWith('bot_') ? id : null); });
  socket.on('room:kick', (id) => {
    const r = room();
    if (!r || !isHost() || id === socket.id) return;
    const s = io.sockets.sockets.get(id);
    if (s && s.data.room === r.code) { s.emit('evt', { type: 'kicked', data: {} }); leaveRoom(s); }
  });
  socket.on('room:start', (d, ack) => {
    const r = room();
    const res = (!r || !isHost()) ? { ok: false, err: 'notHost' } : r.game.phase !== 'lobby' ? { ok: false, err: 'started' } : r.game.beginCountdown();
    if (typeof ack === 'function') ack(res);
  });

  // every in-game action goes through the shared rules
  socket.on('game:action', (msg) => {
    const r = room();
    if (!r || !msg || typeof msg.type !== 'string') return;
    if (['color', 'cosmetics', 'chat', 'move', 'kill', 'report', 'emergency', 'vote', 'vent', 'task', 'scan', 'sabotage', 'fix'].indexOf(msg.type) < 0) return;
    r.game.action(socket.id, msg.type, msg.data || {});
  });

  socket.on('png', (d, ack) => { if (typeof ack === 'function') ack(Date.now()); }); // PING in the dropship
  socket.on('disconnect', () => leaveRoom(socket));
});

// ---------- simulation loop ----------
let tickN = 0;
setInterval(() => {
  const dt = 1 / TICK_HZ;
  tickN++;
  for (const r of rooms.values()) {
    const g = r.game;
    g.tick(dt);
    r.bots.update(dt);
    // route events
    for (const e of g.drain()) {
      if (e.to === 'all') io.to(r.code).emit('evt', { type: e.type, data: e.data });
      else if (!String(e.to).startsWith('bot_')) io.to(e.to).emit('evt', { type: e.type, data: e.data });
    }
    const lobbySlow = g.phase === 'lobby' && tickN % 6 !== 0;
    if (tickN % SEND_EVERY === 0 && !lobbySlow) {
      for (const sid of r.sockets) io.to(sid).volatile.emit('view', g.viewFor(sid));
    }
  }
}, 1000 / TICK_HZ);

// clean dead rooms
setInterval(() => {
  for (const [code, r] of rooms) if (!r.game.humans().length) rooms.delete(code);
}, 30000);

server.listen(PORT, () => {
  console.log(`\n  VOID BETRAYAL server running ->  http://localhost:${PORT}\n`);
});
