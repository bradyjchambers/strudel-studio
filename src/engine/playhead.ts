import type { Frame, LoopBars } from '../types/studio';

export interface FramePlayhead {
  stepIndex: number;
  barIndex: number;
  totalBars: number;
  progress: number;
}

/**
 * Computes the per-frame playhead step and bar index for single-bar or multi-bar
 * loops, accounting for mute/solo state, fast/slow speed transforms, early/late
 * nudge, reverse, and palindrome alternation.
 */
export function computeFramePlayhead(
  frame: Frame,
  cycleNow: number,
  loopBars: LoopBars,
  isPlaying: boolean,
  hasSolo: boolean
): FramePlayhead {
  const inactive: FramePlayhead = {
    stepIndex: -1,
    barIndex: 0,
    totalBars: loopBars,
    progress: 0,
  };

  if (!isPlaying || frame.muted || (hasSolo && !frame.solo) || frame.role === 'custom') {
    return inactive;
  }

  const len = frame.lanes?.[0]?.cells.length ?? frame.cells?.length ?? 0;
  if (len <= 0) {
    return inactive;
  }

  const speedFactor = Math.max(0.0625, (frame.transforms.fast || 1) / (frame.transforms.slow || 1));
  const shiftedCycle = Math.max(0, cycleNow - (frame.transforms.earlyLate || 0));
  const loopPos = (shiftedCycle * speedFactor) / loopBars;
  const loopIter = Math.floor(loopPos);
  const rawPhase = ((loopPos % 1) + 1) % 1;
  const palindromeFlip = Boolean(frame.transforms.palindrome) && Math.abs(loopIter) % 2 === 1;
  const reversed = Boolean(frame.transforms.rev) !== palindromeFlip;
  const phase = reversed ? (rawPhase === 0 ? 0.999999 : 1 - rawPhase) : rawPhase;
  const stepIndex = Math.min(len - 1, Math.floor(phase * len));
  const barIndex = Math.min(loopBars - 1, Math.floor(phase * loopBars));

  return {
    stepIndex,
    barIndex,
    totalBars: loopBars,
    progress: phase,
  };
}
