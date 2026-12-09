/**
 * 100% Procedural Web Audio API Sound Engine for Industrial Color Sorter & HMI.
 * Zero external audio files (.mp3/.wav) — completely offline & CORS/404 free.
 * Uses DynamicsCompressorNode so rapid 30-60 Hz solenoid & air-jet bursts stay crisp and punchy.
 */
export class SorterAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Continuous background machine hum (vibrator or belt motor)
  private humOsc: OscillatorNode | null = null;
  private humSubOsc: OscillatorNode | null = null;
  private humFilter: BiquadFilterNode | null = null;
  private humGain: GainNode | null = null;

  private enabled = false;
  private volume = 0.55;
  private lastShotTime = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, ctx.currentTime);
      compressor.knee.setValueAtTime(12, ctx.currentTime);
      compressor.ratio.setValueAtTime(8, ctx.currentTime);
      compressor.attack.setValueAtTime(0.002, ctx.currentTime);
      compressor.release.setValueAtTime(0.075, ctx.currentTime);

      const master = ctx.createGain();
      master.gain.setValueAtTime(this.enabled ? this.volume : 0, ctx.currentTime);

      compressor.connect(master);
      master.connect(ctx.destination);

      this.compressor = compressor;
      this.masterGain = master;

      // Pre-generate 1.5s white noise buffer once for zero-allocation air blasts
      const sampleRate = ctx.sampleRate;
      const length = Math.floor(sampleRate * 1.5);
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }

    if (this.ctx.state === "suspended" && this.enabled) {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) {
      const ctx = this.ensureContext();
      if (ctx && this.masterGain) {
        this.masterGain.gain.setTargetAtTime(this.volume, ctx.currentTime, 0.03);
      }
    } else if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.ctx && this.masterGain && this.enabled) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * High-speed pneumatic ejector shot:
   * Bandpass white noise (2200–4500 Hz) + electromagnetic solenoid click transient.
   */
  public playAirJetShot(blowTimeMs: number, heavyMode: boolean): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    if (now - this.lastShotTime < 0.016) return;
    this.lastShotTime = now;

    // 1. Solenoid click (metallic electromagnetic snap)
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = "triangle";
    clickOsc.frequency.setValueAtTime(heavyMode ? 1280 : 1620, now);
    clickOsc.frequency.exponentialRampToValueAtTime(380, now + 0.005);
    clickGain.gain.setValueAtTime(heavyMode ? 0.24 : 0.17, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.006);
    clickOsc.connect(clickGain);
    clickGain.connect(this.compressor);
    clickOsc.start(now);
    clickOsc.stop(now + 0.007);

    // 2. Compressed air hiss burst
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const offset = Math.random() * 0.9;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    const centerFreq = 2600 + Math.random() * 1400;
    filter.frequency.setValueAtTime(heavyMode ? centerFreq * 0.88 : centerFreq, now);
    filter.Q.setValueAtTime(1.35, now);

    const env = ctx.createGain();
    const durationSec = Math.max(0.018, Math.min(0.095, (blowTimeMs / 1000) * 14));
    const peakGain = heavyMode ? 0.34 : 0.23;

    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(peakGain, now + 0.0025);
    env.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    noise.connect(filter);
    filter.connect(env);
    env.connect(this.compressor);

    noise.start(now, offset, durationSec + 0.01);
  }

  /**
   * Rhythmic "tách — xì" pulse for HMI Valve Test (1–64).
   */
  public playValveTestPulse(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor || !this.noiseBuffer) return;

    const now = ctx.currentTime;

    const click = ctx.createOscillator();
    const clickGain = ctx.createGain();
    click.type = "square";
    click.frequency.setValueAtTime(1950, now);
    click.frequency.exponentialRampToValueAtTime(520, now + 0.007);
    clickGain.gain.setValueAtTime(0.22, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.009);
    click.connect(clickGain);
    clickGain.connect(this.compressor);
    click.start(now);
    click.stop(now + 0.01);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(3200, now + 0.006);
    filter.Q.setValueAtTime(1.6, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, now + 0.005);
    env.gain.linearRampToValueAtTime(0.28, now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    noise.connect(filter);
    filter.connect(env);
    env.connect(this.compressor);
    noise.start(now + 0.005, Math.random() * 0.8, 0.085);
  }

  /**
   * Sustained "phì — xì" air sweep when Optical Chamber Wiper & Dust Blast triggers.
   */
  public playDustCleanSweep(durationSec = 1.15): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(2100, now);
    filter.frequency.linearRampToValueAtTime(1200, now + durationSec * 0.55);
    filter.frequency.linearRampToValueAtTime(1850, now + durationSec);
    filter.Q.setValueAtTime(0.85, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.32, now + 0.08);
    env.gain.setValueAtTime(0.28, now + durationSec - 0.18);
    env.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    noise.connect(filter);
    filter.connect(env);
    env.connect(this.compressor);
    noise.start(now);
    noise.stop(now + durationSec + 0.02);
  }

  /**
   * Continuous low-frequency vibratory feeder hum (50-60 Hz) or smooth belt motor hum.
   */
  public updateMachineHum(active: boolean, isBelt: boolean, intensity01: number): void {
    if (!this.enabled || !active || intensity01 <= 0.02) {
      if (this.ctx && this.humGain) {
        this.humGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;

    if (!this.humOsc || !this.humSubOsc || !this.humFilter || !this.humGain) {
      const osc = ctx.createOscillator();
      const subOsc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = "sawtooth";
      subOsc.type = "sine";
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(160, ctx.currentTime);
      gain.gain.setValueAtTime(0, ctx.currentTime);

      osc.connect(filter);
      subOsc.connect(filter);
      filter.connect(gain);
      gain.connect(this.compressor);

      osc.start();
      subOsc.start();

      this.humOsc = osc;
      this.humSubOsc = subOsc;
      this.humFilter = filter;
      this.humGain = gain;
    }

    const now = ctx.currentTime;
    if (isBelt) {
      const baseHz = 72 + intensity01 * 48;
      this.humOsc.frequency.setTargetAtTime(baseHz, now, 0.08);
      this.humSubOsc.frequency.setTargetAtTime(baseHz * 2, now, 0.08);
      this.humFilter.frequency.setTargetAtTime(220, now, 0.08);
      this.humGain.gain.setTargetAtTime(0.035 + intensity01 * 0.035, now, 0.08);
    } else {
      const baseHz = 52 + intensity01 * 10;
      this.humOsc.frequency.setTargetAtTime(baseHz, now, 0.08);
      this.humSubOsc.frequency.setTargetAtTime(baseHz * 2, now, 0.08);
      this.humFilter.frequency.setTargetAtTime(150, now, 0.08);
      this.humGain.gain.setTargetAtTime(0.04 + intensity01 * 0.055, now, 0.08);
    }
  }

  /**
   * Short tactile HMI touchscreen beep.
   */
  public playHmiBeep(variant: "tap" | "confirm" | "alert" = "tap"): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    const freq = variant === "confirm" ? 1320 : variant === "alert" ? 620 : 1080;
    const dur = variant === "confirm" ? 0.045 : 0.026;

    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(now);
    osc.stop(now + dur + 0.005);
  }

  public dispose(): void {
    try {
      this.humOsc?.stop();
      this.humSubOsc?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore already closed AudioContext
    }
    this.ctx = null;
    this.humOsc = null;
    this.humSubOsc = null;
    this.humFilter = null;
    this.humGain = null;
    this.masterGain = null;
    this.compressor = null;
    this.noiseBuffer = null;
  }
}
