class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.bgmTimer = null;
    this.bgmPhase = 0;
    this.step = 0;
  }

  ensure() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (!this.enabled) {
      this.stopBGM();
    } else if (this.bgmPhase > 0) {
      this.startBGM(this.bgmPhase);
    }
    return this.enabled;
  }

  tone(freq, dur = 0.12, type = 'sine', vol = 0.12, slideTo = null) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  noise(dur = 0.25, vol = 0.12, lowpass = 900) {
    const ctx = this.ensure();
    if (!ctx) return;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  playHit(mult = 1.5) {
    if (mult >= 10) {
      this.tone(880, 0.08, 'sawtooth', 0.16, 1760);
      setTimeout(() => this.tone(1320, 0.22, 'triangle', 0.18), 55);
    } else if (mult >= 5) {
      this.tone(660, 0.14, 'sawtooth', 0.14, 990);
    } else if (mult >= 3) {
      this.tone(520, 0.12, 'triangle', 0.13, 780);
    } else {
      this.tone(360, 0.1, 'sine', 0.11, 480);
    }
  }

  playDamage(isCritical = false) {
    if (isCritical) {
      this.noise(0.28, 0.22, 1800);
      this.tone(180, 0.25, 'sawtooth', 0.18, 55);
    } else {
      this.noise(0.12, 0.12, 1100);
      this.tone(140, 0.12, 'square', 0.1, 70);
    }
  }

  playHeal() {
    this.tone(523.25, 0.12, 'sine', 0.1);
    setTimeout(() => this.tone(659.25, 0.12, 'sine', 0.1), 70);
    setTimeout(() => this.tone(783.99, 0.18, 'triangle', 0.11), 140);
  }

  playSkillCast(skillId) {
    switch (skillId) {
      case 1: // Black hole
        this.tone(110, 0.55, 'sawtooth', 0.15, 42);
        break;
      case 2: // Milky way sword
        this.tone(740, 0.16, 'triangle', 0.11, 320);
        break;
      case 3: // Void sword
        this.tone(240, 0.22, 'sawtooth', 0.11, 95);
        break;
      case 4: // Twilight slash
        this.tone(920, 0.09, 'sawtooth', 0.1, 220);
        break;
      case 5: // Laser
        this.tone(180, 0.4, 'sawtooth', 0.14, 340);
        this.noise(0.35, 0.1, 2400);
        break;
      case 6: // Curved stars
      case 7: // Starlight arrows
        this.tone(880, 0.1, 'sine', 0.09, 1200);
        break;
      case 8: // Comet
        this.noise(0.45, 0.2, 600);
        this.tone(90, 0.45, 'triangle', 0.16, 40);
        break;
      case 9: // Galaxy Severance
        this.noise(0.5, 0.25, 3200);
        this.tone(150, 0.6, 'sawtooth', 0.2, 48);
        break;
      case 10: // Final Strike
        this.tone(1046, 0.15, 'square', 0.13, 523);
        setTimeout(() => this.tone(1318, 0.3, 'sawtooth', 0.15, 220), 120);
        break;
      default:
        this.tone(440, 0.15, 'sine', 0.1);
    }
  }

  playShieldBreak() {
    this.noise(0.5, 0.25, 3500);
    [660, 520, 390, 220].forEach((f, idx) => {
      setTimeout(() => this.tone(f, 0.18, 'sawtooth', 0.14, f * 0.7), idx * 70);
    });
  }

  startBGM(phase = 1) {
    this.bgmPhase = phase;
    this.stopBGM(false);
    if (!this.enabled) return;

    const scales = {
      1: [220, 261.63, 329.63, 392, 440, 392, 329.63, 293.66], // Am cosmic
      2: [220, 277.18, 329.63, 440, 523.25, 440, 349.23, 329.63], // Intense twilight
      3: [196, 233.08, 293.66, 392, 466.16, 392, 311.13, 261.63], // Gm desperate
      4: [246.94, 293.66, 369.99, 493.88, 587.33, 493.88, 440, 369.99] // Form 2 climax
    };
    const tempos = { 1: 250, 2: 190, 3: 150, 4: 125 };
    const notes = scales[phase] || scales[1];
    const interval = tempos[phase] || 220;

    this.bgmTimer = setInterval(() => {
      if (!this.enabled) return;
      const n = notes[this.step % notes.length];
      const bass = n / 2;
      this.tone(n, interval / 1000 * 0.85, phase >= 3 ? 'sawtooth' : 'triangle', 0.032);
      if (this.step % 2 === 0) {
        this.tone(bass, interval / 1000 * 1.4, 'sine', 0.045);
      }
      this.step++;
    }, interval);
  }

  stopBGM(resetPhase = true) {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    if (resetPhase) this.bgmPhase = 0;
  }
}

export const sound = new SoundEngine();
