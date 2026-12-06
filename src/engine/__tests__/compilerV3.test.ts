import { describe, expect, it, vi } from 'vitest';

vi.mock('@strudel/web', () => ({}));

import { createDefaultParams, createDefaultTransforms, FRAME_COLORS } from '../../data/soundCatalog';
import type { V3Frame, V3StudioProject } from '../../types/studio';
import {
  compileCellAtom,
  compileCellsMini,
  compileFrameV3,
  compileLaneV3,
  compileProjectV3,
} from '../compilerV3';
import { makeCell, makeEmptyCell, makeLane } from '../frameHelpers';
import { strudelRuntime } from '../strudelRuntime';

function makeV3Frame(overrides?: Partial<V3Frame>): V3Frame {
  return {
    id: 'f1',
    name: 'Frame 1',
    color: FRAME_COLORS[0],
    role: 'lead',
    muted: false,
    solo: false,
    source: { sound: 'sawtooth' },
    params: createDefaultParams({ sound: 'sawtooth', bank: '' }),
    transforms: createDefaultTransforms(),
    pitchInput: 'degrees',
    key: { mode: 'follow' },
    octave: 3,
    cells: [],
    rawMini: '',
    useRawMini: false,
    customCode: '',
    ...overrides,
  };
}

function makeV3Project(frames: V3Frame[], overrides?: Partial<V3StudioProject>): V3StudioProject {
  return {
    schemaVersion: 3,
    id: 'proj_v3',
    name: 'Test V3',
    bpm: 120,
    masterGain: 0.9,
    key: { root: 'C', scale: 'minor' },
    loopBars: 1,
    grid: '1/16',
    frames,
    snapshots: [],
    activeSnapshotId: null,
    customCodeOverride: null,
    ...overrides,
  };
}

describe('compilerV3', () => {
  it('compileCellAtom handles rests, notes, and chord symbol expansion', () => {
    expect(compileCellAtom('', 'notes')).toBe('~');
    expect(compileCellAtom('~', 'chords')).toBe('~');
    expect(compileCellAtom('c3', 'notes')).toBe('c3');
    expect(compileCellAtom('c3', 'chords', 3)).toBe('c3');
    expect(compileCellAtom('eb4', 'chords', 3)).toBe('eb4');
    expect(compileCellAtom('Cm7', 'chords', 3)).toBe('[c3,eb3,g3,bb3]');
    expect(compileCellAtom('Cm7', 'notes', 3)).toBe('Cm7');
  });

  it('compileCellsMini handles multi-note stacks, alternations, modifiers, and rest-consuming @length', () => {
    expect(compileCellsMini([], 'notes')).toBe('~');
    expect(compileCellsMini([makeEmptyCell(), makeEmptyCell()], 'notes')).toBe('~');

    // Multi-note stack + modifiers
    const stacked = compileCellsMini(
      [
        makeCell(['c3', 'e3', 'g3']),
        makeCell(['0', '2'], { altValues: ['0', '3', '5'] }),
        makeCell(['hh'], { variant: 2, subdiv: 4, probability: 0.5 }),
      ],
      'notes',
      3,
      true,
    );
    expect(stacked).toBe('[c3,e3,g3] <0 3 5> hh:2*4?0.5');

    // 16-step rest-consuming grid: length 4 consumes the next 3 empty cells
    const gridCells = Array.from({ length: 16 }, () => makeEmptyCell());
    gridCells[0] = makeCell(['c3'], { length: 4 });
    gridCells[4] = makeCell(['e3'], { length: 2 });
    const gridMini = compileCellsMini(gridCells, 'notes');
    // 16 steps: [0..3]=c3@4 (1 token), [4..5]=e3@2 (1 token), [6..15]=10 rests
    expect(gridMini).toBe('c3@4 e3@2 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~');

    // Compact array: active adjacent cells are NOT consumed
    const compactMini = compileCellsMini(
      [makeCell(['c3'], { length: 4 }), makeCell(['e3'], { length: 4 })],
      'notes',
    );
    expect(compactMini).toBe('c3@4 e3@4');
  });

  it('compileCellsMini suppresses pendingUntilCycle cells purely based on opts.currentCycle', () => {
    const cells = [
      makeCell(['c3']),
      makeCell(['g3'], { pendingUntilCycle: 4 }),
    ];

    expect(compileCellsMini(cells, 'notes', 3, false, { currentCycle: 3.5 })).toBe('c3 ~');
    expect(compileCellsMini(cells, 'notes', 3, false, { currentCycle: 4 })).toBe('c3 g3');
    expect(compileCellsMini(cells, 'notes', 3, false)).toBe('c3 g3');
    // Purity check: original cell untouched
    expect(cells[1].pendingUntilCycle).toBe(4);
  });

  it('compiles multi-lane drums, lane overrides, mute, single-lane collapse, and euclid', () => {
    const kickLane = makeLane('bd', [makeCell(['bd']), makeEmptyCell()], {
      gain: 1.2,
      tune: 0.9,
    });
    const snareLane = makeLane('sd', [makeEmptyCell(), makeCell(['sd'])], {
      bank: 'RolandTR808',
    });
    const mutedLane = makeLane('hh', [makeCell(['hh']), makeCell(['hh'])], {
      mute: true,
    });

    const drumFrame = makeV3Frame({
      id: 'd1',
      name: 'Drums',
      role: 'drums',
      pitchInput: 'none',
      key: { mode: 'free' },
      source: { sound: 'bd', bank: 'RolandTR909' },
      params: createDefaultParams({ bank: 'RolandTR909', gain: 0.8 }),
      transforms: createDefaultTransforms({
        off: { enabled: true, time: '1/8', semitones: 7 },
      }),
      lanes: [kickLane, snareLane, mutedLane],
    });

    const project = makeV3Project([drumFrame]);

    expect(compileLaneV3(mutedLane, drumFrame, project)).toBeNull();

    const kickCode = compileLaneV3(kickLane, drumFrame, project)!;
    expect(kickCode).toContain('s("bd ~")');
    expect(kickCode).toContain('.bank("RolandTR909")');
    expect(kickCode).toContain('.speed(0.9)');
    expect(kickCode).toContain('.gain(0.96)');
    expect(kickCode).not.toContain('.off(');

    const snareCode = compileLaneV3(snareLane, drumFrame, project)!;
    expect(snareCode).toContain('s("~ sd")');
    expect(snareCode).toContain('.bank("RolandTR808")');

    const frameCode = compileFrameV3(drumFrame, project)!;
    expect(frameCode).toMatch(/^stack\(/);
    expect(frameCode).not.toContain('hh');

    // Single audible lane compiles directly without unnecessary stack()
    const singleLaneFrame = makeV3Frame({
      ...drumFrame,
      lanes: [kickLane, mutedLane],
    });
    const singleCode = compileFrameV3(singleLaneFrame, project)!;
    expect(singleCode).not.toContain('stack(');
    expect(singleCode).toContain('s("bd ~")');

    // Euclid on drum frame compiles once at frame level (not duplicated across lanes)
    const euclidFrame = makeV3Frame({
      ...drumFrame,
      transforms: createDefaultTransforms({
        euclid: { enabled: true, sound: 'rim', pulses: 5, steps: 16, offset: 2 },
      }),
    });
    const euclidCode = compileFrameV3(euclidFrame, project)!;
    expect(euclidCode).not.toContain('stack(');
    expect(euclidCode).toContain('s("rim(5,16,2)")');
    expect(euclidCode).toContain('.bank("RolandTR909")');
  });

  it('respects per-frame key modes (follow, custom, free) and pitchInput modes', () => {
    const leadFollow = makeV3Frame({
      id: 'l1',
      role: 'lead',
      pitchInput: 'degrees',
      key: { mode: 'follow' },
      octave: 4,
      cells: [makeCell(['0']), makeCell(['2'])],
    });
    const leadCustom = makeV3Frame({
      id: 'l2',
      role: 'lead',
      pitchInput: 'degrees',
      key: { mode: 'custom', root: 'F#', scale: 'dorian' },
      octave: 3,
      cells: [makeCell(['0']), makeCell(['4'])],
    });
    const leadFree = makeV3Frame({
      id: 'l3',
      role: 'lead',
      pitchInput: 'degrees',
      key: { mode: 'free' },
      octave: 3,
      cells: [makeCell(['0']), makeCell(['7'])],
    });
    const bassNotes = makeV3Frame({
      id: 'b1',
      role: 'bass',
      pitchInput: 'notes',
      key: { mode: 'follow' },
      cells: [makeCell(['c2']), makeCell(['g2'])],
    });
    const chordsFrame = makeV3Frame({
      id: 'c1',
      role: 'chords',
      pitchInput: 'chords',
      key: { mode: 'follow' },
      octave: 3,
      source: { sound: 'supersaw' },
      cells: [makeCell(['Cm7']), makeCell(['Fm7'])],
    });

    const project = makeV3Project([leadFollow, leadCustom, leadFree, bassNotes, chordsFrame], {
      key: { root: 'A', scale: 'minor' },
    });

    const followCode = compileFrameV3(leadFollow, project)!;
    expect(followCode).toContain('n("0 2")');
    expect(followCode).toContain('.scale("A4:minor")');

    const customCode = compileFrameV3(leadCustom, project)!;
    expect(customCode).toContain('.scale("F#3:dorian")');

    const freeCode = compileFrameV3(leadFree, project)!;
    expect(freeCode).toContain('n("0 7")');
    expect(freeCode).not.toContain('.scale(');

    const bassCode = compileFrameV3(bassNotes, project)!;
    expect(bassCode).toContain('note("c2 g2")');
    expect(bassCode).not.toContain('.scale(');

    const chordCode = compileFrameV3(chordsFrame, project)!;
    expect(chordCode).toContain('note("[c3,eb3,g3,bb3] [f3,ab3,c4,eb4]")');
    expect(chordCode).not.toContain('.scale(');
  });

  it('emits .slow(loopBars) before user fast/slow and combinator transforms', () => {
    const frame = makeV3Frame({
      pitchInput: 'notes',
      cells: [makeCell(['c3']), makeCell(['e3'])],
      transforms: createDefaultTransforms({
        fast: 2,
        slow: 1.5,
        every: { enabled: true, cycles: 4, action: 'rev' },
        off: { enabled: true, time: '1/8', semitones: 7 },
      }),
    });

    const project = makeV3Project([frame], { loopBars: 4 });
    const code = compileFrameV3(frame, project)!;

    const loopSlowIdx = code.indexOf('.slow(4)');
    const userFastIdx = code.indexOf('.fast(2)');
    const userSlowIdx = code.indexOf('.slow(1.5)');
    const everyIdx = code.indexOf('.every(4, rev)');
    const offIdx = code.indexOf('.off(1/8, x => x.add(note(7)))');

    expect(loopSlowIdx).toBeGreaterThan(-1);
    expect(userFastIdx).toBeGreaterThan(loopSlowIdx);
    expect(userSlowIdx).toBeGreaterThan(userFastIdx);
    expect(everyIdx).toBeGreaterThan(userSlowIdx);
    expect(offIdx).toBeGreaterThan(everyIdx);
  });

  it('compileProjectV3 handles CPM, solo/mute, customCodeOverride, and empty projects', () => {
    const f1 = makeV3Frame({
      id: 'f1',
      name: 'Muted',
      muted: true,
      pitchInput: 'notes',
      cells: [makeCell(['c3'])],
    });
    const f2 = makeV3Frame({
      id: 'f2',
      name: 'Soloed',
      solo: true,
      pitchInput: 'notes',
      cells: [makeCell(['e3'])],
    });
    const f3 = makeV3Frame({
      id: 'f3',
      name: 'NotSolo',
      solo: false,
      pitchInput: 'notes',
      cells: [makeCell(['g3'])],
    });

    const soloProj = makeV3Project([f1, f2, f3], { bpm: 140 });
    const soloCode = compileProjectV3(soloProj);
    expect(soloCode).toContain('setcpm(35)');
    expect(soloCode).toContain('// Soloed');
    expect(soloCode).not.toContain('Muted');
    expect(soloCode).not.toContain('NotSolo');

    const emptyCode = compileProjectV3(makeV3Project([f1], { bpm: 20 }));
    expect(emptyCode).toBe('setcpm(10)\nsilence');

    const overrideCode = compileProjectV3(
      makeV3Project([f2], { customCodeOverride: 's("bd*4")' }),
    );
    expect(overrideCode).toBe('s("bd*4")');
  });

  it('applies masterGain at output stage only (G13 Option 1): compiler ignores masterGain and runtime clamps 0..1.5', () => {
    const lane = makeLane('bd', [makeCell(['bd'])], { gain: 0.8 });
    const drumFrame = makeV3Frame({
      id: 'd1',
      role: 'drums',
      pitchInput: 'none',
      key: { mode: 'free' },
      params: createDefaultParams({ gain: 0.5 }),
      lanes: [lane],
    });
    const synthFrame = makeV3Frame({
      id: 's1',
      role: 'bass',
      pitchInput: 'notes',
      params: createDefaultParams({ sound: 'sawtooth', gain: 0.6 }),
      cells: [makeCell(['c2'])],
    });

    const quietMaster = compileProjectV3(
      makeV3Project([drumFrame, synthFrame], { masterGain: 0.2 }),
    );
    const loudMaster = compileProjectV3(
      makeV3Project([drumFrame, synthFrame], { masterGain: 1.5 }),
    );

    expect(quietMaster).toBe(loudMaster);
    expect(quietMaster).toContain('.gain(0.4)'); // 0.5 * 0.8
    expect(quietMaster).toContain('.gain(0.6)'); // unscaled frame gain

    // Runtime masterGain clamping 0..1.5
    const original = strudelRuntime.getMasterGain();
    try {
      strudelRuntime.setMasterGain(-0.5);
      expect(strudelRuntime.getMasterGain()).toBe(0);

      strudelRuntime.setMasterGain(2.4);
      expect(strudelRuntime.getMasterGain()).toBe(1.5);

      strudelRuntime.setMasterGain(0.75);
      expect(strudelRuntime.getMasterGain()).toBe(0.75);

      strudelRuntime.setMasterGain(Number.NaN);
      expect(strudelRuntime.getMasterGain()).toBe(0.9);
    } finally {
      strudelRuntime.setMasterGain(original);
    }
  });
});
