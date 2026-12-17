/* =====================================================================
 * VOID BETRAYAL - audio.js
 * Every sound is generated with the Web Audio API (no audio files).
 * ===================================================================== */
'use strict';
const Sfx = (() => {
  let ctx = null, sfxGain = null, musicGain = null, music = null, alarm = null;
  let vol = { sfx: 0.7, music: 0.4 };

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    sfxGain = ctx.createGain(); sfxGain.gain.value = vol.sfx; sfxGain.connect(ctx.destination);
    musicGain = ctx.createGain(); musicGain.gain.value = vol.music * 0.5; musicGain.connect(ctx.destination);
  }
  function setVolume(s, m) {
    vol = { sfx: s, music: m };
    if (sfxGain) sfxGain.gain.value = s;
    if (musicGain) musicGain.gain.value = m * 0.5;
  }
  /** One oscillator note with an envelope. */
  function tone(freq, dur, type, gain, when, slideTo) {
    if (!ctx) return;
    const t0 = ctx.currentTime + (when || 0);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.3, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(sfxGain);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  /** Filtered noise burst. */
  function noise(dur, freq, gain, when, q) {
    if (!ctx) return;
    const t0 = ctx.currentTime + (when || 0), len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq || 1000; f.Q.value = q || 1;
    g.gain.setValueAtTime(gain || 0.3, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(sfxGain); src.start(t0);
  }

  /** Noise with a slow attack (for the "shhh" and swells). */
  function swellNoise(dur, freq, gain, type, attack) {
    if (!ctx) return;
    const t0 = ctx.currentTime, len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = buf; f.type = type || 'highpass'; f.frequency.value = freq; f.Q.value = 0.7;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + (attack || dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(sfxGain); src.start(t0);
  }

  const S = {
    // cinematic role reveal
    shhh() { swellNoise(1.5, 3200, 0.35, 'highpass', 0.35); swellNoise(1.5, 5200, 0.18, 'bandpass', 0.5); tone(48, 2.2, 'sine', 0.35, 0, 38); },
    revealCrew() { [196, 247, 294, 392].forEach((f, i) => tone(f, 2.6, 'triangle', 0.09, i * 0.06)); tone(784, 1.8, 'sine', 0.06, 0.3); swellNoise(1.2, 1800, 0.12, 'bandpass', 0.15); tone(65, 2.5, 'sine', 0.3); },
    revealTraitor() { tone(55, 2.8, 'sawtooth', 0.22, 0, 35); tone(82, 2.4, 'square', 0.08, 0.05); noise(0.5, 180, 0.8, 0, 0.6); for (let i = 0; i < 9; i++) noise(0.05, 3000 + Math.random() * 4000, 0.25, 0.15 + Math.random() * 1.6, 3); },
    crackle() { for (let i = 0; i < 4; i++) noise(0.04, 3500 + Math.random() * 3000, 0.2, i * 0.05, 4); },
    count() { tone(880, 0.12, 'square', 0.12); tone(440, 0.3, 'sine', 0.15); },
    countGo() { tone(1320, 0.5, 'square', 0.12); tone(660, 0.7, 'triangle', 0.18); },
    click() { tone(880, 0.06, 'square', 0.08); },
    hover() { tone(1200, 0.03, 'sine', 0.03); },
    step() { noise(0.05, 300 + Math.random() * 200, 0.06, 0, 2); },
    task() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.18, 'triangle', 0.2, i * 0.08)); },
    taskStep() { tone(660, 0.1, 'triangle', 0.15); tone(990, 0.12, 'triangle', 0.12, 0.07); },
    error() { tone(180, 0.25, 'sawtooth', 0.15); },
    kill() { noise(0.35, 200, 0.7, 0, 0.7); tone(90, 0.4, 'sawtooth', 0.35, 0, 40); tone(1400, 0.15, 'square', 0.12, 0.02, 300); },
    report() { [0, 0.18, 0.36].forEach(w => tone(740, 0.14, 'square', 0.18, w)); tone(370, 0.6, 'sawtooth', 0.2, 0.5); },
    emergency() { for (let i = 0; i < 4; i++) { tone(600, 0.25, 'sawtooth', 0.2, i * 0.3, 900); } },
    vent() { noise(0.4, 600, 0.35, 0, 0.5); tone(220, 0.25, 'square', 0.1, 0, 110); },
    sabotage() { tone(300, 0.5, 'sawtooth', 0.2, 0, 150); },
    vote() { tone(500, 0.08, 'square', 0.12); tone(750, 0.1, 'square', 0.1, 0.06); },
    eject() { noise(1.6, 400, 0.4, 0, 0.3); tone(200, 1.5, 'sine', 0.2, 0, 60); },
    reveal() { tone(110, 1.6, 'sawtooth', 0.15); tone(165, 1.6, 'triangle', 0.15); tone(55, 2, 'sine', 0.3); },
    win() { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.4, 'triangle', 0.18, i * 0.12)); },
    lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.45, 'sawtooth', 0.12, i * 0.18)); },
    coin() { tone(988, 0.08, 'square', 0.1); tone(1318, 0.2, 'square', 0.1, 0.07); },
    shoot() { tone(1500, 0.1, 'square', 0.08, 0, 300); },
    boom() { noise(0.25, 300, 0.4, 0, 0.8); },
    swipe() { noise(0.2, 2500, 0.15, 0, 2); },
    beep() { tone(1000, 0.07, 'sine', 0.12); },
    door() { noise(0.25, 150, 0.4, 0, 1); tone(80, 0.2, 'square', 0.15); }
  };

  /** Looping alarm for critical sabotage. */
  function setAlarm(on) {
    if (!ctx) return;
    if (on && !alarm) {
      alarm = setInterval(() => { tone(700, 0.35, 'sawtooth', 0.12, 0, 450); }, 900);
    } else if (!on && alarm) { clearInterval(alarm); alarm = null; }
  }

  /** Ambient space pad: two detuned oscillators through a slow filter. */
  function startMusic() {
    if (!ctx || music) return;
    const notes = [55, 82.4, 110, 65.4];
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600; f.connect(musicGain);
    const lfo = ctx.createOscillator(), lfoG = ctx.createGain();
    lfo.frequency.value = 0.07; lfoG.gain.value = 350; lfo.connect(lfoG); lfoG.connect(f.frequency); lfo.start();
    const oscs = notes.map((n, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = i % 2 ? 'triangle' : 'sawtooth'; o.frequency.value = n; o.detune.value = (i - 1.5) * 7;
      g.gain.value = 0.06; o.connect(g); g.connect(f); o.start();
      return o;
    });
    // slow arpeggio sparkle
    const arp = setInterval(() => {
      if (!ctx) return;
      const scale = [440, 523, 587, 659, 784, 880];
      const o = ctx.createOscillator(), g = ctx.createGain(), t0 = ctx.currentTime;
      o.type = 'sine'; o.frequency.value = scale[Math.random() * scale.length | 0];
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3);
      o.connect(g); g.connect(musicGain); o.start(t0); o.stop(t0 + 3.1);
    }, 2600);
    music = { oscs, lfo, arp };
  }
  function stopMusic() {
    if (!music) return;
    music.oscs.forEach(o => o.stop()); music.lfo.stop(); clearInterval(music.arp); music = null;
  }

  return Object.assign({ init, setVolume, setAlarm, startMusic, stopMusic, play(n) { if (ctx && S[n]) S[n](); } }, {});
})();
