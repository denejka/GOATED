// Procedural Web Audio API sound effects with master GainNode volume control.
class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private volume = 0.75;
  private muted = false;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.volume;
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime);
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private getOut(): { ctx: AudioContext; out: AudioNode } | null {
    if (this.muted || this.volume <= 0.001) return null;
    if (!this.ctx || !this.masterGain) this.unlock();
    if (!this.ctx || !this.masterGain) return null;
    return { ctx: this.ctx, out: this.masterGain };
  }

  private noiseBuffer(ctx: AudioContext, duration: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public playWhoosh(heavy = false): void {
    const node = this.getOut();
    if (!node) return;
    const { ctx, out } = node;
    const now = ctx.currentTime;
    const dur = heavy ? 0.16 : 0.09;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx, dur);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(heavy ? 480 : 900, now);
    filter.frequency.exponentialRampToValueAtTime(heavy ? 180 : 320, now + dur);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(heavy ? 0.22 : 0.12, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  public playHit(heavy = false, combo = 1): void {
    const node = this.getOut();
    if (!node) return;
    const { ctx, out } = node;
    const now = ctx.currentTime;
    const pitchBoost = Math.min(1.35, 1 + (combo - 1) * 0.06);

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime((heavy ? 165 : 220) * pitchBoost, now);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 38 : 55, now + (heavy ? 0.18 : 0.1));
    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(heavy ? 0.42 : 0.28, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.2 : 0.12));
    osc.connect(oscGain);
    oscGain.connect(out);
    osc.start(now);
    osc.stop(now + (heavy ? 0.22 : 0.14));

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer(ctx, heavy ? 0.14 : 0.07);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(heavy ? 2400 : 1800, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(heavy ? 0.28 : 0.18, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.14 : 0.08));
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(out);
    noise.start(now);
    noise.stop(now + (heavy ? 0.16 : 0.09));
  }

  public playBlock(): void {
    const node = this.getOut();
    if (!node) return;
    const { ctx, out } = node;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.07);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playSpecial(type: string): void {
    const node = this.getOut();
    if (!node) return;
    const { ctx, out } = node;
    const now = ctx.currentTime;

    if (type === 'flash' || type === 'projectile') {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(type === 'flash' ? 880 : 1200, now);
      osc.frequency.exponentialRampToValueAtTime(type === 'flash' ? 220 : 280, now + 0.24);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.28);
    } else if (type === 'noir') {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(36, now + 0.5);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.58);
    } else {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.16);
      osc.frequency.exponentialRampToValueAtTime(90, now + 0.34);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.38);
    }
  }

  public playParry(): void {
    const node = this.getOut();
    if (!node) return;
    const { ctx, out } = node;
    const now = ctx.currentTime;
    [660, 990, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.02);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16, now + i * 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc.connect(g);
      g.connect(out);
      osc.start(now + i * 0.02);
      osc.stop(now + 0.34);
    });
  }

  public playAnnouncer(kind: 'round' | 'fight' | 'ko' | 'select'): void {
    const node = this.getOut();
    if (!node) return;
    const { ctx, out } = node;
    const now = ctx.currentTime;
    if (kind === 'select') {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.06);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.09);
      return;
    }

    if (kind === 'round') {
      [196, 246.9].forEach((f, i) => {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, now + i * 0.14);
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 900;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.16, now + i * 0.14);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.25);
        osc.connect(filter);
        filter.connect(g);
        g.connect(out);
        osc.start(now + i * 0.14);
        osc.stop(now + i * 0.14 + 0.28);
      });
      return;
    }

    if (kind === 'fight') {
      [293.6, 440, 587.3].forEach((f) => {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, now);
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(2200, now);
        filter.frequency.exponentialRampToValueAtTime(600, now + 0.45);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.12, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
        osc.connect(filter);
        filter.connect(g);
        g.connect(out);
        osc.start(now);
        osc.stop(now + 0.5);
      });
      return;
    }

    [130.8, 196, 155.5].forEach((f) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.5, now + 0.85);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 700;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
      osc.connect(filter);
      filter.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.95);
    });
  }
}

export const sfx = new SoundEngine();
