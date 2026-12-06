import { describe, expect, it } from 'vitest';
import { createFactoryProjects } from '../../data/factoryProjects';
import { createDefaultParams, createDefaultTransforms } from '../../data/soundCatalog';
import { compileProject } from '../../engine/compiler';
import type { StudioProject } from '../../types/studio';
import {
  CURRENT_SCHEMA_VERSION,
  PROJECT_STORAGE_KEY,
  loadStoredProject,
  migrateProject,
  parseImportedProject,
  saveStoredProject,
  validateProject,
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

function makeMinimalValidProject(): StudioProject {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: 'proj-test',
    name: 'Test Project',
    bpm: 128,
    scaleRoot: 'A',
    scaleType: 'minor',
    masterGain: 0.9,
    frames: [
      {
        id: 'trk-1',
        name: 'Kick',
        color: '#22d3ee',
        role: 'drum',
        muted: false,
        solo: false,
        steps: [
          {
            id: 'st-1',
            value: 'bd',
            active: true,
            variant: 2,
            subdiv: 2,
            probability: 0.85,
            altValues: ['bd', 'sd'],
          },
          { id: 'st-2', value: '~', active: false },
        ],
        rawMini: 'bd ~',
        useRawMini: false,
        customCode: '',
        params: createDefaultParams({
          sound: 'bd',
          gain: 0.8,
          mods: {
            lpf: {
              enabled: true,
              wave: 'sine',
              min: 400,
              max: 4000,
              cycles: 4,
            },
          },
        }),
        transforms: createDefaultTransforms({
          fast: 2,
          rev: true,
        }),
      },
    ],
    snapshots: [
      {
        id: 'sc-1',
        name: 'Intro',
        color: '#f97316',
        bpm: 128,
        scaleRoot: 'A',
        scaleType: 'minor',
        frames: [
          {
            id: 'trk-1',
            name: 'Kick',
            color: '#22d3ee',
            role: 'drum',
            muted: false,
            solo: false,
            steps: [{ id: 'st-1', value: 'bd', active: true }],
            rawMini: '',
            useRawMini: false,
            customCode: '',
            params: createDefaultParams(),
            transforms: createDefaultTransforms(),
          },
        ],
      },
    ],
    activeSnapshotId: 'sc-1',
    customCodeOverride: '// custom override',
  };
}

describe('projectSchema', () => {
  it('migrates a legacy v2 project without schemaVersion cleanly', () => {
    const legacy = makeMinimalValidProject();
    delete legacy.schemaVersion;

    const res = migrateProject(legacy);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.migratedFrom).toBe(2);
    expect(res.project.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(res.project.id).toBe('proj-test');
    expect(res.project.name).toBe('Test Project');
  });

  it('validates an explicit v2 project and preserves all fields', () => {
    const project = makeMinimalValidProject();
    const res = validateProject(project);

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.project).toEqual(project);
  });

  it('backfills partial params and nested transforms cleanly without undefined fields', () => {
    const raw = {
      schemaVersion: 2,
      id: 'partial-proj',
      name: 'Partial',
      bpm: 120,
      scaleRoot: 'C',
      scaleType: 'minor',
      masterGain: 1,
      frames: [
        {
          id: 'trk-partial',
          name: 'Synth',
          role: 'scale',
          steps: [{ value: '0' }, { id: 's2', value: '2', active: false }],
          params: {
            sound: 'sawtooth',
            lpf: undefined,
            mods: {
              pan: { enabled: true, wave: 'tri', min: 0.2, max: 0.8, cycles: 2 },
              lpf: { enabled: 'bad' },
            },
          },
          transforms: {
            rev: true,
            euclid: { enabled: true, pulses: 3 },
            every: { enabled: true },
            sometimes: { prob: 0.5 },
            off: { enabled: true },
          },
        },
      ],
    };

    const res = validateProject(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const frame = res.project.frames[0];
    const defaultParams = createDefaultParams();
    const defaultTransforms = createDefaultTransforms();

    expect(frame.steps[0]).toEqual({
      id: 'step_0_0',
      value: '0',
      active: true,
    });
    expect(frame.steps[1]).toEqual({
      id: 's2',
      value: '2',
      active: false,
    });

    expect(frame.params.sound).toBe('sawtooth');
    expect(frame.params.lpf).toBe(defaultParams.lpf);
    expect(frame.params.gain).toBe(defaultParams.gain);
    expect(frame.params.mods).toEqual({
      pan: { enabled: true, wave: 'tri', min: 0.2, max: 0.8, cycles: 2 },
    });

    expect(frame.transforms.rev).toBe(true);
    expect(frame.transforms.euclid).toEqual({
      ...defaultTransforms.euclid,
      enabled: true,
      pulses: 3,
    });
    expect(frame.transforms.every).toEqual({
      ...defaultTransforms.every,
      enabled: true,
    });
    expect(frame.transforms.sometimes).toEqual({
      ...defaultTransforms.sometimes,
      prob: 0.5,
    });
    expect(frame.transforms.off).toEqual({
      ...defaultTransforms.off,
      enabled: true,
    });
    expect(res.project.snapshots).toEqual([]);
    expect(res.project.activeSnapshotId).toBeNull();
    expect(res.project.customCodeOverride).toBeNull();
  });

  it('sanitizes out-of-range bpm, masterGain, fallback strings, and invalid snapshot entries', () => {
    const raw = {
      id: '',
      name: 123,
      bpm: 999,
      masterGain: -2,
      scaleRoot: '',
      scaleType: null,
      frames: [
        {
          id: 't1',
          name: 'Kick',
          role: 'drum',
          steps: [{ value: 'bd' }],
        },
      ],
      snapshots: [
        null,
        { id: 'bad-scene', name: 'Bad', frames: 'not-array' },
        {
          id: 'bad-track-scene',
          name: 'BadFrame',
          frames: [{ id: 't1', name: 'x', role: 'invalid', steps: [] }],
        },
        {
          id: 'good-scene',
          name: 'Good',
          bpm: 10,
          frames: [{ id: 't1', name: 'Kick', role: 'drum', steps: [{ value: 'bd' }] }],
        },
      ],
    };

    const res = validateProject(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.project.id).toBe('project-1');
    expect(res.project.name).toBe('Untitled Project');
    expect(res.project.bpm).toBe(240);
    expect(res.project.masterGain).toBe(0);
    expect(res.project.scaleRoot).toBe('C');
    expect(res.project.scaleType).toBe('minor');
    expect(res.project.snapshots).toHaveLength(1);
    expect(res.project.snapshots[0].id).toBe('good-scene');
    expect(res.project.snapshots[0].bpm).toBe(40);
  });

  it('migrates legacy { tracks, scenes, activeSceneId } JSON cleanly to { frames, snapshots, activeSnapshotId }', () => {
    const legacyJson = {
      schemaVersion: 2,
      id: 'legacy-proj',
      name: 'Legacy Beat',
      bpm: 124,
      scaleRoot: 'D',
      scaleType: 'dorian',
      masterGain: 0.95,
      tracks: [
        {
          id: 'trk-legacy-1',
          name: 'Drums',
          color: '#22d3ee',
          mode: 'drum',
          muted: false,
          solo: false,
          steps: [{ id: 's1', value: 'bd', active: true }],
          params: { bank: 'RolandTR909', gain: 0.8 },
        },
      ],
      scenes: [
        {
          id: 'sc-legacy-1',
          name: '1 · Intro',
          color: '#f97316',
          bpm: 124,
          scaleRoot: 'D',
          scaleType: 'dorian',
          tracks: [
            {
              id: 'trk-legacy-1',
              name: 'Drums',
              color: '#22d3ee',
              mode: 'drum',
              muted: true,
              solo: false,
              steps: [{ id: 's1', value: 'bd', active: true }],
            },
          ],
        },
      ],
      activeSceneId: 'sc-legacy-1',
      customCodeOverride: null,
    };

    const res = parseImportedProject(JSON.stringify(legacyJson));
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.project.frames).toHaveLength(1);
    expect(res.project.frames[0].id).toBe('trk-legacy-1');
    expect(res.project.frames[0].role).toBe('drum');
    expect(res.project.frames[0].params.bank).toBe('RolandTR909');
    expect(res.project.snapshots).toHaveLength(1);
    expect(res.project.snapshots[0].id).toBe('sc-legacy-1');
    expect(res.project.snapshots[0].frames).toHaveLength(1);
    expect(res.project.snapshots[0].frames[0].role).toBe('drum');
    expect(res.project.snapshots[0].frames[0].muted).toBe(true);
    expect(res.project.activeSnapshotId).toBe('sc-legacy-1');
    expect('tracks' in res.project).toBe(false);
    expect('scenes' in res.project).toBe(false);
    expect('activeSceneId' in res.project).toBe(false);
  });

  it('rejects future schemaVersion with a clear error', () => {
    const project = { ...makeMinimalValidProject(), schemaVersion: 99 };
    const res = migrateProject(project);

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain('Unsupported project version v99');
  });

  it('rejects invalid schemaVersion values', () => {
    for (const badVersion of [0, -1, 1.5, '2', null]) {
      const res = migrateProject({ ...makeMinimalValidProject(), schemaVersion: badVersion });
      expect(res.ok).toBe(false);
    }
  });

  it('rejects corrupt JSON, non-object input, empty tracks, invalid mode, and invalid steps', () => {
    expect(parseImportedProject('{not valid json').ok).toBe(false);
    expect(validateProject(null).ok).toBe(false);
    expect(validateProject([]).ok).toBe(false);
    expect(validateProject('hello').ok).toBe(false);
    expect(migrateProject(null).ok).toBe(false);

    expect(
      validateProject({
        id: 'p1',
        name: 'Empty',
        tracks: [],
      }).ok
    ).toBe(false);

    expect(
      validateProject({
        id: 'p1',
        name: 'BadMode',
        tracks: [{ id: 't1', name: 'T1', mode: 'bogus', steps: [] }],
      }).ok
    ).toBe(false);

    expect(
      validateProject({
        id: 'p1',
        name: 'BadStepObj',
        tracks: [{ id: 't1', name: 'T1', mode: 'drum', steps: ['bd'] }],
      }).ok
    ).toBe(false);

    expect(
      validateProject({
        id: 'p1',
        name: 'BadStepVal',
        tracks: [{ id: 't1', name: 'T1', mode: 'drum', steps: [{ id: 's1' }] }],
      }).ok
    ).toBe(false);
  });

  it('falls back to a cloned fallback on corrupt storage and round-trips save/load cleanly', () => {
    const fallback = makeMinimalValidProject();
    delete fallback.schemaVersion;

    const corruptStorage = createMemoryStorage({
      [PROJECT_STORAGE_KEY]: '{corrupt',
    });
    const loadedFromCorrupt = loadStoredProject(fallback, corruptStorage);
    expect(loadedFromCorrupt.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(loadedFromCorrupt.id).toBe(fallback.id);
    expect(loadedFromCorrupt).not.toBe(fallback);
    loadedFromCorrupt.frames[0].name = 'Mutated';
    expect(fallback.frames[0].name).toBe('Kick');

    const storage = createMemoryStorage();
    const toSave = makeMinimalValidProject();
    saveStoredProject(toSave, storage);

    const rawSaved = storage.store.get(PROJECT_STORAGE_KEY);
    expect(rawSaved).toBeDefined();
    expect(JSON.parse(rawSaved!).schemaVersion).toBe(CURRENT_SCHEMA_VERSION);

    const roundTripped = loadStoredProject(fallback, storage);
    expect(roundTripped).toEqual(toSave);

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
    expect(() => saveStoredProject(toSave, throwingStorage)).not.toThrow();
    expect(loadStoredProject(fallback, throwingStorage).id).toBe(fallback.id);
  });

  it('parses valid imported JSON via parseImportedProject', () => {
    const legacy = makeMinimalValidProject();
    delete legacy.schemaVersion;

    const res = parseImportedProject(JSON.stringify(legacy));
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.migratedFrom).toBe(2);
    expect(res.project.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
  });

  it('migrates all 6 factory projects losslessly so compiled output is identical', () => {
    const factories = createFactoryProjects();
    expect(factories).toHaveLength(6);

    for (const original of factories) {
      const migrated = migrateProject(JSON.parse(JSON.stringify(original)));
      expect(migrated.ok).toBe(true);
      if (!migrated.ok) continue;

      expect(migrated.migratedFrom).toBe(2);
      expect(migrated.project.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
      expect(compileProject(migrated.project)).toBe(compileProject(original));
    }
  });
});
