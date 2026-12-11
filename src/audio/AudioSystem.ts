/** Procedural sound effects with the Web Audio API. No audio files needed. */
export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.7;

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
    this.master.connect(this.ctx.destination);

    const len = Math.floor(this.ctx.sampleRate * 1.2);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
  }

  private tone(freq: number, duration: number, type: OscillatorType, gain: number, slideTo?: number): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + duration);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  private noise(duration: number, gain: number, filter: number, type: BiquadFilterType = 'bandpass', sweepTo?: number): void {
    if (!this.ctx || !this.master || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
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
    g.connect(this.master);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  swing(heavy = false): void {
    this.ensure();
    this.noise(heavy ? 0.28 : 0.16, heavy ? 0.2 : 0.12, heavy ? 900 : 1600, 'bandpass', heavy ? 260 : 700);
  }

  hit(heavy = false): void {
    this.ensure();
    this.tone(heavy ? 110 : 170, heavy ? 0.18 : 0.1, 'square', heavy ? 0.22 : 0.12, heavy ? 45 : 80);
    this.noise(heavy ? 0.16 : 0.08, heavy ? 0.25 : 0.14, heavy ? 1200 : 2600, 'highpass');
  }

  parry(): void {
    this.ensure();
    this.tone(1300, 0.16, 'triangle', 0.16, 2200);
    this.tone(880, 0.22, 'sine', 0.12, 1760);
  }

  hurt(): void {
    this.ensure();
    this.tone(220, 0.22, 'sawtooth', 0.14, 90);
    this.noise(0.2, 0.12, 500, 'lowpass');
  }

  cast(kind: 'infinity' | 'blue' | 'red' | 'purple' | 'domain'): void {
    this.ensure();
    switch (kind) {
      case 'infinity':
        this.tone(520, 0.55, 'sine', 0.1, 900);
        this.tone(780, 0.6, 'sine', 0.06, 1300);
        break;
      case 'blue':
        this.tone(300, 0.8, 'sine', 0.14, 55);
        this.noise(0.7, 0.09, 700, 'bandpass', 120);
        break;
      case 'red':
        this.tone(120, 0.45, 'sawtooth', 0.18, 40);
        this.noise(0.4, 0.18, 2200, 'highpass');
        break;
      case 'purple':
        this.tone(180, 0.9, 'sawtooth', 0.12, 700);
        this.tone(420, 0.9, 'triangle', 0.1, 1100);
        this.noise(0.8, 0.1, 1200, 'bandpass', 300);
        break;
      case 'domain':
        this.tone(70, 1.6, 'sawtooth', 0.18, 42);
        this.tone(280, 1.4, 'sine', 0.1, 140);
        this.noise(1.5, 0.12, 400, 'lowpass');
        break;
    }
  }

  explosion(): void {
    this.ensure();
    this.tone(90, 0.5, 'square', 0.2, 32);
    this.noise(0.55, 0.26, 900, 'lowpass', 80);
  }

  step(): void {
    this.ensure();
    this.noise(0.05, 0.035, 400, 'lowpass');
  }

  ui(): void {
    this.ensure();
    this.tone(660, 0.08, 'triangle', 0.06, 880);
  }
}
