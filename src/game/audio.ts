/** Procedural Web Audio synthesizer for sound effects and music: no audio files. */

export type MusicMood = 'off' | 'hushed' | 'calm' | 'run' | 'chase';

/** An eight-bar loop written for this game: root note and triad per bar, then eight steps of tune. */
const BARS: { root: number; chord: number[]; tune: number[] }[] = [
  { root: 38, chord: [62, 66, 69], tune: [74, 0, 78, 81, 0, 78, 76, 0] },
  { root: 33, chord: [61, 64, 69], tune: [76, 0, 73, 76, 0, 81, 0, 0] },
  { root: 35, chord: [59, 62, 66], tune: [78, 0, 74, 78, 0, 83, 81, 0] },
  { root: 31, chord: [59, 62, 67], tune: [79, 0, 0, 78, 76, 0, 74, 0] },
  { root: 38, chord: [62, 66, 69], tune: [74, 76, 78, 0, 81, 0, 78, 0] },
  { root: 33, chord: [61, 64, 69], tune: [76, 0, 81, 0, 85, 0, 83, 81] },
  { root: 31, chord: [59, 62, 67], tune: [79, 0, 83, 79, 0, 78, 0, 76] },
  { root: 33, chord: [61, 64, 69], tune: [73, 0, 76, 0, 81, 0, 0, 0] },
];

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private comboStep = 0;
  private lastBerryTime = 0;
  private musicGain: GainNode | null = null;
  private hiss: AudioBuffer | null = null;
  private timer = 0;
  private mood: MusicMood = 'off';
  private musicOn = true;
  private step = 0;
  private nextTime = 0;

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
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0;
    this.musicGain.connect(this.masterGain);
    this.hiss = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * 0.2), this.ctx.sampleRate);
    const data = this.hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.timer = window.setInterval(() => this.schedule(), 30);
    this.fade();
  }

  public setMusicEnabled(on: boolean): void {
    this.musicOn = on;
    this.fade();
  }

  /** Cheap to call every frame: only a change of mood does anything. */
  public setMood(mood: MusicMood): void {
    if (mood === this.mood) return;
    if (this.mood === 'off') this.step = 0;
    this.mood = mood;
    this.fade();
  }

  public dispose(): void {
    window.clearInterval(this.timer);
    void this.ctx?.close();
    this.ctx = null;
  }

  private fade(): void {
    if (!this.ctx || !this.musicGain) return;
    const level = { off: 0, hushed: 0.18, calm: 0.42, run: 0.55, chase: 0.62 }[this.mood];
    this.musicGain.gain.setTargetAtTime(this.musicOn ? level : 0, this.ctx.currentTime, 0.25);
  }

  /** Queue the notes that fall in the next fraction of a second. */
  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.muted || !this.musicOn || this.mood === 'off') return;
    if (this.nextTime < ctx.currentTime) this.nextTime = ctx.currentTime + 0.05;
    while (this.nextTime < ctx.currentTime + 0.16) {
      const lively = this.mood === 'run' || this.mood === 'chase';
      const tempo = this.mood === 'chase' ? 146 : lively ? 134 : 108;
      const length = 30 / tempo;
      this.playStep(this.step, this.nextTime, length, lively);
      this.step = (this.step + 1) % (BARS.length * 8);
      this.nextTime += length;
    }
  }

  private playStep(step: number, at: number, length: number, lively: boolean): void {
    const bar = BARS[Math.floor(step / 8)];
    const i = step % 8;
    const tune = bar.tune[i];
    if (tune) {
      this.note(hz(tune), at, length * 1.7, 'triangle', 0.17);
      this.note(hz(tune + 12), at, length * 0.6, 'sine', 0.05);
    }
    if (i === 0 || i === 4) this.note(hz(bar.root + (i ? 7 : 0)), at, length * 2.4, 'sine', 0.42);
    if (i === 6) this.note(hz(bar.root + 12), at, length * 1.2, 'sine', 0.24);
    if (!lively) return;
    if (i === 2 || i === 6) for (const n of bar.chord) this.note(hz(n), at, length * 0.8, 'square', 0.028);
    // kick on the beat, shaker between, a snap on the back beat
    if (i % 4 === 0 || (this.mood === 'chase' && i % 2 === 0)) this.drum(at, 0.5);
    if (i % 2 === 1 || this.mood === 'chase') this.shaker(at, 0.05, 6500);
    if (i === 2 || i === 6) this.shaker(at, 0.16, 1900);
  }

  private note(freq: number, at: number, duration: number, type: OscillatorType, volume: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(gain);
    gain.connect(this.musicGain!);
    osc.start(at);
    osc.stop(at + duration + 0.02);
  }

  private drum(at: number, volume: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(140, at);
    osc.frequency.exponentialRampToValueAtTime(48, at + 0.1);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.13);
    osc.connect(gain);
    gain.connect(this.musicGain!);
    osc.start(at);
    osc.stop(at + 0.15);
  }

  private shaker(at: number, volume: number, cutoff: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.hiss;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = cutoff;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.07);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain!);
    src.start(at);
    src.stop(at + 0.09);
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

  public playStyle(): void {
    this.tone(988, 1318, 0.07, 'triangle', 0.14);
    this.tone(1318, 1760, 0.1, 'sine', 0.12, 0.055);
  }

  public playHint(): void {
    this.tone(659.25, 659.25, 0.12, 'sine', 0.16);
    this.tone(987.77, 987.77, 0.2, 'sine', 0.14, 0.1);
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
