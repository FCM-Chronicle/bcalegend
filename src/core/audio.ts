/**
 * Procedural Web Audio synthesizer for realistic soccer foley
 * (kick thump, dribble tap, cone clatter, post clang, net swish, whistle, crowd cheer).
 * Zero external audio assets required.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private crowdBuffer: AudioBuffer | null = null;
  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;
  private muted = false;

  private get output(): AudioNode | null {
    return this.compressor ?? this.masterGain ?? this.ctx?.destination ?? null;
  }

  private clampFinite(value: number, min: number, max: number, fallback: number): number {
    if (!Number.isFinite(value)) return fallback;
    return Math.max(min, Math.min(max, value));
  }

  unlock(): void {
    if (!this.ctx) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.setValueAtTime(-12, this.ctx.currentTime);
        this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
        this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
        this.compressor.attack.setValueAtTime(0.004, this.ctx.currentTime);
        this.compressor.release.setValueAtTime(0.18, this.ctx.currentTime);
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(0.88, this.ctx.currentTime);
        this.compressor.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.noiseBuffer = this.createNoiseBuffer(this.ctx, 1.5);
        this.crowdBuffer = this.createPinkNoiseBuffer(this.ctx, 8.0);
      } catch {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // ignore autoplay policy rejection
      });
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!muted) {
      this.unlock();
    }
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(muted ? 0 : 0.026, this.ctx.currentTime, 0.14);
    }
  }

  dispose(): void {
    this.stopCrowdAmbience();
    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      this.compressor = null;
      this.masterGain = null;
      void ctx.close().catch(() => {
        // ignore
      });
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  private ready(): AudioContext | null {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /** Seamless warm pink-noise stadium ambience buffer with equal-power loop crossfade (zero clicks/hiss!) */
  private createPinkNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.052;
      b6 = white * 0.115926;
    }
    // Crossfade tail into head for a completely seamless loop
    const fadeSamples = Math.min(Math.floor(ctx.sampleRate * 0.45), Math.floor(length * 0.12));
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const gainHead = Math.sin(t * Math.PI * 0.5);
      const gainTail = Math.cos(t * Math.PI * 0.5);
      data[i] = data[i] * gainHead + data[length - fadeSamples + i] * gainTail;
    }
    return buffer;
  }

  startCrowdAmbience(): void {
    this.unlock();
    if (!this.ctx || !this.crowdBuffer || this.ambientSource) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.crowdBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(620, this.ctx.currentTime);
    filter.Q.setValueAtTime(0.5, this.ctx.currentTime);

    const warmth = this.ctx.createBiquadFilter();
    warmth.type = 'peaking';
    warmth.frequency.setValueAtTime(280, this.ctx.currentTime);
    warmth.gain.setValueAtTime(3.2, this.ctx.currentTime);
    warmth.Q.setValueAtTime(0.8, this.ctx.currentTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(this.muted ? 0 : 0.026, this.ctx.currentTime);

    src.connect(filter);
    filter.connect(warmth);
    warmth.connect(gain);
    gain.connect(this.output ?? this.ctx.destination);
    src.start();
    this.ambientSource = src;
    this.ambientFilter = filter;
    this.ambientGain = gain;
  }

  stopCrowdAmbience(): void {
    if (this.ambientSource) {
      try {
        this.ambientSource.stop();
        this.ambientSource.disconnect();
      } catch {
        // ignore
      }
      this.ambientSource = null;
    }
    if (this.ambientFilter) {
      try {
        this.ambientFilter.disconnect();
      } catch {
        // ignore
      }
      this.ambientFilter = null;
    }
    if (this.ambientGain) {
      try {
        this.ambientGain.disconnect();
      } catch {
        // ignore
      }
      this.ambientGain = null;
    }
  }

  playKick(power: number, isPass = false): void {
    const ctx = this.ready();
    const out = this.output;
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const clamped = this.clampFinite(power, 0.2, 1, 0.6);

    // Low leather thump
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const startFreq = isPass ? 165 : 135 + clamped * 60;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + (isPass ? 0.09 : 0.14));
    gain.gain.setValueAtTime(isPass ? 0.24 : 0.34 + clamped * 0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.19);

    // Boot snap noise
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(isPass ? 900 : 1200 + clamped * 700, now);
      filter.Q.setValueAtTime(1.8, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime((isPass ? 0.08 : 0.16) * clamped, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(out);
      noise.start(now);
      noise.stop(now + 0.075);
    }
  }

  playDribble(speed: number): void {
    const ctx = this.ready();
    const out = this.output;
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const vol = this.clampFinite(speed * 0.016, 0.04, 0.14, 0.08);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150 + Math.random() * 25, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.055);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  playSkillMove(skillId: string): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Quick double leather touch for flair skills
    const tap = (offset: number, pitch: number, vol: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(pitch, now + offset);
      osc.frequency.exponentialRampToValueAtTime(62, now + offset + 0.055);
      gain.gain.setValueAtTime(vol, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.065);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.07);
    };

    if (skillId === 'rainbow') {
      tap(0, 175, 0.14);
      tap(0.11, 240, 0.22);
    } else if (skillId === 'elastico' || skillId === 'croqueta') {
      tap(0, 185, 0.16);
      tap(0.13, 225, 0.19);
    } else {
      tap(0, 160, 0.17);
      tap(0.09, 200, 0.14);
    }

    // Subtle crisp swoosh
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(skillId === 'rainbow' ? 1400 : 950, now);
      filter.frequency.exponentialRampToValueAtTime(380, now + 0.22);
      filter.Q.setValueAtTime(1.2, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.09, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.25);
    }
  }

  playConePass(combo: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const base = 523.25 * Math.pow(1.06, Math.min(combo, 10)); // C5 rising per combo
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.setValueAtTime(base * 1.25, now + 0.065);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playConeHit(speed: number): void {
    const ctx = this.ready();
    const out = this.output;
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const vol = this.clampFinite(speed * 0.03, 0.08, 0.28, 0.15);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(120, now + 0.09);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, now);

    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playPostHit(speed: number): void {
    const ctx = this.ready();
    const out = this.output;
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const vol = this.clampFinite(speed * 0.022, 0.12, 0.42, 0.24);

    const freqs = [418, 682, 1140];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      gain.gain.setValueAtTime(vol / (idx + 1.1), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42 - idx * 0.09);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.44);
    });
  }

  playNetSwish(speed: number): void {
    const ctx = this.ready();
    const out = this.output;
    if (!ctx || !out || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1750, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + 0.32);
    filter.Q.setValueAtTime(0.9, now);

    const gain = ctx.createGain();
    const peak = this.clampFinite(speed * 0.015, 0.1, 0.32, 0.18);
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start(now);
    noise.stop(now + 0.38);
  }

  playDispossess(kind: 'tackle' | 'intercept' = 'tackle'): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Low downward warning thud so losing possession is unmistakable
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === 'tackle' ? 'sawtooth' : 'triangle';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(kind === 'tackle' ? 520 : 420, now);

    osc.frequency.setValueAtTime(kind === 'tackle' ? 190 : 230, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.24);
    gain.gain.setValueAtTime(kind === 'tackle' ? 0.22 : 0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.27);

    // Subtle secondary descending tone
    const osc2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(310, now + 0.04);
    osc2.frequency.exponentialRampToValueAtTime(145, now + 0.22);
    g2.gain.setValueAtTime(0.09, now + 0.04);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc2.connect(g2);
    g2.connect(ctx.destination);
    osc2.start(now + 0.04);
    osc2.stop(now + 0.25);
  }

  playWinBall(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.08);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playTackle(hit = false): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Turf slide swoosh
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(980, now);
      filter.frequency.exponentialRampToValueAtTime(280, now + 0.24);
      filter.Q.setValueAtTime(0.85, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(hit ? 0.24 : 0.14, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.28);
    }

    if (hit) {
      // Crisp boot-on-ball pop
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(175, now + 0.03);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
      g.gain.setValueAtTime(0.28, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + 0.03);
      osc.stop(now + 0.17);
      this.playCrowdReact('tackle');
    }
  }

  playCrowdReact(kind: 'save' | 'tackle' | 'chance'): void {
    const ctx = this.ready();
    const buf = this.crowdBuffer ?? this.noiseBuffer;
    if (!ctx || !buf) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const peakFreq = kind === 'chance' ? 860 : kind === 'save' ? 760 : 720;
    const dur = kind === 'chance' ? 1.15 : 0.85;
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.linearRampToValueAtTime(peakFreq, now + 0.22);
    filter.frequency.exponentialRampToValueAtTime(340, now + dur);
    filter.Q.setValueAtTime(0.55, now);

    const gain = ctx.createGain();
    const peak = kind === 'chance' ? 0.18 : kind === 'save' ? 0.16 : 0.12;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.16);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.05);
  }

  playWhistle(kind: 'start' | 'goal' | 'complete' | 'foul', isHomeGoal = true): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    const blow = (offset: number, dur: number, freq: number) => {
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);

      lfo.frequency.setValueAtTime(34, now + offset);
      lfoGain.gain.setValueAtTime(75, now + offset);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(0.11, now + offset + 0.02);
      gain.gain.setValueAtTime(0.11, now + offset + dur - 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      lfo.start(now + offset);
      osc.stop(now + offset + dur + 0.02);
      lfo.stop(now + offset + dur + 0.02);
    };

    if (kind === 'start') {
      blow(0, 0.24, 2750);
    } else if (kind === 'foul') {
      blow(0, 0.14, 2900);
      blow(0.18, 0.26, 2680);
      this.playCrowdReact('save');
    } else if (kind === 'goal') {
      blow(0, 0.36, 2820);
      this.playGoalCheer(isHomeGoal);
    } else {
      blow(0, 0.16, 2720);
      blow(0.22, 0.16, 2720);
      blow(0.44, 0.36, 2840);
      this.playGoalCheer(true);
    }
  }

  /** Rich multi-band stadium crowd roar (3 stacked formants with swelling applause) */
  private playGoalCheer(isHomeGoal = true): void {
    const ctx = this.ready();
    const buf = this.crowdBuffer ?? this.noiseBuffer;
    if (!ctx || !buf) return;
    const now = ctx.currentTime;
    const dur = isHomeGoal ? 3.5 : 1.75;

    const layers: Array<{ f0: number; fPeak: number; fEnd: number; q: number; vol: number; delay: number }> =
      isHomeGoal
        ? [
          // Low stadium chest roar
          { f0: 260, fPeak: 390, fEnd: 240, q: 0.7, vol: 0.42, delay: 0.0 },
          // Mid crowd shouting "GOAL!! / WOOAAHH!!"
          { f0: 680, fPeak: 1120, fEnd: 620, q: 0.55, vol: 0.44, delay: 0.04 },
          // High energetic cheering & clapping shimmer
          { f0: 1650, fPeak: 2450, fEnd: 1350, q: 0.85, vol: 0.24, delay: 0.08 },
        ]
        : [
          // Deeper surprised stadium groan/murmur on conceded goal
          { f0: 290, fPeak: 360, fEnd: 185, q: 0.75, vol: 0.24, delay: 0.0 },
          { f0: 620, fPeak: 540, fEnd: 320, q: 0.7, vol: 0.16, delay: 0.05 },
        ];

    for (const l of layers) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(l.f0, now + l.delay);
      filter.frequency.linearRampToValueAtTime(l.fPeak, now + l.delay + (isHomeGoal ? 0.42 : 0.25));
      filter.frequency.exponentialRampToValueAtTime(l.fEnd, now + dur);
      filter.Q.setValueAtTime(l.q, now + l.delay);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now + l.delay);
      gain.gain.linearRampToValueAtTime(l.vol, now + l.delay + (isHomeGoal ? 0.22 : 0.16));
      if (isHomeGoal) {
        // Double-wave crowd roar swell!
        gain.gain.linearRampToValueAtTime(l.vol * 0.78, now + 1.15);
        gain.gain.linearRampToValueAtTime(l.vol * 0.92, now + 1.8);
      }
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.output ?? ctx.destination);
      src.start(now + l.delay);
      src.stop(now + dur + 0.08);
    }
  }

  /** Heavy resonant leather boom for timed volleys / scissor kicks / thunder headers */
  playVolleyBoom(perfect: boolean): void {
    const ctx = this.ready();
    const out = this.output;
    if (!ctx || !out) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(perfect ? 195 : 155, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + (perfect ? 0.24 : 0.16));
    gain.gain.setValueAtTime(perfect ? 0.62 : 0.42, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (perfect ? 0.28 : 0.18));
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.3);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(perfect ? 1650 : 1150, now);
      filter.Q.setValueAtTime(1.5, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(perfect ? 0.28 : 0.16, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(out);
      noise.start(now);
      noise.stop(now + 0.12);
    }

    if (perfect) {
      this.playCrowdReact('chance');
    }
  }

  /** Subtle double-thump heartbeat during clutch / 1v1 / late-game focus */
  playHeartbeat(intensity = 0.5): void {
    const ctx = this.ready();
    const out = this.output;
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const v = this.clampFinite(intensity * 0.14, 0.03, 0.16, 0.07);
    for (const [off, f, mul] of [[0, 62, 1.0], [0.16, 52, 0.72]] as const) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + off);
      osc.frequency.exponentialRampToValueAtTime(28, now + off + 0.11);
      gain.gain.setValueAtTime(v * mul, now + off);
      gain.gain.exponentialRampToValueAtTime(0.001, now + off + 0.13);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now + off);
      osc.stop(now + off + 0.14);
    }
  }

  /** Muffled body-bump thud for shoulder shielding duels */
  playBodyBump(): void {
    const ctx = this.ready();
    const out = this.output;
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(98, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.09);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.11);
  }
}
