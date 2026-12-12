import type { RadioTrack } from './radioTracks';

interface StepPattern {
  lead: number[];
  bass: number[];
  chords: number[][];
  kickSteps: number[];
  snareSteps: number[];
  hatSteps: number[];
  leadWave: OscillatorType;
  bassWave: OscillatorType;
  leadGain: number;
  bassGain: number;
  chordGain: number;
}

const PRESET_PATTERNS: Record<NonNullable<RadioTrack['preset']>, StepPattern> = {
  'ncs-drive': {
    // F#m - D - A - E progression (melodic EDM lead)
    lead: [739.99, 0, 880, 987.77, 1108.73, 0, 987.77, 880, 739.99, 0, 659.25, 739.99, 880, 0, 987.77, 880],
    bass: [185.0, 185.0, 0, 185.0, 146.83, 146.83, 0, 146.83, 220.0, 220.0, 0, 220.0, 164.81, 164.81, 0, 196.0],
    chords: [
      [369.99, 440, 554.37],
      [293.66, 369.99, 440],
      [220, 277.18, 329.63],
      [329.63, 415.3, 493.88],
    ],
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
    hatSteps: [2, 6, 10, 14, 15],
    leadWave: 'sawtooth',
    bassWave: 'sawtooth',
    leadGain: 0.08,
    bassGain: 0.11,
    chordGain: 0.035,
  },
  'ncs-sky': {
    // Bright G - D - Em - C euphoric melody
    lead: [783.99, 987.77, 1174.66, 0, 987.77, 1174.66, 1318.51, 0, 987.77, 880, 783.99, 659.25, 783.99, 880, 987.77, 783.99],
    bass: [196.0, 0, 196.0, 196.0, 146.83, 0, 146.83, 146.83, 164.81, 0, 164.81, 164.81, 130.81, 0, 146.83, 164.81],
    chords: [
      [392, 493.88, 587.33],
      [293.66, 369.99, 440],
      [329.63, 392, 493.88],
      [261.63, 329.63, 392],
    ],
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
    hatSteps: [2, 6, 10, 14],
    leadWave: 'triangle',
    bassWave: 'sawtooth',
    leadGain: 0.1,
    bassGain: 0.1,
    chordGain: 0.04,
  },
  'synth-drift': {
    // Dark Am - F - C - G synthwave arpeggio
    lead: [440, 523.25, 659.25, 880, 659.25, 523.25, 440, 659.25, 392, 493.88, 587.33, 783.99, 587.33, 493.88, 440, 523.25],
    bass: [110, 110, 110, 110, 87.31, 87.31, 87.31, 87.31, 130.81, 130.81, 130.81, 130.81, 98, 98, 98, 98],
    chords: [
      [220, 261.63, 329.63],
      [174.61, 220, 261.63],
      [261.63, 329.63, 392],
      [196, 246.94, 293.66],
    ],
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
    hatSteps: [1, 3, 5, 7, 9, 11, 13, 15],
    leadWave: 'sawtooth',
    bassWave: 'square',
    leadGain: 0.075,
    bassGain: 0.09,
    chordGain: 0.035,
  },
  'chiptune-blitz': {
    lead: [523.25, 659.25, 783.99, 1046.5, 783.99, 659.25, 587.33, 698.46, 880, 783.99, 659.25, 523.25, 587.33, 659.25, 783.99, 1046.5],
    bass: [130.81, 261.63, 130.81, 261.63, 146.83, 293.66, 146.83, 293.66, 164.81, 329.63, 164.81, 329.63, 196, 392, 196, 392],
    chords: [
      [261.63, 329.63, 392],
      [293.66, 349.23, 440],
      [329.63, 392, 493.88],
      [392, 493.88, 587.33],
    ],
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12, 14],
    hatSteps: [2, 6, 10, 14],
    leadWave: 'square',
    bassWave: 'triangle',
    leadGain: 0.075,
    bassGain: 0.1,
    chordGain: 0.025,
  },
  'lofi-focus': {
    lead: [523.25, 0, 493.88, 0, 440, 0, 392, 0, 329.63, 0, 392, 440, 0, 493.88, 0, 392],
    bass: [130.81, 0, 0, 130.81, 110, 0, 0, 110, 87.31, 0, 0, 87.31, 98, 0, 0, 98],
    chords: [
      [261.63, 329.63, 392, 493.88],
      [220, 261.63, 329.63, 392],
      [174.61, 220, 261.63, 329.63],
      [196, 246.94, 293.66, 349.23],
    ],
    kickSteps: [0, 7, 10],
    snareSteps: [4, 12],
    hatSteps: [2, 6, 10, 14],
    leadWave: 'sine',
    bassWave: 'sine',
    leadGain: 0.08,
    bassGain: 0.11,
    chordGain: 0.04,
  },
};

export class ArcadeRadioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqBins: Uint8Array<ArrayBuffer> | null = null;
  private audioEl: HTMLAudioElement | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private sequencerTimer: ReturnType<typeof setInterval> | null = null;
  private currentStep = 0;
  private currentTrack: RadioTrack | null = null;
  private volume = 0.45;
  private playing = false;
  private onEndedCallback: (() => void) | null = null;

  public setOnEnded(cb: () => void): void {
    this.onEndedCallback = cb;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 32;
      this.freqBins = new Uint8Array(this.analyser.frequencyBinCount);
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private ensureAudioEl(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.crossOrigin = 'anonymous';
      this.audioEl.preload = 'none';
      this.audioEl.addEventListener('ended', () => {
        if (this.onEndedCallback) this.onEndedCallback();
      });

      const ctx = this.ensureContext();
      if (ctx && this.masterGain) {
        try {
          this.mediaSource = ctx.createMediaElementSource(this.audioEl);
          this.mediaSource.connect(this.masterGain);
        } catch {
          // Fallback to native element volume if MediaElementSource cannot attach
        }
      }
    }
    this.audioEl.volume = this.mediaSource ? 1 : this.volume;
    return this.audioEl;
  }

  public setVolume(nextVolume: number): void {
    const clamped = Math.max(0, Math.min(1, nextVolume));
    this.volume = clamped;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.03);
    }
    if (this.audioEl && !this.mediaSource) {
      this.audioEl.volume = clamped;
    }
  }

  private stopAllSources(): void {
    if (this.sequencerTimer) {
      clearInterval(this.sequencerTimer);
      this.sequencerTimer = null;
    }
    if (this.audioEl && !this.audioEl.paused) {
      this.audioEl.pause();
    }
  }

  public async playTrack(track: RadioTrack): Promise<boolean> {
    this.stopAllSources();
    this.currentTrack = track;
    this.playing = true;

    if (track.sourceType === 'audio' && track.src) {
      const ctx = this.ensureContext();
      const el = this.ensureAudioEl();
      if (!el) return false;
      if (ctx && ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      if (el.src !== new URL(track.src, window.location.origin).href) {
        el.src = track.src;
      }
      el.currentTime = 0;
      try {
        await el.play();
        return true;
      } catch {
        this.playing = false;
        return false;
      }
    }

    const ctx = this.ensureContext();
    if (!ctx) {
      this.playing = false;
      return false;
    }

    const preset = track.preset || 'ncs-drive';
    const pattern = PRESET_PATTERNS[preset];
    const stepMs = Math.round((60 / Math.max(70, track.bpm) / 2) * 1000);
    this.currentStep = 0;

    this.triggerSynthStep(pattern, this.currentStep);
    this.sequencerTimer = setInterval(() => {
      if (!this.playing) return;
      this.currentStep = (this.currentStep + 1) % 16;
      this.triggerSynthStep(pattern, this.currentStep);
    }, stepMs);
    return true;
  }

  public pause(): void {
    this.playing = false;
    this.stopAllSources();
  }

  public resume(): Promise<boolean> {
    if (!this.currentTrack) return Promise.resolve(false);
    if (this.currentTrack.sourceType === 'audio' && this.audioEl && this.audioEl.src) {
      this.playing = true;
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return this.audioEl
        .play()
        .then(() => true)
        .catch(() => {
          this.playing = false;
          return false;
        });
    }
    return this.playTrack(this.currentTrack);
  }

  public getVisualizerLevels(barCount = 8): number[] {
    if (!this.playing || !this.analyser || !this.freqBins) {
      return new Array(barCount).fill(0.08);
    }
    this.analyser.getByteFrequencyData(this.freqBins);
    const levels: number[] = [];
    for (let i = 0; i < barCount; i++) {
      const idx = Math.min(this.freqBins.length - 1, Math.floor((i * this.freqBins.length) / barCount));
      levels.push(Math.max(0.1, this.freqBins[idx] / 255));
    }
    return levels;
  }

  private triggerSynthStep(pattern: StepPattern, step: number): void {
    const ctx = this.ctx;
    const out = this.masterGain;
    if (!ctx || !out || ctx.state !== 'running') return;

    const now = ctx.currentTime;

    // Kick
    if (pattern.kickSteps.includes(step)) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(125, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.14);
      gain.gain.setValueAtTime(0.32, now);
      gain.gain.exponentialRampToValueAtTime(0.002, now + 0.16);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.17);
    }

    // Snare / Clap pulse
    if (pattern.snareSteps.includes(step)) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.08);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.002, now + 0.09);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.1);
    }

    // Hi-hat tick
    if (pattern.hatSteps.includes(step)) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(4200 + (step % 3) * 650, now);
      filter.type = 'highpass';
      filter.frequency.value = 3200;
      gain.gain.setValueAtTime(0.03, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.04);
    }

    // Bass
    const bassFreq = pattern.bass[step];
    if (bassFreq > 0) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = pattern.bassWave;
      osc.frequency.setValueAtTime(bassFreq, now);
      filter.type = 'lowpass';
      filter.frequency.value = 620;
      gain.gain.setValueAtTime(pattern.bassGain, now);
      gain.gain.exponentialRampToValueAtTime(0.002, now + 0.18);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.19);
    }

    // Lead melody
    const leadFreq = pattern.lead[step];
    if (leadFreq > 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = pattern.leadWave;
      osc.frequency.setValueAtTime(leadFreq, now);
      gain.gain.setValueAtTime(pattern.leadGain, now);
      gain.gain.exponentialRampToValueAtTime(0.002, now + 0.19);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.2);
    }

    // Pad chords on bar quarters (steps 0, 4, 8, 12)
    if (step % 4 === 0) {
      const chord = pattern.chords[Math.floor(step / 4) % pattern.chords.length];
      for (const freq of chord) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(pattern.chordGain, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.44);
      }
    }
  }

  public dispose(): void {
    this.stopAllSources();
    if (this.audioEl) {
      this.audioEl.src = '';
      this.audioEl = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
