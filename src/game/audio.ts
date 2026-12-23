/** Procedural Web Audio API synthesizer for SFX & ambient pulse — zero external assets */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private comboStep = 0;
  private lastBerryTime = 0;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.34;
    this.masterGain.connect(this.ctx.destination);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.34, this.ctx.currentTime, 0.03);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.25,
    delay = 0
  ): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freq), now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  private noise(duration: number, cutoff = 900, volume = 0.18): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const bufferSize = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = cutoff;
    filter.Q.value = 1.1;
    const gain = this.ctx.createGain();
    const now = this.ctx.currentTime;
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
  }

  public playJump(isDouble = false): void {
    if (isDouble) {
      this.tone(320, 740, 0.16, 'triangle', 0.24);
      this.noise(0.08, 1800, 0.12);
    } else {
      this.tone(190, 480, 0.14, 'triangle', 0.22);
    }
  }

  public playLand(heavy = false): void {
    if (heavy) {
      this.tone(120, 42, 0.24, 'sawtooth', 0.3);
      this.noise(0.18, 420, 0.22);
    } else {
      this.tone(110, 58, 0.08, 'sine', 0.16);
    }
  }

  public playBerry(): void {
    const now = performance.now();
    if (now - this.lastBerryTime < 900) {
      this.comboStep = Math.min(10, this.comboStep + 1);
    } else {
      this.comboStep = 0;
    }
    this.lastBerryTime = now;
    const semitones = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24][this.comboStep] ?? 0;
    const base = 587.33 * Math.pow(2, semitones / 12);
    this.tone(base, base * 1.12, 0.11, 'sine', 0.2);
    this.tone(base * 1.5, base * 1.5, 0.09, 'triangle', 0.08, 0.03);
  }

  public playBoost(): void {
    this.tone(240, 960, 0.28, 'sawtooth', 0.16);
    this.noise(0.24, 1400, 0.18);
  }

  public playCannon(): void {
    this.tone(140, 38, 0.42, 'sawtooth', 0.38);
    this.noise(0.36, 520, 0.28);
  }

  public playShieldBlock(): void {
    this.tone(620, 280, 0.2, 'square', 0.18);
    this.tone(880, 440, 0.25, 'triangle', 0.2, 0.03);
  }

  public playHit(): void {
    this.tone(160, 45, 0.32, 'sawtooth', 0.34);
    this.noise(0.22, 650, 0.26);
  }

  public playFruit(): void {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, i) => this.tone(n, n * 1.03, 0.22, 'triangle', 0.18, i * 0.055));
  }

  public playPoneglyph(): void {
    const notes = [293.66, 440, 587.33, 739.99, 880];
    notes.forEach((n, i) => this.tone(n, n, 0.34, 'sine', 0.2, i * 0.06));
  }

  public playVictory(): void {
    const fanfare = [392, 523.25, 659.25, 783.99, 659.25, 1046.5];
    const delays = [0, 0.11, 0.22, 0.33, 0.47, 0.6];
    fanfare.forEach((f, i) => this.tone(f, f, i === fanfare.length - 1 ? 0.55 : 0.16, 'triangle', 0.24, delays[i]));
  }

  public playUpgrade(): void {
    this.tone(523.25, 783.99, 0.14, 'triangle', 0.2);
    this.tone(783.99, 1046.5, 0.18, 'sine', 0.18, 0.08);
  }

  public playClick(): void {
    this.tone(440, 520, 0.05, 'triangle', 0.12);
  }

  public playSpeedTick(): void {
    this.tone(860, 1040, 0.035, 'sine', 0.045);
  }

  public playExplosion(): void {
    this.tone(95, 32, 0.38, 'sawtooth', 0.32);
    this.noise(0.32, 340, 0.26);
  }
}
