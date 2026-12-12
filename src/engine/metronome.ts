/**
 * WebAudio metronome click & lightweight beat scheduler synced to Strudel's cycle clock.
 */

export interface MetronomeClock {
  getAudioContextSafe: () => AudioContext | null;
  getCycleNow: () => number;
}

export interface MetronomeState {
  playing: boolean;
  enabled: boolean;
  bpm: number;
}

/**
 * Schedules a crisp WebAudio sine click (`1320 Hz` on beat 1 accent, `880 Hz` on beats 2–4).
 * Exported standalone so Latency Calibration (P5e) can reuse the exact same click sound.
 */
export function playMetronomeClick(
  ctx: AudioContext,
  accent: boolean,
  when?: number,
  destination?: AudioNode,
): void {
  if (!ctx || ctx.state === 'closed' || typeof ctx.createOscillator !== 'function') {
    return;
  }

  const startTime =
    typeof when === 'number' && Number.isFinite(when)
      ? Math.max(ctx.currentTime, when)
      : ctx.currentTime;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(accent ? 1320 : 880, startTime);

  const peak = accent ? 0.32 : 0.18;
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peak, startTime + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.045);

  osc.connect(gain);
  gain.connect(destination ?? ctx.destination);

  osc.onended = () => {
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      // ignore cleanup errors
    }
  };

  osc.start(startTime);
  osc.stop(startTime + 0.05);
}

/**
 * Lightweight 25ms lookahead scheduler that ticks on quarter-note beats while
 * `playing && enabled` by reading `clock.getCycleNow()` and `clock.getAudioContextSafe()`.
 */
export class MetronomeScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastScheduledBeat: number | null = null;
  private state: MetronomeState = { playing: false, enabled: false, bpm: 120 };
  private clock: MetronomeClock | null = null;

  public sync(clock: MetronomeClock, nextState: MetronomeState): void {
    this.clock = clock;
    this.state = nextState;

    if (!nextState.playing || !nextState.enabled) {
      this.stopTimer();
      this.lastScheduledBeat = null;
      return;
    }

    if (!this.timer) {
      this.timer = setInterval(() => this.tick(), 25);
    }
    this.tick();
  }

  public dispose(): void {
    this.stopTimer();
    this.lastScheduledBeat = null;
    this.clock = null;
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private tick(): void {
    if (!this.clock || !this.state.playing || !this.state.enabled) return;

    const ctx = this.clock.getAudioContextSafe();
    if (!ctx || ctx.state !== 'running') return;

    const cycleNow = this.clock.getCycleNow();
    if (!Number.isFinite(cycleNow) || cycleNow < 0) return;

    const bpm = Number.isFinite(this.state.bpm) ? Math.max(40, Math.min(220, this.state.bpm)) : 120;
    const cps = bpm / 240;
    const lookaheadSec = 0.08;
    const currentBeat = Math.floor(cycleNow * 4);
    const horizonBeat = Math.floor((cycleNow + lookaheadSec * cps) * 4);

    if (this.lastScheduledBeat === null || currentBeat < this.lastScheduledBeat - 1) {
      // If starting right near beat 0, allow beat 0 to fire once; otherwise wait for next beat
      this.lastScheduledBeat = cycleNow < 0.06 ? -1 : currentBeat;
    }

    for (let b = this.lastScheduledBeat + 1; b <= horizonBeat; b += 1) {
      const beatCycle = b / 4;
      const deltaSec = (beatCycle - cycleNow) / cps;
      const when = ctx.currentTime + Math.max(0.002, deltaSec);
      const accent = ((b % 4) + 4) % 4 === 0;
      playMetronomeClick(ctx, accent, when);
      this.lastScheduledBeat = b;
    }
  }
}

export const metronome = new MetronomeScheduler();
