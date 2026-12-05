import * as THREE from 'three';
import { ASSETS, type MusicTrack } from '../config/gameConfig';

export type SoundName =
  | 'swing'
  | 'swingHeavy'
  | 'hit'
  | 'hitHeavy'
  | 'metal'
  | 'block'
  | 'step'
  | 'dodge'
  | 'death'
  | 'bossRoar'
  | 'rage'
  | 'quake'
  | 'chain'
  | 'ui'
  | 'target'
  | 'hurt'
  | 'victory';

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambientGain: GainNode | null = null;
  private ambientNodes: AudioNode[] = [];
  private chirpTimer: number | null = null;
  private initialized = false;
  private musicVolume = 0.55;
  private sfxVolume = 0.8;
  private currentTrack: MusicTrack = 'none';
  private trackGeneration = 0;
  private externalMusic = new Map<MusicTrack, HTMLAudioElement>();
  private externalUnavailable = new Set<MusicTrack>();
  private proceduralNodes: AudioNode[] = [];
  private proceduralIntervals: number[] = [];
  private activeExternal: HTMLAudioElement | null = null;
  private readonly listenerPosition = new THREE.Vector3();
  private readonly listenerRight = new THREE.Vector3(1, 0, 0);
  private readonly tempDirection = new THREE.Vector3();

  get isReady(): boolean {
    return this.initialized && this.ctx !== null;
  }

  get currentMusicTrack(): MusicTrack {
    return this.currentTrack;
  }

  init(): void {
    if (this.initialized) {
      this.resumeContext();
      return;
    }
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    try {
      const ctx = new AudioCtor();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(ctx.destination);
      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = this.musicVolume;
      this.musicGain.connect(this.master);
      this.sfxGain = ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.master);
      this.noiseBuffer = this.createNoiseBuffer(ctx);
      this.initialized = true;
      this.resumeContext();
    } catch {
      this.initialized = false;
    }
  }

  private resumeContext(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    // A browser can leave resume pending when no audio output is available.
    // Keep game startup independent of the audio device.
    void ctx.resume().then(() => {
      if (this.ctx === ctx && !this.ambientGain) this.startAmbience();
    }).catch(() => undefined);
  }

  setVolumes(music: number, sfx: number): void {
    this.musicVolume = clamp01(music);
    this.sfxVolume = clamp01(sfx);
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.musicVolume, this.ctx.currentTime, 0.05);
    }
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.05);
    }
    if (this.activeExternal) this.activeExternal.volume = this.musicVolume * 0.72;
  }

  updateListener(camera: THREE.Camera): void {
    this.listenerPosition.setFromMatrixPosition(camera.matrixWorld);
    this.listenerRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 2.0);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = 0.985 * last + 0.015 * white;
      data[i] = white * 0.7 + last * 1.4;
    }
    return buffer;
  }

  private startAmbience(): void {
    if (!this.ctx || !this.noiseBuffer || !this.sfxGain) return;
    const ctx = this.ctx;
    this.ambientGain = ctx.createGain();
    this.ambientGain.gain.value = 0.11;
    this.ambientGain.connect(this.sfxGain);

    // layered wind
    for (let layer = 0; layer < 2; layer++) {
      const source = ctx.createBufferSource();
      source.buffer = this.noiseBuffer;
      source.loop = true;
      source.playbackRate.value = 0.55 + layer * 0.22;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 260 + layer * 380;
      filter.Q.value = 0.7 + layer * 0.4;
      const gain = ctx.createGain();
      gain.gain.value = layer === 0 ? 1 : 0.55;
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.035 + layer * 0.018;
      lfoGain.gain.value = 130 + layer * 90;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.ambientGain);
      source.start();
      lfo.start();
      this.ambientNodes.push(source, filter, gain, lfo, lfoGain);
    }

    const scheduleChirp = (): void => {
      if (!this.ctx || !this.ambientGain) return;
      const t = this.ctx.currentTime;
      for (let i = 0; i < 2; i++) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        const base = 1700 + Math.random() * 900;
        osc.frequency.setValueAtTime(base, t + i * 0.13);
        osc.frequency.exponentialRampToValueAtTime(base * 1.3, t + i * 0.13 + 0.08);
        gain.gain.setValueAtTime(0, t + i * 0.13);
        gain.gain.linearRampToValueAtTime(0.018, t + i * 0.13 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.13 + 0.16);
        osc.connect(gain);
        gain.connect(this.ambientGain);
        osc.start(t + i * 0.13);
        osc.stop(t + i * 0.13 + 0.2);
      }
      this.chirpTimer = window.setTimeout(scheduleChirp, 9000 + Math.random() * 14000);
    };
    this.chirpTimer = window.setTimeout(scheduleChirp, 7000 + Math.random() * 8000);
  }

  /* ------------------------------------------------------------------ */
  /* Music                                                              */
  /* ------------------------------------------------------------------ */

  playMusic(track: MusicTrack): void {
    if (track === this.currentTrack) return;
    this.currentTrack = track;
    this.trackGeneration++;
    const generation = this.trackGeneration;
    this.stopMusicNodes();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => undefined);
    if (track === 'none') {
      this.activeExternal?.pause();
      this.activeExternal = null;
      return;
    }
    void this.startTrack(track, generation);
  }

  private async startTrack(track: MusicTrack, generation: number): Promise<void> {
    if (this.externalUnavailable.has(track)) {
      this.startProcedural(track);
      return;
    }
    const external = await this.getExternalTrack(track).catch(() => null);
    if (generation !== this.trackGeneration || this.currentTrack !== track) return;
    if (!external) {
      this.externalUnavailable.add(track);
      this.startProcedural(track);
      return;
    }
    try {
      external.currentTime = 0;
      external.volume = this.musicVolume * 0.72;
      await external.play();
      if (generation !== this.trackGeneration) {
        external.pause();
        return;
      }
      this.activeExternal = external;
    } catch {
      this.externalUnavailable.add(track);
      this.startProcedural(track);
    }
  }

  private async getExternalTrack(track: MusicTrack): Promise<HTMLAudioElement | null> {
    const existing = this.externalMusic.get(track);
    if (existing) return existing;
    const url = ASSETS.music[track as keyof typeof ASSETS.music];
    if (!url) return null;
    if (!url.startsWith('data:audio/')) {
      try {
        const response = await fetch(url, { method: 'HEAD' });
        const type = response.headers.get('content-type') ?? '';
        if (!response.ok || (!type.startsWith('audio') && !type.includes('mpeg') && !type.includes('ogg'))) return null;
      } catch {
        return null;
      }
    }
    const audio = new Audio();
    audio.src = url;
    audio.loop = true;
    audio.preload = 'auto';
    this.externalMusic.set(track, audio);
    return audio;
  }

  private stopMusicNodes(): void {
    for (const interval of this.proceduralIntervals) window.clearInterval(interval);
    this.proceduralIntervals.length = 0;
    if (this.ctx) {
      const now = this.ctx.currentTime;
      for (const node of this.proceduralNodes) {
        try {
          if (node instanceof GainNode) {
            node.gain.cancelScheduledValues(now);
            node.gain.setTargetAtTime(0, now, 0.08);
          }
          if (node instanceof OscillatorNode || node instanceof AudioBufferSourceNode) {
            node.stop(now + 0.15);
          }
        } catch {
          // already stopped
        }
      }
    }
    this.proceduralNodes.length = 0;
    if (this.activeExternal) {
      this.activeExternal.pause();
      this.activeExternal = null;
    }
  }

  private startProcedural(track: MusicTrack): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, now);
    out.gain.linearRampToValueAtTime(0.2, now + 1.2);
    out.connect(this.musicGain);
    this.proceduralNodes.push(out);

    const configs: Record<Exclude<MusicTrack, 'none'>, { base: number; fifth: number; filter: number; padType: OscillatorType; drum: number }> = {
      menu: { base: 55, fifth: 82.41, filter: 220, padType: 'sine', drum: 0 },
      battle: { base: 73.42, fifth: 110, filter: 310, padType: 'sawtooth', drum: 1.35 },
      boss: { base: 61.74, fifth: 87.31, filter: 260, padType: 'sawtooth', drum: 0.92 },
      ending: { base: 110, fifth: 164.81, filter: 520, padType: 'triangle', drum: 0 },
    };
    const cfg = configs[track as Exclude<MusicTrack, 'none'>];

    for (const [freq, level, type] of [
      [cfg.base, 0.36, cfg.padType],
      [cfg.fifth, 0.18, 'triangle'],
    ] as const) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value = (Math.random() - 0.5) * 9;
      filter.type = 'lowpass';
      filter.frequency.value = cfg.filter;
      filter.Q.value = 1.2;
      gain.gain.value = level;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start();
      this.proceduralNodes.push(osc, filter, gain);
    }

    // breathing filter movement
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = track === 'boss' ? 0.18 : 0.06;
    lfoGain.gain.value = 40;
    lfo.connect(lfoGain);
    for (const node of this.proceduralNodes) {
      if (node instanceof BiquadFilterNode) lfoGain.connect(node.frequency);
    }
    lfo.start();
    this.proceduralNodes.push(lfo, lfoGain);

    if (cfg.drum > 0) {
      const beat = cfg.drum;
      const interval = window.setInterval(() => {
        if (this.ctx?.state !== 'running' || this.currentTrack !== track) return;
        this.playMusicDrum(track === 'boss' ? 0.24 : 0.18, track === 'boss' ? 44 : 52);
        if (Math.random() < 0.22) this.playMetalTick(0.05);
      }, beat * 1000);
      this.proceduralIntervals.push(interval);
    } else if (track === 'menu' || track === 'ending') {
      const interval = window.setInterval(() => {
        if (this.ctx?.state !== 'running' || this.currentTrack !== track) return;
        this.playDistantBell(track === 'ending' ? 0.028 : 0.02);
      }, (track === 'ending' ? 5.5 : 8) * 1000);
      this.proceduralIntervals.push(interval);
    }
  }

  private playMusicDrum(volume: number, frequency: number): void {
    if (!this.ctx || !this.musicGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(frequency, now);
    osc.frequency.exponentialRampToValueAtTime(frequency * 0.6, now + 0.14);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  private playMetalTick(volume: number): void {
    if (!this.ctx || !this.musicGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = 1600 + Math.random() * 800;
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  private playDistantBell(volume: number): void {
    if (!this.ctx || !this.musicGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    for (const [ratio, level] of [
      [1, 1],
      [2.01, 0.4],
      [3.93, 0.16],
    ] as const) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 146.8 * ratio;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(volume * level, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.2);
      osc.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 3.4);
    }
  }

  /* ------------------------------------------------------------------ */
  /* SFX                                                                */
  /* ------------------------------------------------------------------ */

  playSfx(name: SoundName, position: THREE.Vector3 | null = null, volume = 1, rate = 1): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    let pan = 0;
    let attenuation = 1;
    if (position) {
      this.tempDirection.copy(position).sub(this.listenerPosition);
      const distance = this.tempDirection.length();
      attenuation = 1 / (1 + distance * 0.085);
      if (distance > 46) return;
      if (distance > 0.01) this.tempDirection.multiplyScalar(1 / distance);
      pan = THREE.MathUtils.clamp(this.tempDirection.dot(this.listenerRight) * 0.75, -0.85, 0.85);
    }
    const finalVolume = volume * attenuation;
    if (finalVolume < 0.003) return;
    switch (name) {
      case 'swing':
        this.sfxSwing(finalVolume, pan, 0.8);
        break;
      case 'swingHeavy':
        this.sfxSwing(finalVolume, pan, 0.5, true);
        break;
      case 'hit':
        this.sfxHit(finalVolume, pan, 0.8);
        break;
      case 'hitHeavy':
        this.sfxHit(finalVolume * 1.25, pan, 0.62);
        break;
      case 'metal':
        this.sfxMetal(finalVolume, pan, 0.8);
        break;
      case 'block':
        this.sfxBlock(finalVolume, pan);
        break;
      case 'step':
        this.sfxStep(finalVolume, pan, rate);
        break;
      case 'dodge':
        this.sfxDodge(finalVolume, pan);
        break;
      case 'death':
        this.sfxDeath(finalVolume, pan);
        break;
      case 'rage':
        this.sfxBossRoar(finalVolume, pan, 1.5);
        this.sfxQuake(finalVolume * 0.32, pan);
        break;
      case 'bossRoar':
        this.sfxBossRoar(finalVolume, pan);
        break;
      case 'quake':
        this.sfxQuake(finalVolume, pan);
        break;
      case 'chain':
        this.sfxChain(finalVolume, pan);
        break;
      case 'ui':
        this.sfxUi(finalVolume);
        break;
      case 'target':
        this.sfxTarget(finalVolume);
        break;
      case 'hurt':
        this.sfxHurt(finalVolume, pan);
        break;
      case 'victory':
        this.sfxVictory(finalVolume);
        break;
    }
  }

  private connectWithPan(node: AudioNode, pan: number): StereoPannerNode | null {
    if (!this.ctx || !this.sfxGain) return null;
    const panner = this.ctx.createStereoPanner();
    panner.pan.value = pan;
    node.connect(panner);
    panner.connect(this.sfxGain);
    return panner;
  }

  private sfxSwing(volume: number, pan: number, durationMod = 1, heavy = false): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 1.1;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.4;
    filter.frequency.setValueAtTime(heavy ? 340 : 620, now);
    filter.frequency.exponentialRampToValueAtTime(heavy ? 1300 : 2500, now + 0.11 * durationMod);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume * (heavy ? 0.32 : 0.22), now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2 * durationMod);
    src.connect(filter);
    filter.connect(gain);
    this.connectWithPan(gain, pan);
    src.start(now);
    src.stop(now + 0.24 * durationMod);
  }

  private sfxHit(volume: number, pan: number, pitch: number): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(96 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(38 * pitch, now + 0.18);
    gain.gain.setValueAtTime(volume * 0.55, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    osc.connect(gain);
    this.connectWithPan(gain, pan);
    osc.start(now);
    osc.stop(now + 0.3);
    this.sfxNoiseBurst(volume * 0.24, pan, 420, 0.12, 'lowpass');
  }

  private sfxNoiseBurst(volume: number, pan: number, frequency: number, duration: number, type: BiquadFilterType): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    this.connectWithPan(gain, pan);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  private sfxMetal(volume: number, pan: number, pitch: number): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    for (const [ratio, level] of [
      [1, 1],
      [1.73, 0.55],
      [2.61, 0.32],
      [4.2, 0.12],
    ] as const) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = 980 * pitch * ratio + (Math.random() - 0.5) * 35;
      gain.gain.setValueAtTime(volume * 0.12 * level, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4 + ratio * 0.08);
      osc.connect(gain);
      this.connectWithPan(gain, pan);
      osc.start(now);
      osc.stop(now + 0.55);
    }
  }

  private sfxBlock(volume: number, pan: number): void {
    this.sfxMetal(volume * 1.1, pan, 0.72);
    this.sfxHit(volume * 0.65, pan, 1.2);
  }

  private sfxStep(volume: number, pan: number, rate: number): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(70 * rate, now);
    osc.frequency.exponentialRampToValueAtTime(42 * rate, now + 0.07);
    gain.gain.setValueAtTime(volume * 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    osc.connect(gain);
    this.connectWithPan(gain, pan);
    osc.start(now);
    osc.stop(now + 0.12);
    this.sfxNoiseBurst(volume * 0.08, pan, 520, 0.07, 'lowpass');
  }

  private sfxDodge(volume: number, pan: number): void {
    this.sfxNoiseBurst(volume * 0.15, pan, 1400, 0.22, 'highpass');
  }

  private sfxDeath(volume: number, pan: number): void {
    this.sfxHit(volume * 0.8, pan, 0.65);
    this.sfxNoiseBurst(volume * 0.2, pan, 700, 0.32, 'bandpass');
  }

  private sfxBossRoar(volume: number, pan: number, pitch = 1): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc2.type = 'square';
    osc.frequency.setValueAtTime(74 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(42 * pitch, now + 1.2);
    osc2.frequency.setValueAtTime(55 * pitch, now);
    osc2.frequency.exponentialRampToValueAtTime(33 * pitch, now + 1.3);
    filter.type = 'lowpass';
    filter.frequency.value = 360;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume * 0.4, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.6);
    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    this.connectWithPan(gain, pan);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 1.7);
    osc2.stop(now + 1.7);
    this.sfxNoiseBurst(volume * 0.18, pan, 260, 0.8, 'lowpass');
  }

  private sfxQuake(volume: number, pan: number): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(44, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.8);
    gain.gain.setValueAtTime(volume * 0.5, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
    osc.connect(gain);
    this.connectWithPan(gain, pan);
    osc.start(now);
    osc.stop(now + 1.2);
    this.sfxNoiseBurst(volume * 0.32, pan, 300, 0.7, 'lowpass');
  }

  private sfxChain(volume: number, pan: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 2200;
      const gain = ctx.createGain();
      const t = now + i * 0.05 + Math.random() * 0.02;
      gain.gain.setValueAtTime(volume * 0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      src.connect(filter);
      filter.connect(gain);
      this.connectWithPan(gain, pan);
      src.start(t);
      src.stop(t + 0.09);
    }
  }

  private sfxUi(volume: number): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = 620;
    gain.gain.setValueAtTime(volume * 0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.sfxGain!);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  private sfxTarget(volume: number): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.08);
    gain.gain.setValueAtTime(volume * 0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    osc.connect(gain);
    gain.connect(this.sfxGain!);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  private sfxHurt(volume: number, pan: number): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(120, now + 0.18);
    gain.gain.setValueAtTime(volume * 0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    osc.connect(gain);
    this.connectWithPan(gain, pan);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  private sfxVictory(volume: number): void {
    if (!this.ctx || !this.musicGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const notes = [146.83, 174.61, 220, 293.66];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const t = now + i * 0.22;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(volume * 0.06, t + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 1.9);
    });
  }

  dispose(): void {
    if (this.chirpTimer !== null) window.clearTimeout(this.chirpTimer);
    for (const interval of this.proceduralIntervals) window.clearInterval(interval);
    this.proceduralIntervals.length = 0;
    for (const node of this.proceduralNodes) {
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    }
    for (const node of this.ambientNodes) {
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeExternal?.pause();
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.initialized = false;
  }
}
