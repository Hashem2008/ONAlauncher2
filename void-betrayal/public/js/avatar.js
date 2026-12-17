/* =====================================================================
 * VOID BETRAYAL - avatar.js
 * The "Voidling" character (original design: pod body, glowing visor band,
 * antenna, side thruster) + all cosmetics (hats, suits, visors, pets).
 * Everything is drawn with Canvas 2D - no image files.
 * ===================================================================== */
'use strict';
const Avatar = (() => {
  const CATALOG = [
    // hats
    { type: 'hat', id: 'none', ar: 'بدون', en: 'None', price: 0 },
    { type: 'hat', id: 'cap', ar: 'قبعة رياضية', en: 'Cap', price: 0 },
    { type: 'hat', id: 'crown', ar: 'تاج', en: 'Crown', price: 400 },
    { type: 'hat', id: 'antenna2', ar: 'هوائي مزدوج', en: 'Twin Antenna', price: 150 },
    { type: 'hat', id: 'halo', ar: 'هالة', en: 'Halo', price: 350 },
    { type: 'hat', id: 'tophat', ar: 'قبعة رسمية', en: 'Top Hat', price: 250 },
    { type: 'hat', id: 'headphones', ar: 'سماعات', en: 'Headphones', price: 200 },
    { type: 'hat', id: 'keffiyeh', ar: 'شماغ', en: 'Keffiyeh', price: 300 },
    { type: 'hat', id: 'wizard', ar: 'قبعة ساحر', en: 'Wizard Hat', price: 450 },
    { type: 'hat', id: 'horns', ar: 'قرون', en: 'Horns', price: 300 },
    { type: 'hat', id: 'flower', ar: 'زهرة', en: 'Flower', price: 120 },
    { type: 'hat', id: 'chef', ar: 'قبعة طاهٍ', en: 'Chef Hat', price: 220 },
    // suits
    { type: 'skin', id: 'none', ar: 'بدون', en: 'None', price: 0 },
    { type: 'skin', id: 'stripes', ar: 'خطوط', en: 'Stripes', price: 150 },
    { type: 'skin', id: 'suit', ar: 'بدلة رسمية', en: 'Formal Suit', price: 300 },
    { type: 'skin', id: 'labcoat', ar: 'معطف مختبر', en: 'Lab Coat', price: 250 },
    { type: 'skin', id: 'starsuit', ar: 'بدلة النجوم', en: 'Star Suit', price: 500 },
    { type: 'skin', id: 'armor', ar: 'درع', en: 'Armor', price: 450 },
    { type: 'skin', id: 'camo', ar: 'تمويه', en: 'Camo', price: 280 },
    // visors
    { type: 'visor', id: 'cyan', ar: 'سماوي', en: 'Cyan', price: 0 },
    { type: 'visor', id: 'amber', ar: 'كهرماني', en: 'Amber', price: 80 },
    { type: 'visor', id: 'pink', ar: 'وردي', en: 'Pink', price: 80 },
    { type: 'visor', id: 'green', ar: 'أخضر', en: 'Green', price: 80 },
    { type: 'visor', id: 'red', ar: 'أحمر', en: 'Red', price: 120 },
    { type: 'visor', id: 'gold', ar: 'ذهبي', en: 'Gold', price: 250 },
    { type: 'visor', id: 'rainbow', ar: 'قوس قزح', en: 'Rainbow', price: 400 },
    // pets
    { type: 'pet', id: 'none', ar: 'بدون', en: 'None', price: 0 },
    { type: 'pet', id: 'orb', ar: 'كرة ضوء', en: 'Light Orb', price: 0 },
    { type: 'pet', id: 'drone', ar: 'درون صغير', en: 'Mini Drone', price: 300 },
    { type: 'pet', id: 'jelly', ar: 'قنديل فضائي', en: 'Space Jelly', price: 450 },
    { type: 'pet', id: 'cubecat', ar: 'قط مكعب', en: 'Cube Cat', price: 400 },
    { type: 'pet', id: 'ufo', ar: 'صحن طائر', en: 'Mini UFO', price: 350 }
  ];
  const VISOR = { cyan: '#5ff3ff', amber: '#ffbf3d', pink: '#ff7ad9', green: '#6dff8e', red: '#ff4a4a', gold: '#ffe066', rainbow: null };

  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) + amt, g = ((n >> 8) & 255) + amt, b = (n & 255) + amt;
    r = Math.max(0, Math.min(255, r)); g = Math.max(0, Math.min(255, g)); b = Math.max(0, Math.min(255, b));
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function visorColor(id, t) { return id === 'rainbow' ? `hsl(${(t * 120) % 360},100%,65%)` : (VISOR[id] || VISOR.cyan); }

  /**
   * Draw a Voidling. (x,y) = body center. s = scale (1 = 60px tall).
   * o: {color(hex), hat, skin, visor, dir, walk(0..1 phase), moving, alpha, ghost, time}
   */
  function draw(c, x, y, s, o) {
    const col = o.color || '#e23a4e', dark = shade(col, -55), light = shade(col, 45), t = o.time || 0;
    c.save();
    c.translate(x, y); c.scale(s * (o.dir < 0 ? -1 : 1), s);
    c.globalAlpha = o.alpha == null ? 1 : o.alpha;
    const bob = o.moving ? Math.abs(Math.sin(o.walk * Math.PI * 2)) * -3 : Math.sin(t * 2) * 0.8;
    // shadow
    if (!o.ghost) { c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(0, 30, 20, 5, 0, 0, Math.PI * 2); c.fill(); }
    // feet (or ghost tail)
    if (o.ghost) {
      c.fillStyle = col; c.beginPath(); c.moveTo(-19, 14);
      for (let i = 0; i <= 4; i++) c.quadraticCurveTo(-19 + i * 9.5 - 4.75, 30 + Math.sin(t * 6 + i) * 3, -19 + i * 9.5, 22);
      c.lineTo(19, 14); c.fill();
    } else {
      const k = o.moving ? Math.sin(o.walk * Math.PI * 2) * 6 : 0;
      c.fillStyle = dark;
      rr(c, -15 + k, 20, 12, 10, 4); c.fill();
      rr(c, 3 - k, 20, 12, 10, 4); c.fill();
    }
    c.translate(0, bob);
    // thruster pack (back side)
    c.fillStyle = dark; rr(c, -27, -8, 10, 24, 4); c.fill();
    c.fillStyle = '#ffb347'; c.globalAlpha *= 0.8; c.beginPath(); c.arc(-22, 18, 3, 0, Math.PI * 2); c.fill(); c.globalAlpha = o.alpha == null ? 1 : o.alpha;
    // body: rounded pod
    const g = c.createLinearGradient(-20, -30, 20, 24);
    g.addColorStop(0, light); g.addColorStop(0.55, col); g.addColorStop(1, dark);
    c.fillStyle = g; c.strokeStyle = '#0b0b1a'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(-20, 20); c.lineTo(-20, -12); c.quadraticCurveTo(-20, -32, 0, -32); c.quadraticCurveTo(20, -32, 20, -12); c.lineTo(20, 20); c.quadraticCurveTo(0, 26, -20, 20); c.closePath();
    c.fill(); c.stroke();
    drawSkin(c, o.skin, col, t);
    // antenna
    if (o.hat !== 'antenna2' && o.hat !== 'wizard' && o.hat !== 'tophat' && o.hat !== 'chef' && o.hat !== 'keffiyeh') {
      c.strokeStyle = dark; c.lineWidth = 2.5; c.beginPath(); c.moveTo(6, -31); c.lineTo(10, -42); c.stroke();
      c.fillStyle = visorColor(o.visor, t); c.shadowColor = c.fillStyle; c.shadowBlur = 8; c.beginPath(); c.arc(10, -43, 3.5, 0, Math.PI * 2); c.fill(); c.shadowBlur = 0;
    }
    // visor band (glowing)
    const vc = visorColor(o.visor, t);
    c.fillStyle = '#0d1026'; rr(c, -12, -20, 34, 14, 7); c.fill();
    c.fillStyle = vc; c.shadowColor = vc; c.shadowBlur = 10;
    if (o.dead) { c.lineWidth = 2.5; c.strokeStyle = vc; c.beginPath(); c.moveTo(-2, -17); c.lineTo(6, -9); c.moveTo(6, -17); c.lineTo(-2, -9); c.moveTo(10, -17); c.lineTo(18, -9); c.moveTo(18, -17); c.lineTo(10, -9); c.stroke(); }
    else { rr(c, -9, -17, 28, 8, 4); c.fill(); c.shadowBlur = 0; c.fillStyle = 'rgba(255,255,255,0.75)'; rr(c, 8, -16, 8, 3, 1.5); c.fill(); }
    c.shadowBlur = 0;
    drawHat(c, o.hat, col, t);
    c.restore();
  }

  function drawSkin(c, id, col, t) {
    c.save(); c.beginPath(); c.moveTo(-20, 20); c.lineTo(-20, -12); c.quadraticCurveTo(-20, -32, 0, -32); c.quadraticCurveTo(20, -32, 20, -12); c.lineTo(20, 20); c.quadraticCurveTo(0, 26, -20, 20); c.clip();
    if (id === 'stripes') { c.fillStyle = 'rgba(255,255,255,0.28)'; for (let i = -2; i < 4; i++) c.fillRect(-20, i * 8 + 2, 40, 4); }
    else if (id === 'suit') { c.fillStyle = '#1b1d2b'; c.fillRect(-20, 0, 40, 26); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-6, 0); c.lineTo(6, 0); c.lineTo(0, 10); c.fill(); c.fillStyle = '#c62b3b'; c.fillRect(-2, 2, 4, 14); }
    else if (id === 'labcoat') { c.fillStyle = '#eef3f7'; c.fillRect(-20, -2, 40, 28); c.strokeStyle = '#9bb'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(2, -2); c.lineTo(2, 24); c.stroke(); c.fillStyle = '#6ab0d8'; c.fillRect(8, 4, 7, 6); }
    else if (id === 'starsuit') { c.fillStyle = '#1a1650'; c.fillRect(-20, -2, 40, 28); c.fillStyle = '#ffe066'; for (let i = 0; i < 7; i++) { const x = -16 + (i * 37) % 32, y = 2 + (i * 13) % 18; c.globalAlpha = 0.6 + 0.4 * Math.sin(t * 3 + i); c.fillRect(x, y, 2.5, 2.5); } c.globalAlpha = 1; }
    else if (id === 'armor') { c.fillStyle = '#8f9bb0'; c.fillRect(-20, 0, 40, 6); c.fillRect(-20, 10, 40, 6); c.strokeStyle = '#4b5568'; c.lineWidth = 1; c.strokeRect(-20, 0, 40, 6); c.strokeRect(-20, 10, 40, 6); }
    else if (id === 'camo') { const cs = ['#3d5229', '#5c6e3a', '#2a3a1d']; for (let i = 0; i < 9; i++) { c.fillStyle = cs[i % 3]; c.beginPath(); c.ellipse(-16 + (i * 11) % 34, -2 + (i * 7) % 24, 7, 4, i, 0, Math.PI * 2); c.fill(); } }
    c.restore();
  }

  function drawHat(c, id, col, t) {
    c.lineWidth = 2; c.strokeStyle = '#0b0b1a';
    switch (id) {
      case 'cap': c.fillStyle = '#2f6bff'; c.beginPath(); c.arc(0, -30, 15, Math.PI, 0); c.fill(); c.stroke(); c.fillRect(0, -32, 24, 5); break;
      case 'crown': c.fillStyle = '#ffd23f'; c.beginPath(); c.moveTo(-13, -30); c.lineTo(-13, -44); c.lineTo(-6, -37); c.lineTo(0, -47); c.lineTo(6, -37); c.lineTo(13, -44); c.lineTo(13, -30); c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#e23a4e'; c.beginPath(); c.arc(0, -35, 2.5, 0, 7); c.fill(); break;
      case 'antenna2': c.strokeStyle = shade(col, -55); c.lineWidth = 2.5; c.beginPath(); c.moveTo(-6, -31); c.lineTo(-12, -46); c.moveTo(6, -31); c.lineTo(12, -46); c.stroke(); c.fillStyle = '#ff5fb7'; c.beginPath(); c.arc(-12, -47, 4, 0, 7); c.arc(12, -47, 4, 0, 7); c.fill(); break;
      case 'halo': c.strokeStyle = '#ffe98a'; c.lineWidth = 3.5; c.shadowColor = '#ffe98a'; c.shadowBlur = 12; c.beginPath(); c.ellipse(0, -44 + Math.sin(t * 3) * 1.5, 13, 4, 0, 0, 7); c.stroke(); c.shadowBlur = 0; break;
      case 'tophat': c.fillStyle = '#16161f'; c.fillRect(-17, -33, 34, 5); c.strokeRect(-17, -33, 34, 5); c.fillRect(-11, -55, 22, 23); c.strokeRect(-11, -55, 22, 23); c.fillStyle = '#c62b3b'; c.fillRect(-11, -38, 22, 4); break;
      case 'headphones': c.strokeStyle = '#222'; c.lineWidth = 4; c.beginPath(); c.arc(0, -22, 21, Math.PI * 1.05, Math.PI * 1.95); c.stroke(); c.fillStyle = '#ff5fb7'; c.fillRect(-25, -22, 8, 14); c.fillRect(17, -22, 8, 14); break;
      case 'keffiyeh': c.fillStyle = '#f4f1ea'; c.beginPath(); c.moveTo(-23, 2); c.quadraticCurveTo(-24, -36, 0, -37); c.quadraticCurveTo(24, -36, 23, 2); c.lineTo(17, 2); c.quadraticCurveTo(18, -27, 0, -28); c.quadraticCurveTo(-18, -27, -17, 2); c.closePath(); c.fill(); c.stroke();
        c.strokeStyle = '#c62b3b'; c.lineWidth = 1.2; for (let i = -16; i <= 16; i += 6) { c.beginPath(); c.moveTo(i, -35); c.lineTo(i + 3, -29); c.stroke(); }
        c.strokeStyle = '#111'; c.lineWidth = 3.5; c.beginPath(); c.ellipse(0, -31, 17, 5, 0, Math.PI, 0); c.stroke(); break;
      case 'wizard': c.fillStyle = '#4b2bb3'; c.beginPath(); c.moveTo(-18, -28); c.lineTo(3, -66); c.lineTo(18, -28); c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#ffe066'; c.beginPath(); c.arc(2, -44, 3, 0, 7); c.fill(); c.fillRect(-6, -56, 2, 2); break;
      case 'horns': c.fillStyle = '#d33'; c.beginPath(); c.moveTo(-14, -27); c.quadraticCurveTo(-22, -40, -14, -46); c.quadraticCurveTo(-14, -36, -7, -30); c.fill(); c.beginPath(); c.moveTo(14, -27); c.quadraticCurveTo(22, -40, 14, -46); c.quadraticCurveTo(14, -36, 7, -30); c.fill(); break;
      case 'flower': for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + t * 0.5; c.fillStyle = '#ff7ad9'; c.beginPath(); c.arc(-8 + Math.cos(a) * 5, -36 + Math.sin(a) * 5, 4, 0, 7); c.fill(); } c.fillStyle = '#ffe066'; c.beginPath(); c.arc(-8, -36, 3, 0, 7); c.fill(); break;
      case 'chef': c.fillStyle = '#fff'; c.fillRect(-12, -38, 24, 9); c.strokeRect(-12, -38, 24, 9); c.beginPath(); c.arc(-7, -42, 7, 0, 7); c.arc(7, -42, 7, 0, 7); c.arc(0, -47, 8, 0, 7); c.fill(); break;
    }
  }

  /** Dead body: the pod lying on its side with X eyes and a little smoke. */
  function drawBody(c, x, y, s, color, t) {
    c.save(); c.translate(x, y); c.scale(s, s);
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(0, 10, 34, 8, 0, 0, 7); c.fill();
    c.rotate(-Math.PI / 2); c.translate(0, 0);
    draw(c, 0, 0, 0.85, { color, dead: true, visor: 'red', time: 0 });
    c.restore();
    c.save(); c.globalAlpha = 0.35;
    for (let i = 0; i < 3; i++) { const k = ((t * 0.6 + i / 3) % 1); c.fillStyle = '#bbb'; c.beginPath(); c.arc(x + Math.sin(t + i) * 6, y - 10 - k * 40 * s, (4 + k * 8) * s, 0, 7); c.globalAlpha = 0.35 * (1 - k); c.fill(); }
    c.restore();
  }

  /** Pets float behind the owner. */
  function drawPet(c, id, x, y, s, t, dir) {
    if (!id || id === 'none') return;
    const b = Math.sin(t * 3) * 4;
    c.save(); c.translate(x, y + b); c.scale(s * (dir < 0 ? -1 : 1), s);
    switch (id) {
      case 'orb': c.fillStyle = '#9ff2ff'; c.shadowColor = '#5ff3ff'; c.shadowBlur = 18; c.beginPath(); c.arc(0, 0, 7, 0, 7); c.fill(); break;
      case 'drone': c.fillStyle = '#7f93ad'; c.fillRect(-9, -4, 18, 9); c.strokeStyle = '#333'; c.lineWidth = 2; c.beginPath(); c.moveTo(-13, -8 + Math.sin(t * 40) * 1); c.lineTo(-5, -8); c.moveTo(5, -8); c.lineTo(13, -8 + Math.cos(t * 40)); c.stroke(); c.fillStyle = '#ff4a4a'; c.beginPath(); c.arc(4, 0, 2, 0, 7); c.fill(); break;
      case 'jelly': c.fillStyle = 'rgba(255,122,217,0.85)'; c.beginPath(); c.arc(0, 0, 9, Math.PI, 0); c.fill(); c.strokeStyle = 'rgba(255,122,217,0.7)'; c.lineWidth = 2; for (let i = -6; i <= 6; i += 4) { c.beginPath(); c.moveTo(i, 0); c.quadraticCurveTo(i + Math.sin(t * 5 + i) * 3, 7, i, 13); c.stroke(); } break;
      case 'cubecat': c.fillStyle = '#ff9a1f'; c.fillRect(-8, -6, 16, 13); c.beginPath(); c.moveTo(-8, -6); c.lineTo(-6, -12); c.lineTo(-3, -6); c.moveTo(8, -6); c.lineTo(6, -12); c.lineTo(3, -6); c.fill(); c.fillStyle = '#111'; c.fillRect(-4, -2, 2, 2); c.fillRect(3, -2, 2, 2); break;
      case 'ufo': c.fillStyle = '#9ff2c8'; c.beginPath(); c.arc(0, -3, 5, Math.PI, 0); c.fill(); c.fillStyle = '#7f93ad'; c.beginPath(); c.ellipse(0, 0, 12, 4, 0, 0, 7); c.fill(); c.fillStyle = '#ffe066'; for (let i = -1; i <= 1; i++) { c.beginPath(); c.arc(i * 6, 1, 1.2, 0, 7); c.fill(); } break;
    }
    c.restore();
  }

  /** Small square portrait for menus (returns a canvas). */
  function portrait(size, o) {
    const cv = document.createElement('canvas'), dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = cv.height = size * dpr; cv.style.width = cv.style.height = size + 'px';
    const c = cv.getContext('2d'); c.scale(dpr, dpr);
    draw(c, size / 2, size * 0.58, size / 90, Object.assign({ dir: 1, time: 0 }, o));
    return cv;
  }

  return { CATALOG, draw, drawBody, drawPet, portrait, shade, visorColor };
})();
