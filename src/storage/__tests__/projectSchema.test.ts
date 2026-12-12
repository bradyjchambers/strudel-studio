import { describe, expect, it } from 'vitest';
import { createFactoryProjects } from '../../data/factoryProjects';
import { createDefaultParams, createDefaultTransforms } from '../../data/soundCatalog';
import { compileProject } from '../../engine/compiler';
import { MAX_STEPS_PER_FRAME, type StudioProject } from '../../types/studio';
import {
  CURRENT_SCHEMA_VERSION,
  LEGACY_PROJECT_STORAGE_KEY_V2,
  PROJECT_STORAGE_KEY,
  loadStoredProject,
  mapV2RoleToV3,
  migrateProject,
  migrateV2FrameToV3,
  parseImportedProject,
  saveStoredProject,
  validateProject,
  type LegacyV2Frame,
  type ProjectStorage,
} from '../projectSchema';

function createMemoryStorage(initial: Record<string, string> = {}): ProjectStorage & {
  store: Map<string, string>;
} {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    store,
    getItem(key: string): string | null {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    setItem(key: string, value: string): void {
      store.set(key, value);
    },
    removeItem(key: string): void {
      store.delete(key);
    },
  };
}

function makeMinimalV2Project() {
  return {
    schemaVersion: 2,
    id: 'proj-v2-test',
    name: 'V2 Test Project',
    bpm: 128,
    scaleRoot: 'A',
    scaleType: 'minor',
    masterGain: 0.9,
    frames: [
      {
        id: 'frm-drum-1',
        name: 'Drums',
        color: '#22d3ee',
        role: 'drum' as const,
        muted: false,
        solo: false,
        steps: [
          { id: 'st-1', value: 'bd', active: true, variant: 2 },
          { id: 'st-2', value: 'hh', active: false },
          { id: 'st-3', value: 'sd', active: true, subdiv: 2, probability: 0.85 },
          { id: 'st-4', value: '~', active: false },
        ],
        rawMini: '',
        useRawMini: false,
        customCode: '',
        params: createDefaultParams({ sound: 'bd', bank: 'RolandTR909', gain: 0.8 }),
        transforms: createDefaultTransforms(),
      },
    ],
    snapshots: [
      {
        id: 'snap-1',
        name: 'Intro',
        color: '#f97316',
        bpm: 128,
        scaleRoot: 'A',
        scaleType: 'minor',
        frames: [
          {
            id: 'frm-drum-1',
            name: 'Drums',
            color: '#22d3ee',
            role: 'drum' as const,
            muted: false,
            solo: false,
            steps: [{ id: 'st-1', value: 'bd', active: true }],
            rawMini: '',
            useRawMini: false,
            customCode: '',
            params: createDefaultParams({ sound: 'bd', bank: 'RolandTR909' }),
            transforms: createDefaultTransforms(),
          },
        ],
      },
    ],
    activeSnapshotId: 'snap-1',
    customCodeOverride: null,
  };
}

function makeMinimalV3Project(): StudioProject {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: 'proj-v3-test',
    name: 'V3 Test Project',
    bpm: 126,
    masterGain: 0.95,
    key: { root: 'D', scale: 'dorian' },
    loopBars: 2,
    grid: '1/16',
    frames: [
      {
        id: 'frm-1',
        name: 'Kick',
        color: '#ed6a5a',
        role: 'drums',
        muted: false,
        solo: false,
        source: { sound: 'bd', bank: 'RolandTR909' },
        params: createDefaultParams({ sound: 'bd', bank: 'RolandTR909' }),
        transforms: createDefaultTransforms(),
        pitchInput: 'none',
        key: { mode: 'free' },
        octave: 3,
        stepsPerBar: 4,
        lanes: [
          {
            id: 'ln-1',
            sound: 'bd',
            cells: [
              { id: 'c1', notes: ['bd'], length: 1, active: true },
              { id: 'c2', notes: [], length: 1, active: false },
              { id: 'c3', notes: ['bd'], length: 1, active: true },
              { id: 'c4', notes: [], length: 1, active: false },
            ],
          },
        ],
        rawMini: '',
        useRawMini: false,
        customCode: '',
      },
    ],
    snapshots: [],
    activeSnapshotId: null,
    customCodeOverride: null,
  };
}

describe('projectSchema', () => {
  it('splits a multi-hit v2 drum frame into aligned lanes preserving modifiers and inactive steps', () => {
    const v2Drum: LegacyV2Frame = {
      id: 'frm-hats',
      name: 'Offbeat Hats',
      color: 'var(--frame-color-1)',
      role: 'drum',
      muted: false,
      solo: false,
      steps: [
        { id: 's0', value: 'hh', active: false },
        { id: 's1', value: 'oh', active: true, variant: 1 },
        { id: 's2', value: 'hh', active: true, subdiv: 2, probability: 0.85 },
        { id: 's3', value: '~', active: false },
        { id: 's4', value: 'cp', active: true, altValues: ['cp', 'rim'] },
        { id: 's5', value: 'oh', active: true, variant: 2, probability: 0.7 },
      ],
      rawMini: '',
      useRawMini: false,
      customCode: '',
      params: createDefaultParams({ sound: 'hh', bank: 'RolandTR909' }),
      transforms: createDefaultTransforms(),
    };

    const v3Frame = migrateV2FrameToV3(v2Drum);
    expect(v3Frame.role).toBe('drums');
    expect(v3Frame.pitchInput).toBe('none');
    expect(v3Frame.key).toEqual({ mode: 'free' });
    expect(v3Frame.stepsPerBar).toBe(6);
    expect(v3Frame.source).toEqual({ sound: 'hh', bank: 'RolandTR909' });
    expect(v3Frame.cells).toBeUndefined();
    expect(v3Frame.lanes).toHaveLength(3);

    const [hhLane, ohLane, cpLane] = v3Frame.lanes!;
    expect(hhLane.sound).toBe('hh');
    expect(ohLane.sound).toBe('oh');
    expect(cpLane.sound).toBe('cp');

    // All lanes aligned to equal length 6
    expect(hhLane.cells).toHaveLength(6);
    expect(ohLane.cells).toHaveLength(6);
    expect(cpLane.cells).toHaveLength(6);

    // Inactive hh step preserved with notes: ['hh'] and active: false
    expect(hhLane.cells[0]).toEqual({
      id: 's0',
      notes: ['hh'],
      length: 1,
      active: false,
    });
    expect(hhLane.cells[2]).toEqual({
      id: 's2',
      notes: ['hh'],
      length: 1,
      active: true,
      subdiv: 2,
      probability: 0.85,
    });
    expect(hhLane.cells[1]).toMatchObject({ notes: [], length: 1, active: false });

    // oh lane preserves variant and probability
    expect(ohLane.cells[1]).toEqual({
      id: 's1',
      notes: ['oh'],
      length: 1,
      active: true,
      variant: 1,
    });
    expect(ohLane.cells[5]).toEqual({
      id: 's5',
      notes: ['oh'],
      length: 1,
      active: true,
      variant: 2,
      probability: 0.7,
    });

    // cp lane preserves altValues; rest step index 3 is empty in all lanes
    expect(cpLane.cells[4]).toEqual({
      id: 's4',
      notes: ['cp'],
      length: 1,
      active: true,
      altValues: ['cp', 'rim'],
    });
    for (const lane of v3Frame.lanes!) {
      expect(lane.cells[3].active).toBe(false);
      expect(lane.cells[3].notes).toEqual([]);
    }
  });

  it('creates a single fallback empty lane for a rest-only v2 drum frame', () => {
    const restOnly: LegacyV2Frame = {
      id: 'frm-empty-drum',
      name: 'Empty Drum',
      color: 'var(--frame-color-0)',
      role: 'drum',
      muted: false,
      solo: false,
      steps: [
        { id: 'r1', value: '~', active: false },
        { id: 'r2', value: '', active: false },
      ],
      rawMini: '',
      useRawMini: false,
      customCode: '',
      params: createDefaultParams({ sound: 'sd', bank: '' }),
      transforms: createDefaultTransforms(),
    };

    const migrated = migrateV2FrameToV3(restOnly);
    expect(migrated.source).toEqual({ sound: 'sd' });
    expect(migrated.lanes).toHaveLength(1);
    expect(migrated.lanes![0].sound).toBe('sd');
    expect(migrated.lanes![0].cells).toHaveLength(2);
    expect(migrated.lanes![0].cells.every((c) => !c.active && c.notes.length === 0)).toBe(true);
  });

  it('applies v2 -> v3 role mapping and keyword overrides while preserving pitchInput and key mode', () => {
    expect(mapV2RoleToV3('scale', '303 Acid Bass', 'sawtooth')).toEqual({
      role: 'bass',
      pitchInput: 'degrees',
      key: { mode: 'follow' },
    });

    expect(mapV2RoleToV3('note', 'Piano Lead', 'piano')).toEqual({
      role: 'lead',
      pitchInput: 'notes',
      key: { mode: 'free' },
    });

    expect(mapV2RoleToV3('note', 'Sub Synth', 'moog')).toEqual({
      role: 'bass',
      pitchInput: 'notes',
      key: { mode: 'free' },
    });

    expect(mapV2RoleToV3('scale', 'JV Line', 'jvbass')).toEqual({
      role: 'bass',
      pitchInput: 'degrees',
      key: { mode: 'follow' },
    });

    expect(mapV2RoleToV3('scale', 'Jungle Line', 'jungbass')).toEqual({
      role: 'bass',
      pitchInput: 'degrees',
      key: { mode: 'follow' },
    });

    expect(mapV2RoleToV3('scale', 'Subby', 'bass3')).toEqual({
      role: 'bass',
      pitchInput: 'degrees',
      key: { mode: 'follow' },
    });

    expect(mapV2RoleToV3('chord', 'Liquid Pad Chords', 'supersaw')).toEqual({
      role: 'pad',
      pitchInput: 'chords',
      key: { mode: 'follow' },
    });

    expect(mapV2RoleToV3('chord', 'Warm Chord Pad', 'supersaw')).toEqual({
      role: 'chords',
      pitchInput: 'chords',
      key: { mode: 'follow' },
    });

    expect(mapV2RoleToV3('chord', 'Dub Chord Stab', 'supersaw')).toEqual({
      role: 'chords',
      pitchInput: 'chords',
      key: { mode: 'follow' },
    });

    expect(mapV2RoleToV3('chord', 'Space Arp', 'triangle')).toEqual({
      role: 'arp',
      pitchInput: 'chords',
      key: { mode: 'follow' },
    });

    // "Harp" must not trigger "arp" override
    expect(mapV2RoleToV3('scale', '3-Step Pentatonic Harp', 'triangle')).toEqual({
      role: 'lead',
      pitchInput: 'degrees',
      key: { mode: 'follow' },
    });

    expect(mapV2RoleToV3('custom', 'Custom FX', 'white')).toEqual({
      role: 'custom',
      pitchInput: 'none',
      key: { mode: 'free' },
    });

    expect(mapV2RoleToV3('drum', 'Sub Bass Drum', 'bd')).toEqual({
      role: 'drums',
      pitchInput: 'none',
      key: { mode: 'free' },
    });
  });

  it('migrates custom and melodic (scale/note/chord) v2 frames losslessly', () => {
    const customFrame: LegacyV2Frame = {
      id: 'frm-custom',
      name: 'My Custom',
      color: '#fff',
      role: 'custom',
      muted: false,
      solo: false,
      steps: [],
      rawMini: '',
      useRawMini: false,
      customCode: 's("bd*4").gain(0.7)',
      params: createDefaultParams({ sound: 'bd', bank: '' }),
      transforms: createDefaultTransforms(),
    };
    const v3Custom = migrateV2FrameToV3(customFrame);
    expect(v3Custom.role).toBe('custom');
    expect(v3Custom.cells).toEqual([]);
    expect(v3Custom.customCode).toBe('s("bd*4").gain(0.7)');

    const noteFrame: LegacyV2Frame = {
      id: 'frm-note',
      name: 'Note Melody',
      color: '#0ff',
      role: 'note',
      muted: false,
      solo: false,
      steps: [
        { id: 'n1', value: 'c4', active: true, probability: 0.9 },
        { id: 'n2', value: '~', active: false },
        { id: 'n3', value: 'e4', active: false },
      ],
      rawMini: '',
      useRawMini: false,
      customCode: '',
      params: createDefaultParams({ sound: 'piano', bank: '', noteOctave: 4 }),
      transforms: createDefaultTransforms(),
    };
    const v3Note = migrateV2FrameToV3(noteFrame);
    expect(v3Note.role).toBe('lead');
    expect(v3Note.pitchInput).toBe('notes');
    expect(v3Note.key).toEqual({ mode: 'free' });
    expect(v3Note.octave).toBe(4);
    expect(v3Note.stepsPerBar).toBe(3);
    expect(v3Note.cells).toEqual([
      { id: 'n1', notes: ['c4'], length: 1, active: true, probability: 0.9 },
      { id: 'n2', notes: [], length: 1, active: false },
      { id: 'n3', notes: ['e4'], length: 1, active: false },
    ]);
  });

  it('migrates legacy v2 project without schemaVersion cleanly to v3', () => {
    const legacy = makeMinimalV2Project() as Record<string, unknown>;
    delete legacy.schemaVersion;

    const res = migrateProject(legacy);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.migratedFrom).toBe(2);
    expect(res.project.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(res.project.id).toBe('proj-v2-test');
    expect(res.project.key).toEqual({ root: 'A', scale: 'minor' });
    expect(res.project.frames[0].role).toBe('drums');
  });

  it('validates all 6 native v3 factory projects and 8 snapshots losslessly with identical compiled output', () => {
    const factories = createFactoryProjects();
    expect(factories).toHaveLength(6);

    let totalSnapshots = 0;
    for (const factory of factories) {
      totalSnapshots += factory.snapshots.length;
      const res = migrateProject(JSON.parse(JSON.stringify(factory)));
      expect(res.ok).toBe(true);
      if (!res.ok) continue;

      expect(res.migratedFrom).toBe(3);
      expect(res.project.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
      expect(res.project.loopBars).toBe(1);
      expect(res.project.grid).toBe('1/16');
      expect(res.project.frames).toHaveLength(factory.frames.length);
      expect(res.project.snapshots).toHaveLength(factory.snapshots.length);
      expect(compileProject(res.project)).toBe(compileProject(factory));
    }

    expect(totalSnapshots).toBe(8);
  });

  it('auto-migrates strudel_studio_project_v2 to _v3 on loadStoredProject while keeping _v2 intact', () => {
    const v2 = makeMinimalV2Project();
    const v2Serialized = JSON.stringify(v2);
    const storage = createMemoryStorage({
      [LEGACY_PROJECT_STORAGE_KEY_V2]: v2Serialized,
    });
    const fallback = makeMinimalV3Project();

    const loaded = loadStoredProject(fallback, storage);
    expect(loaded.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(loaded.id).toBe(v2.id);
    expect(loaded.key).toEqual({ root: 'A', scale: 'minor' });
    expect(loaded.frames[0].role).toBe('drums');
    expect(loaded.frames[0].lanes).toHaveLength(3);

    // _v3 is now persisted
    const savedV3 = storage.store.get(PROJECT_STORAGE_KEY);
    expect(savedV3).toBeDefined();
    expect(JSON.parse(savedV3!).schemaVersion).toBe(CURRENT_SCHEMA_VERSION);

    // _v2 remains completely untouched as backup
    expect(storage.store.get(LEGACY_PROJECT_STORAGE_KEY_V2)).toBe(v2Serialized);
  });

  it('prefers existing valid _v3 in storage, falls back on corrupt/throwing storage, and round-trips saveStoredProject', () => {
    const v3 = makeMinimalV3Project();
    const v2 = makeMinimalV2Project();
    const storageWithBoth = createMemoryStorage({
      [PROJECT_STORAGE_KEY]: JSON.stringify(v3),
      [LEGACY_PROJECT_STORAGE_KEY_V2]: JSON.stringify(v2),
    });

    const loadedV3 = loadStoredProject(makeMinimalV3Project(), storageWithBoth);
    expect(loadedV3.id).toBe(v3.id);

    // Corrupt storage falls back to deep-cloned fallback stamped with schemaVersion: 3
    const fallback = makeMinimalV3Project();
    const corruptStorage = createMemoryStorage({
      [PROJECT_STORAGE_KEY]: '{corrupt',
      [LEGACY_PROJECT_STORAGE_KEY_V2]: '{also-corrupt',
    });
    const fromCorrupt = loadStoredProject(fallback, corruptStorage);
    expect(fromCorrupt.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(fromCorrupt.id).toBe(fallback.id);
    expect(fromCorrupt).not.toBe(fallback);
    fromCorrupt.frames[0].name = 'Changed';
    expect(fallback.frames[0].name).toBe('Kick');

    // Round-trip saveStoredProject
    const emptyStorage = createMemoryStorage();
    saveStoredProject(v3, emptyStorage);
    expect(loadStoredProject(fallback, emptyStorage)).toEqual(v3);

    // Throwing storage does not throw
    const throwingStorage: ProjectStorage = {
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('QuotaExceededError');
      },
      removeItem() {
        throw new Error('SecurityError');
      },
    };
    expect(() => saveStoredProject(v3, throwingStorage)).not.toThrow();
    expect(loadStoredProject(fallback, throwingStorage).id).toBe(fallback.id);
  });

  it('parseImportedProject imports legacy { tracks, scenes } v2 JSON and v3 JSON, and rejects future/corrupt payloads', () => {
    const legacyV2 = {
      schemaVersion: 2,
      id: 'legacy-proj',
      name: 'Legacy Tracks',
      bpm: 124,
      scaleRoot: 'D',
      scaleType: 'dorian',
      masterGain: 0.95,
      tracks: [
        {
          id: 'trk-1',
          name: '303 Acid Bass',
          color: '#22d3ee',
          mode: 'scale',
          muted: false,
          solo: false,
          steps: [{ id: 's1', value: '0', active: true }],
          params: { sound: 'sawtooth', noteOctave: 2 },
        },
      ],
      scenes: [
        {
          id: 'sc-1',
          name: '1 · Intro',
          color: '#f97316',
          bpm: 124,
          scaleRoot: 'D',
          scaleType: 'dorian',
          tracks: [
            {
              id: 'trk-1',
              name: '303 Acid Bass',
              color: '#22d3ee',
              mode: 'scale',
              muted: true,
              solo: false,
              steps: [{ id: 's1', value: '0', active: true }],
              params: { sound: 'sawtooth', noteOctave: 2 },
            },
          ],
        },
      ],
      activeSceneId: 'sc-1',
    };

    const resV2 = parseImportedProject(JSON.stringify(legacyV2));
    expect(resV2.ok).toBe(true);
    if (!resV2.ok) return;
    expect(resV2.migratedFrom).toBe(2);
    expect(resV2.project.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(resV2.project.key).toEqual({ root: 'D', scale: 'dorian' });
    expect(resV2.project.frames[0].role).toBe('bass');
    expect(resV2.project.frames[0].pitchInput).toBe('degrees');
    expect(resV2.project.frames[0].key).toEqual({ mode: 'follow' });
    expect(resV2.project.snapshots).toHaveLength(1);
    expect(resV2.project.snapshots[0].frames[0].muted).toBe(true);
    expect(resV2.project.activeSnapshotId).toBe('sc-1');

    const v3 = makeMinimalV3Project();
    const resV3 = parseImportedProject(JSON.stringify(v3));
    expect(resV3.ok).toBe(true);
    if (!resV3.ok) return;
    expect(resV3.migratedFrom).toBe(3);
    expect(resV3.project).toEqual(v3);

    const futureRes = parseImportedProject(JSON.stringify({ ...v3, schemaVersion: 99 }));
    expect(futureRes.ok).toBe(false);
    if (!futureRes.ok) {
      expect(futureRes.error).toContain('Unsupported project version v99');
    }

    expect(parseImportedProject('{not-json').ok).toBe(false);
    expect(migrateProject(null).ok).toBe(false);
    expect(migrateProject({ ...v3, schemaVersion: 0 }).ok).toBe(false);
    expect(migrateProject({ ...v3, schemaVersion: 1.5 }).ok).toBe(false);
  });

  it('validateProject sanitizes out-of-range fields, clamps cells to MAX_STEPS_PER_FRAME, and backfills defaults', () => {
    const oversizedCells = Array.from({ length: MAX_STEPS_PER_FRAME + 20 }, (_, i) => ({
      id: `c_${i}`,
      notes: ['0'],
      length: 500,
      active: true,
    }));

    const res = validateProject({
      id: '',
      name: 42,
      bpm: 999,
      masterGain: -5,
      key: { root: '', scale: null },
      loopBars: 3,
      grid: '1/32',
      frames: [
        {
          id: 'f1',
          name: 'Lead',
          role: 'lead',
          cells: oversizedCells,
          params: { sound: 'sawtooth', lpf: 'bad' },
          transforms: { rev: true },
        },
      ],
      snapshots: [
        null,
        { id: 'bad', name: 'Bad', frames: [] },
        {
          id: 'good',
          name: 'Good',
          bpm: 10,
          loopBars: 4,
          grid: '1/8T',
          frames: [
            {
              id: 'f1',
              name: 'Lead',
              role: 'lead',
              cells: [{ notes: ['0'], length: 0 }],
            },
          ],
        },
      ],
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const defaults = createDefaultParams();
    expect(res.project.schemaVersion).toBe(3);
    expect(res.project.id).toBe('project-1');
    expect(res.project.name).toBe('Untitled Project');
    expect(res.project.bpm).toBe(240);
    expect(res.project.masterGain).toBe(0);
    expect(res.project.key).toEqual({ root: 'C', scale: 'minor' });
    expect(res.project.loopBars).toBe(1);
    expect(res.project.grid).toBe('1/16');

    const frame = res.project.frames[0];
    expect(frame.cells).toHaveLength(MAX_STEPS_PER_FRAME);
    expect(frame.cells![0].length).toBe(MAX_STEPS_PER_FRAME);
    expect(frame.cells![MAX_STEPS_PER_FRAME - 1].length).toBe(1);
    expect(frame.params.sound).toBe('sawtooth');
    expect(frame.params.lpf).toBe(defaults.lpf);
    expect(frame.transforms.rev).toBe(true);
    expect(frame.pitchInput).toBe('degrees');
    expect(frame.key).toEqual({ mode: 'follow' });

    expect(res.project.snapshots).toHaveLength(1);
    expect(res.project.snapshots[0].bpm).toBe(40);
    expect(res.project.snapshots[0].loopBars).toBe(4);
    expect(res.project.snapshots[0].grid).toBe('1/8T');
    expect(res.project.snapshots[0].frames[0].cells![0].length).toBe(1);
  });

  it('validateProject rejects invalid top-level and frame structures', () => {
    expect(validateProject(null).ok).toBe(false);
    expect(validateProject([]).ok).toBe(false);
    expect(validateProject({ id: 'p', name: 'P', frames: [] }).ok).toBe(false);
    expect(
      validateProject({
        frames: [{ id: 'f1', name: 'X', role: 'invalid_role', cells: [] }],
      }).ok,
    ).toBe(false);
    expect(
      validateProject({
        frames: [{ id: 'f1', name: 'Drums', role: 'drums' }],
      }).ok,
    ).toBe(false);
    expect(
      validateProject({
        frames: [{ id: 'f1', name: 'Lead', role: 'lead' }],
      }).ok,
    ).toBe(false);
  });

  it('preserves explicit empty-string bank ("Dirt Default") overrides on lanes and frame sources across validation', () => {
    const res = validateProject({
      schemaVersion: 3,
      id: 'p_bank',
      name: 'Bank Override Test',
      bpm: 130,
      masterGain: 0.9,
      key: { root: 'C', scale: 'minor' },
      loopBars: 1,
      grid: '1/16',
      frames: [
        {
          id: 'f_drums',
          name: 'Drums',
          color: 'var(--frame-color-0)',
          role: 'drums',
          muted: false,
          solo: false,
          source: { sound: 'bd', bank: 'RolandTR909' },
          params: createDefaultParams({ bank: 'RolandTR909' }),
          transforms: createDefaultTransforms(),
          pitchInput: 'none',
          key: { mode: 'free' },
          octave: 3,
          lanes: [
            {
              id: 'l_amen',
              sound: 'amen',
              bank: '',
              cells: [{ id: 'c1', notes: ['amen'], length: 1, active: true }],
            },
          ],
          rawMini: '',
          useRawMini: false,
          customCode: '',
        },
        {
          id: 'f_sampler',
          name: 'Amen',
          color: 'var(--frame-color-1)',
          role: 'sampler',
          muted: false,
          solo: false,
          source: { sound: 'amen', bank: '' },
          params: createDefaultParams({ sound: 'amen', bank: 'RolandTR909' }),
          transforms: createDefaultTransforms(),
          pitchInput: 'none',
          key: { mode: 'free' },
          octave: 3,
          cells: [{ id: 'c2', notes: ['amen'], length: 1, active: true }],
          rawMini: '',
          useRawMini: false,
          customCode: '',
        },
      ],
      snapshots: [],
      activeSnapshotId: null,
      customCodeOverride: null,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.project.frames[0].lanes![0].bank).toBe('');
    expect(res.project.frames[1].source.bank).toBe('');
  });

  it('sanitizes and preserves arp, sampler, and texture configs across v3 validation', () => {
    const base = makeMinimalV3Project();
    const res = validateProject({
      ...base,
      frames: [
        {
          ...base.frames[0],
          id: 'f_arp',
          role: 'arp',
          lanes: undefined,
          cells: [{ id: 'c1', notes: ['Cm'], length: 4, active: true }],
          arp: { enabled: true, mode: 'converge', rate: 2, octaves: 3, gate: 0.75 },
        },
        {
          ...base.frames[0],
          id: 'f_sampler',
          role: 'sampler',
          lanes: undefined,
          cells: [{ id: 'c2', notes: ['0'], length: 2, active: true }],
          sampler: { mode: 'splice', sliceCount: 16, loopAt: 2, fit: true },
        },
        {
          ...base.frames[0],
          id: 'f_texture',
          role: 'texture',
          lanes: undefined,
          cells: [{ id: 'c3', notes: ['white'], length: 4, active: true }],
          texture: { filterMode: 'hpf', movementCycles: 8 },
        },
        {
          ...base.frames[0],
          id: 'f_invalid_p6',
          role: 'arp',
          lanes: undefined,
          cells: [{ id: 'c4', notes: ['Cm'], length: 4, active: true }],
          arp: { enabled: 'yes', mode: 'bogus', rate: 99, octaves: 5, gate: -1 },
          sampler: { mode: 'invalid', sliceCount: 999, loopAt: 3, fit: 'true' },
          texture: { filterMode: 'invalid', movementCycles: 0 },
        },
      ],
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.project.frames[0].arp).toEqual({
      enabled: true,
      mode: 'converge',
      rate: 2,
      octaves: 3,
      gate: 0.75,
    });
    expect(res.project.frames[1].sampler).toEqual({
      mode: 'splice',
      sliceCount: 16,
      loopAt: 2,
      fit: true,
    });
    expect(res.project.frames[2].texture).toEqual({
      filterMode: 'hpf',
      movementCycles: 8,
    });
    expect(res.project.frames[3].arp).toEqual({
      enabled: true,
      mode: 'up',
      rate: 8,
      octaves: 3,
      gate: 0.05,
    });
    expect(res.project.frames[3].sampler).toEqual({
      mode: 'slice',
      sliceCount: 32,
      loopAt: null,
      fit: false,
    });
    expect(res.project.frames[3].texture).toEqual({
      filterMode: 'lpf',
      movementCycles: 0.25,
    });
  });
});
