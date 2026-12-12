import { describe, expect, it } from 'vitest';
import { createFactoryProjects } from '../../data/factoryProjects';
import { compileProject } from '../../engine/compiler';
import { ALL_ROLES, isLaneRole, makeEmptyCell, resizeCellsToCount } from '../../engine/frameHelpers';
import { MAX_STEPS_PER_FRAME, type StudioProject } from '../../types/studio';
import {
  createFrameForRole,
  deriveCoalesceKey,
  duplicateFrameItem,
  projectReducer,
  type ProjectAction,
} from '../projectReducer';

function makeProject(): StudioProject {
  return createFactoryProjects()[0];
}

describe('createFrameForRole & duplicateFrameItem', () => {
  it('creates frames with expected defaults for all 10 v3 roles', () => {
    for (let i = 0; i < ALL_ROLES.length; i++) {
      const role = ALL_ROLES[i];
      const frame = createFrameForRole(role, i);
      expect(frame.role).toBe(role);
      expect(frame.params.orbit).toBe(Math.min(6, i + 1));

      if (isLaneRole(role)) {
        expect(frame.lanes && frame.lanes.length > 0).toBe(true);
        expect(frame.cells).toBeUndefined();
        expect(frame.lanes![0].cells).toHaveLength(16);
      } else if (role === 'custom') {
        expect(frame.cells).toHaveLength(0);
        expect(frame.customCode).toContain('RolandTR808');
      } else {
        expect(frame.cells).toHaveLength(16);
        expect(frame.lanes).toBeUndefined();
      }
    }

    // Respects loopBars and grid sizing up to 256
    const fourBarLead = createFrameForRole('lead', 0, 4, '1/16');
    expect(fourBarLead.cells).toHaveLength(64);
    const eightBarTriplet = createFrameForRole('drums', 0, 8, '1/16T');
    expect(eightBarTriplet.lanes![0].cells).toHaveLength(192);
  });

  it('duplicates a frame deeply with new frame, lane, and cell IDs', () => {
    const proj = makeProject();
    const srcDrum = proj.frames[1]; // Offbeat Hats (2 lanes)
    const copyDrum = duplicateFrameItem(srcDrum, proj.frames.length);

    expect(copyDrum.id).not.toBe(srcDrum.id);
    expect(copyDrum.name).toBe(`${srcDrum.name} Copy`);
    expect(copyDrum.lanes).toHaveLength(srcDrum.lanes!.length);
    copyDrum.lanes!.forEach((lane, li) => {
      expect(lane.id).not.toBe(srcDrum.lanes![li].id);
      expect(lane.cells).toHaveLength(srcDrum.lanes![li].cells.length);
      lane.cells.forEach((c, ci) => {
        expect(c.id).not.toBe(srcDrum.lanes![li].cells[ci].id);
        expect(c.notes).toEqual(srcDrum.lanes![li].cells[ci].notes);
      });
    });

    const srcBass = proj.frames[3];
    const copyBass = duplicateFrameItem(srcBass, proj.frames.length);
    expect(copyBass.cells).toHaveLength(srcBass.cells!.length);
    copyBass.cells!.forEach((c, ci) => {
      expect(c.id).not.toBe(srcBass.cells![ci].id);
      expect(c.notes).toEqual(srcBass.cells![ci].notes);
    });

    copyBass.params.lpf = 999;
    expect(srcBass.params.lpf).not.toBe(999);
  });
});

describe('projectReducer', () => {
  it('handles LOAD_PROJECT, SET_BPM, SET_PROJECT_KEY, SET_MASTER_GAIN immutably', () => {
    const p1 = makeProject();
    const p2 = createFactoryProjects()[1];

    expect(projectReducer(p1, { type: 'LOAD_PROJECT', project: p2 })).toBe(p2);

    const bpmNext = projectReducer(p1, { type: 'SET_BPM', bpm: 140 });
    expect(bpmNext.bpm).toBe(140);
    expect(p1.bpm).toBe(134);
    expect(projectReducer(bpmNext, { type: 'SET_BPM', bpm: 140 })).toBe(bpmNext);

    const keyNext = projectReducer(p1, {
      type: 'SET_PROJECT_KEY',
      root: 'F',
      scale: 'dorian',
    });
    expect(keyNext.key).toEqual({ root: 'F', scale: 'dorian' });
    expect(
      projectReducer(keyNext, {
        type: 'SET_PROJECT_KEY',
        root: 'F',
        scale: 'dorian',
      }),
    ).toBe(keyNext);

    const gainNext = projectReducer(p1, { type: 'SET_MASTER_GAIN', masterGain: 0.7 });
    expect(gainNext.masterGain).toBe(0.7);
    expect(projectReducer(gainNext, { type: 'SET_MASTER_GAIN', masterGain: 0.7 })).toBe(
      gainNext,
    );
  });

  it('handles SET_LOOP_BARS and SET_GRID resizing cells up to MAX_STEPS_PER_FRAME (256)', () => {
    const proj = makeProject();
    const resized4 = projectReducer(proj, { type: 'SET_LOOP_BARS', loopBars: 4 });
    expect(resized4.loopBars).toBe(4);
    // Techno frame 0 has stepsPerBar: 4 => 4 * 4 = 16 cells
    expect(resized4.frames[0].lanes![0].cells).toHaveLength(16);
    // Techno frame 3 (bass) has stepsPerBar: 8 => 4 * 8 = 32 cells
    expect(resized4.frames[3].cells).toHaveLength(32);

    // Frame without explicit stepsPerBar resizes on SET_GRID, and caps at 256
    const freshLead = createFrameForRole('lead', 0, 1, '1/16');
    expect(freshLead.cells).toHaveLength(16);
    const withFresh = projectReducer(proj, { type: 'ADD_FRAME', frame: freshLead });
    const atTriplet = projectReducer(withFresh, { type: 'SET_GRID', grid: '1/16T' });
    const addedAtTriplet = atTriplet.frames.find((f) => f.id === freshLead.id)!;
    expect(addedAtTriplet.cells).toHaveLength(24);

    // 256-step capacity on cell resize / frame update
    const maxed = resizeCellsToCount(addedAtTriplet.cells!, MAX_STEPS_PER_FRAME + 50);
    expect(maxed).toHaveLength(MAX_STEPS_PER_FRAME);
  });

  it('handles ADD_FRAME, DUPLICATE_FRAME, and DELETE_FRAME with last-frame guard', () => {
    const proj = makeProject();
    const added = createFrameForRole('lead', proj.frames.length);
    const afterAdd = projectReducer(proj, { type: 'ADD_FRAME', frame: added });
    expect(afterAdd.frames).toHaveLength(proj.frames.length + 1);
    expect(afterAdd.frames[afterAdd.frames.length - 1]).toBe(added);

    const copy = duplicateFrameItem(afterAdd.frames[0], afterAdd.frames.length);
    const afterDup = projectReducer(afterAdd, { type: 'DUPLICATE_FRAME', copy });
    expect(afterDup.frames).toHaveLength(afterAdd.frames.length + 1);

    expect(projectReducer(proj, { type: 'DELETE_FRAME', frameId: 'missing' })).toBe(proj);

    let cur = proj;
    while (cur.frames.length > 1) {
      cur = projectReducer(cur, { type: 'DELETE_FRAME', frameId: cur.frames[0].id });
    }
    expect(cur.frames).toHaveLength(1);
    expect(projectReducer(cur, { type: 'DELETE_FRAME', frameId: cur.frames[0].id })).toBe(cur);
  });

  it('handles UPDATE_FRAME including per-frame key updates', () => {
    const proj = makeProject();
    const id = proj.frames[0].id;
    const bassId = proj.frames[3].id;

    expect(
      projectReducer(proj, {
        type: 'UPDATE_FRAME',
        frameId: 'nope',
        updater: (f) => ({ ...f, muted: true }),
      }),
    ).toBe(proj);

    expect(
      projectReducer(proj, {
        type: 'UPDATE_FRAME',
        frameId: id,
        updater: (f) => f,
      }),
    ).toBe(proj);

    const updated = projectReducer(proj, {
      type: 'UPDATE_FRAME',
      frameId: bassId,
      updater: (f) => ({ ...f, key: { mode: 'custom', root: 'F#', scale: 'dorian' } }),
    });
    expect(updated.frames[3].key).toEqual({ mode: 'custom', root: 'F#', scale: 'dorian' });
    expect(proj.frames[3].key).toEqual({ mode: 'follow' });
  });

  it('handles ADD_LANE, DELETE_LANE (>= 1 guard), and UPDATE_LANE', () => {
    const proj = makeProject();
    const kickFrame = proj.frames[0]; // 1 lane, 4 cells
    expect(kickFrame.lanes).toHaveLength(1);

    // Cannot delete the last lane
    expect(
      projectReducer(proj, {
        type: 'DELETE_LANE',
        frameId: kickFrame.id,
        laneId: kickFrame.lanes![0].id,
      }),
    ).toBe(proj);

    const withLane = projectReducer(proj, {
      type: 'ADD_LANE',
      frameId: kickFrame.id,
      sound: 'cp',
    });
    expect(withLane.frames[0].lanes).toHaveLength(2);
    expect(withLane.frames[0].lanes![1].sound).toBe('cp');
    expect(withLane.frames[0].lanes![1].cells).toHaveLength(4);

    const secondLaneId = withLane.frames[0].lanes![1].id;
    const mutedLane = projectReducer(withLane, {
      type: 'UPDATE_LANE',
      frameId: kickFrame.id,
      laneId: secondLaneId,
      updater: (l) => ({ ...l, mute: true }),
    });
    expect(mutedLane.frames[0].lanes![1].mute).toBe(true);

    const deletedLane = projectReducer(mutedLane, {
      type: 'DELETE_LANE',
      frameId: kickFrame.id,
      laneId: secondLaneId,
    });
    expect(deletedLane.frames[0].lanes).toHaveLength(1);
  });

  it('handles TOGGLE_CELL_ACTIVE including ~ revival across lane and melodic roles', () => {
    const proj = makeProject();
    const drumFrame = proj.frames[0];
    const kickLane = drumFrame.lanes![0];
    const firstCell = kickLane.cells[0];

    const toggled = projectReducer(proj, {
      type: 'TOGGLE_CELL_ACTIVE',
      frameId: drumFrame.id,
      laneId: kickLane.id,
      cellId: firstCell.id,
    });
    expect(toggled.frames[0].lanes![0].cells[0].active).toBe(false);

    const cleared = projectReducer(proj, {
      type: 'CLEAR_CELL',
      frameId: drumFrame.id,
      laneId: kickLane.id,
      cellId: firstCell.id,
    });
    expect(cleared.frames[0].lanes![0].cells[0].notes).toEqual([]);

    const revivedDrum = projectReducer(cleared, {
      type: 'TOGGLE_CELL_ACTIVE',
      frameId: drumFrame.id,
      laneId: kickLane.id,
      cellId: firstCell.id,
    });
    expect(revivedDrum.frames[0].lanes![0].cells[0]).toMatchObject({
      notes: ['bd'],
      active: true,
    });

    // Degrees frame revival
    const bassFrame = proj.frames[3];
    const clearedBass = projectReducer(proj, {
      type: 'CLEAR_CELL',
      frameId: bassFrame.id,
      cellId: bassFrame.cells![0].id,
    });
    const revivedBass = projectReducer(clearedBass, {
      type: 'TOGGLE_CELL_ACTIVE',
      frameId: bassFrame.id,
      cellId: bassFrame.cells![0].id,
    });
    expect(revivedBass.frames[3].cells![0]).toMatchObject({ notes: ['0'], active: true });

    // Chords frame revival
    const chordFrame = proj.frames[4];
    const clearedChord = projectReducer(proj, {
      type: 'CLEAR_CELL',
      frameId: chordFrame.id,
      cellId: chordFrame.cells![0].id,
    });
    const revivedChord = projectReducer(clearedChord, {
      type: 'TOGGLE_CELL_ACTIVE',
      frameId: chordFrame.id,
      cellId: chordFrame.cells![0].id,
    });
    expect(revivedChord.frames[4].cells![0]).toMatchObject({ notes: ['Cm7'], active: true });
  });

  it('handles CLEAR_CELL, UPDATE_CELL, REMOVE_LAST_CELL, and DELETE_CELL guards', () => {
    const proj = makeProject();
    const hats = proj.frames[1];
    const hhLane = hats.lanes![0];
    const targetCell = hhLane.cells[2];

    const cleared = projectReducer(proj, {
      type: 'CLEAR_CELL',
      frameId: hats.id,
      laneId: hhLane.id,
      cellId: targetCell.id,
    });
    expect(cleared.frames[1].lanes![0].cells[2]).toEqual({
      id: targetCell.id,
      notes: [],
      length: 1,
      active: false,
    });
    expect(
      projectReducer(cleared, {
        type: 'CLEAR_CELL',
        frameId: hats.id,
        laneId: hhLane.id,
        cellId: targetCell.id,
      }),
    ).toBe(cleared);

    const updatedCell = projectReducer(proj, {
      type: 'UPDATE_CELL',
      frameId: hats.id,
      laneId: hhLane.id,
      cellId: targetCell.id,
      updater: (c) => ({ ...c, notes: ['cp'] }),
    });
    expect(updatedCell.frames[1].lanes![0].cells[2].notes).toEqual(['cp']);

    // Remove & delete cells keeping at least 1 cell
    let cur = proj;
    const kickId = cur.frames[0].id;
    while (cur.frames[0].lanes![0].cells.length > 1) {
      cur = projectReducer(cur, { type: 'REMOVE_LAST_CELL', frameId: kickId });
    }
    expect(cur.frames[0].lanes![0].cells).toHaveLength(1);
    expect(projectReducer(cur, { type: 'REMOVE_LAST_CELL', frameId: kickId })).toBe(cur);
    expect(
      projectReducer(cur, {
        type: 'DELETE_CELL',
        frameId: kickId,
        laneId: cur.frames[0].lanes![0].id,
        cellId: cur.frames[0].lanes![0].cells[0].id,
      }),
    ).toBe(cur);

    // Delete specific cell when > 1
    const afterDelete = projectReducer(proj, {
      type: 'DELETE_CELL',
      frameId: kickId,
      laneId: proj.frames[0].lanes![0].id,
      cellId: proj.frames[0].lanes![0].cells[0].id,
    });
    expect(afterDelete.frames[0].lanes![0].cells).toHaveLength(
      proj.frames[0].lanes![0].cells.length - 1,
    );
  });

  it('APPLY_BANK and APPLY_SYNTH update source & params ONLY and NEVER switch frame.role (D4 / G5)', () => {
    const proj = makeProject();
    const drumFrame = proj.frames[0];
    const bassFrame = proj.frames[3];
    const chordFrame = proj.frames[4];

    const withBank = projectReducer(proj, {
      type: 'APPLY_BANK',
      frameId: bassFrame.id,
      bank: 'RolandTR808',
    });
    expect(withBank.frames[3].role).toBe('bass'); // Never switched to drums!
    expect(withBank.frames[3].source.bank).toBe('RolandTR808');
    expect(withBank.frames[3].params.bank).toBe('RolandTR808');

    const drumWithSynth = projectReducer(proj, {
      type: 'APPLY_SYNTH',
      frameId: drumFrame.id,
      sound: 'supersaw',
    });
    expect(drumWithSynth.frames[0].role).toBe('drums'); // Never switched away from drums!
    expect(drumWithSynth.frames[0].source.sound).toBe('supersaw');
    expect(drumWithSynth.frames[0].params.sound).toBe('supersaw');

    const chordToSynth = projectReducer(proj, {
      type: 'APPLY_SYNTH',
      frameId: chordFrame.id,
      sound: 'triangle',
    });
    expect(chordToSynth.frames[4].role).toBe('chords');
    expect(chordToSynth.frames[4].source.sound).toBe('triangle');
    expect(chordToSynth.frames[4].params.sound).toBe('triangle');

    // APPLY_BANK and APPLY_SYNTH clear stale presetId
    const withPreset = projectReducer(proj, {
      type: 'APPLY_PRESET',
      frameId: bassFrame.id,
      presetId: 'bass-moog-sample',
    });
    expect(withPreset.frames[3].presetId).toBe('bass-moog-sample');
    const clearedBySynth = projectReducer(withPreset, {
      type: 'APPLY_SYNTH',
      frameId: bassFrame.id,
      sound: 'sawtooth',
    });
    expect(clearedBySynth.frames[3].presetId).toBeUndefined();

    const drumWithPreset = projectReducer(proj, {
      type: 'APPLY_PRESET',
      frameId: drumFrame.id,
      presetId: 'drums-909-club',
    });
    expect(drumWithPreset.frames[0].presetId).toBe('drums-909-club');
    const clearedByBank = projectReducer(drumWithPreset, {
      type: 'APPLY_BANK',
      frameId: drumFrame.id,
      bank: 'RolandTR909',
    });
    expect(clearedByBank.frames[0].presetId).toBeUndefined();
  });

  it('supports up to MAX_STEPS_PER_FRAME (256) cells on a frame', () => {
    const proj = makeProject();
    const bassId = proj.frames[3].id;
    const cells256 = Array.from({ length: MAX_STEPS_PER_FRAME }, () => makeEmptyCell());
    const next = projectReducer(proj, {
      type: 'UPDATE_FRAME',
      frameId: bassId,
      updater: (f) => ({ ...f, cells: cells256 }),
    });
    expect(next.frames[3].cells).toHaveLength(256);
  });

  it('handles TRIGGER_SNAPSHOT and CAPTURE_SNAPSHOT (cloning, key/loopBars/grid, & 6-snapshot cap)', () => {
    const proj = makeProject();
    const overrideProj = projectReducer(proj, {
      type: 'TOGGLE_CODE_OVERRIDE',
      enabled: true,
    });
    expect(overrideProj.customCodeOverride).not.toBeNull();

    const triggered = projectReducer(overrideProj, {
      type: 'TRIGGER_SNAPSHOT',
      snapshotId: 'sc_tech_2',
    });
    expect(triggered.activeSnapshotId).toBe('sc_tech_2');
    expect(triggered.customCodeOverride).toBeNull();
    expect(triggered.frames[0].muted).toBe(true);
    expect(triggered.key).toEqual(triggered.snapshots[1].key);
    expect(triggered.loopBars).toBe(triggered.snapshots[1].loopBars);
    expect(triggered.grid).toBe(triggered.snapshots[1].grid);
    expect(triggered.frames).not.toBe(triggered.snapshots[1].frames);
    triggered.frames[0].name = 'Modified';
    expect(triggered.snapshots[1].frames[0].name).not.toBe('Modified');

    expect(projectReducer(proj, { type: 'TRIGGER_SNAPSHOT', snapshotId: 'unknown' })).toBe(proj);

    let cur = proj;
    for (let i = 0; i < 6; i++) {
      cur = projectReducer(cur, { type: 'CAPTURE_SNAPSHOT', id: `sc_cap_${i}` });
    }
    expect(cur.snapshots).toHaveLength(6);
    expect(cur.activeSnapshotId).toBe('sc_cap_5');
    expect(cur.snapshots[5].id).toBe('sc_cap_5');
  });

  it('handles TOGGLE_CODE_OVERRIDE and SET_CUSTOM_CODE', () => {
    const proj = makeProject();
    const enabled = projectReducer(proj, { type: 'TOGGLE_CODE_OVERRIDE', enabled: true });
    expect(enabled.customCodeOverride).toBe(compileProject(proj));

    const edited = projectReducer(enabled, {
      type: 'SET_CUSTOM_CODE',
      code: 's("bd*4")',
    });
    expect(edited.customCodeOverride).toBe('s("bd*4")');

    const disabled = projectReducer(edited, { type: 'TOGGLE_CODE_OVERRIDE', enabled: false });
    expect(disabled.customCodeOverride).toBeNull();
  });
});

describe('deriveCoalesceKey', () => {
  it('returns keys for continuous project-level edits', () => {
    const proj = makeProject();
    const bpmAct: ProjectAction = { type: 'SET_BPM', bpm: 140 };
    expect(deriveCoalesceKey(proj, projectReducer(proj, bpmAct), bpmAct)).toBe('bpm');

    const gainAct: ProjectAction = { type: 'SET_MASTER_GAIN', masterGain: 0.5 };
    expect(deriveCoalesceKey(proj, projectReducer(proj, gainAct), gainAct)).toBe('masterGain');

    const codeAct: ProjectAction = { type: 'SET_CUSTOM_CODE', code: 's("bd")' };
    expect(deriveCoalesceKey(proj, projectReducer(proj, codeAct), codeAct)).toBe('customCode');
  });

  it('returns frame-scoped keys for name, rawMini, customCode, single numeric param, single numeric transform', () => {
    const proj = makeProject();
    const id = proj.frames[0].id;

    const testKey = (updater: (f: typeof proj.frames[0]) => typeof proj.frames[0]) => {
      const action: ProjectAction = { type: 'UPDATE_FRAME', frameId: id, updater };
      const next = projectReducer(proj, action);
      return deriveCoalesceKey(proj, next, action);
    };

    expect(testKey((f) => ({ ...f, name: 'Kick 2' }))).toBe(`frame:${id}:name`);
    expect(testKey((f) => ({ ...f, rawMini: 'bd*4' }))).toBe(`frame:${id}:rawMini`);
    expect(testKey((f) => ({ ...f, customCode: 's("bd")' }))).toBe(`frame:${id}:customCode`);
    expect(testKey((f) => ({ ...f, params: { ...f.params, lpf: 1200 } }))).toBe(
      `frame:${id}:param:lpf`,
    );
    expect(testKey((f) => ({ ...f, params: { ...f.params, gain: 0.5 } }))).toBe(
      `frame:${id}:param:gain`,
    );
    expect(testKey((f) => ({ ...f, transforms: { ...f.transforms, fast: 2 } }))).toBe(
      `frame:${id}:transform:fast`,
    );
    expect(testKey((f) => ({ ...f, transforms: { ...f.transforms, earlyLate: 0.02 } }))).toBe(
      `frame:${id}:transform:earlyLate`,
    );
    expect(
      testKey((f) => ({
        ...f,
        params: {
          ...f.params,
          mods: { lpf: { enabled: true, wave: 'sine', min: 200, max: 2000, cycles: 4 } },
        },
      })),
    ).toBe(`frame:${id}:param:mods:lpf`);
    expect(
      testKey((f) => ({
        ...f,
        params: {
          ...f.params,
          mods: {
            lpf: { enabled: true, wave: 'sine', min: 200, max: 2000, cycles: 4 },
            hpf: { enabled: true, wave: 'saw', min: 100, max: 1000, cycles: 2 },
          },
        },
      })),
    ).toBe(`frame:${id}:param:mods`);
    expect(testKey((f) => ({ ...f, params: { ...f.params, crush: 8 } }))).toBe(
      `frame:${id}:param:crush`,
    );
    expect(testKey((f) => ({ ...f, params: { ...f.params, coarse: 4 } }))).toBe(
      `frame:${id}:param:coarse`,
    );
    expect(
      testKey((f) => ({
        ...f,
        arp: { enabled: true, mode: 'up', rate: 2, octaves: 1, gate: 1 },
      })),
    ).toBe(`frame:${id}:arp:rate`);
    expect(
      testKey((f) => ({
        ...f,
        arp: { enabled: true, mode: 'up', rate: 1, octaves: 1, gate: 0.6 },
      })),
    ).toBe(`frame:${id}:arp:gate`);
    expect(
      testKey((f) => ({
        ...f,
        sampler: { mode: 'slice', sliceCount: 16, loopAt: null, fit: false },
      })),
    ).toBe(`frame:${id}:sampler:sliceCount`);
    expect(
      testKey((f) => ({
        ...f,
        texture: { filterMode: 'lpf', movementCycles: 8 },
      })),
    ).toBe(`frame:${id}:texture:movementCycles`);
    expect(
      testKey((f) => ({
        ...f,
        arp: { enabled: true, mode: 'down', rate: 1, octaves: 1, gate: 1 },
      })),
    ).toBeUndefined();
    expect(
      testKey((f) => ({
        ...f,
        sampler: { mode: 'splice', sliceCount: 8, loopAt: null, fit: false },
      })),
    ).toBeUndefined();
    expect(
      testKey((f) => ({
        ...f,
        texture: { filterMode: 'hpf', movementCycles: 4 },
      })),
    ).toBeUndefined();
  });

  it('returns undefined for discrete edits and multi-field updates', () => {
    const proj = makeProject();
    const id = proj.frames[0].id;

    const testKey = (updater: (f: typeof proj.frames[0]) => typeof proj.frames[0]) => {
      const action: ProjectAction = { type: 'UPDATE_FRAME', frameId: id, updater };
      const next = projectReducer(proj, action);
      return deriveCoalesceKey(proj, next, action);
    };

    expect(testKey((f) => ({ ...f, muted: true }))).toBeUndefined();
    expect(testKey((f) => ({ ...f, solo: true }))).toBeUndefined();
    expect(testKey((f) => ({ ...f, role: 'lead' }))).toBeUndefined();
    expect(testKey((f) => ({ ...f, useRawMini: true }))).toBeUndefined();
    expect(testKey((f) => ({ ...f, params: { ...f.params, vowel: 'a' } }))).toBeUndefined();
    expect(testKey((f) => ({ ...f, params: { ...f.params, juxRev: true } }))).toBeUndefined();
    expect(
      testKey((f) => ({ ...f, params: { ...f.params, lpf: 500, lpq: 4 } })),
    ).toBeUndefined();
    expect(testKey((f) => ({ ...f, transforms: { ...f.transforms, rev: true } }))).toBeUndefined();
    expect(
      testKey((f) => ({
        ...f,
        transforms: {
          ...f.transforms,
          every: { enabled: true, cycles: 2, action: 'rev' },
        },
      })),
    ).toBeUndefined();

    const toggleAct: ProjectAction = {
      type: 'TOGGLE_CELL_ACTIVE',
      frameId: id,
      laneId: proj.frames[0].lanes![0].id,
      cellId: proj.frames[0].lanes![0].cells[0].id,
    };
    expect(deriveCoalesceKey(proj, projectReducer(proj, toggleAct), toggleAct)).toBeUndefined();
  });
});
