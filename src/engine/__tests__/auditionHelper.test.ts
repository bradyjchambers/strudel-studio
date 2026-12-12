import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../strudelRuntime', () => ({
  strudelRuntime: {
    audition: vi.fn().mockResolvedValue(undefined),
  },
}));

import { buildStarterFrame } from '../../data/roleCatalog';
import {
  AUDITION_LIMITATION_NOTE,
  auditionFrame,
  buildAuditionParams,
  getPerformChordPadMeta,
  resolvePerformChordNotes,
} from '../auditionHelper';
import { makeEmptyCell, makeLane } from '../frameHelpers';
import { strudelRuntime } from '../strudelRuntime';

describe('auditionHelper', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exports a non-empty G10 audition limitation note', () => {
    expect(AUDITION_LIMITATION_NOTE.toLowerCase()).toContain('static');
    expect(AUDITION_LIMITATION_NOTE.toLowerCase()).toContain('lfo');
  });

  it('builds complete resolved superdough payload from frame.params', () => {
    const frame = buildStarterFrame('bass', 0);
    frame.source = { sound: 'supersaw', bank: '' };
    frame.params = {
      ...frame.params,
      sound: 'supersaw',
      gain: 0.8,
      orbit: 2,
      attack: 0.02,
      decay: 0.3,
      sustain: 0.5,
      release: 0.25,
      lpf: 1200,
      lpq: 8,
      hpf: 120,
      hpq: 2.5,
      bpf: 640,
      vowel: 'a',
      lpenv: 4,
      lpa: 0.03,
      lpd: 0.22,
      shape: 0.2,
      distort: 1.5,
      crush: 6,
      coarse: 4,
      room: 0.4,
      size: 3.2,
      delay: 0.35,
      delayTime: 0.25,
      delayFeedback: 0.55,
      pan: 0.25,
      speed: 1.5,
      detune: 0.3,
      fm: 2.5,
      fmh: 3,
    };

    const payload = buildAuditionParams(frame, { note: 'c2', velocity: 0.8 });

    expect(payload).toMatchObject({
      s: 'supersaw',
      note: 'c2',
      gain: expect.closeTo(0.64, 5),
      orbit: 2,
      attack: 0.02,
      decay: 0.3,
      sustain: 0.5,
      release: 0.25,
      cutoff: 1200,
      resonance: 8,
      hcutoff: 120,
      hresonance: 2.5,
      bandf: 640,
      vowel: 'a',
      lpenv: 4,
      lpattack: 0.03,
      lpdecay: 0.22,
      shape: 0.2,
      distort: 1.5,
      crush: 6,
      coarse: 4,
      room: 0.4,
      roomsize: 3.2,
      delay: 0.35,
      delaytime: 0.25,
      delayfeedback: 0.55,
      pan: 0.25,
      speed: 1.5,
      detune: 0.3,
      fmi: 2.5,
      fmh: 3,
    });
    expect(payload.bank).toBeUndefined();
  });

  it('applies lane sound, bank, gain, and tune overrides', () => {
    const frame = buildStarterFrame('drums', 0);
    frame.params.gain = 0.8;
    frame.params.speed = 1;
    const lane = makeLane('cp', [makeEmptyCell()], {
      bank: 'RolandTR808',
      gain: 0.5,
      tune: 1.25,
    });

    const payload = buildAuditionParams(frame, { lane, velocity: 0.8, variant: 2 });

    expect(payload.s).toBe('cp');
    expect(payload.bank).toBe('RolandTR808');
    expect(payload.n).toBe(2);
    expect(payload.gain).toBeCloseTo(0.32, 5);
    expect(payload.speed).toBeCloseTo(1.25, 5);
  });

  it('computes begin/end slice bounds for sampler slices', () => {
    const frame = buildStarterFrame('sampler', 0);
    const payload = buildAuditionParams(frame, { sliceIndex: 3, sliceCount: 16 });

    expect(payload.s).toBe('amen');
    expect(payload.begin).toBeCloseTo(3 / 16, 5);
    expect(payload.end).toBeCloseTo(4 / 16, 5);
  });

  it('triggers each chord note via strudelRuntime.audition cleanly', async () => {
    const frame = buildStarterFrame('chords', 0);
    const spy = vi.spyOn(strudelRuntime, 'audition').mockResolvedValue();

    await auditionFrame(frame, { notes: ['c3', 'eb3', 'g3', 'bb3'], velocity: 0.8 }, 0.5);

    expect(spy).toHaveBeenCalledTimes(4);
    expect(spy.mock.calls.map((c) => c[0].note)).toEqual(['c3', 'eb3', 'g3', 'bb3']);
    expect(spy.mock.calls[0][1]).toBe(0.5);
  });

  it('resolves diatonic chord notes with optional 7th and inversion up', () => {
    const triad = resolvePerformChordNotes(0, { root: 'C', scale: 'minor' }, 3, false, 0);
    expect(triad).toEqual(['c3', 'eb3', 'g3']);

    const seventh = resolvePerformChordNotes(0, { root: 'C', scale: 'minor' }, 3, true, 0);
    expect(seventh).toEqual(['c3', 'eb3', 'g3', 'bb3']);

    const inv1 = resolvePerformChordNotes(0, { root: 'C', scale: 'minor' }, 3, false, 1);
    expect(inv1).toEqual(['eb3', 'g3', 'c4']);

    expect(getPerformChordPadMeta(0, { root: 'C', scale: 'minor' }, false)).toEqual({
      symbol: 'Cm',
      roman: 'i',
    });
    expect(getPerformChordPadMeta(0, { root: 'C', scale: 'minor' }, true)).toEqual({
      symbol: 'Cm7',
      roman: 'i7',
    });
  });
});
