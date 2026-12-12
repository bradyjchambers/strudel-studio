import {
  evaluate,
  getAudioContext,
  getSuperdoughAudioController,
  hush,
  initAudio,
  initStrudel,
  samples,
  setSuperdoughAudioController,
  soundMap,
  superdough,
  type StrudelRepl,
} from '@strudel/web';
import type { EvalResult } from '../types/studio';
import { playMetronomeClick } from './metronome';

export const BUILT_IN_SYNTH_SOUNDS = [
  'sine',
  'triangle',
  'sawtooth',
  'square',
  'supersaw',
  'pulse',
  'goabd',
  'white',
  'pink',
  'brown',
  'crackle',
  'sbd',
  'bytebeat',
  'zzfx',
  'z_sine',
  'z_sawtooth',
  'z_triangle',
  'z_square',
  'z_tan',
  'z_noise',
] as const;

const BUILT_IN_SYNTH_SET = new Set<string>(BUILT_IN_SYNTH_SOUNDS);

const DOUGH_SAMPLES_BASE = 'https://raw.githubusercontent.com/felixroos/dough-samples/main';
export const SAMPLE_MANIFEST_URLS = [
  `${DOUGH_SAMPLES_BASE}/tidal-drum-machines.json`,
  `${DOUGH_SAMPLES_BASE}/Dirt-Samples.json`,
  `${DOUGH_SAMPLES_BASE}/piano.json`,
  `${DOUGH_SAMPLES_BASE}/EmuSP12.json`,
] as const;

/** Returns true if `sound` is a built-in WebAudio synth/noise source requiring no external sample fetch. */
export function isBuiltInSynthSound(sound: string): boolean {
  return BUILT_IN_SYNTH_SET.has(sound.trim().toLowerCase());
}

/** Returns a safe snapshot of the live Strudel soundMap without throwing if uninitialized. */
export function getLiveSoundMapSnapshot(): Record<string, unknown> {
  try {
    const map = soundMap?.get?.();
    return map && typeof map === 'object' ? map : {};
  } catch {
    return {};
  }
}

export type SampleLoadStatus = 'idle' | 'loading' | 'ready' | 'offline-synths-only';

export interface RuntimeStatus {
  initialized: boolean;
  playing: boolean;
  sampleStatus: SampleLoadStatus;
  lastError: string | null;
  loadedPackCount: number;
  totalPackCount: number;
  soundMapVersion: number;
}

export interface TimingContextSnapshot {
  ctxCurrentTime: number;
  perfNow: number;
  outputTimestamp: { contextTime: number; performanceTime: number } | null;
  outputLatency: number;
  baseLatency: number;
  schedulerNow: number;
  schedulerCps: number;
  schedulerLatency: number;
  clockDuration: number;
}

class StrudelRuntimeService {
  private repl: StrudelRepl | null = null;
  private audioCtx: AudioContext | null = null;
  private initPromise: Promise<StrudelRepl> | null = null;
  private preloadPromise: Promise<void> | null = null;
  private playing = false;
  private sampleStatus: SampleLoadStatus = 'idle';
  private lastError: string | null = null;
  private loadedPackCount = 0;
  private readonly totalPackCount = SAMPLE_MANIFEST_URLS.length;
  private soundMapVersion = 0;

  // Audio Tap (Analyser + MediaRecorder)
  private analyser: AnalyserNode | null = null;
  private recDest: MediaStreamAudioDestinationNode | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private tapInstalled = false;
  private masterTrimNode: GainNode | null = null;
  private masterGain = 0.9;

  // Throttled live evaluation (50ms leading + trailing) + deduplication
  private pendingCode: string | null = null;
  private throttleTimer: ReturnType<typeof setTimeout> | null = null;
  private lastEvalAt = 0;
  private lastEvaluatedCode: string | null = null;

  private listeners = new Set<(status: RuntimeStatus) => void>();

  public subscribe(fn: (status: RuntimeStatus) => void): () => void {
    this.listeners.add(fn);
    fn(this.getStatus());
    return () => {
      this.listeners.delete(fn);
    };
  }

  public getStatus(): RuntimeStatus {
    return {
      initialized: Boolean(this.repl),
      playing: this.playing,
      sampleStatus: this.sampleStatus,
      lastError: this.lastError,
      loadedPackCount: this.loadedPackCount,
      totalPackCount: this.totalPackCount,
      soundMapVersion: this.soundMapVersion,
    };
  }

  /**
   * Idempotently preloads the 4 dough-samples JSON manifests into Strudel's `soundMap`
   * without requiring an `AudioContext`. Shared with `initStrudel` prebake so manifests
   * are only fetched once.
   */
  public preloadSampleManifests(): Promise<void> {
    if (this.preloadPromise) {
      return this.preloadPromise;
    }

    if (this.sampleStatus === 'idle') {
      this.sampleStatus = 'loading';
      this.emit();
    }

    let anySucceeded = false;
    this.preloadPromise = Promise.allSettled(
      SAMPLE_MANIFEST_URLS.map((url) =>
        samples(url)
          .then(() => {
            anySucceeded = true;
            this.loadedPackCount += 1;
            this.soundMapVersion += 1;
            this.emit();
          })
          .catch(() => {
            this.emit();
          }),
      ),
    ).then(() => {
      this.sampleStatus = anySucceeded ? 'ready' : 'offline-synths-only';
      this.emit();
    });

    return this.preloadPromise;
  }

  private emit(): void {
    const snap = this.getStatus();
    this.listeners.forEach((fn) => fn(snap));
  }

  private installMasterTap(ctx: AudioContext): void {
    if (this.tapInstalled) return;
    const ctrl = getSuperdoughAudioController();
    const destGain = ctrl?.output?.destinationGain;
    if (!destGain) return;

    this.tapInstalled = true;

    try {
      ctx.destination.channelCount = Math.min(2, ctx.destination.maxChannelCount || 2);
    } catch {
      // Ignore if host audio device locks channelCount
    }

    // Insert studio master headroom trim + brickwall limiter between Superdough and DAC
    try {
      destGain.disconnect();
    } catch {
      // Ignore if already disconnected
    }

    const masterTrim = ctx.createGain();
    masterTrim.gain.value = 0.58 * this.masterGain; // ~ -4.7 dB summing headroom * master gain
    this.masterTrimNode = masterTrim;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -2.5;
    limiter.knee.value = 6;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.1;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.8;

    const recDest = ctx.createMediaStreamDestination();

    destGain.connect(masterTrim);
    masterTrim.connect(limiter);
    limiter.connect(ctx.destination);
    limiter.connect(analyser);
    limiter.connect(recDest);

    this.analyser = analyser;
    this.recDest = recDest;
  }

  public async ensureInitialized(): Promise<StrudelRepl> {
    if (this.repl && this.audioCtx && this.audioCtx.state !== 'closed') {
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume().catch(() => {});
      }
      this.installMasterTap(this.audioCtx);
      return this.repl;
    }

    // Recover cleanly if a previous AudioContext was closed
    if (this.audioCtx && this.audioCtx.state === 'closed') {
      this.repl = null;
      this.initPromise = null;
      this.tapInstalled = false;
      this.masterTrimNode = null;
      this.analyser = null;
      this.recDest = null;
      setSuperdoughAudioController(null);
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    if (this.sampleStatus === 'idle') {
      this.sampleStatus = 'loading';
      this.emit();
    }

    // Create AudioContext with playback latencyHint for glitch-free WASAPI buffering
    // and pass explicitly to initStrudel({ audioContext }) to avoid @strudel/web@1.4.0's
    // self-closing AudioContext bug.
    const ctx = new AudioContext({ latencyHint: 'playback' });
    this.audioCtx = ctx;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }

    this.initPromise = initStrudel({
      audioContext: ctx,
      latency: 0.2,
      prebake: async () => {
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {});
        }
        // Flush initStrudel's one-time mousedown listener so it doesn't later call initAudio(undefined)
        try {
          document.dispatchEvent(new MouseEvent('mousedown'));
        } catch {
          // ignore
        }
        await initAudio({ maxPolyphony: 64, multiChannelOrbits: false }).catch(() => {});
        this.installMasterTap(ctx);

        await this.preloadSampleManifests();
      },
    })
      .then((repl) => {
        this.repl = repl;
        this.installMasterTap(ctx);
        this.emit();
        return repl;
      })
      .catch((err) => {
        this.initPromise = null;
        if (this.sampleStatus !== 'ready') {
          this.sampleStatus = 'offline-synths-only';
        }
        this.lastError = err instanceof Error ? err.message : String(err);
        this.emit();
        throw err;
      });

    return this.initPromise;
  }

  public async playCode(code: string): Promise<EvalResult> {
    try {
      await this.ensureInitialized();
      this.playing = true;
      this.lastError = null;
      this.lastEvaluatedCode = code;
      this.lastEvalAt = performance.now();
      await evaluate(code, true);
      this.emit();
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = msg;
      this.emit();
      return { ok: false, error: msg };
    }
  }

  /**
   * Throttled evaluator (50ms leading + trailing) for smooth real-time knob drags
   * while playback is active.
   */
  public updatePatternLive(code: string, onResult?: (res: EvalResult) => void): void {
    if (!this.playing) return;
    if (code === this.lastEvaluatedCode && !this.pendingCode) return;

    const now = performance.now();
    const elapsed = now - this.lastEvalAt;

    if (elapsed >= 50 && !this.throttleTimer) {
      this.lastEvalAt = now;
      this.lastEvaluatedCode = code;
      void this.evalSilent(code).then((res) => onResult?.(res));
      return;
    }

    this.pendingCode = code;
    if (!this.throttleTimer) {
      this.throttleTimer = setTimeout(() => {
        this.throttleTimer = null;
        if (!this.playing || this.pendingCode === null) return;
        const latest = this.pendingCode;
        this.pendingCode = null;
        if (latest === this.lastEvaluatedCode) return;
        this.lastEvalAt = performance.now();
        this.lastEvaluatedCode = latest;
        void this.evalSilent(latest).then((res) => onResult?.(res));
      }, Math.max(10, 50 - elapsed));
    }
  }

  private async evalSilent(code: string): Promise<EvalResult> {
    try {
      await this.ensureInitialized();
      this.lastError = null;
      await evaluate(code, true);
      this.emit();
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = msg;
      this.emit();
      return { ok: false, error: msg };
    }
  }

  public stop(): void {
    if (this.throttleTimer) {
      clearTimeout(this.throttleTimer);
      this.throttleTimer = null;
    }
    this.pendingCode = null;
    this.lastEvaluatedCode = null;
    this.playing = false;
    if (this.repl) {
      try {
        hush();
      } catch {
        // Ignore if not yet started
      }
    }
    this.emit();
  }

  public async audition(params: Record<string, unknown>, durationSec = 0.35): Promise<void> {
    try {
      await this.ensureInitialized();
      const ctx = this.audioCtx || getAudioContext();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      await superdough(params, ctx.currentTime + 0.03, durationSec);
    } catch {
      // Ignore transient audition errors if a sample is still fetching
    }
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  /**
   * Returns true if the requested sound (and optional drum bank) is playable right now,
   * false when samples are offline and the sound is not a built-in synth.
   */
  public isSoundAvailable(sound: string, bank?: string): boolean {
    const cleanSound = sound.trim();
    if (!cleanSound) return false;
    if (isBuiltInSynthSound(cleanSound)) return true;
    if (this.sampleStatus === 'offline-synths-only') return false;
    if (this.sampleStatus === 'ready') {
      try {
        const map = getLiveSoundMapSnapshot();
        const keys = Object.keys(map);
        if (keys.length === 0) return true;
        const lowerKeys = new Set(keys.map((k) => k.toLowerCase()));
        const cleanBank = (bank ?? '').trim();
        if (cleanBank) {
          return (
            lowerKeys.has(`${cleanBank}_${cleanSound}`.toLowerCase()) ||
            lowerKeys.has(cleanSound.toLowerCase())
          );
        }
        return lowerKeys.has(cleanSound.toLowerCase());
      } catch {
        return true;
      }
    }
    return true;
  }

  public getCycleNow(): number {
    if (!this.playing || !this.repl) return 0;
    try {
      const now = this.repl.scheduler?.now?.();
      return typeof now === 'number' && Number.isFinite(now) ? now : 0;
    } catch {
      return 0;
    }
  }

  /**
   * Captures a consistent timing snapshot from WebAudio `AudioContext` and Strudel's
   * `Cyclist` scheduler for S1/S2 input quantization, or `null` when playback is stopped.
   */
  public getTimingContext(): TimingContextSnapshot | null {
    if (!this.playing || !this.repl) return null;
    const ctx = this.getAudioContextSafe();
    if (!ctx) return null;

    try {
      const sched = this.repl.scheduler as
        | {
            now?: () => number;
            cps?: number;
            latency?: number;
            clock?: { duration?: number };
          }
        | undefined;
      const rawNow = typeof sched?.now === 'function' ? sched.now() : 0;
      const schedulerNow = typeof rawNow === 'number' && Number.isFinite(rawNow) ? rawNow : 0;
      const schedulerCps =
        typeof sched?.cps === 'number' && Number.isFinite(sched.cps) && sched.cps > 0
          ? sched.cps
          : 0.5;
      const schedulerLatency =
        typeof sched?.latency === 'number' && Number.isFinite(sched.latency)
          ? sched.latency
          : 0.1;
      const clockDuration =
        typeof sched?.clock?.duration === 'number' && Number.isFinite(sched.clock.duration)
          ? sched.clock.duration
          : 0;

      let outputTimestamp: { contextTime: number; performanceTime: number } | null = null;
      if (typeof ctx.getOutputTimestamp === 'function') {
        const ts = ctx.getOutputTimestamp();
        if (
          ts &&
          typeof ts.contextTime === 'number' &&
          Number.isFinite(ts.contextTime) &&
          typeof ts.performanceTime === 'number' &&
          Number.isFinite(ts.performanceTime)
        ) {
          outputTimestamp = {
            contextTime: ts.contextTime,
            performanceTime: ts.performanceTime,
          };
        }
      }

      const outputLatency =
        typeof ctx.outputLatency === 'number' && Number.isFinite(ctx.outputLatency)
          ? ctx.outputLatency
          : 0;
      const baseLatency =
        typeof ctx.baseLatency === 'number' && Number.isFinite(ctx.baseLatency)
          ? ctx.baseLatency
          : 0;

      return {
        ctxCurrentTime: ctx.currentTime,
        perfNow: performance.now(),
        outputTimestamp,
        outputLatency,
        baseLatency,
        schedulerNow,
        schedulerCps,
        schedulerLatency,
        clockDuration,
      };
    } catch {
      return null;
    }
  }

  /**
   * Returns the active AudioContext if initialized and open, or null without throwing.
   */
  public getAudioContextSafe(): AudioContext | null {
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      return this.audioCtx;
    }
    try {
      const ctx = getAudioContext();
      return ctx && ctx.state !== 'closed' ? ctx : null;
    } catch {
      return null;
    }
  }

  /**
   * Plays a metronome click via the active AudioContext (if open).
   */
  public playClick(accent: boolean, when?: number): void {
    const ctx = this.getAudioContextSafe();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    playMetronomeClick(ctx, accent, when);
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  /**
   * Sets the output-stage master gain (clamped to `0..1.5`, defaulting to `0.9` on non-finite input).
   * Applied smoothly to `masterTrimNode` so changing master volume never requires pattern re-evaluation.
   */
  public setMasterGain(gain: number): void {
    this.masterGain = Number.isFinite(gain) ? Math.max(0, Math.min(1.5, gain)) : 0.9;
    if (this.masterTrimNode) {
      const target = 0.58 * this.masterGain;
      if (this.audioCtx && this.audioCtx.state === 'running') {
        this.masterTrimNode.gain.setTargetAtTime(target, this.audioCtx.currentTime, 0.015);
      } else {
        this.masterTrimNode.gain.value = target;
      }
    }
  }

  public getMasterGain(): number {
    return this.masterGain;
  }

  public startRecording(): boolean {
    if (!this.recDest || typeof MediaRecorder === 'undefined') return false;
    if (this.mediaRecorder && this.mediaRecorder.state === 'recording') return false;

    this.recordedChunks = [];
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : 'audio/webm';

    try {
      const recorder = new MediaRecorder(this.recDest.stream, { mimeType });
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          this.recordedChunks.push(e.data);
        }
      };
      recorder.start(100);
      this.mediaRecorder = recorder;
      return true;
    } catch {
      return false;
    }
  }

  public stopRecordingAndDownload(filenameBase = 'strudel-studio-jam'): Promise<boolean> {
    return new Promise((resolve) => {
      const rec = this.mediaRecorder;
      if (!rec || rec.state === 'inactive') {
        resolve(false);
        return;
      }

      rec.onstop = () => {
        const blob = new Blob(this.recordedChunks, { type: rec.mimeType || 'audio/webm' });
        this.recordedChunks = [];
        this.mediaRecorder = null;
        if (blob.size === 0) {
          resolve(false);
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${filenameBase.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase()}.webm`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        resolve(true);
      };

      rec.stop();
    });
  }
}

export const strudelRuntime = new StrudelRuntimeService();
