/* =====================================================================
 * VOID BETRAYAL - shared/map.js
 * Station layout "Aurora Station" (original design), collisions, doors,
 * vents, task spots, sabotage points and A* pathfinding.
 * Works in the browser (window.VBMap) and in Node (require).
 * ===================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VBMap = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const W = 3600, H = 2550;

  // ---------- Rooms ----------
  const ROOMS = [
    { id: 'command', ar: 'جسر القيادة', en: 'Command Deck', x: 1250, y: 100, w: 900, h: 650, c: '#232c55' },
    { id: 'hydro', ar: 'المزرعة المائية', en: 'Hydroponics', x: 300, y: 150, w: 550, h: 500, c: '#1d4536' },
    { id: 'turret', ar: 'برج الدفاع', en: 'Turret Bay', x: 2550, y: 150, w: 500, h: 500, c: '#4b2632' },
    { id: 'reactor', ar: 'المفاعل', en: 'Core Reactor', x: 50, y: 850, w: 450, h: 500, c: '#33285e' },
    { id: 'security', ar: 'مركز الأمن', en: 'Security Hub', x: 650, y: 900, w: 400, h: 350, c: '#263449' },
    { id: 'medlab', ar: 'المختبر الطبي', en: 'Med Lab', x: 1200, y: 950, w: 400, h: 400, c: '#1f4952' },
    { id: 'data', ar: 'مركز البيانات', en: 'Data Center', x: 1950, y: 950, w: 400, h: 400, c: '#352d55' },
    { id: 'life', ar: 'دعم الحياة', en: 'Life Support', x: 2550, y: 850, w: 400, h: 350, c: '#1e4545' },
    { id: 'observ', ar: 'المرصد', en: 'Observatory', x: 3200, y: 800, w: 350, h: 550, c: '#22305e' },
    { id: 'cryo', ar: 'غرفة التبريد', en: 'Cryo Bay', x: 300, y: 1550, w: 550, h: 450, c: '#1f3e5c' },
    { id: 'power', ar: 'شبكة الطاقة', en: 'Power Grid', x: 1100, y: 1550, w: 450, h: 450, c: '#4a3d1e' },
    { id: 'cargo', ar: 'مخزن الشحن', en: 'Cargo Hold', x: 1750, y: 1550, w: 600, h: 500, c: '#363634' },
    { id: 'shields', ar: 'الدروع', en: 'Shield Control', x: 2600, y: 1550, w: 450, h: 450, c: '#21425e' },
    { id: 'comms', ar: 'الاتصالات', en: 'Comms Array', x: 2000, y: 2200, w: 450, h: 300, c: '#352749' }
  ];

  // ---------- Corridors (a/b = rooms they connect; a door is put at each room end) ----------
  const CORRIDORS = [
    { x: 840, y: 300, w: 420, h: 150, a: 'hydro', b: 'command' },
    { x: 2140, y: 300, w: 420, h: 150, a: 'command', b: 'turret' },
    { x: 380, y: 640, w: 150, h: 220, a: 'hydro', b: 'reactor' },
    { x: 380, y: 1340, w: 150, h: 220, a: 'reactor', b: 'cryo' },
    { x: 490, y: 1000, w: 170, h: 150, a: 'reactor', b: 'security' },
    { x: 1040, y: 1050, w: 170, h: 150, a: 'security', b: 'medlab' },
    { x: 1650, y: 740, w: 150, h: 820, a: 'command', b: 'cargo' },   // central spine
    { x: 1590, y: 1075, w: 70, h: 150, a: 'medlab', b: null },
    { x: 1790, y: 1075, w: 170, h: 150, a: null, b: 'data' },
    { x: 2340, y: 1000, w: 220, h: 150, a: 'data', b: 'life' },
    { x: 2650, y: 640, w: 150, h: 220, a: 'turret', b: 'life' },
    { x: 2940, y: 950, w: 270, h: 150, a: 'life', b: 'observ' },
    { x: 3300, y: 1340, w: 150, h: 410, a: 'observ', b: null },
    { x: 3040, y: 1600, w: 410, h: 150, a: 'shields', b: null },
    { x: 2340, y: 1700, w: 270, h: 150, a: 'cargo', b: 'shields' },
    { x: 1540, y: 1700, w: 220, h: 150, a: 'power', b: 'cargo' },
    { x: 840, y: 1700, w: 270, h: 150, a: 'cryo', b: 'power' },
    { x: 2100, y: 2040, w: 150, h: 170, a: 'cargo', b: 'comms' }
  ];

  // ---------- Vents (links = ids reachable from this vent) ----------
  const VENTS = [
    { id: 'v_reactor', x: 150, y: 1150, links: ['v_hydro', 'v_cryo'] },
    { id: 'v_hydro', x: 380, y: 230, links: ['v_reactor'] },
    { id: 'v_cryo', x: 380, y: 1930, links: ['v_reactor'] },
    { id: 'v_sec', x: 730, y: 1180, links: ['v_med', 'v_power'] },
    { id: 'v_med', x: 1260, y: 1290, links: ['v_sec', 'v_power'] },
    { id: 'v_power', x: 1170, y: 1930, links: ['v_sec', 'v_med'] },
    { id: 'v_cmd', x: 1330, y: 680, links: ['v_data'] },
    { id: 'v_data', x: 2290, y: 1020, links: ['v_cmd'] },
    { id: 'v_turret', x: 2980, y: 230, links: ['v_observ'] },
    { id: 'v_observ', x: 3480, y: 880, links: ['v_turret'] },
    { id: 'v_life', x: 2880, y: 1130, links: ['v_shields', 'v_comms'] },
    { id: 'v_shields', x: 2680, y: 1930, links: ['v_life', 'v_comms'] },
    { id: 'v_comms', x: 2390, y: 2440, links: ['v_life', 'v_shields'] }
  ];

  // ---------- Tasks (each one is a list of steps; a step = a minigame at a spot) ----------
  const TASKS = [
    { id: 'wires_power', steps: [{ type: 'wires', x: 1500, y: 1590 }] },
    { id: 'wires_hydro', steps: [{ type: 'wires', x: 800, y: 190 }] },
    { id: 'wires_data', steps: [{ type: 'wires', x: 2310, y: 1310 }] },
    { id: 'wires_sec', steps: [{ type: 'wires', x: 1010, y: 940 }] },
    { id: 'swipe', steps: [{ type: 'swipe', x: 2150, y: 990 }] },
    { id: 'transfer_a', steps: [{ type: 'download', x: 800, y: 610 }, { type: 'upload', x: 2300, y: 2240 }] },
    { id: 'transfer_b', steps: [{ type: 'download', x: 3510, y: 1310 }, { type: 'upload', x: 2300, y: 2240 }] },
    { id: 'asteroids', steps: [{ type: 'asteroids', x: 2800, y: 190 }] },
    { id: 'scan', steps: [{ type: 'scan', x: 1400, y: 1290 }] },
    { id: 'fuel', steps: [{ type: 'fuelfill', x: 1800, y: 2010 }, { type: 'fuelpour', x: 90, y: 900 }, { type: 'fuelfill', x: 1800, y: 2010 }, { type: 'fuelpour', x: 340, y: 1590 }] },
    { id: 'manifold', steps: [{ type: 'manifold', x: 460, y: 890 }] },
    { id: 'garbage_life', steps: [{ type: 'garbage', x: 2590, y: 1160 }] },
    { id: 'garbage_cargo', steps: [{ type: 'garbage', x: 2310, y: 2010 }] },
    { id: 'align', steps: [{ type: 'align', x: 340, y: 1960 }] },
    { id: 'chart', steps: [{ type: 'chart', x: 3510, y: 1060 }] },
    { id: 'shields', steps: [{ type: 'shields', x: 3010, y: 1960 }] }
  ];

  // ---------- Sabotage repair spots ----------
  const SABOTAGE = {
    reactor: { A: { x: 90, y: 880 }, B: { x: 90, y: 1320 } },
    o2: { A: { x: 2910, y: 880 }, B: { x: 1990, y: 1320 } },
    lights: { A: { x: 1140, y: 1590 } },
    comms: { A: { x: 2040, y: 2460 } }
  };
  const DOOR_ROOMS = ['command', 'hydro', 'medlab', 'security', 'power', 'cargo', 'cryo', 'data'];

  const BUTTON = { x: 1700, y: 420 };        // emergency button
  const ADMIN = { x: 2150, y: 1150 };        // admin holo-table (room counts)
  const CAMS_CONSOLE = { x: 850, y: 930 };   // security monitors
  const CAMS = [                             // points the cameras look at
    { x: 1725, y: 1150, ar: 'الممر الرئيسي', en: 'Main Spine' },
    { x: 1050, y: 375, ar: 'ممر المزرعة', en: 'Hydro Hall' },
    { x: 2050, y: 1800, ar: 'مخزن الشحن', en: 'Cargo Hold' },
    { x: 3075, y: 1025, ar: 'ممر المرصد', en: 'Observatory Hall' }
  ];

  // Decorations (visual only, not solid)
  const DECOR = [
    { t: 'circle', x: 1700, y: 420, r: 110, c: '#3b4785' }, { t: 'circle', x: 1450, y: 250, r: 55, c: '#2e3a70' },
    { t: 'circle', x: 1950, y: 250, r: 55, c: '#2e3a70' }, { t: 'circle', x: 1450, y: 600, r: 55, c: '#2e3a70' },
    { t: 'circle', x: 1950, y: 600, r: 55, c: '#2e3a70' }, { t: 'rect', x: 1550, y: 110, w: 300, h: 30, c: '#4f6bd8' },
    { t: 'rect', x: 380, y: 300, w: 90, h: 280, c: '#2f7a4e' }, { t: 'rect', x: 530, y: 300, w: 90, h: 280, c: '#2f7a4e' },
    { t: 'rect', x: 680, y: 300, w: 90, h: 280, c: '#2f7a4e' },
    { t: 'circle', x: 270, y: 1100, r: 95, c: '#6a4fd8', glow: true },
    { t: 'rect', x: 700, y: 905, w: 300, h: 40, c: '#3d6ea5' },
    { t: 'rect', x: 1240, y: 1000, w: 100, h: 160, c: '#c9dce6' }, { t: 'rect', x: 1460, y: 1000, w: 100, h: 160, c: '#c9dce6' },
    { t: 'rect', x: 2060, y: 1090, w: 180, h: 120, c: '#4c3f8a', glow: true },
    { t: 'circle', x: 2650, y: 950, r: 40, c: '#3c8a8a' }, { t: 'circle', x: 2760, y: 950, r: 40, c: '#3c8a8a' },
    { t: 'rect', x: 3490, y: 860, w: 50, h: 440, c: '#0b0f2a' },
    { t: 'rect', x: 340, y: 1600, w: 70, h: 120, c: '#8fd0f0' }, { t: 'rect', x: 450, y: 1600, w: 70, h: 120, c: '#8fd0f0' },
    { t: 'rect', x: 560, y: 1600, w: 70, h: 120, c: '#8fd0f0' }, { t: 'rect', x: 670, y: 1600, w: 70, h: 120, c: '#8fd0f0' },
    { t: 'rect', x: 1230, y: 1700, w: 70, h: 200, c: '#8a7030' }, { t: 'rect', x: 1350, y: 1700, w: 70, h: 200, c: '#8a7030' },
    { t: 'rect', x: 1900, y: 1650, w: 120, h: 120, c: '#6b5a3a', crate: true }, { t: 'rect', x: 2040, y: 1680, w: 90, h: 90, c: '#7b6a48', crate: true },
    { t: 'rect', x: 1950, y: 1820, w: 150, h: 110, c: '#5d5038', crate: true }, { t: 'rect', x: 2160, y: 1850, w: 100, h: 100, c: '#6b5a3a', crate: true },
    { t: 'circle', x: 2825, y: 1775, r: 80, c: '#3d8bd6', glow: true },
    { t: 'circle', x: 2225, y: 2340, r: 70, c: '#6a5094' },
    { t: 'circle', x: 2800, y: 400, r: 85, c: '#7a3a4b' }
  ];

  // ---------- Helpers ----------
  function inRect(r, x, y) { return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function mirrorDef(def) {
    const mx = (o) => { if ('w' in o) o.x = W - o.x - o.w; else o.x = W - o.x; };
    ['rooms', 'corridors', 'vents', 'decor', 'cams'].forEach(k => def[k].forEach(mx));
    def.tasks.forEach(t => t.steps.forEach(mx));
    Object.values(def.sabotage).forEach(s => Object.values(s).forEach(mx));
    [def.button, def.admin, def.camsConsole].forEach(mx);
    return def;
  }

  class StationMap {
    constructor(id, mirrored) {
      let def = clone({ rooms: ROOMS, corridors: CORRIDORS, vents: VENTS, tasks: TASKS, sabotage: SABOTAGE, decor: DECOR, cams: CAMS, button: BUTTON, admin: ADMIN, camsConsole: CAMS_CONSOLE });
      if (mirrored) def = mirrorDef(def);
      Object.assign(this, def);
      this.id = id; this.w = W; this.h = H; this.doorRooms = DOOR_ROOMS;
      this.areas = this.rooms.concat(this.corridors);
      this.roomById = {}; this.rooms.forEach(r => (this.roomById[r.id] = r));
      this.ventById = {}; this.vents.forEach(v => (this.ventById[v.id] = v));
      this.taskById = {}; this.tasks.forEach(t => (this.taskById[t.id] = t));
      this.doors = [];
      for (const c of this.corridors) {
        for (const rid of [c.a, c.b]) {
          if (!rid) continue;
          const r = this.roomById[rid], D = 24, horiz = c.w > c.h;
          if (horiz) {
            const left = r.x > c.x; // room is on the right side of the corridor
            this.doors.push({ room: rid, x: left ? r.x - D : r.x + r.w, y: c.y, w: D, h: c.h });
          } else {
            const above = r.y > c.y; // room is below
            this.doors.push({ room: rid, x: c.x, y: above ? r.y - D : r.y + r.h, w: c.w, h: D });
          }
        }
      }
      this._nav = null;
    }

    /** Is a single point walkable? closed = {roomId: secondsLeft} for locked doors. */
    isOpen(x, y, closed) {
      let ok = false;
      for (let i = 0; i < this.areas.length; i++) if (inRect(this.areas[i], x, y)) { ok = true; break; }
      if (!ok) return false;
      if (closed) for (const d of this.doors) if (closed[d.room] > 0 && inRect(d, x, y)) return false;
      return true;
    }
    /** Can a circle of radius r stand at x,y? */
    canStand(x, y, r, closed) {
      if (!this.isOpen(x, y, closed)) return false;
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        if (!this.isOpen(x + Math.cos(a) * r, y + Math.sin(a) * r, closed)) return false;
      }
      return true;
    }
    /** Move with sliding along walls. */
    move(x, y, dx, dy, r, closed) {
      if (!this.canStand(x, y, r, closed)) closed = null; // stuck in a door: let them walk out
      let nx = x + dx, ny = y + dy;
      if (this.canStand(nx, y, r, closed)) x = nx;
      if (this.canStand(x, ny, r, closed)) y = ny;
      return { x, y };
    }
    roomAt(x, y) { for (const r of this.rooms) if (inRect(r, x, y)) return r.id; return null; }
    /** Line of sight between two points (walls + closed doors block it). */
    los(x1, y1, x2, y2, closed) {
      const d = Math.hypot(x2 - x1, y2 - y1), n = Math.ceil(d / 14);
      for (let i = 1; i < n; i++) {
        const t = i / n;
        if (!this.isOpen(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, closed)) return false;
      }
      return true;
    }
    /** Can a body of radius r walk in a straight line from 1 to 2? (3 parallel lines) */
    clear(x1, y1, x2, y2, r, closed) {
      const d = Math.hypot(x2 - x1, y2 - y1) || 1, nx = -(y2 - y1) / d * r, ny = (x2 - x1) / d * r;
      return this.los(x1, y1, x2, y2, closed) && this.los(x1 + nx, y1 + ny, x2 + nx, y2 + ny, closed) && this.los(x1 - nx, y1 - ny, x2 - nx, y2 - ny, closed);
    }
    /** Ray length from (x,y) at angle a up to max (used for fog of war). */
    ray(x, y, a, max, closed, step) {
      const cx = Math.cos(a), cy = Math.sin(a);
      let d = 0;
      step = step || 10;
      while (d < max) {
        const nd = d + step;
        if (!this.isOpen(x + cx * nd, y + cy * nd, closed)) {
          // refine
          let lo = d, hi = nd;
          for (let k = 0; k < 4; k++) { const m = (lo + hi) / 2; if (this.isOpen(x + cx * m, y + cy * m, closed)) lo = m; else hi = m; }
          return lo + 6; // a bit into the wall so walls are lit
        }
        d = nd;
      }
      return max;
    }

    // ---------- A* pathfinding on a grid ----------
    nav() {
      if (this._nav) return this._nav;
      const cell = 30, cols = Math.ceil(W / cell), rows = Math.ceil(H / cell), grid = new Uint8Array(cols * rows);
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++)
        grid[j * cols + i] = this.canStand(i * cell + cell / 2, j * cell + cell / 2, 24) ? 1 : 0;
      this._nav = { cell, cols, rows, grid };
      return this._nav;
    }
    nearestCell(x, y) {
      const n = this.nav();
      let ci = Math.floor(x / n.cell), cj = Math.floor(y / n.cell);
      for (let rad = 0; rad < 8; rad++)
        for (let dj = -rad; dj <= rad; dj++) for (let di = -rad; di <= rad; di++) {
          const i = ci + di, j = cj + dj;
          if (i >= 0 && j >= 0 && i < n.cols && j < n.rows && n.grid[j * n.cols + i]) return j * n.cols + i;
        }
      return -1;
    }
    findPath(ax, ay, bx, by) {
      const n = this.nav(), s = this.nearestCell(ax, ay), g = this.nearestCell(bx, by);
      if (s < 0 || g < 0) return null;
      const cols = n.cols, size = n.grid.length;
      const gs = new Float32Array(size).fill(1e9), from = new Int32Array(size).fill(-1), closed = new Uint8Array(size);
      const heap = [];
      const gx = g % cols, gy = (g / cols) | 0;
      const h = (k) => { const dx = Math.abs(k % cols - gx), dy = Math.abs(((k / cols) | 0) - gy); return dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy); };
      const push = (k, f) => { heap.push([f, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
      const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
      gs[s] = 0; push(s, h(s));
      const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
      while (heap.length) {
        const [, k] = pop();
        if (closed[k]) continue;
        if (k === g) break;
        closed[k] = 1;
        const x = k % cols, y = (k / cols) | 0;
        for (const [dx, dy, c] of DIRS) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= n.rows) continue;
          const nk = ny * cols + nx;
          if (!n.grid[nk] || closed[nk]) continue;
          if (dx && dy && (!n.grid[y * cols + nx] || !n.grid[ny * cols + x])) continue; // no corner cutting
          const ng = gs[k] + c;
          if (ng < gs[nk]) { gs[nk] = ng; from[nk] = k; push(nk, ng + h(nk)); }
        }
      }
      if (s !== g && from[g] < 0) return null;
      const path = [];
      for (let k = g; k !== -1 && k !== s; k = from[k]) path.push({ x: (k % cols) * n.cell + n.cell / 2, y: ((k / cols) | 0) * n.cell + n.cell / 2 });
      path.reverse();
      path.push({ x: bx, y: by });
      return path;
    }
  }

  // ---------- Pre-game dropship (coordinates = pixels of assets/lobby_bg.png, from blender/make_assets.py) ----------
  const LOBBY = {"w": 1600, "h": 1100, "rects": [{"x": 411.9, "y": 381.9, "w": 776.1999999999999, "h": 507.30000000000007}, {"x": 95.5, "y": 685.5, "w": 310.5, "h": 203.70000000000005}, {"x": 1194.0, "y": 685.5, "w": 310.5, "h": 203.70000000000005}], "obstacles": [{"x": 334.3, "y": 789.3, "r": 88.8}, {"x": 1277.6, "y": 765.4, "r": 96.2}, {"x": 274.6, "y": 613.6, "r": 55.5}, {"x": 585.1, "y": 565.6, "r": 62}, {"x": 1026.9, "y": 557.6, "r": 62}], "laptop": {"x": 585.1, "y": 565.6}, "console": {"x": 1026.9, "y": 557.6}, "spawn": {"x": 800.0, "y": 661.5}, "unit": 119.4, "scale": 1.45};
  class LobbyMap {
    constructor(d) { Object.assign(this, d); }
    isOpen(x, y) {
      if (!this.rects.some(r => inRect(r, x, y))) return false;
      for (const o of this.obstacles) if (Math.hypot(x - o.x, (y - o.y) * 1.4) < o.r) return false;
      return true;
    }
    randomPoint() {
      for (let i = 0; i < 50; i++) {
        const r = this.rects[Math.random() * this.rects.length | 0], x = r.x + Math.random() * r.w, y = r.y + Math.random() * r.h;
        if (this.canStand(x, y, 30)) return { x, y };
      }
      return { x: this.spawn.x, y: this.spawn.y };
    }
  }
  LobbyMap.prototype.canStand = StationMap.prototype.canStand;
  LobbyMap.prototype.move = StationMap.prototype.move;
  const lobby = new LobbyMap(LOBBY);

  const LIST = [
    { id: 'aurora', ar: 'محطة أورورا', en: 'Aurora Station', icon: '🛰️' },
    { id: 'aurora_m', ar: 'أورورا المعكوسة', en: 'Aurora Mirror', icon: '🪞' }
  ];
  const cache = {};
  function get(id) {
    if (!LIST.find(m => m.id === id)) id = 'aurora';
    if (!cache[id]) cache[id] = new StationMap(id, id === 'aurora_m');
    return cache[id];
  }

  return { get, list: LIST, W, H, lobby };
});
