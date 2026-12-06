import { describe, expect, it } from 'vitest';
import { createFactoryProjects } from '../../data/factoryProjects';
import { compileProject } from '../../engine/compiler';
import type { StudioProject } from '../../types/studio';
import {
  createTrackForMode,
  deriveCoalesceKey,
  duplicateTrackItem,
  projectReducer,
  type ProjectAction,
} from '../projectReducer';

function makeProject(): StudioProject {
  return createFactoryProjects()[0];
}

describe('createTrackForMode & duplicateTrackItem', () => {
  it('creates tracks with expected defaults for each mode', () => {
    const drum = createTrackForMode('drum', 0);
    expect(drum.mode).toBe('drum');
    expect(drum.params.bank).toBe('RolandTR909');
    expect(drum.params.orbit).toBe(1);
    expect(drum.steps.length).toBe(4);

    const scale = createTrackForMode('scale', 1);
    expect(scale.mode).toBe('scale');
    expect(scale.params.bank).toBe('');
    expect(scale.params.lpf).toBe(2400);
    expect(scale.params.orbit).toBe(2);

    const note = createTrackForMode('note', 2);
    expect(note.mode).toBe('note');
    expect(note.params.sound).toBe('triangle');

    const chord = createTrackForMode('chord', 3);
    expect(chord.mode).toBe('chord');
    expect(chord.params.lpf).toBe(2400);

    const custom = createTrackForMode('custom', 10);
    expect(custom.mode).toBe('custom');
    expect(custom.steps).toHaveLength(0);
    expect(custom.customCode).toContain('RolandTR808');
    expect(custom.params.orbit).toBe(6);
  });

  it('duplicates a track deeply with new track and step IDs', () => {
    const proj = makeProject();
    const src = proj.tracks[1];
    const copy = duplicateTrackItem(src, proj.tracks.length);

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

  it('handles ADD_TRACK, DUPLICATE_TRACK, and DELETE_TRACK with last-track guard', () => {
    const proj = makeProject();
    const added = createTrackForMode('note', proj.tracks.length);
    const afterAdd = projectReducer(proj, { type: 'ADD_TRACK', track: added });
    expect(afterAdd.tracks).toHaveLength(proj.tracks.length + 1);
    expect(afterAdd.tracks[afterAdd.tracks.length - 1]).toBe(added);

    const copy = duplicateTrackItem(afterAdd.tracks[0], afterAdd.tracks.length);
    const afterDup = projectReducer(afterAdd, { type: 'DUPLICATE_TRACK', copy });
    expect(afterDup.tracks).toHaveLength(afterAdd.tracks.length + 1);

    // Non-existent track ID is a no-op
    expect(projectReducer(proj, { type: 'DELETE_TRACK', trackId: 'missing' })).toBe(proj);

    // Delete down to 1 track, then refuse to delete the last remaining track
    let cur = proj;
    while (cur.tracks.length > 1) {
      cur = projectReducer(cur, { type: 'DELETE_TRACK', trackId: cur.tracks[0].id });
    }
    expect(cur.tracks).toHaveLength(1);
    expect(
      projectReducer(cur, { type: 'DELETE_TRACK', trackId: cur.tracks[0].id })
    ).toBe(cur);
  });

  it('handles UPDATE_TRACK and returns same state on missing track or identity updater', () => {
    const proj = makeProject();
    const id = proj.tracks[0].id;

    expect(
      projectReducer(proj, {
        type: 'UPDATE_TRACK',
        trackId: 'nope',
        updater: (t) => ({ ...t, muted: true }),
      })
    ).toBe(proj);

    expect(
      projectReducer(proj, {
        type: 'UPDATE_TRACK',
        trackId: id,
        updater: (t) => t,
      })
    ).toBe(proj);

    const updated = projectReducer(proj, {
      type: 'UPDATE_TRACK',
      trackId: id,
      updater: (t) => ({ ...t, muted: true }),
    });
    expect(updated.tracks[0].muted).toBe(true);
    expect(proj.tracks[0].muted).toBe(false);
  });

  it('handles TOGGLE_STEP_ACTIVE including ~ revival per mode', () => {
    const proj = makeProject();
    // Drum track step toggle
    const drumTrack = proj.tracks[0];
    const toggled = projectReducer(proj, {
      type: 'TOGGLE_STEP_ACTIVE',
      trackId: drumTrack.id,
      stepId: drumTrack.steps[0].id,
    });
    expect(toggled.tracks[0].steps[0].active).toBe(false);

    // Clear a step to ~ then toggle active on drum, scale, chord, note
    const cleared = projectReducer(proj, {
      type: 'CLEAR_STEP',
      trackId: drumTrack.id,
      stepId: drumTrack.steps[0].id,
    });
    expect(cleared.tracks[0].steps[0].value).toBe('~');
    const revivedDrum = projectReducer(cleared, {
      type: 'TOGGLE_STEP_ACTIVE',
      trackId: drumTrack.id,
      stepId: drumTrack.steps[0].id,
    });
    expect(revivedDrum.tracks[0].steps[0]).toMatchObject({ value: 'bd', active: true });

    // Scale track ~ revival
    const scaleTrack = proj.tracks[3];
    const clearedScale = projectReducer(proj, {
      type: 'CLEAR_STEP',
      trackId: scaleTrack.id,
      stepId: scaleTrack.steps[0].id,
    });
    const revivedScale = projectReducer(clearedScale, {
      type: 'TOGGLE_STEP_ACTIVE',
      trackId: scaleTrack.id,
      stepId: scaleTrack.steps[0].id,
    });
    expect(revivedScale.tracks[3].steps[0]).toMatchObject({ value: '0', active: true });

    // Chord track ~ revival
    const chordTrack = proj.tracks[4];
    const clearedChord = projectReducer(proj, {
      type: 'CLEAR_STEP',
      trackId: chordTrack.id,
      stepId: chordTrack.steps[0].id,
    });
    const revivedChord = projectReducer(clearedChord, {
      type: 'TOGGLE_STEP_ACTIVE',
      trackId: chordTrack.id,
      stepId: chordTrack.steps[0].id,
    });
    expect(revivedChord.tracks[4].steps[0]).toMatchObject({ value: 'Cm7', active: true });

    // Note track ~ revival
    const noteTrack = createTrackForMode('note', 5);
    const withNote = projectReducer(proj, { type: 'ADD_TRACK', track: noteTrack });
    const clearedNote = projectReducer(withNote, {
      type: 'CLEAR_STEP',
      trackId: noteTrack.id,
      stepId: noteTrack.steps[0].id,
    });
    const revivedNote = projectReducer(clearedNote, {
      type: 'TOGGLE_STEP_ACTIVE',
      trackId: noteTrack.id,
      stepId: noteTrack.steps[0].id,
    });
    expect(revivedNote.tracks[5].steps[0]).toMatchObject({ value: 'c3', active: true });
  });

  it('handles CLEAR_STEP, UPDATE_STEP, REMOVE_LAST_STEP, and DELETE_STEP guards', () => {
    const proj = makeProject();
    const hats = proj.tracks[1]; // has variant, subdiv, probability
    const targetStep = hats.steps[2];

    const cleared = projectReducer(proj, {
      type: 'CLEAR_STEP',
      trackId: hats.id,
      stepId: targetStep.id,
    });
    expect(cleared.tracks[1].steps[2]).toEqual({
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
        trackId: hats.id,
        stepId: targetStep.id,
      })
    ).toBe(cleared);

    const updatedStep = projectReducer(proj, {
      type: 'UPDATE_STEP',
      trackId: hats.id,
      stepId: targetStep.id,
      updater: (s) => ({ ...s, value: 'cp' }),
    });
    expect(updatedStep.tracks[1].steps[2].value).toBe('cp');

    // Remove & delete steps keeping at least 1 step
    let cur = proj;
    const kickId = cur.tracks[0].id;
    while (cur.tracks[0].steps.length > 1) {
      cur = projectReducer(cur, { type: 'REMOVE_LAST_STEP', trackId: kickId });
    }
    expect(cur.tracks[0].steps).toHaveLength(1);
    expect(projectReducer(cur, { type: 'REMOVE_LAST_STEP', trackId: kickId })).toBe(cur);
    expect(
      projectReducer(cur, {
        type: 'DELETE_STEP',
        trackId: kickId,
        stepId: cur.tracks[0].steps[0].id,
      })
    ).toBe(cur);

    // Delete specific step when > 1
    const afterDeleteStep = projectReducer(proj, {
      type: 'DELETE_STEP',
      trackId: kickId,
      stepId: proj.tracks[0].steps[0].id,
    });
    expect(afterDeleteStep.tracks[0].steps).toHaveLength(proj.tracks[0].steps.length - 1);
  });

  it('handles APPLY_BANK and APPLY_SYNTH mode switching semantics', () => {
    const proj = makeProject();
    const scaleTrack = proj.tracks[3];
    const drumTrack = proj.tracks[0];
    const chordTrack = proj.tracks[4];

    const withBank = projectReducer(proj, {
      type: 'APPLY_BANK',
      trackId: scaleTrack.id,
      bank: 'RolandTR808',
    });
    expect(withBank.tracks[3].mode).toBe('drum');
    expect(withBank.tracks[3].params.bank).toBe('RolandTR808');

    const drumToSynth = projectReducer(proj, {
      type: 'APPLY_SYNTH',
      trackId: drumTrack.id,
      sound: 'supersaw',
    });
    expect(drumToSynth.tracks[0].mode).toBe('scale');
    expect(drumToSynth.tracks[0].params.sound).toBe('supersaw');

    const chordToSynth = projectReducer(proj, {
      type: 'APPLY_SYNTH',
      trackId: chordTrack.id,
      sound: 'triangle',
    });
    expect(chordToSynth.tracks[4].mode).toBe('chord');
    expect(chordToSynth.tracks[4].params.sound).toBe('triangle');
  });

  it('handles TRIGGER_SCENE and CAPTURE_SCENE (cloning & 6-scene cap)', () => {
    const proj = makeProject();
    const overrideProj = projectReducer(proj, {
      type: 'TOGGLE_CODE_OVERRIDE',
      enabled: true,
    });
    expect(overrideProj.customCodeOverride).not.toBeNull();

    const triggered = projectReducer(overrideProj, {
      type: 'TRIGGER_SCENE',
      sceneId: 'sc_tech_2',
    });
    expect(triggered.activeSceneId).toBe('sc_tech_2');
    expect(triggered.customCodeOverride).toBeNull();
    expect(triggered.tracks[0].muted).toBe(true);
    // Cloned tracks must not alias scene snapshot tracks
    expect(triggered.tracks).not.toBe(triggered.scenes[1].tracks);
    triggered.tracks[0].name = 'Modified';
    expect(triggered.scenes[1].tracks[0].name).not.toBe('Modified');

    // Missing scene returns state unchanged
    expect(projectReducer(proj, { type: 'TRIGGER_SCENE', sceneId: 'unknown' })).toBe(proj);

    // Capture scenes up to cap of 6
    let cur = proj;
    for (let i = 0; i < 6; i++) {
      cur = projectReducer(cur, { type: 'CAPTURE_SCENE', id: `sc_cap_${i}` });
    }
    expect(cur.scenes).toHaveLength(6);
    expect(cur.activeSceneId).toBe('sc_cap_5');
    expect(cur.scenes[5].id).toBe('sc_cap_5');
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

  it('returns track-scoped keys for name, rawMini, customCode, single numeric param, single numeric transform', () => {
    const proj = makeProject();
    const id = proj.tracks[0].id;

    const testKey = (updater: (t: typeof proj.tracks[0]) => typeof proj.tracks[0]) => {
      const action: ProjectAction = { type: 'UPDATE_TRACK', trackId: id, updater };
      const next = projectReducer(proj, action);
      return deriveCoalesceKey(proj, next, action);
    };

    expect(testKey((t) => ({ ...t, name: 'Kick 2' }))).toBe(`track:${id}:name`);
    expect(testKey((t) => ({ ...t, rawMini: 'bd*4' }))).toBe(`track:${id}:rawMini`);
    expect(testKey((t) => ({ ...t, customCode: 's("bd")' }))).toBe(`track:${id}:customCode`);
    expect(testKey((t) => ({ ...t, params: { ...t.params, lpf: 1200 } }))).toBe(
      `track:${id}:param:lpf`
    );
    expect(testKey((t) => ({ ...t, params: { ...t.params, gain: 0.5 } }))).toBe(
      `track:${id}:param:gain`
    );
    expect(testKey((t) => ({ ...t, transforms: { ...t.transforms, fast: 2 } }))).toBe(
      `track:${id}:transform:fast`
    );
    expect(testKey((t) => ({ ...t, transforms: { ...t.transforms, earlyLate: 0.02 } }))).toBe(
      `track:${id}:transform:earlyLate`
    );
  });

  it('returns undefined for discrete edits and multi-field updates', () => {
    const proj = makeProject();
    const id = proj.tracks[0].id;

    const testKey = (updater: (t: typeof proj.tracks[0]) => typeof proj.tracks[0]) => {
      const action: ProjectAction = { type: 'UPDATE_TRACK', trackId: id, updater };
      const next = projectReducer(proj, action);
      return deriveCoalesceKey(proj, next, action);
    };

    expect(testKey((t) => ({ ...t, muted: true }))).toBeUndefined();
    expect(testKey((t) => ({ ...t, solo: true }))).toBeUndefined();
    expect(testKey((t) => ({ ...t, mode: 'scale' }))).toBeUndefined();
    expect(testKey((t) => ({ ...t, useRawMini: true }))).toBeUndefined();
    expect(testKey((t) => ({ ...t, steps: t.steps.slice(0, 2) }))).toBeUndefined();
    expect(testKey((t) => ({ ...t, params: { ...t.params, vowel: 'a' } }))).toBeUndefined();
    expect(testKey((t) => ({ ...t, params: { ...t.params, juxRev: true } }))).toBeUndefined();
    expect(
      testKey((t) => ({
        ...t,
        params: {
          ...t.params,
          mods: { lpf: { enabled: true, wave: 'sine', min: 200, max: 2000, cycles: 4 } },
        },
      }))
    ).toBeUndefined();
    expect(testKey((t) => ({ ...t, params: { ...t.params, crush: 8 } }))).toBeUndefined();
    expect(
      testKey((t) => ({ ...t, params: { ...t.params, lpf: 500, lpq: 4 } }))
    ).toBeUndefined();
    expect(testKey((t) => ({ ...t, transforms: { ...t.transforms, rev: true } }))).toBeUndefined();
    expect(
      testKey((t) => ({
        ...t,
        transforms: {
          ...t.transforms,
          every: { enabled: true, cycles: 2, action: 'rev' },
        },
      }))
    ).toBeUndefined();

    const toggleAct: ProjectAction = {
      type: 'TOGGLE_STEP_ACTIVE',
      trackId: id,
      stepId: proj.tracks[0].steps[0].id,
    };
    expect(deriveCoalesceKey(proj, projectReducer(proj, toggleAct), toggleAct)).toBeUndefined();
  });
});
