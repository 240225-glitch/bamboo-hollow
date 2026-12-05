/* Ember Watch — fully procedural combat audio.
 *
 * Everything is synthesized with WebAudio and routed through a small private
 * mixing chain into the existing AudioFX master bus. No samples, no second
 * AudioContext, no convolver impulse files: the distant "space" is a three-tap
 * damped feedback-delay network fed from per-sound sends.
 *
 * Signal flow:
 *   one-shots -> sfxBus ------\
 *   music     -> musicBus -----+-> glue compressor -> audioFX.master
 *   heartbeat -> heartbeatBus -/
 *   sends     -> spaceIn -> 3x damped delay -> spaceOut -> glue
 */

const SFX_BUS_GAIN = 0.9;
const MUSIC_BUS_GAIN = 0.46;
const HEARTBEAT_BUS_GAIN = 0.9;
const MUSIC_BEAT = 60 / 72; // 72 BPM taiko pulse

// D minor / yu-mode pentatonic: D F G A C, two octaves.
const PENTATONIC = [
  146.83, 174.61, 196.0, 220.0, 261.63,
  293.66, 349.23, 392.0, 440.0, 523.25,
];

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const rand = (a, b) => a + Math.random() * (b - a);
const pos = (v) => Math.max(0.0001, v);

export class CombatAudio {
  /** @param {import("../audio.js").AudioFX} audioFX Shared scene audio system. */
  constructor(audioFX) {
    this.fx = audioFX || null;
    this.ctx = null;
    this._built = false;
    this._disposed = false;
    this._own = [];
    this._noiseBuffer = null;
    this._shotN = 0;
    this._lastHit = -1;

    // low-health heartbeat
    this._hbOn = false;
    this._hbNext = 0;

    // generative score
    this._musicOn = false;
    this._musicUser = 0;
    this._musicIntensity = 0;
    this._musicTimer = null;
    this._nextBeat = 0;
    this._nextPluck = 0;
    this._nextFlute = 0;
    this._beatIndex = 0;
    this._drone = null;
    this._droneApplied = -1;
    this._disposeTimer = null;
  }

  /* ------------------------------------------------------------------ */
  /*  public API                                                        */
  /* ------------------------------------------------------------------ */

  /**
   * Create/resume the shared context and build the private mix buses.
   * Safe to call from any user-gesture handler.
   * @returns {boolean}
   */
  unlock() {
    if (this._disposed) return false;
    const fx = this.fx;
    if (!fx || typeof fx.ensure !== "function") return false;
    if (!fx.ensure()) return false;
    if (!fx.ctx) return false;
    if (this.ctx !== fx.ctx) {
      this.ctx = fx.ctx;
      this._built = false;
      this._own = [];
    }
    if (!this._built) {
      try {
        this._build();
      } catch (err) {
        console.warn("CombatAudio: could not build graph", err);
        return false;
      }
    }
    if (typeof fx.resume === "function") fx.resume();
    return true;
  }

  /**
   * Fire a weapon. Layered transient + body + mechanical crack + reverb tail.
   * @param {"rifle"|"shotgun"|"smg"|"cannon"} id
   * @param {{volume?:number, gain?:number, pan?:number, pitch?:number, rate?:number}} [opts]
   */
  shot(id, opts = {}) {
    if (!this._ok()) return;
    if (!opts || typeof opts !== "object") opts = {};
    const t = this.ctx.currentTime + 0.002;
    const v = clamp(Number(opts.volume ?? opts.gain ?? 1) || 1, 0.15, 2);
    const pan = clamp(Number(opts.pan) || 0, -0.9, 0.9);
    const pitch = clamp(Number(opts.pitch ?? opts.rate ?? 1) || 1, 0.7, 1.4);
    const j = (0.94 + Math.random() * 0.12) * pitch;
    this._shotN++;

    switch (id) {
      case "shotgun": {
        this._tone({ t, f: 84 * j, f2: 32, dur: 0.34, gain: 0.3 * v, attack: 0.002 });
        this._tone({ type: "triangle", t, f: 122 * j, f2: 48, dur: 0.22, gain: 0.1 * v, attack: 0.003 });
        this._tone({ t: t + 0.004, f: 52, f2: 26, dur: 0.4, gain: 0.16 * v, attack: 0.004 });
        this._noise({
          t, dur: 0.3, gain: 0.32 * v, type: "lowpass", f: 5200 * j, f2: 240,
          Q: 0.7, rate: 0.72, pan, space: 0.5,
        });
        this._noise({
          t, dur: 0.17, gain: 0.19 * v, type: "bandpass", f: 1700 * j, f2: 380,
          Q: 0.8, rate: 0.85, pan: pan * 0.6, space: 0.2,
        });
        this._noise({
          t, dur: 0.045, gain: 0.12 * v, type: "highpass", f: 3900,
          Q: 0.6, rate: 1.15, pan: -pan * 0.5,
        });
        this._noise({
          t: t + 0.13, dur: 0.45, gain: 0.07 * v, type: "lowpass",
          f: 950, f2: 140, Q: 0.6, rate: 0.55, pan: -0.3, space: 0.75,
        });
        break;
      }
      case "smg": {
        const p = 0.93 + Math.random() * 0.15;
        this._noise({
          t, dur: 0.02, gain: 0.09 * v, type: "highpass", f: 4800 * p,
          Q: 0.6, rate: 1.2, pan, space: 0.04,
        });
        this._noise({
          t, dur: 0.06, gain: 0.15 * v, type: "bandpass", f: 3100 * p, f2: 950,
          Q: 1, rate: 1, pan: pan * 0.7, space: Math.random() < 0.25 ? 0.16 : 0.04,
        });
        this._tone({ t, f: 170 * p, f2: 76, dur: 0.055, gain: 0.13 * v, attack: 0.0015 });
        this._tone({
          type: "square", t, f: 2200 * p, f2: 1450, dur: 0.017,
          gain: 0.024 * v, attack: 0.001, pan: -pan,
        });
        break;
      }
      case "cannon": {
        this._tone({ t, f: 54 * j, f2: 22, dur: 0.62, gain: 0.32 * v, attack: 0.002 });
        this._tone({ type: "triangle", t, f: 86 * j, f2: 30, dur: 0.42, gain: 0.12 * v, attack: 0.004 });
        this._tone({ t: t + 0.02, f: 38, f2: 20, dur: 0.55, gain: 0.17 * v, attack: 0.006 });
        this._noise({
          t, dur: 0.55, gain: 0.28 * v, type: "lowpass", f: 2400 * j, f2: 80,
          Q: 0.8, rate: 0.6, pan, space: 0.65,
        });
        this._noise({
          t, dur: 0.075, gain: 0.15 * v, type: "highpass", f: 3200,
          Q: 0.6, rate: 1.2, pan: pan * 0.4,
        });
        this._metal(t + 0.004, 760 * j, 0.085 * v, { dur: 0.32, pan: -0.18, space: 0.4 });
        this._noise({
          t: t + 0.18, dur: 0.65, gain: 0.08 * v, type: "lowpass",
          f: 700, f2: 100, Q: 0.6, rate: 0.5, pan: 0.35, space: 0.85,
        });
        break;
      }
      default: {
        // Ember rifle: sharp crack, short woody body, low thump, distant tail.
        this._noise({
          t, dur: 0.032, gain: 0.24 * v, type: "highpass", f: 3600 * j,
          Q: 0.7, rate: 1.2, pan, space: 0.07,
        });
        this._noise({
          t, dur: 0.1, gain: 0.2 * v, type: "bandpass", f: 2300 * j, f2: 650,
          Q: 0.9, rate: 0.9 + Math.random() * 0.2, pan: pan * 0.5, space: 0.24,
        });
        this._noise({
          t: t + 0.004, dur: 0.12, gain: 0.16 * v, type: "lowpass",
          f: 900 * j, f2: 160, Q: 0.8, rate: 0.75, space: 0.32,
        });
        this._tone({
          t, f: 118 * j, f2: 44, dur: 0.13, gain: 0.24 * v,
          attack: 0.002, pan: pan * 0.4,
        });
        this._tone({
          type: "square", t, f: 2300 * j, f2: 1200, dur: 0.024,
          gain: 0.034 * v, attack: 0.001, pan: -pan,
        });
        this._noise({
          t: t + 0.075, dur: 0.34, gain: 0.055 * v, type: "lowpass",
          f: 1300, f2: 260, Q: 0.6, rate: 0.6,
          pan: clamp(-pan - 0.25, -1, 1), space: 0.55,
        });
      }
    }
  }

  /** Dry trigger: tiny metallic click with a spring tick. */
  dryFire() {
    if (!this._ok()) return;
    const t = this.ctx.currentTime + 0.002;
    this._noise({ t, dur: 0.018, gain: 0.1, type: "highpass", f: 3200, Q: 0.7, rate: 1.3 });
    this._metal(t + 0.002, rand(1600, 2200), 0.045, { dur: 0.045, pan: rand(-0.15, 0.15), space: 0.08 });
    this._tone({ type: "triangle", t: t + 0.004, f: 4200, f2: 3000, dur: 0.025, gain: 0.02 });
  }

  /** Cloth rustle + metal clack sequence at the start of a reload. */
  reloadStart(id) {
    if (!this._ok()) return;
    const t = this.ctx.currentTime + 0.003;
    const heavy = id === "shotgun" || id === "cannon";
    this._noise({
      t, dur: 0.22, gain: 0.05, type: "bandpass", f: 1300, f2: 550,
      Q: 0.6, attack: 0.02, pan: -0.2, space: 0.08,
    });
    this._metal(t + 0.09, rand(1100, 1650), 0.04, { dur: 0.07, pan: 0.2 });
    this._noise({
      t: t + 0.15, dur: 0.18, gain: 0.042, type: "bandpass", f: 750, f2: 1500,
      Q: 0.7, attack: 0.015, pan: 0.16,
    });
    this._tone({
      t: t + 0.26, f: heavy ? 150 : 220, f2: heavy ? 70 : 122,
      dur: 0.1, gain: heavy ? 0.1 : 0.075, attack: 0.006,
    });
    this._metal(t + 0.31, heavy ? 820 : 1450, 0.05, { dur: 0.08, pan: -0.12 });
    this._noise({
      t: t + 0.38, dur: 0.12, gain: 0.03, type: "bandpass", f: 2200,
      Q: 1.1, attack: 0.01, pan: 0.28,
    });
    if (id === "shotgun") {
      this._metal(t + 0.47, 960, 0.04, { dur: 0.09, pan: 0.1 });
    } else if (id === "cannon") {
      this._tone({ t: t + 0.4, f: 110, f2: 55, dur: 0.22, gain: 0.07, attack: 0.01 });
      this._metal(t + 0.52, 700, 0.045, { dur: 0.12, pan: -0.15, space: 0.12 });
    }
  }

  /** Magazine chunk + bolt click that seals a reload. */
  reloadEnd() {
    if (!this._ok()) return;
    const t = this.ctx.currentTime + 0.002;
    this._tone({ t, f: 165, f2: 76, dur: 0.1, gain: 0.16, attack: 0.003 });
    this._noise({ t, dur: 0.08, gain: 0.1, type: "lowpass", f: 850, f2: 220, Q: 0.7, rate: 0.9 });
    this._metal(t + 0.045, rand(1500, 1950), 0.055, { dur: 0.075, pan: 0.15 });
    this._noise({ t: t + 0.02, dur: 0.05, gain: 0.055, type: "bandpass", f: 2600, Q: 1.4, rate: 1.2, pan: -0.2 });
    this._tone({ type: "triangle", t: t + 0.06, f: 2400, f2: 1700, dur: 0.035, gain: 0.018 });
  }

  /** Tiny brass case ping; deliberately quiet enough to fire every shot. */
  shell() {
    if (!this._ok()) return;
    const t = this.ctx.currentTime + 0.002;
    const pan = rand(-0.55, 0.55);
    this._metal(t, rand(2600, 4200), 0.022, { dur: 0.055, pan, space: 0.05 });
    if (Math.random() < 0.45) {
      this._metal(t + 0.055, rand(3000, 4600), 0.009, { dur: 0.04, pan: -pan * 0.7, space: 0 });
    }
  }

  /**
   * Player bullet impact. Flesh/wood tick, plus a gold ding on a headshot.
   * @param {boolean} [headshot]
   */
  hit(headshot = false) {
    if (!this._ok()) return;
    const now = this.ctx.currentTime;
    if (now - this._lastHit < 0.018) return;
    this._lastHit = now;
    const t = now + 0.002;
    const pan = rand(-0.35, 0.35);
    this._noise({
      t, dur: 0.065, gain: 0.12, type: "bandpass", f: 900, f2: 320,
      Q: 1.3, rate: rand(0.9, 1.25), pan, space: 0.08,
    });
    this._tone({ t, f: 185, f2: 88, dur: 0.068, gain: 0.075, attack: 0.0015, pan });
    if (!headshot) {
      this._noise({ t: t + 0.004, dur: 0.018, gain: 0.05, type: "bandpass", f: 2400, Q: 2.6, rate: 1.4, pan });
    } else {
      this._tone({ type: "sine", t: t + 0.004, f: 1760, f2: 1730, dur: 0.32, gain: 0.045, attack: 0.0015, pan: -pan, space: 0.16 });
      this._tone({ type: "sine", t: t + 0.006, f: 2349, f2: 2320, dur: 0.22, gain: 0.022, attack: 0.0015, pan });
    }
  }

  /**
   * Kill confirmation: low body thunk + a short pentatonic chime.
   * @param {boolean} [headshot]
   */
  kill(headshot = false) {
    if (!this._ok()) return;
    const t = this.ctx.currentTime + 0.002;
    const pan = rand(-0.25, 0.25);
    this._tone({ t, f: 138, f2: 44, dur: 0.22, gain: 0.21, attack: 0.002, pan });
    this._tone({ type: "triangle", t, f: 240, f2: 90, dur: 0.13, gain: 0.07, attack: 0.002 });
    this._noise({
      t: t + 0.005, dur: 0.13, gain: 0.1, type: "lowpass", f: 1800, f2: 220,
      Q: 0.7, rate: 0.7, pan, space: 0.14,
    });
    if (headshot) {
      this._bell(t + 0.03, 880, 0.045, 0.7, pan * 0.5);
      this._tone({ type: "sine", t: t + 0.05, f: 1760, dur: 0.5, gain: 0.018, attack: 0.002, pan: -pan });
    } else {
      this._bell(t + 0.03, 587.33, 0.034, 0.55, pan * 0.5);
    }
  }

  /** Low body hit taken by the player. */
  hurt() {
    if (!this._ok()) return;
    const t = this.ctx.currentTime + 0.002;
    this._tone({ t, f: 96, f2: 42, dur: 0.28, gain: 0.28, attack: 0.002 });
    this._tone({ type: "triangle", t, f: 158, f2: 62, dur: 0.18, gain: 0.075, attack: 0.003 });
    this._noise({
      t, dur: 0.21, gain: 0.12, type: "lowpass", f: 720, f2: 130,
      Q: 0.7, rate: 0.7, pan: rand(-0.12, 0.12), space: 0.12,
    });
  }

  /** Pickup jingle. Kinds: health/paper, armor/jade, ammo/wood, grenade/gourd. */
  pickup(kind) {
    if (!this._ok()) return;
    const t = this.ctx.currentTime + 0.002;
    switch (kind) {
      case "armor":
      case "jade": {
        this._bell(t, 1046.5, 0.055, 0.55, 0.12);
        this._bell(t + 0.055, 1568.0, 0.024, 0.4, -0.14);
        this._noise({ t, dur: 0.09, gain: 0.022, type: "highpass", f: 4500, rate: 1.2, space: 0.1 });
        break;
      }
      case "ammo":
      case "wood": {
        this._tone({ type: "triangle", t, f: 430, f2: 255, dur: 0.075, gain: 0.075, attack: 0.0015, pan: -0.08 });
        this._noise({ t, dur: 0.045, gain: 0.045, type: "bandpass", f: 1400, Q: 1.6, pan: 0.1 });
        this._tone({ type: "triangle", t: t + 0.09, f: 360, f2: 230, dur: 0.06, gain: 0.045, attack: 0.0015, pan: 0.12 });
        break;
      }
      case "grenade":
      case "gourd": {
        this._tone({ t, f: 300, f2: 175, dur: 0.12, gain: 0.075, attack: 0.003, pan: -0.08 });
        this._tone({ type: "sine", t: t + 0.03, f: 520, f2: 300, dur: 0.1, gain: 0.03, attack: 0.003 });
        this._noise({ t, dur: 0.075, gain: 0.04, type: "lowpass", f: 900, f2: 260, rate: 0.9, pan: 0.1 });
        break;
      }
      default: {
        this._noise({
          t, dur: 0.15, gain: 0.055, type: "bandpass", f: 2500, f2: 1700,
          Q: 0.7, attack: 0.012, pan: -0.12, space: 0.06,
        });
        this._noise({
          t: t + 0.055, dur: 0.12, gain: 0.04, type: "bandpass", f: 3200,
          Q: 0.8, attack: 0.01, pan: 0.16, space: 0.05,
        });
        this._tone({ type: "sine", t, f: 1320, f2: 1280, dur: 0.18, gain: 0.018, attack: 0.004, pan: 0.1 });
      }
    }
  }

  /** Explosion: sub boom, low blast, debris ticks and a long rumble tail. */
  explosion(size = 1) {
    if (!this._ok()) return;
    const s = clamp(Number(size) || 1, 0.35, 2.6);
    const t = this.ctx.currentTime + 0.002;
    const v = clamp(0.55 + s * 0.45, 0.6, 1.5);
    const pan = rand(-0.2, 0.2);

    this._tone({ t, f: 68 / Math.sqrt(s), f2: 21, dur: 0.55 + 0.22 * s, gain: 0.36 * v, attack: 0.003 });
    this._tone({ type: "triangle", t, f: 104 / Math.sqrt(s), f2: 34, dur: 0.32, gain: 0.14 * v, attack: 0.004 });
    this._tone({ t: t + 0.02, f: 40, f2: 18, dur: 0.55, gain: 0.16 * v, attack: 0.006 });
    this._noise({
      t, dur: 0.42 + 0.24 * s, gain: 0.34 * v, type: "lowpass",
      f: 2800, f2: 85, Q: 0.75, rate: 0.58, pan, space: 0.5,
    });
    this._noise({ t, dur: 0.07, gain: 0.18 * v, type: "highpass", f: 2400, Q: 0.6, rate: 1.15, pan: -pan });
    this._noise({
      t: t + 0.12, dur: 0.55 + 0.3 * s, gain: 0.12 * v, type: "lowpass",
      f: 480, f2: 75, Q: 0.6, rate: 0.5, pan: -0.3, space: 0.8,
    });

    const debris = Math.round(7 + s * 5);
    for (let i = 0; i < debris; i++) {
      const dt = rand(0.1, 0.55 + 0.2 * s);
      this._noise({
        t: t + dt, dur: rand(0.025, 0.07), gain: rand(0.018, 0.05) * v,
        type: "highpass", f: rand(2000, 5200), Q: 0.8, rate: rand(1.1, 1.7),
        pan: rand(-0.65, 0.65), space: 0.1,
      });
    }
  }

  /** Grenade throw: two-stage cloth-and-air whoosh. */
  grenadeThrow() {
    if (!this._ok()) return;
    const t = this.ctx.currentTime + 0.002;
    const pan = rand(-0.2, 0.2);
    this._noise({
      t, dur: 0.15, gain: 0.11, type: "bandpass", f: 360, f2: 1500,
      Q: 0.7, attack: 0.018, pan, space: 0.05,
    });
    this._noise({
      t: t + 0.1, dur: 0.2, gain: 0.08, type: "bandpass", f: 1500, f2: 420,
      Q: 0.8, attack: 0.02, pan: -pan, space: 0.06,
    });
    this._tone({ type: "sine", t, f: 180, f2: 90, dur: 0.16, gain: 0.026, attack: 0.02 });
  }

  /** Melee swoosh followed by a compact impact. */
  melee() {
    if (!this._ok()) return;
    const t = this.ctx.currentTime + 0.002;
    const pan = rand(-0.2, 0.2);
    this._noise({
      t, dur: 0.17, gain: 0.08, type: "bandpass", f: 1150, f2: 340,
      Q: 0.75, attack: 0.018, pan, space: 0.08,
    });
    this._tone({ type: "sine", t, f: 220, f2: 130, dur: 0.13, gain: 0.024, attack: 0.015 });
    this._noise({
      t: t + 0.145, dur: 0.09, gain: 0.11, type: "lowpass", f: 1300, f2: 220,
      Q: 0.7, rate: 0.8, pan: -pan, space: 0.16,
    });
    this._tone({ t: t + 0.145, f: 150, f2: 56, dur: 0.12, gain: 0.13, attack: 0.002 });
    this._noise({
      t: t + 0.15, dur: 0.025, gain: 0.055, type: "bandpass", f: 2600,
      Q: 2.2, rate: 1.2, pan,
    });
  }

  /** Dash: air rushing past the ears. */
  dash() {
    if (!this._ok()) return;
    const t = this.ctx.currentTime + 0.002;
    const pan = rand(-0.25, 0.25);
    this._noise({
      t, dur: 0.24, gain: 0.1, type: "bandpass", f: 480, f2: 1900,
      Q: 0.6, attack: 0.028, pan, space: 0.12,
    });
    this._noise({
      t: t + 0.07, dur: 0.19, gain: 0.07, type: "bandpass", f: 1800, f2: 320,
      Q: 0.7, attack: 0.02, pan: -pan, space: 0.08,
    });
    this._tone({ type: "sine", t: t + 0.02, f: 220, f2: 380, dur: 0.18, gain: 0.026, attack: 0.04 });
  }

  /** Enemy materialisation cue: ink whisper or wood creak by kind. */
  spawn(kind) {
    if (!this._ok()) return;
    const t = this.ctx.currentTime + 0.002;
    const pan = rand(-0.55, 0.55);

    this._noise({
      t, dur: 0.55, gain: 0.045, type: "bandpass", f: 700, f2: 300,
      Q: 1.8, attack: 0.08, pan, space: 0.3,
    });

    switch (kind) {
      case "brute":
        this._tone({
          type: "sawtooth", t, f: 88, f2: 64, dur: 0.6, gain: 0.032,
          attack: 0.08, pan: pan * 0.4, filterType: "lowpass", filterF: 260, filterQ: 2,
          space: 0.2,
        });
        this._tone({
          type: "sawtooth", t: t + 0.02, f: 91, f2: 67, dur: 0.55, gain: 0.02,
          attack: 0.07, pan: -pan * 0.3, filterType: "lowpass", filterF: 220, filterQ: 2,
        });
        this._noise({ t: t + 0.1, dur: 0.35, gain: 0.035, type: "bandpass", f: 520, Q: 4, attack: 0.03, pan });
        this._noise({
          t: t + 0.04, dur: 0.3, gain: 0.03, type: "bandpass", f: 460, f2: 760,
          Q: 6, attack: 0.02, pan,
        });
        this._noise({
          t: t + 0.27, dur: 0.2, gain: 0.02, type: "bandpass", f: 700, f2: 410,
          Q: 7, attack: 0.02, pan: -pan,
        });
        break;
      case "guard":
        this._noise({
          t: t + 0.06, dur: 0.22, gain: 0.04, type: "bandpass", f: 2500, Q: 0.8,
          attack: 0.02, pan: pan * 0.6, space: 0.08,
        });
        this._noise({
          t: t + 0.2, dur: 0.18, gain: 0.026, type: "bandpass", f: 3200, Q: 0.9,
          attack: 0.015, pan: -pan * 0.5,
        });
        break;
      case "bomber":
        this._noise({
          t, dur: 0.5, gain: 0.03, type: "highpass", f: 2300,
          Q: 0.6, attack: 0.12, pan, space: 0.1,
        });
        this._noise({ t: t + 0.14, dur: 0.04, gain: 0.018, type: "bandpass", f: 3800, Q: 2, pan: -pan });
        this._noise({ t: t + 0.33, dur: 0.035, gain: 0.015, type: "bandpass", f: 4400, Q: 2, pan: pan * 0.5 });
        break;
      case "wisp":
        this._noise({
          t, dur: 0.7, gain: 0.035, type: "highpass", f: 1300,
          Q: 0.7, attack: 0.06, pan: -pan, space: 0.22,
        });
        this._tone({ type: "sine", t: t + 0.05, f: 1046.5, f2: 880, dur: 0.55, gain: 0.014, attack: 0.08, pan: pan * 0.5 });
        break;
      default:
        this._tone({
          type: "sine", t, f: 220, f2: 155, dur: 0.5, gain: 0.012,
          attack: 0.08, pan: -pan * 0.4,
        });
    }
  }

  /** Ranged enemy attack: ember hiss with a plucked pitch. */
  enemyShot(kind) {
    if (!this._ok()) return;
    const t = this.ctx.currentTime + 0.002;
    const pan = rand(-0.5, 0.5);
    this._noise({
      t, dur: 0.085, gain: 0.075, type: "bandpass", f: 1800, f2: 700,
      Q: 1.3, attack: 0.005, pan, space: 0.12,
    });
    if (kind === "wisp") {
      this._tone({ type: "sine", t, f: 880, f2: 620, dur: 0.11, gain: 0.04, attack: 0.003, pan });
      this._tone({ type: "sine", t: t + 0.02, f: 1760, f2: 1400, dur: 0.08, gain: 0.018, attack: 0.003, pan: -pan });
    } else if (kind === "brute" || kind === "boss") {
      this._tone({ type: "sine", t, f: 260, f2: 150, dur: 0.18, gain: 0.06, attack: 0.003, pan });
      this._noise({ t, dur: 0.12, gain: 0.045, type: "lowpass", f: 1200, f2: 350, rate: 0.8, pan: -pan });
    } else {
      this._tone({ type: "sine", t, f: 430, f2: 260, dur: 0.12, gain: 0.05, attack: 0.003, pan });
      this._tone({ type: "triangle", t: t + 0.008, f: 860, f2: 540, dur: 0.08, gain: 0.018, attack: 0.003, pan: -pan });
    }
  }

  /** Boss roar: sub, detuned saws, a growl band and a long room tail. */
  bossRoar() {
    if (!this._ok()) return;
    const t = this.ctx.currentTime + 0.002;

    this._tone({ t, f: 46, f2: 27, dur: 1.25, gain: 0.28, attack: 0.04, pan: -0.08, space: 0.5 });
    this._tone({
      type: "sawtooth", t, f: 57, f2: 33, dur: 1.3, gain: 0.16,
      attack: 0.06, pan: -0.24, filterType: "lowpass", filterF: 480, filterF2: 115,
      filterQ: 1.1, space: 0.45,
    });
    this._tone({
      type: "sawtooth", t: t + 0.015, f: 60, f2: 35, dur: 1.22, gain: 0.12,
      attack: 0.07, pan: 0.26, filterType: "lowpass", filterF: 420, filterF2: 130,
      filterQ: 1.2, space: 0.35,
    });
    this._noise({
      t, dur: 1.35, gain: 0.12, type: "lowpass", f: 760, f2: 120,
      Q: 0.8, attack: 0.08, pan: 0, space: 0.55,
    });

    // Modulated growl band for a throaty, animal edge.
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(78, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 1);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(430, t);
    bp.frequency.exponentialRampToValueAtTime(175, t + 1.25);
    bp.Q.value = 3.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.45);
    const lfo = ctx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = 19;
    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(0, t);
    lfoGain.gain.linearRampToValueAtTime(0.02, t + 0.25);
    lfo.connect(lfoGain).connect(g.gain);
    const panner = this._panner(0.16);
    const send = this._send(g, 0.3);
    o.connect(bp).connect(g);
    if (panner) g.connect(panner).connect(this.sfxBus);
    else g.connect(this.sfxBus);
    o.start(t);
    lfo.start(t);
    o.stop(t + 1.5);
    lfo.stop(t + 1.5);
    const garbage = [o, bp, g, lfo, lfoGain, panner, send].filter(Boolean);
    o.onended = () => this._disconnectAll(garbage);
  }

  /** Boss death: roar falling into a deep gong and sub collapse. */
  bossDeath() {
    if (!this._ok()) return;
    const t = this.ctx.currentTime + 0.002;
    this._tone({
      type: "sawtooth", t, f: 64, f2: 19, dur: 2.3, gain: 0.17,
      attack: 0.05, pan: -0.18, filterType: "lowpass", filterF: 620, filterF2: 90,
      filterQ: 1.1, space: 0.55,
    });
    this._tone({
      type: "sawtooth", t: t + 0.03, f: 58, f2: 17, dur: 2.5, gain: 0.11,
      attack: 0.08, pan: 0.22, filterType: "lowpass", filterF: 500, filterF2: 80,
      filterQ: 1.2, space: 0.45,
    });
    this._tone({ t, f: 40, f2: 18, dur: 2, gain: 0.19, attack: 0.05, space: 0.4 });
    this._noise({
      t, dur: 2.3, gain: 0.1, type: "lowpass", f: 620, f2: 70,
      Q: 0.7, attack: 0.15, space: 0.7,
    });
    this._gong(t + 0.35, 82.41, 0.12, 3.2, 0, this.sfxBus);
    this._bell(t + 0.55, 293.66, 0.018, 2.2, -0.2);
  }

  /** Taiko hit + bamboo-horn call announcing a wave. */
  waveStart(wave = 1) {
    if (!this._ok()) return;
    const t = this.ctx.currentTime + 0.002;
    const w = clamp(Number(wave) || 1, 1, 20);
    this._taiko(t, 0.3, -0.1, this.sfxBus);
    this._taiko(t + 0.16, 0.18, 0.14, this.sfxBus);
    this._gong(t + 0.02, 98, 0.035, 1.2, 0, this.sfxBus);

    const base = 392 * Math.pow(1.012, Math.min(w, 8));
    this._tone({
      type: "triangle", t: t + 0.22, f: base, f2: base * 1.335, dur: 0.42,
      gain: 0.045, attack: 0.05, hold: 0.08, pan: 0.08,
      filterType: "lowpass", filterF: 1500, filterQ: 0.8, space: 0.25,
    });
    this._tone({
      type: "triangle", t: t + 0.62, f: base * 1.335, f2: base * 1.122, dur: 0.55,
      gain: 0.034, attack: 0.05, hold: 0.1, pan: -0.1,
      filterType: "lowpass", filterF: 1400, filterQ: 0.8, space: 0.3,
    });
    this._noise({
      t: t + 0.22, dur: 0.3, gain: 0.018, type: "bandpass", f: 950,
      Q: 1.4, attack: 0.05, pan: 0.1, space: 0.2,
    });
  }

  /** Gong and bright chime for a cleared wave. */
  waveClear() {
    if (!this._ok()) return;
    const t = this.ctx.currentTime + 0.002;
    this._gong(t, 98, 0.13, 2.4, 0, this.sfxBus);
    this._bell(t + 0.42, 587.33, 0.045, 1.1, -0.16);
    this._bell(t + 0.52, 880, 0.032, 0.95, 0.18);
    this._bell(t + 0.63, 1174.66, 0.022, 0.85, -0.06);
    this._noise({
      t: t + 0.25, dur: 1.1, gain: 0.02, type: "highpass", f: 4200,
      Q: 0.6, attack: 0.2, pan: 0.2, space: 0.5,
    });
  }

  /** Bamboo-slip upgrade cards sliding open. */
  upgradeOpen() {
    if (!this._ok()) return;
    const t = this.ctx.currentTime + 0.002;
    this._noise({
      t, dur: 0.22, gain: 0.04, type: "bandpass", f: 1900, f2: 900,
      Q: 0.6, attack: 0.035, pan: -0.15, space: 0.08,
    });
    this._tone({ type: "triangle", t: t + 0.05, f: 340, f2: 270, dur: 0.06, gain: 0.035, attack: 0.003 });
    this._tone({ type: "sine", t: t + 0.08, f: 523.25, f2: 528, dur: 0.6, gain: 0.03, attack: 0.02, pan: 0.12, space: 0.25 });
    this._tone({ type: "sine", t: t + 0.2, f: 783.99, f2: 790, dur: 0.5, gain: 0.02, attack: 0.02, pan: -0.12, space: 0.2 });
  }

  /** Upgrade chosen: a decisive little gold chime. */
  upgradePick() {
    if (!this._ok()) return;
    const t = this.ctx.currentTime + 0.002;
    this._noise({ t, dur: 0.045, gain: 0.03, type: "bandpass", f: 2600, Q: 1.4, pan: 0.1 });
    this._bell(t + 0.01, 880, 0.048, 0.7, 0.08);
    this._bell(t + 0.07, 1318.51, 0.024, 0.55, -0.12);
    this._tone({ type: "triangle", t: t + 0.02, f: 660, f2: 990, dur: 0.1, gain: 0.022, attack: 0.003 });
  }

  /**
   * Toggle the low-health heartbeat. The loop is driven from update() using
   * WebAudio timing, so it never stacks timers.
   * @param {boolean} on
   */
  lowHealth(on) {
    const want = !!on;
    if (!want) {
      if (!this._hbOn) return;
      this._hbOn = false;
      this._hbNext = 0;
      if (this.ctx && this._built) {
        const g = this.heartbeatBus.gain;
        const now = this.ctx.currentTime;
        this._hold(g, now);
        g.linearRampToValueAtTime(0.0001, now + 0.35);
      }
      return;
    }
    if (this._hbOn) return;
    if (!this.unlock()) return;
    this._hbOn = true;
    this._hbNext = this.ctx.currentTime + 0.12;
    const g = this.heartbeatBus.gain;
    const now = this.ctx.currentTime;
    this._hold(g, now);
    g.linearRampToValueAtTime(HEARTBEAT_BUS_GAIN, now + 0.2);
  }

  /** Defeat: fade the score out under a long, low drone. */
  gameOver() {
    if (!this._ok()) return;
    this._stopMusic(1.4);
    this.lowHealth(false);
    const t = this.ctx.currentTime + 0.002;
    this._tone({
      type: "sine", t, f: 55, f2: 36.71, dur: 1.6, gain: 0.11,
      attack: 0.4, hold: 3.1, space: 0.3,
    });
    this._tone({
      type: "sawtooth", t, f: 36.71, f2: 36.4, dur: 1.8, gain: 0.035,
      attack: 0.6, hold: 2.7, pan: -0.2,
      filterType: "lowpass", filterF: 180, filterQ: 1.2, space: 0.3,
    });
    this._tone({
      type: "sine", t: t + 0.05, f: 73.42, f2: 72.8, dur: 1.6, gain: 0.035,
      attack: 0.5, hold: 2.8, pan: 0.18,
    });
    this._noise({
      t, dur: 4.2, gain: 0.035, type: "lowpass", f: 320, f2: 90,
      Q: 0.6, attack: 0.7, pan: 0, space: 0.2,
    });
    this._gong(t + 1.1, 73.42, 0.055, 3.4, -0.1, this.sfxBus);
  }

  /** Victory: a full gong and an ascending pentatonic chime. */
  victory() {
    if (!this._ok()) return;
    this._stopMusic(1.3);
    this.lowHealth(false);
    const t = this.ctx.currentTime + 0.002;
    this._gong(t, 73.42, 0.13, 3.4, 0, this.sfxBus);
    const notes = [587.33, 698.46, 880, 1046.5, 1174.66];
    notes.forEach((f, i) => {
      this._bell(t + 0.22 + i * 0.17, f, 0.042 - i * 0.004, 1.5 - i * 0.1, i % 2 ? 0.22 : -0.22);
    });
    this._tone({
      type: "triangle", t: t + 0.2, f: 293.66, f2: 587.33, dur: 1.8,
      gain: 0.022, attack: 0.1, hold: 0.4, pan: -0.1, space: 0.4,
    });
    this._noise({
      t: t + 0.45, dur: 1.6, gain: 0.022, type: "highpass", f: 3800,
      Q: 0.6, attack: 0.4, pan: 0.2, space: 0.55,
    });
  }

  /**
   * Start/stop the generative night score.
   * @param {boolean} on
   * @param {number} [intensity] 0 = sparse night, 0.5 = combat, 1 = boss/low health
   */
  setMusic(on, intensity = 0) {
    if (this._disposed) return;
    this._musicUser = clamp(Number(intensity) || 0, 0, 1);
    if (!on) {
      if (this._musicOn || this._drone || this._musicTimer) this._stopMusic(1.1);
      return;
    }
    // Consumers may call this every frame; only touch the graph on a transition.
    if (this._musicOn) return;
    if (!this.unlock()) return;
    this._musicOn = true;
    const now = this.ctx.currentTime;
    const g = this.musicBus.gain;
    this._hold(g, now);
    g.linearRampToValueAtTime(MUSIC_BUS_GAIN, now + 1.4);

    if (!this._drone) this._startDrone();
    this._nextBeat = now + 0.12;
    this._beatIndex = 0;
    this._nextPluck = now + rand(0.8, 2.8);
    this._nextFlute = now + rand(3.5, 6.5);
    this._scheduleMusic();
  }

  /**
   * Called every frame. Smooths music intensity, reacts to low-health/boss
   * state and pumps the heartbeat loop.
   * @param {number} dt
   * @param {{intensity?:number, musicIntensity?:number, threat?:number,
   *          lowHealth?:boolean, boss?:boolean}} [state]
   */
  update(dt, state = {}) {
    if (this._disposed || !this.ctx) return;
    const d = clamp(Number(dt) || 0, 0, 0.1);
    if (!state || typeof state !== "object") state = {};

    if (typeof state.lowHealth === "boolean" && state.lowHealth !== this._hbOn) {
      this.lowHealth(state.lowHealth);
    }

    if (this._musicOn) {
      let target = this._musicUser;
      if (typeof state.intensity === "number") target = Math.max(target, state.intensity);
      if (typeof state.musicIntensity === "number") target = Math.max(target, state.musicIntensity);
      if (typeof state.threat === "number") {
        target = Math.max(target, 0.25 + clamp(state.threat, 0, 1) * 0.5);
      }
      if (state.boss) target = Math.max(target, 0.84);
      if (this._hbOn) target = Math.max(target, 0.52);
      target = clamp(target, 0, 1);
      const k = 1 - Math.exp(-d * 1.2);
      this._musicIntensity += (target - this._musicIntensity) * k;

      if (this._drone && Math.abs(this._musicIntensity - this._droneApplied) > 0.04) {
        const dg = this._drone.intensityGain.gain;
        dg.setTargetAtTime(0.0001 + this._musicIntensity * 0.025, this.ctx.currentTime, 0.7);
        this._droneApplied = this._musicIntensity;
      }
    }

    this._heartbeatUpdate();
  }

  /** Stop the score and heartbeat; one-shot tails are allowed to ring out. */
  stop() {
    this._stopMusic(0.45);
    this.lowHealth(false);
    if (this._musicTimer) {
      clearTimeout(this._musicTimer);
      this._musicTimer = null;
    }
  }

  /** Tear down only our own graph. Never closes the shared AudioContext. */
  dispose() {
    if (this._disposed) return;
    this._stopMusic(0.15);
    this.lowHealth(false);
    this._disposed = true;
    if (this._musicTimer) {
      clearTimeout(this._musicTimer);
      this._musicTimer = null;
    }
    if (this.ctx && this._built) {
      const now = this.ctx.currentTime;
      for (const bus of [this.sfxBus, this.musicBus, this.heartbeatBus]) {
        this._hold(bus.gain, now);
        bus.gain.linearRampToValueAtTime(0.0001, now + 0.08);
      }
    }
    const finish = () => {
      for (const node of this._own) this._disconnectAll([node]);
      this._own.length = 0;
      this._built = false;
    };
    if (this.ctx) {
      this._disposeTimer = setTimeout(finish, 140);
    } else {
      finish();
    }
  }

  /* ------------------------------------------------------------------ */
  /*  internals                                                          */
  /* ------------------------------------------------------------------ */

  _ok() {
    if (this._disposed) return false;
    if (!this.fx || this.fx.muted) return false;
    return this.unlock();
  }

  _build() {
    const ctx = this.ctx;
    const fx = this.fx;

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = SFX_BUS_GAIN;
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.0001;
    this.heartbeatBus = ctx.createGain();
    this.heartbeatBus.gain.value = 0.0001;

    this.glue = ctx.createDynamicsCompressor();
    this.glue.threshold.value = -12;
    this.glue.knee.value = 22;
    this.glue.ratio.value = 3;
    this.glue.attack.value = 0.004;
    this.glue.release.value = 0.24;

    this.sfxBus.connect(this.glue);
    this.musicBus.connect(this.glue);
    this.heartbeatBus.connect(this.glue);
    this.glue.connect(fx.master);

    this._own.push(this.sfxBus, this.musicBus, this.heartbeatBus, this.glue);

    // Shared reverb-ish tail: three damped feedback delays in parallel.
    this.spaceIn = ctx.createGain();
    this.spaceIn.gain.value = 1;
    this.spaceHp = ctx.createBiquadFilter();
    this.spaceHp.type = "highpass";
    this.spaceHp.frequency.value = 170;
    this.spaceHp.Q.value = 0.6;
    this.spaceOut = ctx.createGain();
    this.spaceOut.gain.value = 0.55;
    this.spaceIn.connect(this.spaceHp);
    this.spaceOut.connect(this.glue);
    this._own.push(this.spaceIn, this.spaceHp, this.spaceOut);

    const taps = [
      { time: 0.081, in: 0.6, fb: 0.36, damp: 2200, pan: -0.6 },
      { time: 0.127, in: 0.48, fb: 0.31, damp: 1550, pan: 0.55 },
      { time: 0.191, in: 0.36, fb: 0.26, damp: 1050, pan: -0.15 },
    ];
    for (const tap of taps) {
      const delay = ctx.createDelay(1.0);
      delay.delayTime.value = tap.time;
      const inGain = ctx.createGain();
      inGain.gain.value = tap.in;
      const damp = ctx.createBiquadFilter();
      damp.type = "lowpass";
      damp.frequency.value = tap.damp;
      damp.Q.value = 0.5;
      const feedback = ctx.createGain();
      feedback.gain.value = tap.fb;
      const panner = this._panner(tap.pan);
      this.spaceHp.connect(inGain).connect(delay);
      delay.connect(damp);
      damp.connect(feedback).connect(delay);
      damp.connect(panner).connect(this.spaceOut);
      this._own.push(delay, inGain, damp, feedback, panner);
    }

    this._noiseBuffer = fx.noise || (typeof fx.makeNoise === "function" ? fx.makeNoise(2.0) : null);
    this._built = true;
  }

  _panner(pan) {
    if (!this.ctx || Math.abs(pan) < 0.0005) return null;
    if (typeof this.ctx.createStereoPanner !== "function") return null;
    const p = this.ctx.createStereoPanner();
    p.pan.value = clamp(pan, -1, 1);
    return p;
  }

  /** Cancel a gain ramp without jumping, then start a new ramp from there. */
  _hold(param, now) {
    if (typeof param.cancelAndHoldAtTime === "function") {
      try {
        param.cancelAndHoldAtTime(now);
        return;
      } catch (_) {
        /* fall through */
      }
    }
    param.cancelScheduledValues(now);
    param.setValueAtTime(pos(param.value), now);
  }

  _send(node, amount) {
    if (!this.spaceIn || !(amount > 0)) return null;
    const g = this.ctx.createGain();
    g.gain.value = clamp(amount, 0, 1.5);
    node.connect(g);
    g.connect(this.spaceIn);
    return g;
  }

  _disconnectAll(nodes) {
    for (const n of nodes) {
      if (!n) continue;
      try {
        n.disconnect();
      } catch (_) {
        /* already disconnected */
      }
    }
  }

  /**
   * One oscillator voice. Envelope: silence -> peak (attack) -> hold -> decay.
   */
  _tone(opts) {
    const ctx = this.ctx;
    if (!ctx) return;
    const {
      type = "sine", f = 220, f2 = null, t = 0, dur = 0.2, gain = 0.1,
      attack = 0.004, hold = 0, pan = 0, dest = this.sfxBus, space = 0,
      detune = 0, filterType = null, filterF = 0, filterF2 = null, filterQ = 0.8,
    } = opts;
    if (!dest) return;

    const t0 = Math.max(t, ctx.currentTime);
    const peakT = t0 + Math.max(0.0008, attack);
    const endT = peakT + Math.max(0, hold) + Math.max(0.012, dur);
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(pos(f), t0);
    if (f2 != null) o.frequency.exponentialRampToValueAtTime(pos(f2), endT);
    if (detune) o.detune.value = detune;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(pos(gain), peakT);
    if (hold > 0) g.gain.setValueAtTime(pos(gain), peakT + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, endT);

    let filter = null;
    if (filterType) {
      filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(pos(filterF || 800), t0);
      if (filterF2 != null) filter.frequency.exponentialRampToValueAtTime(pos(filterF2), endT);
      filter.Q.value = filterQ;
      o.connect(filter).connect(g);
    } else {
      o.connect(g);
    }

    const panner = this._panner(pan);
    const send = this._send(g, space);
    if (panner) g.connect(panner).connect(dest);
    else g.connect(dest);

    o.start(t0);
    o.stop(endT + 0.04);
    const garbage = [o, g, filter, panner, send];
    o.onended = () => this._disconnectAll(garbage);
  }

  /**
   * One filtered-noise voice. Always uses the shared AudioFX noise buffer.
   */
  _noise(opts) {
    const ctx = this.ctx;
    if (!ctx || !this._noiseBuffer) return;
    const {
      t = 0, dur = 0.2, gain = 0.1, attack = 0.003, hold = 0, type = "bandpass",
      f = 1000, f2 = null, Q = 1, rate = 1, pan = 0, dest = this.sfxBus, space = 0,
    } = opts;
    if (!dest) return;

    const t0 = Math.max(t, ctx.currentTime);
    const peakT = t0 + Math.max(0.0008, attack);
    const endT = peakT + Math.max(0, hold) + Math.max(0.01, dur);
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    src.loop = true;
    src.playbackRate.value = clamp(rate, 0.25, 3);

    const bp = ctx.createBiquadFilter();
    bp.type = type;
    bp.frequency.setValueAtTime(pos(f), t0);
    if (f2 != null) bp.frequency.exponentialRampToValueAtTime(pos(f2), endT);
    bp.Q.value = clamp(Q, 0.01, 30);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(pos(gain), peakT);
    if (hold > 0) g.gain.setValueAtTime(pos(gain), peakT + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, endT);

    src.connect(bp).connect(g);
    const panner = this._panner(pan);
    const send = this._send(g, space);
    if (panner) g.connect(panner).connect(dest);
    else g.connect(dest);

    src.start(t0, Math.random() * 1.5);
    src.stop(endT + 0.05);
    const garbage = [src, bp, g, panner, send];
    src.onended = () => this._disconnectAll(garbage);
  }

  /** Short inharmonic metal strike. */
  _metal(t, base, gain, { dur = 0.08, pan = 0, space = 0.08, dest = this.sfxBus } = {}) {
    const ratios = [1, 1.51, 2.32, 3.19];
    const b = pos(base);
    for (let i = 0; i < ratios.length; i++) {
      this._tone({
        type: "sine",
        t: t + i * 0.0015,
        f: b * ratios[i] * (1 + rand(-0.004, 0.004)),
        dur: Math.max(0.02, dur * (1 - i * 0.17)),
        gain: gain / (1 + i * 1.6),
        attack: 0.001,
        pan: pan + (i % 2 ? 0.06 : -0.06),
        dest,
        space: i === 0 ? space : 0,
      });
    }
  }

  /** Bell/gong partial stack. */
  _bell(t, f, gain, dur = 1.2, pan = 0, { dest = this.sfxBus, space = 0.22, gong = false } = {}) {
    const ratios = gong
      ? [1, 1.48, 2.09, 2.74, 3.66, 4.97]
      : [1, 2.01, 2.98, 4.18];
    const count = gong ? ratios.length : 4;
    for (let i = 0; i < count; i++) {
      this._tone({
        type: "sine",
        t: t + i * 0.002,
        f: f * ratios[i],
        dur: Math.max(0.12, dur * (1 - i * 0.1)),
        gain: gain / (1 + i * (gong ? 1.1 : 1.5)),
        attack: 0.0015,
        pan: pan + (i % 2 ? 0.08 : -0.08),
        dest,
        space: i === 0 ? space : 0,
      });
    }
  }

  _gong(t, f, gain, dur = 2.2, pan = 0, dest = this.sfxBus) {
    this._bell(t, f, gain, dur, pan, { dest, space: 0.5, gong: true });
    this._noise({
      t, dur: dur * 0.7, gain: gain * 0.16, type: "highpass", f: 2800,
      Q: 0.6, attack: 0.02, pan: -pan, dest, space: 0.4,
    });
  }

  _taiko(t, amp, pan = 0, dest = this.musicBus) {
    const a = clamp(amp, 0.001, 0.6);
    const j = rand(0.95, 1.05);
    this._tone({
      t, f: 88 * j, f2: 37, dur: 0.28, gain: a, attack: 0.002,
      pan, dest, space: 0.22,
    });
    this._tone({
      type: "triangle", t, f: 132 * j, f2: 62, dur: 0.16, gain: a * 0.34,
      attack: 0.003, pan: -pan * 0.5, dest,
    });
    this._noise({
      t, dur: 0.09, gain: a * 0.3, type: "lowpass", f: 900 * j, f2: 180,
      Q: 0.7, attack: 0.001, pan, dest, space: 0.12,
    });
    this._noise({
      t, dur: 0.026, gain: a * 0.07, type: "bandpass", f: 2300 * j,
      Q: 2, rate: 1.4, attack: 0.001, pan: -pan, dest,
    });
  }

  _woodblock(t, amp, pan = 0) {
    const a = clamp(amp, 0.001, 0.1);
    this._tone({
      type: "triangle", t, f: 760, f2: 620, dur: 0.035, gain: a,
      attack: 0.001, pan, dest: this.musicBus,
    });
    this._noise({
      t, dur: 0.014, gain: a * 0.35, type: "highpass", f: 3000,
      Q: 0.8, attack: 0.001, pan: -pan, dest: this.musicBus,
    });
  }

  /** Guqin-like pluck: warm triangle body, octave shimmer, pick noise. */
  _guqin(t, f, amp, pan) {
    const a = clamp(amp, 0.005, 0.16);
    this._tone({
      type: "triangle", t, f, f2: f * 0.998, dur: 1.5, gain: a,
      attack: 0.004, pan, dest: this.musicBus, space: 0.38,
      filterType: "lowpass", filterF: 2100, filterQ: 0.6,
    });
    this._tone({
      type: "sine", t: t + 0.003, f: f * 2.003, dur: 0.7, gain: a * 0.22,
      attack: 0.003, pan: pan * 0.7, dest: this.musicBus, space: 0.2,
    });
    this._tone({
      type: "sawtooth", t, f: f * 1.001, dur: 0.34, gain: a * 0.1,
      attack: 0.003, pan: -pan * 0.4, dest: this.musicBus,
      filterType: "lowpass", filterF: 900, filterQ: 0.9,
    });
    this._noise({
      t, dur: 0.03, gain: a * 0.15, type: "bandpass", f: 2600, Q: 2.4,
      rate: 1.6, attack: 0.001, pan, dest: this.musicBus, space: 0.08,
    });
  }

  /** Breathy bamboo flute voice with a slow vibrato. */
  _flute(t, f, amp, pan) {
    const ctx = this.ctx;
    if (!ctx) return;
    const a = clamp(amp, 0.005, 0.14);
    const t0 = Math.max(t, ctx.currentTime);

    this._noise({
      t: t0, dur: 1.0, gain: a * 0.5, type: "bandpass", f: 1250, f2: 950,
      Q: 1.4, attack: 0.28, hold: 0.16, pan: pan * 0.8,
      dest: this.musicBus, space: 0.45,
    });

    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(pos(f * 0.994), t0);
    o.frequency.exponentialRampToValueAtTime(pos(f), t0 + 0.28);
    const lfo = ctx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = 4.6;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 5;
    lfo.connect(lfoGain).connect(o.detune);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(pos(a * 0.22), t0 + 0.22);
    g.gain.setValueAtTime(pos(a * 0.22), t0 + 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.7);
    const o2 = ctx.createOscillator();
    o2.type = "triangle";
    o2.frequency.setValueAtTime(pos(f * 2), t0);
    const g2 = ctx.createGain();
    g2.gain.value = 0.15;
    o2.connect(g2).connect(g);
    const panner = this._panner(pan);
    const send = this._send(g, 0.35);
    o.connect(g);
    if (panner) g.connect(panner).connect(this.musicBus);
    else g.connect(this.musicBus);
    o.start(t0);
    o2.start(t0);
    lfo.start(t0);
    o.stop(t0 + 1.8);
    o2.stop(t0 + 1.8);
    lfo.stop(t0 + 1.8);
    const garbage = [o, o2, g2, lfo, lfoGain, g, panner, send];
    o.onended = () => this._disconnectAll(garbage);
  }

  _scheduleGuqin(t) {
    if (this.fx.muted) return;
    const idx = Math.floor(Math.pow(Math.random(), 0.9) * PENTATONIC.length);
    const f = PENTATONIC[idx];
    const pan = rand(-0.5, 0.5);
    const amp = 0.07 * rand(0.8, 1.15);
    this._guqin(t, f, amp, pan);

    if (Math.random() < 0.28) {
      const idx2 = clamp(idx + (Math.random() < 0.5 ? -2 : 2), 0, PENTATONIC.length - 1);
      this._guqin(t + rand(0.2, 0.34), PENTATONIC[idx2], amp * 0.55, -pan);
    }
  }

  _scheduleFlute(t) {
    if (this.fx.muted) return;
    const idx = 4 + Math.floor(Math.random() * 5);
    const pan = rand(-0.55, 0.55);
    this._flute(t, PENTATONIC[idx], 0.06, pan);
    if (Math.random() < 0.55) {
      const idx2 = clamp(idx + (Math.random() < 0.5 ? -2 : 2), 0, PENTATONIC.length - 1);
      this._flute(t + rand(0.7, 0.95), PENTATONIC[idx2], 0.045, -pan);
    }
  }

  _scheduleMusic() {
    if (this._musicTimer) {
      clearTimeout(this._musicTimer);
      this._musicTimer = null;
    }
    if (!this._musicOn || !this.ctx || this._disposed) return;
    if (this.ctx.state !== "running") {
      this._musicTimer = setTimeout(() => this._scheduleMusic(), 400);
      return;
    }

    const now = this.ctx.currentTime;
    const ahead = now + 1.3;
    if (this._nextBeat < now - 0.05) this._nextBeat = now + 0.06;
    if (this._nextPluck < now - 0.05) this._nextPluck = now + rand(0.5, 1.5);
    if (this._nextFlute < now - 0.05) this._nextFlute = now + rand(2, 5);

    let guard = 0;
    while (this._nextBeat < ahead && guard++ < 8) {
      this._musicBeat(this._nextBeat, this._beatIndex++);
      this._nextBeat += MUSIC_BEAT;
    }

    guard = 0;
    while (this._nextPluck < ahead && guard++ < 6) {
      this._scheduleGuqin(this._nextPluck);
      this._nextPluck += rand(2.8, 7.0);
    }

    guard = 0;
    while (this._nextFlute < ahead && guard++ < 4) {
      this._scheduleFlute(this._nextFlute);
      const gap = this._musicIntensity > 0.7 ? rand(15, 24) : rand(9, 17);
      this._nextFlute += gap;
    }

    this._musicTimer = setTimeout(() => this._scheduleMusic(), 320);
  }

  _musicBeat(t, index) {
    if (this.fx.muted) return;
    const n = index % 8;
    const inten = this._musicIntensity;
    const accent = n === 0 ? 1 : n === 4 ? 0.7 : 0.38;
    const amp = (0.085 + inten * 0.2) * accent;

    this._taiko(t, amp, n === 0 ? -0.06 : 0.05);

    if (inten > 0.32 && (n === 2 || n === 6)) {
      this._taiko(t + MUSIC_BEAT * 0.5, amp * 0.3, 0.18);
    }
    if (inten > 0.68 && n === 7) {
      this._taiko(t + MUSIC_BEAT * 0.72, amp * 0.25, -0.2);
    }
    if (inten > 0.5 && (n === 2 || n === 6)) {
      this._woodblock(t + MUSIC_BEAT * 0.25, 0.012 + inten * 0.012, 0.3);
    }
    if (inten > 0.82 && n === 0) {
      this._guqin(t, 146.83, 0.02, -0.3);
    }
  }

  _startDrone() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, t);
    bus.gain.linearRampToValueAtTime(0.9, t + 2.4);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 330;
    lp.Q.value = 0.7;
    lp.connect(bus);
    bus.connect(this.musicBus);

    const oscs = [];
    const parts = [
      { type: "sine", f: 73.42, gain: 0.11, detune: -4 },
      { type: "sine", f: 110.0, gain: 0.05, detune: 5 },
      { type: "triangle", f: 146.83, gain: 0.016, detune: 0 },
    ];
    const nodes = [bus, lp];
    for (const p of parts) {
      const o = ctx.createOscillator();
      o.type = p.type;
      o.frequency.value = p.f;
      o.detune.value = p.detune;
      const g = ctx.createGain();
      g.gain.value = p.gain;
      o.connect(g).connect(lp);
      o.start(t);
      oscs.push(o);
      nodes.push(o, g);
    }

    // Faint saw layer that swells with combat intensity.
    const saw = ctx.createOscillator();
    saw.type = "sawtooth";
    saw.frequency.value = 73.42;
    saw.detune.value = 7;
    const sawLp = ctx.createBiquadFilter();
    sawLp.type = "lowpass";
    sawLp.frequency.value = 190;
    sawLp.Q.value = 1.2;
    const intensityGain = ctx.createGain();
    intensityGain.gain.value = 0.0001;
    saw.connect(sawLp).connect(intensityGain).connect(bus);
    saw.start(t);
    oscs.push(saw);

    // Slow filter breathing keeps the drone from sounding static.
    const lfo = ctx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = 0.055;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 95;
    lfo.connect(lfoGain).connect(lp.frequency);
    lfo.start(t);
    oscs.push(lfo);

    this._drone = { bus, lp, oscs, intensityGain };
    this._droneApplied = -1;
    const garbage = [...nodes, saw, sawLp, intensityGain, lfo, lfoGain];
    oscs[0].onended = () => this._disconnectAll(garbage);
  }

  _stopMusic(fade = 1.1) {
    this._musicOn = false;
    this._musicIntensity = 0;
    this._droneApplied = -1;
    if (this._musicTimer) {
      clearTimeout(this._musicTimer);
      this._musicTimer = null;
    }
    if (!this.ctx || !this._built) return;
    const now = this.ctx.currentTime;
    const f = Math.max(0.05, fade);

    const mg = this.musicBus.gain;
    this._hold(mg, now);
    mg.linearRampToValueAtTime(0.0001, now + f);

    if (this._drone) {
      const d = this._drone;
      this._drone = null;
      const dg = d.bus.gain;
      this._hold(dg, now);
      dg.linearRampToValueAtTime(0.0001, now + f);
      for (const o of d.oscs) {
        try {
          o.stop(now + f + 0.06);
        } catch (_) {
          /* already stopped */
        }
      }
    }
  }

  _heartbeatUpdate() {
    if (!this._hbOn || !this.ctx || !this._built) return;
    if (this.fx.muted || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    if (now < this._hbNext) return;

    const amp = 0.12;
    this._heartbeatPulse(now + 0.01, amp);
    this._heartbeatPulse(now + 0.205, amp * 0.62);
    this._hbNext = now + Math.max(0.58, 0.9 - this._musicIntensity * 0.25);
  }

  _heartbeatPulse(t, amp) {
    this._tone({
      t, f: 64, f2: 33, dur: 0.16, gain: amp, attack: 0.004,
      dest: this.heartbeatBus,
    });
    this._noise({
      t, dur: 0.085, gain: amp * 0.16, type: "lowpass", f: 320, f2: 90,
      Q: 0.7, rate: 0.7, dest: this.heartbeatBus,
    });
  }
}
