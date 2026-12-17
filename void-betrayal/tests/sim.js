/* Headless test: map sanity + full bot-only games until someone wins. Run: npm test */
'use strict';
const VBMap = require('../public/js/shared/map.js');
const { Game } = require('../public/js/shared/core.js');
const { BotManager } = require('../public/js/shared/bots.js');

let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log('FAIL', msg); } };

for (const m of VBMap.list) {
  const map = VBMap.get(m.id);
  map.tasks.forEach(t => t.steps.forEach((s, i) => check(map.findPath(map.button.x, map.button.y + 150, s.x, s.y), `${m.id} task ${t.id}#${i} unreachable`)));
  map.vents.forEach(v => check(map.isOpen(v.x, v.y), `${m.id} vent ${v.id} in wall`));
  for (const k in map.sabotage) for (const p in map.sabotage[k]) check(map.findPath(map.button.x, map.button.y + 150, map.sabotage[k][p].x, map.sabotage[k][p].y), `${m.id} sabotage ${k}${p} unreachable`);
  map.rooms.forEach(r => check(map.findPath(map.button.x, map.button.y + 150, r.x + r.w / 2, r.y + r.h / 2), `${m.id} room ${r.id} unreachable`));
}

// dropship lobby: bots wander without leaving the floor, countdown starts the game, intro locks movement
{
  const g = new Game({}); const b = new BotManager(g, 'en');
  for (let i = 0; i < 6; i++) b.addBot();
  for (let i = 0; i < 600; i++) { g.tick(1 / 30); b.update(1 / 30); }
  check([...g.players.values()].every(p => VBMap.lobby.isOpen(p.x, p.y)), 'lobby: bot outside dropship floor');
  check(g.beginCountdown().ok && g.phase === 'lobby', 'lobby: countdown');
  for (let i = 0; i < 160; i++) { g.tick(1 / 30); b.update(1 / 30); }
  check(g.phase === 'playing' && g.intro > 0, 'lobby: start after countdown');
  const p = [...g.players.values()][0], x = p.x;
  for (let i = 0; i < 60; i++) { g.tick(1 / 30); b.update(1 / 30); }
  check(p.x === x, 'lobby: moved during intro');
  g.toLobby();
  check([...g.players.values()].every(q => VBMap.lobby.isOpen(q.x, q.y)), 'lobby: back to dropship');
}

const results = {};
for (let run = 0; run < 8; run++) {
  const mode = run % 4 === 3 ? 'hns' : 'classic';
  const g = new Game({ mode, map: run % 2 ? 'aurora_m' : 'aurora', traitors: run % 3 === 2 ? 2 : 1, discussTime: 5, voteTime: 15, killCd: 20 });
  const bots = new BotManager(g, run % 2 ? 'en' : 'ar');
  for (let i = 0; i < 10; i++) bots.addBot();
  const st = g.start();
  check(st.ok, 'start failed ' + JSON.stringify(st));
  let t = 0, meetings = 0, sabs = 0;
  const dt = 1 / 30;
  while (g.phase !== 'ended' && t < 60 * 15) {
    g.tick(dt); bots.update(dt);
    for (const e of g.drain()) { if (e.type === 'meeting') meetings++; if (e.type === 'sabotage') sabs++; }
    t += dt;
  }
  const r = g.result;
  console.log(`game ${run} ${mode}: ${r ? r.winner + ' by ' + r.reason : 'NO END'} after ${t.toFixed(0)}s, meetings=${meetings}, sabotages=${sabs}`);
  check(r, 'game did not end');
  if (r) results[r.reason] = (results[r.reason] || 0) + 1;
  // the view must never leak roles to crew
  const crew = [...g.players.values()].find(p => p.role === 'crew');
  g.phase = 'playing';
  const v = g.viewFor(crew.id);
  check(mode === 'hns' || v.players.every(p => p.id === crew.id || p.role === null), 'role leak');
}
console.log('end reasons:', results);
console.log(fail ? `${fail} checks failed` : 'ALL OK');
process.exit(fail ? 1 : 0);
