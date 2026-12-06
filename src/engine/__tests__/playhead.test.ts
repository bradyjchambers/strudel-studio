import { describe, expect, it } from 'vitest';
import { createDefaultParams, createDefaultTransforms } from '../../data/soundCatalog';
import type { Frame } from '../../types/studio';
import { makeEmptyCell, makeLane } from '../frameHelpers';
import { computeFramePlayhead } from '../playhead';

function makeFrame(overrides: Partial<Frame> = {}, stepCount = 8): Frame {
  const cells = Array.from({ length: stepCount }, () => makeEmptyCell());
  return {
    id: 'f1',
    name: 'Bass',
    color: 'var(--frame-cyan)',
    role: 'bass',
    muted: false,
    solo: false,
    source: { sound: 'sawtooth' },
    params: createDefaultParams({ sound: 'sawtooth' }),
    transforms: createDefaultTransforms(),
    pitchInput: 'degrees',
    key: { mode: 'follow' },
    octave: 2,
    stepsPerBar: stepCount,
    cells,
    rawMini: '',
    useRawMini: false,
    customCode: '',
    ...overrides,
  };
}

describe('computeFramePlayhead', () => {
  it('returns inactive playhead when not playing, muted, solo-excluded, custom, or empty', () => {
    const base = makeFrame({}, 8);
    expect(computeFramePlayhead(base, 0.5, 1, false, false)).toEqual({
      stepIndex: -1,
      barIndex: 0,
      totalBars: 1,
      progress: 0,
    });
    expect(computeFramePlayhead({ ...base, muted: true }, 0.5, 2, true, false)).toEqual({
      stepIndex: -1,
      barIndex: 0,
      totalBars: 2,
      progress: 0,
    });
    expect(computeFramePlayhead({ ...base, solo: false }, 0.5, 4, true, true)).toEqual({
      stepIndex: -1,
      barIndex: 0,
      totalBars: 4,
      progress: 0,
    });
    expect(computeFramePlayhead({ ...base, solo: true }, 0.5, 4, true, true).stepIndex).toBeGreaterThanOrEqual(0);
    expect(computeFramePlayhead({ ...base, role: 'custom' }, 0.5, 1, true, false).stepIndex).toBe(-1);
    expect(computeFramePlayhead(makeFrame({}, 0), 0.5, 1, true, false).stepIndex).toBe(-1);
  });

  it('computes 1-bar stepIndex and barIndex across a cycle and supports lane-based frames', () => {
    const drumFrame = makeFrame({
      role: 'drums',
      cells: undefined,
      lanes: [makeLane('bd', Array.from({ length: 8 }, () => makeEmptyCell()))],
    });

    expect(computeFramePlayhead(drumFrame, 0, 1, true, false)).toEqual({
      stepIndex: 0,
      barIndex: 0,
      totalBars: 1,
      progress: 0,
    });
    expect(computeFramePlayhead(drumFrame, 0.5, 1, true, false)).toEqual({
      stepIndex: 4,
      barIndex: 0,
      totalBars: 1,
      progress: 0.5,
    });
    expect(computeFramePlayhead(drumFrame, 1.875, 1, true, false)).toEqual({
      stepIndex: 7,
      barIndex: 0,
      totalBars: 1,
      progress: 0.875,
    });
  });

  it('tracks multi-bar loops (2B, 4B, 8B) accurately', () => {
    const fourBar = makeFrame({}, 32);
    // Cycle 0.5 = bar 1 (0-indexed 0), step 4
    expect(computeFramePlayhead(fourBar, 0.5, 4, true, false)).toEqual({
      stepIndex: 4,
      barIndex: 0,
      totalBars: 4,
      progress: 0.125,
    });
    // Cycle 1.5 = bar 2 (0-indexed 1), step 12
    expect(computeFramePlayhead(fourBar, 1.5, 4, true, false)).toEqual({
      stepIndex: 12,
      barIndex: 1,
      totalBars: 4,
      progress: 0.375,
    });
    // Cycle 3.75 = bar 4 (0-indexed 3), step 30
    expect(computeFramePlayhead(fourBar, 3.75, 4, true, false)).toEqual({
      stepIndex: 30,
      barIndex: 3,
      totalBars: 4,
      progress: 0.9375,
    });
    // Wraps cleanly after 4 cycles
    expect(computeFramePlayhead(fourBar, 4.5, 4, true, false)).toEqual({
      stepIndex: 4,
      barIndex: 0,
      totalBars: 4,
      progress: 0.125,
    });
  });

  it('accounts for fast and slow speed transforms and clamps minimum speedFactor', () => {
    const fastFrame = makeFrame({
      transforms: { ...createDefaultTransforms(), fast: 2, slow: 1 },
    }, 8);
    // At cycle 0.25 with fast(2), phase = 0.5 -> step 4
    expect(computeFramePlayhead(fastFrame, 0.25, 1, true, false).stepIndex).toBe(4);

    const slowFrame = makeFrame({
      transforms: { ...createDefaultTransforms(), fast: 1, slow: 2 },
    }, 8);
    // At cycle 1.0 with slow(2), phase = 0.5 -> step 4
    expect(computeFramePlayhead(slowFrame, 1.0, 1, true, false).stepIndex).toBe(4);

    const ultraSlowFrame = makeFrame({
      transforms: { ...createDefaultTransforms(), fast: 0.01, slow: 100 },
    }, 16);
    // Clamped to speedFactor 0.0625 -> at cycle 8 with loopBars=1, loopPos = 0.5 -> step 8
    expect(computeFramePlayhead(ultraSlowFrame, 8, 1, true, false).stepIndex).toBe(8);
  });

  it('handles rev, palindrome alternation, and rev + palindrome cancellation', () => {
    const revFrame = makeFrame({
      transforms: { ...createDefaultTransforms(), rev: true },
    }, 8);
    // At cycle 0, rawPhase=0 -> reversed phase=0.999999 -> step 7
    expect(computeFramePlayhead(revFrame, 0, 1, true, false).stepIndex).toBe(7);
    // At cycle 0.125 (rawPhase=0.125), reversed phase=0.875 -> step 7
    expect(computeFramePlayhead(revFrame, 0.125, 1, true, false).stepIndex).toBe(7);
    // At cycle 0.875 (rawPhase=0.875), reversed phase=0.125 -> step 1
    expect(computeFramePlayhead(revFrame, 0.875, 1, true, false).stepIndex).toBe(1);

    const palFrame = makeFrame({
      transforms: { ...createDefaultTransforms(), palindrome: true },
    }, 8);
    // Iter 0 (cycle 0.25) -> forward -> step 2
    expect(computeFramePlayhead(palFrame, 0.25, 1, true, false).stepIndex).toBe(2);
    // Iter 1 (cycle 1.25) -> flipped -> phase 0.75 -> step 6
    expect(computeFramePlayhead(palFrame, 1.25, 1, true, false).stepIndex).toBe(6);

    const revPalFrame = makeFrame({
      transforms: { ...createDefaultTransforms(), rev: true, palindrome: true },
    }, 8);
    // Iter 0 -> rev=true, palFlip=false -> reversed -> step 6
    expect(computeFramePlayhead(revPalFrame, 0.25, 1, true, false).stepIndex).toBe(6);
    // Iter 1 -> rev=true, palFlip=true -> forward -> step 2
    expect(computeFramePlayhead(revPalFrame, 1.25, 1, true, false).stepIndex).toBe(2);
  });

  it('shifts phase by earlyLate nudge and clamps negative shiftedCycle to 0', () => {
    const lateFrame = makeFrame({
      transforms: { ...createDefaultTransforms(), earlyLate: 0.25 },
    }, 8);
    // cycle 0.1 -> shiftedCycle clamped to 0 -> step 0
    expect(computeFramePlayhead(lateFrame, 0.1, 1, true, false).stepIndex).toBe(0);
    // cycle 0.75 -> shiftedCycle = 0.5 -> step 4
    expect(computeFramePlayhead(lateFrame, 0.75, 1, true, false).stepIndex).toBe(4);

    const earlyFrame = makeFrame({
      transforms: { ...createDefaultTransforms(), earlyLate: -0.25 },
    }, 8);
    // cycle 0.25 -> shiftedCycle = 0.5 -> step 4
    expect(computeFramePlayhead(earlyFrame, 0.25, 1, true, false).stepIndex).toBe(4);
  });
});
