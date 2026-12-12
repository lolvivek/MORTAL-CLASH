/** Procedural sound effects with the Web Audio API. No audio files needed. */
export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private abilityBus: GainNode | null = null;
  private uiBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.7;
  /** Timestamps of recent transient voices, used to cap phasing mush. */
  private voices: number[] = [];

  setVolume(v: number): void {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  ensure(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;

    // A limiter keeps stacked hits, explosions and casts from clipping.
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 8;
    comp.attack.value = 0.003;
    comp.release.value = 0.22;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);

    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = 1;
    this.sfxBus.connect(this.master);
    this.abilityBus = this.ctx.createGain();
    this.abilityBus.gain.value = 0.9;
    this.abilityBus.connect(this.master);
    this.uiBus = this.ctx.createGain();
    this.uiBus.gain.value = 0.6;
    this.uiBus.connect(this.master);

    const len = Math.floor(this.ctx.sampleRate * 1.2);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
  }

  /** True when a transient voice may start without stacking on recent ones. */
  private voiceOk(): boolean {
    if (!this.ctx) return false;
    const now = this.ctx.currentTime;
    this.voices = this.voices.filter((t) => now - t < 0.03);
    if (this.voices.length >= 6) return false;
    this.voices.push(now);
    return true;
  }

  private bus(kind: 'sfx' | 'ability' | 'ui'): GainNode | null {
    return kind === 'ability' ? this.abilityBus : kind === 'ui' ? this.uiBus : this.sfxBus;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType,
    gain: number,
    slideTo?: number,
    kind: 'sfx' | 'ability' | 'ui' = 'sfx',
    delay = 0,
  ): void {
    const out = this.bus(kind);
    if (!this.ctx || !out) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + duration);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  private noise(
    duration: number,
    gain: number,
    filter: number,
    type: BiquadFilterType = 'bandpass',
    sweepTo?: number,
    kind: 'sfx' | 'ability' | 'ui' = 'sfx',
    delay = 0,
  ): void {
    const out = this.bus(kind);
    if (!this.ctx || !out || !this.noiseBuffer) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bq = this.ctx.createBiquadFilter();
    bq.type = type;
    bq.frequency.setValueAtTime(filter, t);
    if (sweepTo) bq.frequency.exponentialRampToValueAtTime(Math.max(40, sweepTo), t + duration);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(bq);
    bq.connect(g);
    g.connect(out);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  // ------------------------------------------------------------ weapons
  swing(heavy = false): void {
    this.ensure();
    if (!this.voiceOk()) return;
    this.noise(heavy ? 0.28 : 0.16, heavy ? 0.2 : 0.12, heavy ? 900 : 1600, 'bandpass', heavy ? 260 : 700);
  }

  /** Weapon-flavoured impact: each blade has its own timbre. */
  hit(heavy = false, weapon: 'katana' | 'greatsword' | 'dual' | 'spear' = 'katana'): void {
    this.ensure();
    if (!this.voiceOk()) return;
    const detune = 1 + (Math.random() - 0.5) * 0.08;
    switch (weapon) {
      case 'greatsword':
        this.tone(90 * detune, heavy ? 0.22 : 0.16, 'square', heavy ? 0.26 : 0.18, 38);
        this.noise(0.18, 0.24, 1100, 'lowpass', 200);
        break;
      case 'dual':
        this.tone(210 * detune, 0.07, 'square', 0.12, 90);
        this.tone(240 * detune, 0.07, 'square', 0.1, 100, 'sfx', 0.03);
        this.noise(0.07, 0.12, 3200, 'highpass');
        break;
      case 'spear':
        this.tone(320 * detune, 0.07, 'triangle', 0.14, 140);
        this.noise(0.07, 0.16, 4200, 'highpass');
        break;
      case 'katana':
      default:
        this.tone(170 * detune, 0.1, 'square', heavy ? 0.16 : 0.12, 80);
        this.tone(2400 * detune, 0.06, 'triangle', 0.05, 1600);
        this.noise(0.08, 0.14, 2600, 'highpass');
        break;
    }
  }

  parry(): void {
    this.ensure();
    this.tone(1300, 0.16, 'triangle', 0.16, 2200);
    this.tone(880, 0.22, 'sine', 0.12, 1760);
  }

  /** Perfect-parry two-note chime. */
  parryPerfect(): void {
    this.ensure();
    this.tone(1568, 0.18, 'triangle', 0.14);
    this.tone(2093, 0.25, 'triangle', 0.12, undefined, 'sfx', 0.06);
    this.noise(0.12, 0.08, 5200, 'highpass');
  }

  /** Metallic clang when a block absorbs a hit. */
  block(): void {
    this.ensure();
    this.noise(0.14, 0.16, 2400, 'highpass');
    this.tone(1800, 0.3, 'triangle', 0.07, 1200);
  }

  /** Dull crack when a guard breaks. */
  guardBreak(): void {
    this.ensure();
    this.tone(180, 0.3, 'sawtooth', 0.2, 60);
    this.noise(0.22, 0.2, 700, 'lowpass', 120);
  }

  hurt(): void {
    this.ensure();
    this.tone(220, 0.22, 'sawtooth', 0.14, 90);
    this.tone(70, 0.25, 'sine', 0.16, 45);
    this.noise(0.2, 0.12, 500, 'lowpass');
  }

  weaponSwitch(id: 'katana' | 'greatsword' | 'dual' | 'spear'): void {
    this.ensure();
    switch (id) {
      case 'katana': this.noise(0.22, 0.1, 2600, 'bandpass', 900); break;
      case 'greatsword': this.tone(120, 0.2, 'square', 0.09, 60); this.noise(0.2, 0.1, 800, 'lowpass'); break;
      case 'dual': this.noise(0.14, 0.09, 3200, 'highpass'); this.noise(0.14, 0.08, 3600, 'highpass', undefined, 'sfx', 0.07); break;
      case 'spear': this.noise(0.24, 0.1, 1800, 'bandpass', 400); break;
    }
  }

  // ------------------------------------------------------------ movement
  jump(): void {
    this.ensure();
    this.noise(0.14, 0.06, 1000, 'bandpass', 300);
  }

  doubleJump(): void {
    this.ensure();
    this.noise(0.16, 0.08, 700, 'bandpass', 2200);
    this.tone(520, 0.16, 'sine', 0.06, 900);
  }

  land(): void {
    this.ensure();
    this.noise(0.07, 0.06, 300, 'lowpass');
    this.tone(90, 0.08, 'sine', 0.06, 50);
  }

  dodge(): void {
    this.ensure();
    this.noise(0.18, 0.1, 1200, 'bandpass', 300);
  }

  step(): void {
    this.ensure();
    this.noise(0.05, 0.035, 400, 'lowpass');
  }

  // ------------------------------------------------------------ abilities
  cast(kind: 'infinity' | 'blue' | 'red' | 'purple' | 'domain' | 'fold' | 'lock' | 'rct'): void {
    this.ensure();
    switch (kind) {
      case 'infinity':
        this.tone(520, 0.55, 'sine', 0.1, 900, 'ability');
        this.tone(780, 0.6, 'sine', 0.06, 1300, 'ability');
        break;
      case 'blue':
        this.tone(300, 0.8, 'sine', 0.14, 55, 'ability');
        this.noise(0.7, 0.09, 700, 'bandpass', 120, 'ability');
        break;
      case 'red':
        this.tone(120, 0.45, 'sawtooth', 0.18, 40, 'ability');
        this.noise(0.4, 0.18, 2200, 'highpass', undefined, 'ability');
        break;
      case 'purple':
        this.tone(180, 0.9, 'sawtooth', 0.12, 700, 'ability');
        this.tone(420, 0.9, 'triangle', 0.1, 1100, 'ability');
        this.noise(0.8, 0.1, 1200, 'bandpass', 300, 'ability');
        break;
      case 'domain':
        this.tone(70, 1.6, 'sawtooth', 0.18, 42, 'ability');
        this.tone(280, 1.4, 'sine', 0.1, 140, 'ability');
        this.noise(1.5, 0.12, 400, 'lowpass', undefined, 'ability');
        break;
      case 'fold':
        // Reversed whoosh: sweep up then collapse, with a final thump.
        this.noise(0.3, 0.12, 180, 'bandpass', 3200, 'ability');
        this.noise(0.18, 0.1, 3200, 'bandpass', 140, 'ability', 0.16);
        this.tone(900, 0.06, 'sine', 0.08, 1800, 'ability');
        this.tone(90, 0.14, 'sine', 0.12, 50, 'ability', 0.16);
        break;
      case 'lock':
        this.tone(740, 0.3, 'triangle', 0.08, undefined, 'ability');
        this.tone(988, 0.3, 'triangle', 0.07, undefined, 'ability', 0.05);
        this.tone(1319, 0.3, 'triangle', 0.06, undefined, 'ability', 0.1);
        this.tone(60, 0.3, 'sine', 0.14, 40, 'ability');
        this.noise(0.1, 0.06, 4000, 'highpass', undefined, 'ability');
        break;
      case 'rct':
        this.tone(440, 0.8, 'sine', 0.07, 660, 'ability');
        this.tone(660, 0.7, 'sine', 0.06, 880, 'ability', 0.2);
        this.tone(110, 1.0, 'triangle', 0.06, undefined, 'ability');
        this.noise(0.9, 0.04, 900, 'bandpass', 1400, 'ability');
        this.tone(1760, 0.5, 'sine', 0.05, undefined, 'ability', 0.8);
        break;
    }
  }

  explosion(): void {
    this.ensure();
    this.tone(90, 0.5, 'square', 0.2, 32);
    this.noise(0.55, 0.26, 900, 'lowpass', 80);
  }

  ui(): void {
    this.ensure();
    this.tone(660, 0.08, 'triangle', 0.06, 880, 'ui');
  }

  /** Soft tick for lock-on and target changes. */
  lock(): void {
    this.ensure();
    this.tone(1320, 0.06, 'sine', 0.05, 1650, 'ui');
  }

  /** Rising chime for a successful heal. */
  heal(): void {
    this.ensure();
    this.tone(880, 0.3, 'sine', 0.06, 1320, 'ability');
    this.tone(1320, 0.4, 'sine', 0.05, 1760, 'ability', 0.12);
  }
}
