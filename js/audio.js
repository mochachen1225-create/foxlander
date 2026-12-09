// Fox Lander 輕量 Web Audio 音效與溫馨島嶼背景音樂引擎（零外部音檔相依，支援離線 PWA）
(function () {
  let ctx = null;
  let masterGain = null;
  let bgmGain = null;
  let sfxGain = null;
  let bgmTimer = null;
  let bgmStep = 0;
  let windNode = null;
  let windGain = null;
  let unlocked = false;

  const state = {
    master: 0.7,
    bgm: 0.35,
    sfx: 0.65,
    muted: false
  };

  // 溫暖五聲音階（C 大調五聲音階，帶輕柔低音與高音點綴）
  const MELODY_HZ = [
    261.63, 293.66, 329.63, 392.0, 440.0,
    523.25, 440.0, 392.0, 329.63, 293.66,
    329.63, 392.0, 523.25, 587.33, 523.25, 392.0
  ];
  const BASS_HZ = [130.81, 146.83, 164.81, 196.0];

  function ensureContext() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC();
      masterGain = ctx.createGain();
      bgmGain = ctx.createGain();
      sfxGain = ctx.createGain();
      bgmGain.connect(masterGain);
      sfxGain.connect(masterGain);
      masterGain.connect(ctx.destination);
      applyGains();
      return true;
    } catch (e) {
      return false;
    }
  }

  function applyGains() {
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime;
    const m = state.muted ? 0 : Math.max(0, Math.min(1, state.master));
    masterGain.gain.setTargetAtTime(m, now, 0.04);
    bgmGain.gain.setTargetAtTime(Math.max(0, Math.min(1, state.bgm)) * 0.42, now, 0.06);
    sfxGain.gain.setTargetAtTime(Math.max(0, Math.min(1, state.sfx)) * 0.6, now, 0.03);
  }

  function startWindAmbience() {
    if (!ctx || windNode) return;
    try {
      const sampleRate = ctx.sampleRate;
      const buf = ctx.createBuffer(1, sampleRate * 2, sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 1.8;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340;

      windGain = ctx.createGain();
      windGain.gain.value = 0.08;

      src.connect(filter);
      filter.connect(windGain);
      windGain.connect(bgmGain);
      src.start();
      windNode = src;
    } catch (e) {}
  }

  function playBgmNote() {
    if (!ctx || ctx.state !== 'running' || state.muted || state.master <= 0.001 || state.bgm <= 0.001) return;
    const now = ctx.currentTime;
    const idx = bgmStep % MELODY_HZ.length;
    const freq = MELODY_HZ[idx];

    // 輕柔木琴／音樂盒音色
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.16, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);
    osc.connect(g);
    g.connect(bgmGain);
    osc.start(now);
    osc.stop(now + 1.4);

    // 每 4 拍補一個柔和低音襯底
    if (bgmStep % 4 === 0) {
      const bassOsc = ctx.createOscillator();
      const bassG = ctx.createGain();
      bassOsc.type = 'sine';
      bassOsc.frequency.setValueAtTime(BASS_HZ[(bgmStep / 4) % BASS_HZ.length], now);
      bassG.gain.setValueAtTime(0.0001, now);
      bassG.gain.exponentialRampToValueAtTime(0.12, now + 0.08);
      bassG.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);
      bassOsc.connect(bassG);
      bassG.connect(bgmGain);
      bassOsc.start(now);
      bassOsc.stop(now + 2.5);
    }
    bgmStep++;
  }

  function startBgmLoop() {
    if (bgmTimer) return;
    startWindAmbience();
    bgmTimer = setInterval(playBgmNote, 1150);
  }

  function unlock() {
    if (!ensureContext()) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!unlocked) {
      unlocked = true;
      startBgmLoop();
    }
  }

  function playTone(freq, duration, type, volume, delay, slideTo) {
    if (state.muted || state.master <= 0.001 || state.sfx <= 0.001) return;
    if (!ensureContext()) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(volume || 0.22, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  // 專門合成可愛有彈性的「bo!」放置泡泡音
  function playBoSound() {
    if (state.muted || state.master <= 0.001 || state.sfx <= 0.001) return;
    if (!ensureContext()) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime;

    // 主體彈性「bo!」滑音（低→高彈跳→微落）
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(460, now + 0.055);
    osc.frequency.exponentialRampToValueAtTime(300, now + 0.14);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.36, now + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(g);
    g.connect(sfxGain);
    osc.start(now);
    osc.stop(now + 0.18);

    // 輕脆木質泛音點綴
    const pop = ctx.createOscillator();
    const pg = ctx.createGain();
    pop.type = 'triangle';
    pop.frequency.setValueAtTime(520, now + 0.015);
    pop.frequency.exponentialRampToValueAtTime(760, now + 0.065);
    pg.gain.setValueAtTime(0.0001, now + 0.015);
    pg.gain.exponentialRampToValueAtTime(0.14, now + 0.028);
    pg.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    pop.connect(pg);
    pg.connect(sfxGain);
    pop.start(now + 0.015);
    pop.stop(now + 0.11);
  }

  function playSfx(name) {
    if (state.muted || state.master <= 0.001 || state.sfx <= 0.001) return;
    switch (name) {
      case 'click':
        playTone(540, 0.06, 'triangle', 0.16, 0, 680);
        break;
      case 'dropdown':
        playTone(420, 0.055, 'sine', 0.14, 0, 560);
        break;
      case 'bo':
      case 'place':
        playBoSound();
        break;
      case 'build':
        playBoSound();
        playTone(392, 0.11, 'sine', 0.14, 0.06, 523.25);
        break;
      case 'rotate':
        playTone(480, 0.055, 'triangle', 0.15, 0, 640);
        break;
      case 'fox':
        // 可愛的狐狸雙音小叫聲
        playTone(620, 0.07, 'sine', 0.18, 0, 860);
        playTone(760, 0.09, 'sine', 0.16, 0.075, 980);
        break;
      case 'demolish':
        playTone(210, 0.14, 'sawtooth', 0.14, 0, 95);
        playTone(150, 0.16, 'triangle', 0.18, 0.05, 72);
        break;
      case 'error':
        playTone(240, 0.11, 'triangle', 0.2, 0, 170);
        playTone(180, 0.12, 'triangle', 0.18, 0.08, 130);
        break;
      case 'complete':
        playTone(523.25, 0.18, 'triangle', 0.22, 0);
        playTone(659.25, 0.18, 'triangle', 0.22, 0.09);
        playTone(783.99, 0.28, 'sine', 0.24, 0.18);
        break;
      case 'ach':
        playTone(523.25, 0.15, 'triangle', 0.22, 0);
        playTone(659.25, 0.15, 'triangle', 0.22, 0.08);
        playTone(783.99, 0.16, 'triangle', 0.24, 0.16);
        playTone(1046.5, 0.36, 'sine', 0.26, 0.24);
        break;
      case 'save':
        playTone(440, 0.1, 'sine', 0.18, 0);
        playTone(659.25, 0.18, 'sine', 0.2, 0.08);
        break;
      case 'warn':
        playTone(310, 0.14, 'sine', 0.2, 0, 240);
        break;
      default:
        playTone(480, 0.08, 'sine', 0.15, 0);
    }
  }

  function configure(opts) {
    if (!opts) return;
    if (typeof opts.master === 'number') state.master = opts.master;
    if (typeof opts.bgm === 'number') state.bgm = opts.bgm;
    if (typeof opts.sfx === 'number') state.sfx = opts.sfx;
    if (typeof opts.muted === 'boolean') state.muted = opts.muted;
    applyGains();
  }

  function getConfig() {
    return { ...state };
  }

  // 首次使用者互動時自動解鎖 Web Audio
  ['pointerdown', 'keydown'].forEach((ev) => {
    window.addEventListener(ev, unlock, { once: true, passive: true });
  });

  window.FoxAudio = {
    unlock,
    configure,
    getConfig,
    playSfx
  };
})();
