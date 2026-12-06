import { describe, expect, it } from 'vitest';
import { createDefaultParams, createDefaultTransforms, FRAME_COLORS } from '../../data/soundCatalog';
import { createFactoryProjects, makeStep } from '../../data/factoryProjects';
import type { Frame, StudioProject } from '../../types/studio';
import { compileFrame, compileProject, compileStepMini } from '../compiler';

function baseProject(frames: Frame[]): StudioProject {
  return {
    id: 'test_proj',
    name: 'Test Project',
    bpm: 120,
    scaleRoot: 'C',
    scaleType: 'minor',
    masterGain: 1,
    frames,
    snapshots: [],
    activeSnapshotId: null,
    customCodeOverride: null,
  };
}

describe('compiler', () => {
  it('compiles step modifiers (rest, variant, ratchet, probability, alternation)', () => {
    expect(compileStepMini({ id: '1', value: 'bd', active: false }, 'drum', 3)).toBe('~');
    expect(
      compileStepMini(
        { id: '2', value: 'hh', active: true, variant: 2, subdiv: 4, probability: 0.5 },
        'drum',
        3
      )
    ).toBe('hh:2*4?0.5');
    expect(
      compileStepMini(
        { id: '3', value: '0', active: true, altValues: ['0', '3', '5'] },
        'scale',
        3
      )
    ).toBe('<0 3 5>');
    expect(compileStepMini({ id: '4', value: 'Cm7', active: true }, 'chord', 3)).toBe(
      '[c3,eb3,g3,bb3]'
    );
  });

  it('compiles drum, scale, LFO signals, and algorithmic combinators cleanly', () => {
    const drumFrame: Frame = {
      id: 't1',
      name: 'Kick',
      color: FRAME_COLORS[0],
      role: 'drum',
      muted: false,
      solo: false,
      steps: [makeStep('bd'), makeStep('sd')],
      rawMini: '',
      useRawMini: false,
      customCode: '',
      params: createDefaultParams({ bank: 'RolandTR909', lpf: 1400, lpq: 4, room: 0.3 }),
      transforms: createDefaultTransforms({
        every: { enabled: true, cycles: 4, action: 'rev' },
      }),
    };

    const synthFrame: Frame = {
      id: 't2',
      name: 'Acid',
      color: FRAME_COLORS[1],
      role: 'scale',
      muted: false,
      solo: false,
      steps: [makeStep('0'), makeStep('2'), makeStep('4')],
      rawMini: '',
      useRawMini: false,
      customCode: '',
      params: createDefaultParams({
        sound: 'sawtooth',
        lpenv: 4,
        mods: {
          lpf: { enabled: true, wave: 'sine', min: 300, max: 2400, cycles: 4 },
        },
      }),
      transforms: createDefaultTransforms({
        off: { enabled: true, time: '1/8', semitones: 7 },
      }),
    };

    const proj = baseProject([drumFrame, synthFrame]);
    const code = compileProject(proj);

    expect(code).toContain('setcpm(30)');
    expect(code).toContain('stack(');
    expect(code).toContain('s("bd sd")');
    expect(code).toContain('.bank("RolandTR909")');
    expect(code).toContain('.every(4, rev)');
    expect(code).toContain('n("0 2 4")');
    expect(code).toContain('.scale("C3:minor")');
    expect(code).toContain('.lpf(sine.range(300, 2400).slow(4))');
    expect(code).toContain('.off(1/8, x => x.add(note(7)))');
    expect(code).not.toContain('undefined');
    expect(code).not.toContain('NaN');
  });

  it('respects Solo and Mute filtering and Euclidean mode', () => {
    const t1: Frame = {
      id: 't1',
      name: 'MutedKick',
      color: FRAME_COLORS[0],
      role: 'drum',
      muted: true,
      solo: false,
      steps: [makeStep('bd')],
      rawMini: '',
      useRawMini: false,
      customCode: '',
      params: createDefaultParams(),
      transforms: createDefaultTransforms(),
    };

    const t2: Frame = {
      id: 't2',
      name: 'EuclidRim',
      color: FRAME_COLORS[1],
      role: 'drum',
      muted: false,
      solo: true,
      steps: [makeStep('rim')],
      rawMini: '',
      useRawMini: false,
      customCode: '',
      params: createDefaultParams({ bank: 'RolandTR808' }),
      transforms: createDefaultTransforms({
        euclid: { enabled: true, sound: 'rim', pulses: 5, steps: 16, offset: 2 },
      }),
    };

    const t3: Frame = {
      id: 't3',
      name: 'NonSoloHat',
      color: FRAME_COLORS[2],
      role: 'drum',
      muted: false,
      solo: false,
      steps: [makeStep('hh')],
      rawMini: '',
      useRawMini: false,
      customCode: '',
      params: createDefaultParams(),
      transforms: createDefaultTransforms(),
    };

    const proj = baseProject([t1, t2, t3]);
    const code = compileProject(proj);

    expect(code).toContain('s("rim(5,16,2)")');
    expect(code).not.toContain('MutedKick');
    expect(code).not.toContain('NonSoloHat');
    expect(compileFrame(t2, proj)).toContain('.bank("RolandTR808")');
  });

  it('emits explicit scale octaves and arrow-function combinators', () => {
    const bassFrame: Frame = {
      id: 'b1',
      name: 'Sub',
      color: FRAME_COLORS[0],
      role: 'scale',
      muted: false,
      solo: false,
      steps: [makeStep('0'), makeStep('3')],
      rawMini: '',
      useRawMini: false,
      customCode: '',
      params: createDefaultParams({ sound: 'sawtooth', noteOctave: 2 }),
      transforms: createDefaultTransforms({
        every: { enabled: true, cycles: 4, action: 'crush4' },
        sometimes: { enabled: true, prob: 0.25, action: 'fast2' },
      }),
    };

    const code = compileProject(baseProject([bassFrame]));
    expect(code).toContain('.scale("C2:minor")');
    expect(code).toContain('.every(4, x => x.crush(4))');
    expect(code).toContain('.sometimesBy(0.25, x => x.fast(2))');
  });

  it('compiles all factory projects and snapshots cleanly without undefined or NaN', () => {
    const factory = createFactoryProjects();
    expect(factory).toHaveLength(6);

    for (const proj of factory) {
      const code = compileProject(proj);
      expect(code.length).toBeGreaterThan(0);
      expect(code).not.toContain('undefined');
      expect(code).not.toContain('NaN');

      for (const snapshot of proj.snapshots) {
        const snapshotCode = compileProject({
          ...proj,
          bpm: snapshot.bpm,
          scaleRoot: snapshot.scaleRoot,
          scaleType: snapshot.scaleType,
          frames: snapshot.frames,
        });
        expect(snapshotCode.length).toBeGreaterThan(0);
        expect(snapshotCode).not.toContain('undefined');
        expect(snapshotCode).not.toContain('NaN');
      }
    }
  });
});
