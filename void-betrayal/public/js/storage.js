/* =====================================================================
 * VOID BETRAYAL - storage.js
 * Profile persistence. Today: LocalStorage. The Store object is the only
 * place that reads/writes, so swapping it for a REST/DB backend later only
 * means changing load()/save().
 * ===================================================================== */
'use strict';
const Store = (() => {
  const KEY = 'voidBetrayal.profile.v1';
  const rid = (n, chars) => Array.from({ length: n }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  const ADJ = ['Swift', 'Silent', 'Cosmic', 'Lunar', 'Nova', 'Shadow', 'Solar', 'Astro'];
  const NOUN = ['Fox', 'Comet', 'Pilot', 'Ghost', 'Orbit', 'Raven', 'Star', 'Drift'];

  function fresh() {
    const name = ADJ[Math.random() * ADJ.length | 0] + NOUN[Math.random() * NOUN.length | 0];
    return {
      name, friendCode: name.toLowerCase().slice(0, 8) + '#' + rid(4, '0123456789'),
      accountId: rid(8, '0123456789abcdef') + '-' + rid(4, '0123456789abcdef'), supportId: rid(12, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'),
      level: 1, xp: 0, coins: 300,
      color: 'crimson', hat: 'none', skin: 'none', visor: 'cyan', pet: 'none',
      owned: ['none', 'cyan', 'cap', 'orb'], redeemed: [], friends: [], newsSeen: 0,
      stats: { gamesStarted: 0, gamesFinished: 0, crewWins: 0, traitorWins: 0, kills: 0, tasks: 0, allTasks: 0, reports: 0, emergencies: 0, timesTraitor: 0, timesCrew: 0, murdered: 0, ejected: 0, sabFixed: 0, hnsSurvived: 0 },
      settings: { lang: 'ar', control: 'joystick', joySize: 1, sfx: 0.7, music: 0.4, censor: true, invites: true, colorblind: false, shake: true, quality: 'high' }
    };
  }
  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY));
      if (raw && raw.accountId) {
        const f = fresh();
        raw.stats = Object.assign(f.stats, raw.stats); raw.settings = Object.assign(f.settings, raw.settings);
        return Object.assign(f, raw);
      }
    } catch (e) { /* corrupted: start fresh */ }
    return fresh();
  }
  let profile = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch (e) { /* storage full / private mode */ } }
  save();

  const xpNeeded = (lvl) => 100 + (lvl - 1) * 50;
  function addXp(x) {
    profile.xp += x; let ups = 0;
    while (profile.xp >= xpNeeded(profile.level)) { profile.xp -= xpNeeded(profile.level); profile.level++; ups++; }
    return ups;
  }

  // Gift codes for REDEEM REWARD (case-insensitive)
  const CODES = {
    VOID2026: { coins: 500 }, WELCOME: { coins: 200 }, ARABIC: { item: 'keffiyeh' }, STARFALL: { item: 'starsuit' },
    NEONPET: { item: 'jelly' }, HALO: { item: 'halo' }
  };
  function redeem(code) {
    code = String(code || '').trim().toUpperCase();
    const r = CODES[code];
    if (!r || profile.redeemed.includes(code)) return null;
    profile.redeemed.push(code);
    if (r.coins) profile.coins += r.coins;
    if (r.item && !profile.owned.includes(r.item)) profile.owned.push(r.item);
    save();
    return r;
  }

  /** Apply the result of a finished game to the profile. Returns {coins, xp, levelUps}. */
  function applyGame(end, mode) {
    const s = profile.stats, st = end.stats || {};
    s.gamesFinished++;
    if (end.role === 'traitor') s.timesTraitor++; else s.timesCrew++;
    if (end.won) { if (end.role === 'traitor') s.traitorWins++; else s.crewWins++; }
    if (mode === 'hns' && end.won && end.role !== 'traitor') s.hnsSurvived++;
    ['kills', 'tasks', 'reports', 'emergencies', 'murdered', 'ejected', 'sabFixed'].forEach(k => (s[k] += st[k] || 0));
    const coins = 15 + (st.tasks || 0) * 8 + (st.kills || 0) * 12 + (end.won ? 40 : 0);
    const xp = 20 + (st.tasks || 0) * 6 + (st.kills || 0) * 8 + (end.won ? 35 : 0);
    profile.coins += coins;
    const levelUps = addXp(xp);
    save();
    return { coins, xp, levelUps };
  }

  return {
    get p() { return profile; }, save, redeem, applyGame, xpNeeded,
    reset() { localStorage.removeItem(KEY); profile = fresh(); save(); }
  };
})();
