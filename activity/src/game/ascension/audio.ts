import type { ClimbEvent } from '../../../../src/features/ascension/game/climber';

type Cue = ClimbEvent | 'click' | 'countdown' | 'go';

export class GameAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private windGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private volume = 0.7;
  private enabled = true;
  private ambience = true;

  configure(options: { sound: boolean; volume: number; ambience: boolean }): void {
    this.enabled = options.sound;
    this.volume = options.volume;
    this.ambience = options.ambience;
    if (this.master) this.master.gain.value = this.enabled ? this.volume : 0;
    if (!this.ambience) this.setWind(0);
  }

  /** Un AudioContext ne démarre qu'après un geste de l'utilisateur. */
  unlock(): void {
    if (this.context) {
      void this.context.resume();
      return;
    }
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return;
    const context = new Context();
    this.context = context;
    this.master = context.createGain();
    this.master.gain.value = this.enabled ? this.volume : 0;
    this.master.connect(context.destination);

    this.noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const wind = context.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.windGain = context.createGain();
    this.windGain.gain.value = 0;
    wind.connect(filter).connect(this.windGain).connect(this.master);
    wind.start();
  }

  setWind(level: number): void {
    if (!this.context || !this.windGain) return;
    const target = this.ambience ? Math.max(0, Math.min(1, level)) * 0.22 : 0;
    this.windGain.gain.setTargetAtTime(target, this.context.currentTime, 0.4);
  }

  /** En quittant le jeu : le bruit du vent tourne en boucle et garderait la session audio du téléphone ouverte. Le prochain `unlock` repart de zéro. */
  close(): void {
    void this.context?.close().catch(() => undefined);
    this.context = null;
    this.master = null;
    this.windGain = null;
    this.noise = null;
  }

  private tone(freq: number, duration: number, type: OscillatorType, gain: number, delay = 0, slideTo?: number): void {
    const { context, master } = this;
    if (!context || !master) return;
    const start = context.currentTime + delay;
    const osc = context.createOscillator();
    const env = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(gain, start + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(env).connect(master);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  private hiss(duration: number, from: number, to: number, gain: number, delay = 0): void {
    const { context, master, noise } = this;
    if (!context || !master || !noise) return;
    const start = context.currentTime + delay;
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + duration);
    const env = context.createGain();
    env.gain.setValueAtTime(gain, start);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter).connect(env).connect(master);
    source.start(start, Math.random());
    source.stop(start + duration + 0.05);
  }

  play(cue: Cue): void {
    if (!this.enabled || !this.context) return;
    switch (cue) {
      case 'grab':
        this.hiss(0.08, 2600, 900, 0.35);
        this.tone(140, 0.08, 'sine', 0.25);
        break;
      case 'mantle':
      case 'land':
        this.tone(110, 0.14, 'sine', 0.35);
        this.hiss(0.12, 900, 300, 0.25);
        break;
      case 'dyno':
        this.hiss(0.28, 400, 2400, 0.3);
        break;
      case 'slip':
        this.hiss(0.22, 1800, 500, 0.3);
        this.tone(180, 0.18, 'triangle', 0.14, 0, 110);
        break;
      case 'combo':
        this.tone(784, 0.12, 'triangle', 0.16);
        this.tone(1175, 0.2, 'triangle', 0.14, 0.08);
        break;
      case 'exhausted':
        this.tone(320, 0.35, 'triangle', 0.18, 0, 140);
        break;
      case 'whipper':
        this.hiss(0.6, 2200, 300, 0.4);
        this.tone(90, 0.4, 'sawtooth', 0.12, 0.45, 60);
        break;
      case 'relay':
        this.tone(660, 0.18, 'sine', 0.25);
        this.tone(990, 0.3, 'sine', 0.22, 0.12);
        break;
      case 'summit':
        [523, 659, 784, 1046].forEach((freq, i) => this.tone(freq, 0.5, 'triangle', 0.22, i * 0.14));
        break;
      case 'countdown':
        this.tone(440, 0.12, 'square', 0.12);
        break;
      case 'go':
        this.tone(880, 0.3, 'square', 0.14);
        break;
      case 'click':
        this.tone(1200, 0.04, 'square', 0.06);
        break;
      default:
        break;
    }
  }
}

export const gameAudio = new GameAudio();
