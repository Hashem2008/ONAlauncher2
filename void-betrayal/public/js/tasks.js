/* =====================================================================
 * VOID BETRAYAL - tasks.js
 * Interactive minigames shown in a pop-up. Each one is a small canvas
 * game that works with mouse and touch (Pointer Events).
 *   Tasks.open(type, { onDone, onClose, data })
 * Task types: wires, swipe, download, upload, asteroids, scan, fuelfill,
 *   fuelpour, manifold, garbage, align, chart, shields
 * Repair types: fix_reactor, fix_o2, fix_lights, fix_comms
 * ===================================================================== */
'use strict';
const Tasks = (() => {
  let cur = null; // { type, raf, cleanup, opts }
  const TITLES = {
    wires: { ar: 'إصلاح الأسلاك', en: 'Fix Wiring' }, swipe: { ar: 'تمرير البطاقة', en: 'Swipe Card' },
    download: { ar: 'تنزيل البيانات', en: 'Download Data' }, upload: { ar: 'رفع البيانات', en: 'Upload Data' },
    asteroids: { ar: 'تدمير النيازك', en: 'Clear Asteroids' }, scan: { ar: 'الفحص الطبي', en: 'Submit Scan' },
    fuelfill: { ar: 'تعبئة الوقود', en: 'Fill Fuel Can' }, fuelpour: { ar: 'تزويد المحرك بالوقود', en: 'Fuel Engine' },
    manifold: { ar: 'فتح الصمامات', en: 'Unlock Manifolds' }, garbage: { ar: 'إفراغ النفايات', en: 'Empty Garbage' },
    align: { ar: 'محاذاة مخرج المحرك', en: 'Align Engine Output' }, chart: { ar: 'رسم المسار', en: 'Chart Course' },
    shields: { ar: 'تجهيز الدروع', en: 'Prime Shields' },
    fix_reactor: { ar: 'إيقاف انصهار المفاعل', en: 'Stop Reactor Meltdown' }, fix_o2: { ar: 'استعادة الأكسجين', en: 'Restore Oxygen' },
    fix_lights: { ar: 'إصلاح الأضواء', en: 'Fix Lights' }, fix_comms: { ar: 'إصلاح الاتصالات', en: 'Fix Comms' }
  };
  const title = (type) => (TITLES[type] || { ar: type, en: type })[LANG] || type;

  // ---------- modal scaffolding ----------
  function shell(type) {
    const m = document.getElementById('task-modal');
    m.innerHTML = '';
    m.classList.remove('hidden');
    const panel = el('div', 'task-panel');
    const head = el('div', 'task-head');
    head.append(el('div', 'task-title', title(type)));
    const x = el('button', 'icon-btn close-x', '✕'); x.onclick = () => close();
    head.append(x);
    const hint = el('div', 'task-hint', '');
    const body = el('div', 'task-body');
    panel.append(head, body, hint);
    m.append(panel);
    return { panel, body, hint };
  }
  function el(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  /** Responsive canvas with logical size W x H and pointer helpers. */
  function canvas(body, W, H) {
    const cv = el('canvas', 'task-canvas');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * dpr; cv.height = H * dpr;
    body.append(cv);
    const c = cv.getContext('2d'); c.scale(dpr, dpr);
    const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
    cv.style.touchAction = 'none';
    return { cv, c, pos, W, H };
  }
  function loop(fn) {
    let last = performance.now();
    const f = (now) => { const dt = Math.min(0.05, (now - last) / 1000); last = now; fn(dt, now / 1000); if (cur) cur.raf = requestAnimationFrame(f); };
    cur.raf = requestAnimationFrame(f);
  }
  function finish(delay) {
    const o = cur && cur.opts;
    if (!o || cur.finished) return;
    cur.finished = true;
    Sfx.play('task');
    setTimeout(() => { if (cur && cur.opts === o) { close(true); o.onDone && o.onDone(); } }, delay == null ? 450 : delay);
  }
  function close(done) {
    if (!cur) return;
    cancelAnimationFrame(cur.raf);
    cur.cleanup && cur.cleanup(done);
    const o = cur.opts;
    cur = null;
    const m = document.getElementById('task-modal');
    m.classList.add('hidden'); m.innerHTML = '';
    if (!done && o.onClose) o.onClose();
  }
  function bg(c, W, H, col) {
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, col || '#1b2040'); g.addColorStop(1, '#0c0f22');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(120,140,255,0.08)'; c.lineWidth = 1;
    for (let x = 0; x < W; x += 20) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
    for (let y = 0; y < H; y += 20) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); }
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // ---------- the minigames ----------
  const G = {};

  G.wires = ({ body, hint }) => {
    hint.textContent = t('wiresHint');
    const { cv, c, pos, W, H } = canvas(body, 440, 380);
    const COLS = ['#ff3b4f', '#2f7bff', '#ffd23f', '#ff5fd2'];
    const ys = [70, 150, 230, 310], right = shuffle([0, 1, 2, 3]);
    const done = [false, false, false, false];
    let drag = null;
    cv.onpointerdown = (e) => { const p = pos(e); ys.forEach((y, i) => { if (!done[i] && Math.hypot(p.x - 50, p.y - y) < 30) { drag = { i, x: p.x, y: p.y }; cv.setPointerCapture(e.pointerId); } }); };
    cv.onpointermove = (e) => { if (drag) Object.assign(drag, pos(e)); };
    cv.onpointerup = () => {
      if (!drag) return;
      const j = right.indexOf(drag.i);
      if (Math.hypot(drag.x - 390, drag.y - ys[j]) < 34) { done[drag.i] = true; Sfx.play('taskStep'); if (done.every(Boolean)) finish(); }
      drag = null;
    };
    loop(() => {
      bg(c, W, H, '#2a2433');
      c.fillStyle = '#3a3346'; c.fillRect(20, 20, 60, 340); c.fillRect(360, 20, 60, 340);
      const wire = (x1, y1, x2, y2, col) => { c.strokeStyle = '#000'; c.lineWidth = 16; c.lineCap = 'round'; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); c.strokeStyle = col; c.lineWidth = 11; c.stroke(); };
      ys.forEach((y, i) => {
        c.fillStyle = COLS[i]; c.fillRect(20, y - 10, 34, 20);
        c.fillStyle = COLS[right[i]]; c.fillRect(386, y - 10, 34, 20);
        c.fillStyle = done[right[i]] ? '#ffe066' : '#333'; c.beginPath(); c.arc(410, y - 22, 5, 0, 7); c.fill();
      });
      ys.forEach((y, i) => { if (done[i]) wire(54, y, 386, ys[right.indexOf(i)], COLS[i]); });
      if (drag) wire(54, ys[drag.i], drag.x, drag.y, COLS[drag.i]);
    });
  };

  G.swipe = ({ body, hint }) => {
    hint.textContent = t('swipeCard');
    const { cv, c, pos, W, H } = canvas(body, 440, 340);
    let state = 'wallet', card = { x: 150, y: 250 }, t0 = 0, msg = t('swipeCard'), msgCol = '#9ff2c8', dragging = false;
    cv.onpointerdown = (e) => {
      const p = pos(e);
      if (state === 'wallet' && p.y > 200) { state = 'ready'; card = { x: 70, y: 120 }; Sfx.play('click'); return; }
      if (state === 'ready' && Math.abs(p.x - card.x) < 70 && Math.abs(p.y - card.y) < 50) { dragging = true; t0 = performance.now(); cv.setPointerCapture(e.pointerId); }
    };
    cv.onpointermove = (e) => { if (dragging) card.x = Math.max(70, Math.min(380, pos(e).x)); };
    cv.onpointerup = () => {
      if (!dragging) return;
      dragging = false;
      const dt = (performance.now() - t0) / 1000;
      if (card.x < 360) { msg = t('tooSlow'); msgCol = '#ff6b6b'; Sfx.play('error'); }
      else if (dt < 0.55) { msg = t('tooFast'); msgCol = '#ff6b6b'; Sfx.play('error'); }
      else if (dt > 1.6) { msg = t('tooSlow'); msgCol = '#ff6b6b'; Sfx.play('error'); }
      else { msg = t('accepted'); msgCol = '#6dff8e'; Sfx.play('swipe'); finish(700); }
      card.x = 70;
    };
    loop(() => {
      bg(c, W, H, '#263046');
      c.fillStyle = '#0d1a14'; rr(c, 40, 20, 360, 40, 6); c.fill();
      c.fillStyle = msgCol; c.font = 'bold 18px system-ui'; c.textAlign = 'center'; c.fillText(msg, 220, 47);
      c.fillStyle = '#556'; c.fillRect(20, 95, 400, 10); c.fillRect(20, 145, 400, 10);
      if (state === 'wallet') { c.fillStyle = '#5a3d2b'; rr(c, 90, 210, 260, 110, 12); c.fill(); }
      c.fillStyle = '#e8f0ff'; rr(c, card.x - 60, card.y - 38, 120, 76, 8); c.fill();
      c.fillStyle = '#2f6bff'; c.fillRect(card.x - 60, card.y - 20, 120, 12);
      c.fillStyle = '#444'; c.font = '11px system-ui'; c.fillText('VOID CREW ID', card.x, card.y + 22);
      if (state === 'wallet') { c.fillStyle = '#6b4a35'; rr(c, 90, 270, 260, 50, 12); c.fill(); }
    });
  };

  G.download = G.upload = ({ body, hint }, type) => {
    const { cv, c, W, H } = canvas(body, 440, 300);
    let p = -1, files = [];
    hint.textContent = t(type);
    const btn = el('button', 'btn primary', t(type));
    btn.onclick = () => { if (p < 0) { p = 0; btn.disabled = true; Sfx.play('beep'); } };
    body.append(btn);
    loop((dt, now) => {
      bg(c, W, H);
      const folder = (x, label) => { c.fillStyle = '#ffd23f'; rr(c, x - 45, 60, 90, 70, 6); c.fill(); c.fillStyle = '#e8b820'; c.fillRect(x - 45, 60, 35, 12); c.fillStyle = '#ccd'; c.font = '13px system-ui'; c.textAlign = 'center'; c.fillText(label, x, 150); };
      folder(90, type === 'download' ? 'STATION' : 'TABLET'); folder(350, type === 'download' ? 'TABLET' : 'VOID-NET');
      if (p >= 0 && p < 1) {
        p += dt / 6;
        if (Math.random() < 0.12) files.push({ x: 120, y: 95 });
        if (p >= 1) { p = 1; finish(); }
      }
      files.forEach(f => (f.x += 220 * dt)); files = files.filter(f => f.x < 330);
      files.forEach(f => { c.fillStyle = '#fff'; c.fillRect(f.x, f.y - 10 + Math.sin(f.x / 20) * 12, 14, 18); });
      c.fillStyle = '#223'; rr(c, 40, 200, 360, 26, 13); c.fill();
      c.fillStyle = '#6dff8e'; rr(c, 40, 200, 360 * Math.max(0, p), 26, 13); c.fill();
      c.fillStyle = '#fff'; c.font = 'bold 14px system-ui'; c.fillText(Math.round(Math.max(0, p) * 100) + '%', 220, 250);
      if (p >= 0 && p < 1) c.fillText(['.', '..', '...'][Math.floor(now * 3) % 3], 220, 275);
    });
  };

  G.asteroids = ({ body, hint }) => {
    const { cv, c, pos, W, H } = canvas(body, 440, 400);
    let rocks = [], hits = 0, shots = [], aim = { x: 220, y: 200 };
    hint.textContent = t('asteroidsHint', 0);
    cv.onpointermove = (e) => (aim = pos(e));
    cv.onpointerdown = (e) => {
      const p = pos(e); aim = p; Sfx.play('shoot'); shots.push({ x: p.x, y: p.y, life: 0.15 });
      for (const r of rocks) if (!r.dead && Math.hypot(r.x - p.x, r.y - p.y) < r.r + 8) { r.dead = 0.3; hits++; Sfx.play('boom'); hint.textContent = t('asteroidsHint', hits); if (hits >= 20) finish(); break; }
    };
    loop((dt, now) => {
      c.fillStyle = '#05061a'; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 40; i++) { c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect((i * 97 + now * 20) % W, (i * 53) % H, 2, 2); }
      if (rocks.filter(r => !r.dead).length < 5 && Math.random() < 0.05) rocks.push({ x: W + 30, y: 30 + Math.random() * (H - 60), vx: -(60 + Math.random() * 110), vy: (Math.random() - 0.5) * 60, r: 16 + Math.random() * 14, rot: 0 });
      rocks.forEach(r => { if (r.dead) { r.dead -= dt; } else { r.x += r.vx * dt; r.y += r.vy * dt; r.rot += dt; } });
      rocks = rocks.filter(r => r.x > -40 && (r.dead === undefined || r.dead > 0));
      rocks.forEach(r => {
        c.save(); c.translate(r.x, r.y); c.rotate(r.rot);
        if (r.dead) { c.fillStyle = `rgba(255,150,50,${r.dead * 3})`; c.beginPath(); c.arc(0, 0, r.r * (1.6 - r.dead * 2), 0, 7); c.fill(); }
        else { c.fillStyle = '#7a6a5a'; c.beginPath(); for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, rad = r.r * (0.8 + ((k * 7) % 3) * 0.12); c.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); } c.fill(); c.fillStyle = '#5a4a3a'; c.beginPath(); c.arc(4, -3, r.r * 0.25, 0, 7); c.fill(); }
        c.restore();
      });
      shots.forEach(s => (s.life -= dt)); shots = shots.filter(s => s.life > 0);
      c.strokeStyle = '#6dff8e'; c.lineWidth = 2;
      shots.forEach(s => { c.beginPath(); c.moveTo(220, H); c.lineTo(s.x, s.y); c.stroke(); });
      c.beginPath(); c.arc(aim.x, aim.y, 16, 0, 7); c.moveTo(aim.x - 24, aim.y); c.lineTo(aim.x + 24, aim.y); c.moveTo(aim.x, aim.y - 24); c.lineTo(aim.x, aim.y + 24); c.stroke();
      c.fillStyle = '#6dff8e'; c.font = 'bold 16px system-ui'; c.textAlign = 'left'; c.fillText(hits + ' / 20', 12, 24);
    });
  };

  G.scan = ({ body, hint }, type, opts) => {
    const { c, W, H } = canvas(body, 440, 380);
    let p = 0;
    opts.data.scan && opts.data.scan(true);
    hint.textContent = t('scanning');
    cur.cleanup = (done) => { if (!done) opts.data.scan && opts.data.scan(false); };
    const me = opts.data.me || {};
    loop((dt, now) => {
      bg(c, W, H, '#14303a');
      p += dt / 8;
      c.fillStyle = '#1e4a52'; c.beginPath(); c.ellipse(220, 300, 110, 30, 0, 0, 7); c.fill();
      Avatar.draw(c, 220, 220, 2.2, { color: me.color || '#e23a4e', hat: me.hat, skin: me.skin, visor: me.visor, dir: 1, time: now });
      const y = 120 + Math.abs(Math.sin(now * 2)) * 180;
      c.fillStyle = 'rgba(80,255,140,0.25)'; c.fillRect(100, y - 10, 240, 20);
      c.strokeStyle = '#6dff8e'; c.lineWidth = 2; c.beginPath(); c.moveTo(100, y); c.lineTo(340, y); c.stroke();
      c.fillStyle = '#9ff2c8'; c.font = '13px monospace'; c.textAlign = 'left';
      const lines = ['ID: ' + (me.name || 'CREW'), 'HT: 3\'2"  WT: 41kg', 'BLOOD: VOID+', 'HEART: OK'];
      lines.slice(0, Math.floor(p * 5)).forEach((l, i) => c.fillText(l, 12, 26 + i * 18));
      c.fillStyle = '#223'; c.fillRect(20, 350, 400, 12); c.fillStyle = '#6dff8e'; c.fillRect(20, 350, 400 * Math.min(1, p), 12);
      if (p >= 1) { hint.textContent = t('scanDone'); finish(); }
    });
  };

  G.fuelfill = G.fuelpour = ({ body, hint }, type) => {
    const { c, W, H } = canvas(body, 440, 340);
    let lvl = type === 'fuelfill' ? 0 : 1, hold = false;
    hint.textContent = t('holdToFill');
    const btn = el('button', 'btn primary big-hold', '⛽'); body.append(btn);
    const on = (e) => { e.preventDefault(); hold = true; }, off = () => (hold = false);
    btn.onpointerdown = on; btn.onpointerup = off; btn.onpointerleave = off; btn.onpointercancel = off;
    loop((dt, now) => {
      bg(c, W, H, '#2c2a20');
      if (hold && !cur.finished) { lvl += (type === 'fuelfill' ? 1 : -1) * dt / 3; if (Math.random() < 0.3) Sfx.play('step'); }
      lvl = Math.max(0, Math.min(1, lvl));
      if ((type === 'fuelfill' && lvl >= 1) || (type === 'fuelpour' && lvl <= 0)) finish();
      // can / tank
      c.fillStyle = '#555'; rr(c, 150, 40, 140, 260, 12); c.fill();
      c.fillStyle = '#ffb21f'; const h = 240 * lvl; rr(c, 160, 290 - h, 120, h, 8); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.2)'; c.fillRect(165, 290 - h, 10, h);
      for (let i = 1; i < 4; i++) { c.fillStyle = '#ddd'; c.fillRect(290, 50 + i * 60, 18, 3); }
      c.fillStyle = hold ? '#6dff8e' : '#ff4a4a'; c.beginPath(); c.arc(360, 60, 10, 0, 7); c.fill();
      c.fillStyle = '#fff'; c.font = 'bold 16px system-ui'; c.textAlign = 'center'; c.fillText(Math.round(lvl * 100) + '%', 220, 325);
    });
  };

  G.manifold = ({ body, hint }) => {
    hint.textContent = t('pressOrder');
    const grid = el('div', 'manifold-grid'); body.append(grid);
    let next = 1;
    const nums = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const btns = nums.map(n => {
      const b = el('button', 'mani-btn', String(n));
      b.onclick = () => {
        if (n === next) { b.classList.add('on'); Sfx.play('beep'); next++; if (next > 10) finish(); }
        else { Sfx.play('error'); next = 1; btns.forEach(x => x.classList.remove('on')); grid.classList.add('shake'); setTimeout(() => grid.classList.remove('shake'), 300); }
      };
      grid.append(b); return b;
    });
  };

  G.garbage = ({ body, hint }) => {
    hint.textContent = t('pullLever');
    const { cv, c, pos, W, H } = canvas(body, 440, 400);
    let lever = 0, drag = false, trash = 1;
    const items = Array.from({ length: 22 }, () => ({ x: 90 + Math.random() * 180, y: 60 + Math.random() * 230, c: ['#7a5', '#a85', '#68a', '#a66', '#999'][Math.random() * 5 | 0], r: 8 + Math.random() * 8, vy: 0 }));
    cv.onpointerdown = (e) => { const p = pos(e); if (p.x > 330) { drag = true; cv.setPointerCapture(e.pointerId); } };
    cv.onpointermove = (e) => { if (drag) lever = Math.max(0, Math.min(1, (pos(e).y - 80) / 220)); };
    cv.onpointerup = () => { drag = false; };
    loop((dt) => {
      if (!drag) lever = Math.max(0, lever - dt * 3);
      bg(c, W, H, '#2a2f2a');
      c.fillStyle = '#444'; c.fillRect(70, 40, 220, 300);
      const open = lever > 0.92;
      if (open) trash -= dt / 1.6;
      items.forEach(it => {
        if (open) { it.vy += 900 * dt; it.y += it.vy * dt; }
        if (it.y < 360) { c.fillStyle = it.c; c.beginPath(); c.arc(it.x, it.y, it.r, 0, 7); c.fill(); }
      });
      c.fillStyle = '#333'; c.fillRect(70, 330, 220, 14);
      if (!open) { c.fillStyle = '#666'; c.fillRect(70, 330, 220, 10); }
      c.fillStyle = '#333'; c.fillRect(360, 70, 20, 260);
      const ly = 80 + lever * 220;
      c.fillStyle = '#888'; c.fillRect(366, 70, 8, ly - 70);
      c.fillStyle = '#e23a4e'; c.beginPath(); c.arc(370, ly, 22, 0, 7); c.fill();
      if (items.every(it => it.y > 380) || trash <= 0) finish();
    });
  };

  G.align = ({ body, hint }) => {
    hint.textContent = t('alignHint');
    const { cv, c, pos, W, H } = canvas(body, 440, 380);
    let v = (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.5), drag = false;
    cv.onpointerdown = (e) => { if (pos(e).x > 340) { drag = true; cv.setPointerCapture(e.pointerId); } };
    cv.onpointermove = (e) => { if (drag) v = Math.max(-1, Math.min(1, (pos(e).y - 190) / 150)); };
    cv.onpointerup = () => { drag = false; if (Math.abs(v) < 0.06) { v = 0; finish(); } };
    loop(() => {
      bg(c, W, H, '#20243a');
      c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 2; c.setLineDash([6, 6]); c.beginPath(); c.moveTo(40, 190); c.lineTo(330, 190); c.stroke(); c.setLineDash([]);
      c.save(); c.translate(60, 190); c.rotate(v * 0.6);
      c.fillStyle = Math.abs(v) < 0.06 ? '#6dff8e' : '#ffd23f'; c.fillRect(0, -6, 270, 12);
      c.fillStyle = '#88a'; c.beginPath(); c.arc(0, 0, 22, 0, 7); c.fill(); c.restore();
      c.fillStyle = '#334'; c.fillRect(370, 40, 16, 300);
      c.fillStyle = '#ccd'; c.fillRect(358, 188 + v * 150 - 14, 40, 28);
      c.fillStyle = '#6dff8e'; c.fillRect(395, 186, 12, 8);
    });
  };

  G.chart = ({ body, hint }) => {
    hint.textContent = t('chartHint');
    const { cv, c, pos, W, H } = canvas(body, 460, 320);
    const pts = [0, 1, 2, 3, 4].map(i => ({ x: 50 + i * 90, y: 60 + Math.random() * 200 }));
    let idx = 0, ship = { x: pts[0].x, y: pts[0].y }, drag = false;
    cv.onpointerdown = (e) => { const p = pos(e); if (Math.hypot(p.x - ship.x, p.y - ship.y) < 40) { drag = true; cv.setPointerCapture(e.pointerId); } };
    cv.onpointermove = (e) => {
      if (!drag) return;
      const p = pos(e), a = pts[idx], b = pts[idx + 1];
      if (!b) return;
      // project onto current segment so the ship follows the route
      const dx = b.x - a.x, dy = b.y - a.y, k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
      ship = { x: a.x + dx * k, y: a.y + dy * k };
      if (k > 0.97) { idx++; Sfx.play('beep'); if (idx >= pts.length - 1) { drag = false; finish(); } }
    };
    cv.onpointerup = () => (drag = false);
    loop(() => {
      bg(c, W, H, '#152040');
      c.strokeStyle = 'rgba(255,255,255,0.35)'; c.setLineDash([5, 7]); c.lineWidth = 2; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.stroke(); c.setLineDash([]);
      pts.forEach((p, i) => { c.fillStyle = i <= idx ? '#6dff8e' : '#ffd23f'; c.beginPath(); c.arc(p.x, p.y, 9, 0, 7); c.fill(); });
      c.save(); c.translate(ship.x, ship.y); const nb = pts[Math.min(idx + 1, 4)]; c.rotate(Math.atan2(nb.y - ship.y, nb.x - ship.x));
      c.fillStyle = '#e8ecf5'; c.beginPath(); c.moveTo(18, 0); c.lineTo(-12, -11); c.lineTo(-6, 0); c.lineTo(-12, 11); c.closePath(); c.fill(); c.restore();
    });
  };

  G.shields = ({ body, hint }) => {
    hint.textContent = t('shieldsHint');
    const { cv, c, pos, W, H } = canvas(body, 400, 400);
    const cells = [{ x: 200, y: 200 }];
    for (let i = 0; i < 6; i++) cells.push({ x: 200 + Math.cos(i * Math.PI / 3) * 100, y: 200 + Math.sin(i * Math.PI / 3) * 100 });
    cells.forEach(cl => (cl.red = Math.random() < 0.55));
    if (!cells.some(cl => cl.red)) cells[3].red = true;
    cv.onpointerdown = (e) => {
      const p = pos(e);
      for (const cl of cells) if (Math.hypot(p.x - cl.x, p.y - cl.y) < 48) { cl.red = !cl.red; Sfx.play('beep'); }
      if (cells.every(cl => !cl.red)) finish();
    };
    const hex = (x, y, r) => { c.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } c.closePath(); };
    loop((dt, now) => {
      bg(c, W, H, '#1a2a44');
      c.strokeStyle = 'rgba(95,243,255,0.3)'; c.lineWidth = 3; c.beginPath(); c.arc(200, 200, 170, 0, 7); c.stroke();
      cells.forEach(cl => { hex(cl.x, cl.y, 50); c.fillStyle = cl.red ? `rgba(255,${60 + Math.sin(now * 6) * 30},70,0.9)` : '#e8f6ff'; c.fill(); c.strokeStyle = '#0d1026'; c.lineWidth = 3; c.stroke(); });
    });
  };

  // ---------- sabotage repairs ----------
  G.fix_reactor = ({ body, hint }, type, opts) => {
    hint.textContent = t('holdHand');
    const { cv, c, W, H } = canvas(body, 400, 380);
    let hold = false;
    const set = (v) => { if (hold !== v) { hold = v; opts.data.hold(v); } };
    cv.onpointerdown = (e) => { cv.setPointerCapture(e.pointerId); set(true); };
    cv.onpointerup = cv.onpointercancel = () => set(false);
    cur.cleanup = () => set(false);
    loop((dt, now) => {
      bg(c, W, H, hold ? '#203a2a' : '#3a2020');
      const s = opts.data.getSab ? opts.data.getSab() : null;
      c.fillStyle = hold ? '#6dff8e' : '#88a'; rr(c, 110, 70, 180, 220, 20); c.fill();
      c.fillStyle = 'rgba(0,0,0,0.25)';
      [[150, 110], [180, 95], [210, 95], [240, 110]].forEach(([x, y]) => { rr(c, x - 12, y, 24, 70, 12); c.fill(); });
      rr(c, 150, 170, 100, 90, 30); c.fill();
      if (hold) { const y = 70 + ((now * 160) % 220); c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(110, y, 180, 4); }
      c.fillStyle = '#fff'; c.font = '15px system-ui'; c.textAlign = 'center';
      c.fillText(hold ? (s ? t('waitingOther') : t('reactorDone')) : t('holdHand'), 200, 330);
      if (!s && hold) finish(500);
    });
  };

  G.fix_o2 = ({ body, hint }, type, opts) => {
    hint.textContent = t('enterO2');
    const wrap = el('div', 'o2-wrap');
    const note = el('div', 'o2-note'); note.innerHTML = `<small>${t('note')}</small><b>${opts.data.code || '-----'}</b>`;
    const pad = el('div', 'o2-pad'), disp = el('div', 'o2-disp', '');
    pad.append(disp);
    let val = '';
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '✕', '0', '✓'].forEach(k => {
      const b = el('button', 'o2-key', k);
      b.onclick = () => {
        Sfx.play('beep');
        if (k === '✕') val = '';
        else if (k === '✓') { if (val === opts.data.code) { opts.data.fix(val); disp.classList.add('ok'); finish(); } else { Sfx.play('error'); val = ''; } }
        else if (val.length < 5) val += k;
        disp.textContent = val;
      };
      pad.append(b);
    });
    wrap.append(note, pad); body.append(wrap);
  };

  G.fix_lights = ({ body, hint }, type, opts) => {
    hint.textContent = t('lightsHint');
    const { cv, c, pos, W, H } = canvas(body, 440, 300);
    const sw = Array.from({ length: 5 }, () => Math.random() < 0.4);
    if (sw.every(Boolean)) sw[2] = false;
    cv.onpointerdown = (e) => {
      const p = pos(e);
      sw.forEach((v, i) => { const x = 60 + i * 80; if (Math.abs(p.x - x) < 32 && p.y > 90 && p.y < 230) { sw[i] = !v; Sfx.play('click'); } });
      if (sw.every(Boolean)) { opts.data.fix(); finish(); }
    };
    loop(() => {
      bg(c, W, H, '#2c2a1c');
      sw.forEach((v, i) => {
        const x = 60 + i * 80;
        c.fillStyle = v ? '#6dff8e' : '#333'; c.beginPath(); c.arc(x, 50, 12, 0, 7); c.fill();
        c.fillStyle = '#222'; rr(c, x - 26, 90, 52, 140, 8); c.fill();
        c.fillStyle = '#ccd'; rr(c, x - 20, v ? 98 : 168, 40, 54, 6); c.fill();
      });
    });
  };

  G.fix_comms = ({ body, hint }, type, opts) => {
    hint.textContent = t('commsHint');
    const { cv, c, pos, W, H } = canvas(body, 440, 360);
    const target = 0.2 + Math.random() * 0.6;
    let v = target > 0.5 ? 0.05 : 0.95, drag = false, okT = 0;
    cv.onpointerdown = (e) => { drag = true; cv.setPointerCapture(e.pointerId); v = Math.max(0, Math.min(1, (pos(e).x - 40) / 360)); };
    cv.onpointermove = (e) => { if (drag) v = Math.max(0, Math.min(1, (pos(e).x - 40) / 360)); };
    cv.onpointerup = () => (drag = false);
    loop((dt, now) => {
      bg(c, W, H, '#1b1530');
      const match = Math.abs(v - target) < 0.035;
      okT = match ? okT + dt : 0;
      if (okT > 1 && !cur.finished) { opts.data.fix(); finish(); }
      const wave = (freq, col, amp) => { c.strokeStyle = col; c.lineWidth = 3; c.beginPath(); for (let x = 20; x < 420; x += 3) c.lineTo(x, 130 + Math.sin(x * freq + now * 4) * amp); c.stroke(); };
      wave(0.02 + target * 0.08, 'rgba(255,255,255,0.35)', 50);
      wave(0.02 + v * 0.08, match ? '#6dff8e' : '#ff5fb7', 50 + (match ? 0 : Math.sin(now * 13) * 10));
      c.fillStyle = '#334'; rr(c, 40, 280, 360, 14, 7); c.fill();
      c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(40 + v * 360, 287, 18, 0, 7); c.fill();
      c.fillStyle = '#fff'; c.font = '14px monospace'; c.textAlign = 'center'; c.fillText((88 + v * 20).toFixed(1) + ' MHz', 220, 250);
    });
  };

  function open(type, opts) {
    if (cur) close();
    const fn = G[type];
    if (!fn) return;
    cur = { type, opts: opts || { data: {} }, raf: 0 };
    cur.opts.data = cur.opts.data || {};
    const parts = shell(type);
    fn(parts, type, cur.opts);
    Sfx.play('click');
  }
  return { open, close, isOpen: () => !!cur, current: () => cur && cur.type, title };
})();
