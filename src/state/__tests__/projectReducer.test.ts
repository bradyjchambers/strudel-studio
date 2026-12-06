import { describe, expect, it } from 'vitest';
import { createFactoryProjects } from '../../data/factoryProjects';
import { compileProject } from '../../engine/compiler';
import type { StudioProject } from '../../types/studio';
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
  it('creates frames with expected defaults for each role', () => {
    const drum = createFrameForRole('drum', 0);
    expect(drum.role).toBe('drum');
    expect(drum.params.bank).toBe('RolandTR909');
    expect(drum.params.orbit).toBe(1);
    expect(drum.steps.length).toBe(4);

    const scale = createFrameForRole('scale', 1);
    expect(scale.role).toBe('scale');
    expect(scale.params.bank).toBe('');
    expect(scale.params.lpf).toBe(2400);
    expect(scale.params.orbit).toBe(2);

    const note = createFrameForRole('note', 2);
    expect(note.role).toBe('note');
    expect(note.params.sound).toBe('triangle');

    const chord = createFrameForRole('chord', 3);
    expect(chord.role).toBe('chord');
    expect(chord.params.lpf).toBe(2400);

    const custom = createFrameForRole('custom', 10);
    expect(custom.role).toBe('custom');
    expect(custom.steps).toHaveLength(0);
    expect(custom.customCode).toContain('RolandTR808');
    expect(custom.params.orbit).toBe(6);
  });

  it('duplicates a frame deeply with new frame and step IDs', () => {
    const proj = makeProject();
    const src = proj.frames[1];
    const copy = duplicateFrameItem(src, proj.frames.length);

    expect(copy.id).not.toBe(src.id);
    expect(copy.name).toBe(`${src.name} Copy`);
    expect(copy.steps).toHaveLength(src.steps.length);
    copy.steps.forEach((s, i) => {
      expect(s.id).not.toBe(src.steps[i].id);
      expect(s.value).toBe(src.steps[i].value);
    });

    copy.params.lpf = 999;
    expect(src.params.lpf).not.toBe(999);
  });
});

describe('projectReducer', () => {
  it('handles LOAD_PROJECT, SET_BPM, SET_SCALE, SET_MASTER_GAIN immutably', () => {
    const p1 = makeProject();
    const p2 = createFactoryProjects()[1];

    expect(projectReducer(p1, { type: 'LOAD_PROJECT', project: p2 })).toBe(p2);

    const bpmNext = projectReducer(p1, { type: 'SET_BPM', bpm: 140 });
    expect(bpmNext.bpm).toBe(140);
    expect(p1.bpm).toBe(134);
    expect(projectReducer(bpmNext, { type: 'SET_BPM', bpm: 140 })).toBe(bpmNext);

    const scaleNext = projectReducer(p1, {
      type: 'SET_SCALE',
      scaleRoot: 'F',
      scaleType: 'dorian',
    });
    expect(scaleNext.scaleRoot).toBe('F');
    expect(scaleNext.scaleType).toBe('dorian');
    expect(
      projectReducer(scaleNext, {
        type: 'SET_SCALE',
        scaleRoot: 'F',
        scaleType: 'dorian',
      })
    ).toBe(scaleNext);

    const gainNext = projectReducer(p1, { type: 'SET_MASTER_GAIN', masterGain: 0.7 });
    expect(gainNext.masterGain).toBe(0.7);
    expect(projectReducer(gainNext, { type: 'SET_MASTER_GAIN', masterGain: 0.7 })).toBe(
      gainNext
    );
  });

  it('handles ADD_FRAME, DUPLICATE_FRAME, and DELETE_FRAME with last-frame guard', () => {
    const proj = makeProject();
    const added = createFrameForRole('note', proj.frames.length);
    const afterAdd = projectReducer(proj, { type: 'ADD_FRAME', frame: added });
    expect(afterAdd.frames).toHaveLength(proj.frames.length + 1);
    expect(afterAdd.frames[afterAdd.frames.length - 1]).toBe(added);

    const copy = duplicateFrameItem(afterAdd.frames[0], afterAdd.frames.length);
    const afterDup = projectReducer(afterAdd, { type: 'DUPLICATE_FRAME', copy });
    expect(afterDup.frames).toHaveLength(afterAdd.frames.length + 1);

    // Non-existent frame ID is a no-op
    expect(projectReducer(proj, { type: 'DELETE_FRAME', frameId: 'missing' })).toBe(proj);

    // Delete down to 1 frame, then refuse to delete the last remaining frame
    let cur = proj;
    while (cur.frames.length > 1) {
      cur = projectReducer(cur, { type: 'DELETE_FRAME', frameId: cur.frames[0].id });
    }
    expect(cur.frames).toHaveLength(1);
    expect(
      projectReducer(cur, { type: 'DELETE_FRAME', frameId: cur.frames[0].id })
    ).toBe(cur);
  });

  it('handles UPDATE_FRAME and returns same state on missing frame or identity updater', () => {
    const proj = makeProject();
    const id = proj.frames[0].id;

    expect(
      projectReducer(proj, {
        type: 'UPDATE_FRAME',
        frameId: 'nope',
        updater: (f) => ({ ...f, muted: true }),
      })
    ).toBe(proj);

    expect(
      projectReducer(proj, {
        type: 'UPDATE_FRAME',
        frameId: id,
        updater: (f) => f,
      })
    ).toBe(proj);

    const updated = projectReducer(proj, {
      type: 'UPDATE_FRAME',
      frameId: id,
      updater: (f) => ({ ...f, muted: true }),
    });
    expect(updated.frames[0].muted).toBe(true);
    expect(proj.frames[0].muted).toBe(false);
  });

  it('handles TOGGLE_STEP_ACTIVE including ~ revival per role', () => {
    const proj = makeProject();
    // Drum frame step toggle
    const drumFrame = proj.frames[0];
    const toggled = projectReducer(proj, {
      type: 'TOGGLE_STEP_ACTIVE',
      frameId: drumFrame.id,
      stepId: drumFrame.steps[0].id,
    });
    expect(toggled.frames[0].steps[0].active).toBe(false);

    // Clear a step to ~ then toggle active on drum, scale, chord, note
    const cleared = projectReducer(proj, {
      type: 'CLEAR_STEP',
      frameId: drumFrame.id,
      stepId: drumFrame.steps[0].id,
    });
    expect(cleared.frames[0].steps[0].value).toBe('~');
    const revivedDrum = projectReducer(cleared, {
      type: 'TOGGLE_STEP_ACTIVE',
      frameId: drumFrame.id,
      stepId: drumFrame.steps[0].id,
    });
    expect(revivedDrum.frames[0].steps[0]).toMatchObject({ value: 'bd', active: true });

    // Scale frame ~ revival
    const scaleFrame = proj.frames[3];
    const clearedScale = projectReducer(proj, {
      type: 'CLEAR_STEP',
      frameId: scaleFrame.id,
      stepId: scaleFrame.steps[0].id,
    });
    const revivedScale = projectReducer(clearedScale, {
      type: 'TOGGLE_STEP_ACTIVE',
      frameId: scaleFrame.id,
      stepId: scaleFrame.steps[0].id,
    });
    expect(revivedScale.frames[3].steps[0]).toMatchObject({ value: '0', active: true });

    // Chord frame ~ revival
    const chordFrame = proj.frames[4];
    const clearedChord = projectReducer(proj, {
      type: 'CLEAR_STEP',
      frameId: chordFrame.id,
      stepId: chordFrame.steps[0].id,
    });
    const revivedChord = projectReducer(clearedChord, {
      type: 'TOGGLE_STEP_ACTIVE',
      frameId: chordFrame.id,
      stepId: chordFrame.steps[0].id,
    });
    expect(revivedChord.frames[4].steps[0]).toMatchObject({ value: 'Cm7', active: true });

    // Note frame ~ revival
    const noteFrame = createFrameForRole('note', 5);
    const withNote = projectReducer(proj, { type: 'ADD_FRAME', frame: noteFrame });
    const clearedNote = projectReducer(withNote, {
      type: 'CLEAR_STEP',
      frameId: noteFrame.id,
      stepId: noteFrame.steps[0].id,
    });
    const revivedNote = projectReducer(clearedNote, {
      type: 'TOGGLE_STEP_ACTIVE',
      frameId: noteFrame.id,
      stepId: noteFrame.steps[0].id,
    });
    expect(revivedNote.frames[5].steps[0]).toMatchObject({ value: 'c3', active: true });
  });

  it('handles CLEAR_STEP, UPDATE_STEP, REMOVE_LAST_STEP, and DELETE_STEP guards', () => {
    const proj = makeProject();
    const hats = proj.frames[1]; // has variant, subdiv, probability
    const targetStep = hats.steps[2];

    const cleared = projectReducer(proj, {
      type: 'CLEAR_STEP',
      frameId: hats.id,
      stepId: targetStep.id,
    });
    expect(cleared.frames[1].steps[2]).toEqual({
      id: targetStep.id,
      value: '~',
      active: false,
      variant: undefined,
      subdiv: undefined,
      probability: undefined,
      altValues: undefined,
    });
    // Clearing an already-cleared step is a no-op
    expect(
      projectReducer(cleared, {
        type: 'CLEAR_STEP',
        frameId: hats.id,
        stepId: targetStep.id,
      })
    ).toBe(cleared);

    const updatedStep = projectReducer(proj, {
      type: 'UPDATE_STEP',
      frameId: hats.id,
      stepId: targetStep.id,
      updater: (s) => ({ ...s, value: 'cp' }),
    });
    expect(updatedStep.frames[1].steps[2].value).toBe('cp');

    // Remove & delete steps keeping at least 1 step
    let cur = proj;
    const kickId = cur.frames[0].id;
    while (cur.frames[0].steps.length > 1) {
      cur = projectReducer(cur, { type: 'REMOVE_LAST_STEP', frameId: kickId });
    }
    expect(cur.frames[0].steps).toHaveLength(1);
    expect(projectReducer(cur, { type: 'REMOVE_LAST_STEP', frameId: kickId })).toBe(cur);
    expect(
      projectReducer(cur, {
        type: 'DELETE_STEP',
        frameId: kickId,
        stepId: cur.frames[0].steps[0].id,
      })
    ).toBe(cur);

    // Delete specific step when > 1
    const afterDeleteStep = projectReducer(proj, {
      type: 'DELETE_STEP',
      frameId: kickId,
      stepId: proj.frames[0].steps[0].id,
    });
    expect(afterDeleteStep.frames[0].steps).toHaveLength(proj.frames[0].steps.length - 1);
  });

  it('handles APPLY_BANK and APPLY_SYNTH role switching semantics', () => {
    const proj = makeProject();
    const scaleFrame = proj.frames[3];
    const drumFrame = proj.frames[0];
    const chordFrame = proj.frames[4];

    const withBank = projectReducer(proj, {
      type: 'APPLY_BANK',
      frameId: scaleFrame.id,
      bank: 'RolandTR808',
    });
    expect(withBank.frames[3].role).toBe('drum');
    expect(withBank.frames[3].params.bank).toBe('RolandTR808');

    const drumToSynth = projectReducer(proj, {
      type: 'APPLY_SYNTH',
      frameId: drumFrame.id,
      sound: 'supersaw',
    });
    expect(drumToSynth.frames[0].role).toBe('scale');
    expect(drumToSynth.frames[0].params.sound).toBe('supersaw');

    const chordToSynth = projectReducer(proj, {
      type: 'APPLY_SYNTH',
      frameId: chordFrame.id,
      sound: 'triangle',
    });
    expect(chordToSynth.frames[4].role).toBe('chord');
    expect(chordToSynth.frames[4].params.sound).toBe('triangle');
  });

  it('handles TRIGGER_SNAPSHOT and CAPTURE_SNAPSHOT (cloning & 6-snapshot cap)', () => {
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
    // Cloned frames must not alias snapshot frames
    expect(triggered.frames).not.toBe(triggered.snapshots[1].frames);
    triggered.frames[0].name = 'Modified';
    expect(triggered.snapshots[1].frames[0].name).not.toBe('Modified');

    // Missing snapshot returns state unchanged
    expect(projectReducer(proj, { type: 'TRIGGER_SNAPSHOT', snapshotId: 'unknown' })).toBe(proj);

    // Capture snapshots up to cap of 6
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
      `frame:${id}:param:lpf`
    );
    expect(testKey((f) => ({ ...f, params: { ...f.params, gain: 0.5 } }))).toBe(
      `frame:${id}:param:gain`
    );
    expect(testKey((f) => ({ ...f, transforms: { ...f.transforms, fast: 2 } }))).toBe(
      `frame:${id}:transform:fast`
    );
    expect(testKey((f) => ({ ...f, transforms: { ...f.transforms, earlyLate: 0.02 } }))).toBe(
      `frame:${id}:transform:earlyLate`
    );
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
    expect(testKey((f) => ({ ...f, role: 'scale' }))).toBeUndefined();
    expect(testKey((f) => ({ ...f, useRawMini: true }))).toBeUndefined();
    expect(testKey((f) => ({ ...f, steps: f.steps.slice(0, 2) }))).toBeUndefined();
    expect(testKey((f) => ({ ...f, params: { ...f.params, vowel: 'a' } }))).toBeUndefined();
    expect(testKey((f) => ({ ...f, params: { ...f.params, juxRev: true } }))).toBeUndefined();
    expect(
      testKey((f) => ({
        ...f,
        params: {
          ...f.params,
          mods: { lpf: { enabled: true, wave: 'sine', min: 200, max: 2000, cycles: 4 } },
        },
      }))
    ).toBeUndefined();
    expect(testKey((f) => ({ ...f, params: { ...f.params, crush: 8 } }))).toBeUndefined();
    expect(
      testKey((f) => ({ ...f, params: { ...f.params, lpf: 500, lpq: 4 } }))
    ).toBeUndefined();
    expect(testKey((f) => ({ ...f, transforms: { ...f.transforms, rev: true } }))).toBeUndefined();
    expect(
      testKey((f) => ({
        ...f,
        transforms: {
          ...f.transforms,
          every: { enabled: true, cycles: 2, action: 'rev' },
        },
      }))
    ).toBeUndefined();

    const toggleAct: ProjectAction = {
      type: 'TOGGLE_STEP_ACTIVE',
      frameId: id,
      stepId: proj.frames[0].steps[0].id,
    };
    expect(deriveCoalesceKey(proj, projectReducer(proj, toggleAct), toggleAct)).toBeUndefined();
  });
});
