import { createDefaultParams, createDefaultTransforms } from '../data/soundCatalog';
import type {
  EveryAction,
  ModConfig,
  ModTarget,
  ModWave,
  Snapshot,
  Role,
  SometimesAction,
  StepItem,
  StudioProject,
  Frame,
  FrameParams,
  TransformConfig,
} from '../types/studio';

export const CURRENT_SCHEMA_VERSION = 2;
export const PROJECT_STORAGE_KEY = 'strudel_studio_project_v2';

export type ProjectStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export type ValidationResult =
  | { ok: true; project: StudioProject }
  | { ok: false; error: string };

export type MigrationResult =
  | { ok: true; project: StudioProject; migratedFrom: number }
  | { ok: false; error: string };

const VALID_ROLES: ReadonlySet<Role> = new Set([
  'drum',
  'scale',
  'note',
  'chord',
  'custom',
]);

const VALID_MOD_TARGETS: ReadonlySet<ModTarget> = new Set([
  'lpf',
  'hpf',
  'pan',
  'fm',
  'gain',
  'detune',
  'speed',
]);

const VALID_MOD_WAVES: ReadonlySet<ModWave> = new Set([
  'sine',
  'saw',
  'tri',
  'square',
  'perlin',
  'rand',
]);

const VALID_VOWELS: ReadonlySet<FrameParams['vowel']> = new Set([
  '',
  'a',
  'e',
  'i',
  'o',
  'u',
]);

const VALID_EVERY_ACTIONS: ReadonlySet<EveryAction> = new Set([
  'fast2',
  'slow2',
  'rev',
  'crush4',
  'juxRev',
  'add7',
  'add12',
  'degrade',
]);

const VALID_SOMETIMES_ACTIONS: ReadonlySet<SometimesAction> = new Set([
  'fast2',
  'rev',
  'add12',
  'crush4',
]);

const VALID_OFF_TIMES: ReadonlySet<TransformConfig['off']['time']> = new Set([
  '1/16',
  '1/8',
  '3/16',
  '1/4',
]);

const DEFAULT_FRAME_COLOR = 'var(--frame-color-0)';
const MIN_BPM = 40;
const MAX_BPM = 240;
const DEFAULT_BPM = 120;
const MIN_MASTER_GAIN = 0;
const MAX_MASTER_GAIN = 1.5;
const DEFAULT_MASTER_GAIN = 1;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sanitizeBpm(value: unknown): number {
  return isFiniteNumber(value) ? clamp(value, MIN_BPM, MAX_BPM) : DEFAULT_BPM;
}

function sanitizeMasterGain(value: unknown): number {
  return isFiniteNumber(value)
    ? clamp(value, MIN_MASTER_GAIN, MAX_MASTER_GAIN)
    : DEFAULT_MASTER_GAIN;
}

function sanitizeNonEmptyString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim().length > 0 ? value : fallback;
}

function sanitizeNullableNumber(value: unknown, fallback: number | null): number | null {
  if (value === null) return null;
  return isFiniteNumber(value) ? value : fallback;
}

function sanitizeMods(rawMods: unknown): Partial<Record<ModTarget, ModConfig>> {
  if (!isPlainObject(rawMods)) return {};
  const result: Partial<Record<ModTarget, ModConfig>> = {};
  for (const [key, val] of Object.entries(rawMods)) {
    if (!VALID_MOD_TARGETS.has(key as ModTarget) || !isPlainObject(val)) continue;
    if (
      typeof val.enabled === 'boolean' &&
      typeof val.wave === 'string' &&
      VALID_MOD_WAVES.has(val.wave as ModWave) &&
      isFiniteNumber(val.min) &&
      isFiniteNumber(val.max) &&
      isFiniteNumber(val.cycles)
    ) {
      result[key as ModTarget] = {
        enabled: val.enabled,
        wave: val.wave as ModWave,
        min: val.min,
        max: val.max,
        cycles: val.cycles,
      };
    }
  }
  return result;
}

function sanitizeFrameParams(raw: unknown): FrameParams {
  const defaults = createDefaultParams();
  if (!isPlainObject(raw)) return defaults;

  const vowel =
    typeof raw.vowel === 'string' && VALID_VOWELS.has(raw.vowel as FrameParams['vowel'])
      ? (raw.vowel as FrameParams['vowel'])
      : defaults.vowel;

  return createDefaultParams({
    sound: typeof raw.sound === 'string' ? raw.sound : defaults.sound,
    bank: typeof raw.bank === 'string' ? raw.bank : defaults.bank,
    noteOctave: isFiniteNumber(raw.noteOctave) ? raw.noteOctave : defaults.noteOctave,
    detune: isFiniteNumber(raw.detune) ? raw.detune : defaults.detune,
    fm: isFiniteNumber(raw.fm) ? raw.fm : defaults.fm,
    fmh: isFiniteNumber(raw.fmh) ? raw.fmh : defaults.fmh,
    speed: isFiniteNumber(raw.speed) ? raw.speed : defaults.speed,
    cut: sanitizeNullableNumber(raw.cut, defaults.cut),
    clip: isFiniteNumber(raw.clip) ? raw.clip : defaults.clip,

    gain: isFiniteNumber(raw.gain) ? raw.gain : defaults.gain,
    pan: isFiniteNumber(raw.pan) ? raw.pan : defaults.pan,
    attack: isFiniteNumber(raw.attack) ? raw.attack : defaults.attack,
    decay: isFiniteNumber(raw.decay) ? raw.decay : defaults.decay,
    sustain: isFiniteNumber(raw.sustain) ? raw.sustain : defaults.sustain,
    release: isFiniteNumber(raw.release) ? raw.release : defaults.release,

    lpf: isFiniteNumber(raw.lpf) ? raw.lpf : defaults.lpf,
    lpq: isFiniteNumber(raw.lpq) ? raw.lpq : defaults.lpq,
    hpf: isFiniteNumber(raw.hpf) ? raw.hpf : defaults.hpf,
    hpq: isFiniteNumber(raw.hpq) ? raw.hpq : defaults.hpq,
    bpf: sanitizeNullableNumber(raw.bpf, defaults.bpf),
    lpenv: isFiniteNumber(raw.lpenv) ? raw.lpenv : defaults.lpenv,
    lpa: isFiniteNumber(raw.lpa) ? raw.lpa : defaults.lpa,
    lpd: isFiniteNumber(raw.lpd) ? raw.lpd : defaults.lpd,
    vowel,

    crush: sanitizeNullableNumber(raw.crush, defaults.crush),
    coarse: sanitizeNullableNumber(raw.coarse, defaults.coarse),
    shape: isFiniteNumber(raw.shape) ? raw.shape : defaults.shape,
    distort: isFiniteNumber(raw.distort) ? raw.distort : defaults.distort,

    room: isFiniteNumber(raw.room) ? raw.room : defaults.room,
    size: isFiniteNumber(raw.size) ? raw.size : defaults.size,
    delay: isFiniteNumber(raw.delay) ? raw.delay : defaults.delay,
    delayTime: isFiniteNumber(raw.delayTime) ? raw.delayTime : defaults.delayTime,
    delayFeedback: isFiniteNumber(raw.delayFeedback)
      ? raw.delayFeedback
      : defaults.delayFeedback,
    orbit: isFiniteNumber(raw.orbit) ? raw.orbit : defaults.orbit,
    juxRev: typeof raw.juxRev === 'boolean' ? raw.juxRev : defaults.juxRev,

    mods: sanitizeMods(raw.mods),
  });
}

function sanitizeTransforms(raw: unknown): TransformConfig {
  const defaults = createDefaultTransforms();
  if (!isPlainObject(raw)) return defaults;

  const rawEuclid = isPlainObject(raw.euclid) ? raw.euclid : {};
  const rawEvery = isPlainObject(raw.every) ? raw.every : {};
  const rawSometimes = isPlainObject(raw.sometimes) ? raw.sometimes : {};
  const rawOff = isPlainObject(raw.off) ? raw.off : {};

  return createDefaultTransforms({
    fast: isFiniteNumber(raw.fast) ? raw.fast : defaults.fast,
    slow: isFiniteNumber(raw.slow) ? raw.slow : defaults.slow,
    rev: typeof raw.rev === 'boolean' ? raw.rev : defaults.rev,
    palindrome:
      typeof raw.palindrome === 'boolean' ? raw.palindrome : defaults.palindrome,
    degradeBy: isFiniteNumber(raw.degradeBy) ? raw.degradeBy : defaults.degradeBy,
    earlyLate: isFiniteNumber(raw.earlyLate) ? raw.earlyLate : defaults.earlyLate,
    euclid: {
      enabled:
        typeof rawEuclid.enabled === 'boolean'
          ? rawEuclid.enabled
          : defaults.euclid.enabled,
      sound:
        typeof rawEuclid.sound === 'string' ? rawEuclid.sound : defaults.euclid.sound,
      pulses: isFiniteNumber(rawEuclid.pulses)
        ? rawEuclid.pulses
        : defaults.euclid.pulses,
      steps: isFiniteNumber(rawEuclid.steps)
        ? rawEuclid.steps
        : defaults.euclid.steps,
      offset: isFiniteNumber(rawEuclid.offset)
        ? rawEuclid.offset
        : defaults.euclid.offset,
    },
    every: {
      enabled:
        typeof rawEvery.enabled === 'boolean'
          ? rawEvery.enabled
          : defaults.every.enabled,
      cycles: isFiniteNumber(rawEvery.cycles)
        ? rawEvery.cycles
        : defaults.every.cycles,
      action:
        typeof rawEvery.action === 'string' &&
        VALID_EVERY_ACTIONS.has(rawEvery.action as EveryAction)
          ? (rawEvery.action as EveryAction)
          : defaults.every.action,
    },
    sometimes: {
      enabled:
        typeof rawSometimes.enabled === 'boolean'
          ? rawSometimes.enabled
          : defaults.sometimes.enabled,
      prob: isFiniteNumber(rawSometimes.prob)
        ? rawSometimes.prob
        : defaults.sometimes.prob,
      action:
        typeof rawSometimes.action === 'string' &&
        VALID_SOMETIMES_ACTIONS.has(rawSometimes.action as SometimesAction)
          ? (rawSometimes.action as SometimesAction)
          : defaults.sometimes.action,
    },
    off: {
      enabled:
        typeof rawOff.enabled === 'boolean' ? rawOff.enabled : defaults.off.enabled,
      time:
        typeof rawOff.time === 'string' &&
        VALID_OFF_TIMES.has(rawOff.time as TransformConfig['off']['time'])
          ? (rawOff.time as TransformConfig['off']['time'])
          : defaults.off.time,
      semitones: isFiniteNumber(rawOff.semitones)
        ? rawOff.semitones
        : defaults.off.semitones,
    },
  });
}

function sanitizeStep(
  raw: unknown,
  frameIndex: number,
  stepIndex: number
): { ok: true; step: StepItem } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return {
      ok: false,
      error: `Invalid step at frame ${frameIndex}, step ${stepIndex}: expected an object.`,
    };
  }
  if (typeof raw.value !== 'string') {
    return {
      ok: false,
      error: `Invalid step at frame ${frameIndex}, step ${stepIndex}: missing string value.`,
    };
  }

  const step: StepItem = {
    id:
      typeof raw.id === 'string' && raw.id.length > 0
        ? raw.id
        : `step_${frameIndex}_${stepIndex}`,
    value: raw.value,
    active: typeof raw.active === 'boolean' ? raw.active : true,
  };

  if (isFiniteNumber(raw.variant)) step.variant = raw.variant;
  if (isFiniteNumber(raw.subdiv)) step.subdiv = raw.subdiv;
  if (isFiniteNumber(raw.probability)) step.probability = raw.probability;
  if (Array.isArray(raw.altValues)) {
    const alts = raw.altValues.filter((v): v is string => typeof v === 'string');
    if (alts.length > 0) step.altValues = alts;
  }

  return { ok: true, step };
}

function validateFrame(
  raw: unknown,
  frameIndex: number
): { ok: true; frame: Frame } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return {
      ok: false,
      error: `Invalid frame at index ${frameIndex}: expected an object.`,
    };
  }
  if (typeof raw.id !== 'string' || raw.id.length === 0) {
    return {
      ok: false,
      error: `Invalid frame at index ${frameIndex}: missing string id.`,
    };
  }
  if (typeof raw.name !== 'string') {
    return {
      ok: false,
      error: `Invalid frame at index ${frameIndex}: missing string name.`,
    };
  }
  const rawRole = raw.role ?? raw.mode;
  if (typeof rawRole !== 'string' || !VALID_ROLES.has(rawRole as Role)) {
    return {
      ok: false,
      error: `Invalid frame at index ${frameIndex}: unsupported role/mode "${String(rawRole)}".`,
    };
  }
  if (!Array.isArray(raw.steps)) {
    return {
      ok: false,
      error: `Invalid frame at index ${frameIndex}: steps must be an array.`,
    };
  }

  const steps: StepItem[] = [];
  for (let j = 0; j < raw.steps.length; j += 1) {
    const stepRes = sanitizeStep(raw.steps[j], frameIndex, j);
    if (!stepRes.ok) return stepRes;
    steps.push(stepRes.step);
  }

  return {
    ok: true,
    frame: {
      id: raw.id,
      name: raw.name,
      color:
        typeof raw.color === 'string' && raw.color.length > 0
          ? raw.color
          : DEFAULT_FRAME_COLOR,
      role: rawRole as Role,
      muted: typeof raw.muted === 'boolean' ? raw.muted : false,
      solo: typeof raw.solo === 'boolean' ? raw.solo : false,
      steps,
      rawMini: typeof raw.rawMini === 'string' ? raw.rawMini : '',
      useRawMini: typeof raw.useRawMini === 'boolean' ? raw.useRawMini : false,
      customCode: typeof raw.customCode === 'string' ? raw.customCode : '',
      params: sanitizeFrameParams(raw.params),
      transforms: sanitizeTransforms(raw.transforms),
    },
  };
}

function sanitizeSnapshots(rawSnapshots: unknown): Snapshot[] {
  if (!Array.isArray(rawSnapshots)) return [];
  const snapshots: Snapshot[] = [];

  for (const rawSnapshot of rawSnapshots) {
    if (!isPlainObject(rawSnapshot)) continue;
    if (typeof rawSnapshot.id !== 'string' || rawSnapshot.id.length === 0) continue;
    if (typeof rawSnapshot.name !== 'string') continue;
    const rawFrames = rawSnapshot.frames ?? rawSnapshot.tracks;
    if (!Array.isArray(rawFrames) || rawFrames.length === 0) continue;

    const frames: Frame[] = [];
    let allFramesValid = true;
    for (let i = 0; i < rawFrames.length; i += 1) {
      const frameRes = validateFrame(rawFrames[i], i);
      if (!frameRes.ok) {
        allFramesValid = false;
        break;
      }
      frames.push(frameRes.frame);
    }

    if (!allFramesValid) continue;

    snapshots.push({
      id: rawSnapshot.id,
      name: rawSnapshot.name,
      color:
        typeof rawSnapshot.color === 'string' && rawSnapshot.color.length > 0
          ? rawSnapshot.color
          : DEFAULT_FRAME_COLOR,
      bpm: sanitizeBpm(rawSnapshot.bpm),
      scaleRoot: sanitizeNonEmptyString(rawSnapshot.scaleRoot, 'C'),
      scaleType: sanitizeNonEmptyString(rawSnapshot.scaleType, 'minor'),
      frames,
    });
  }

  return snapshots;
}

/**
 * Validates and normalizes an unknown input into a well-formed v2 StudioProject.
 * Supports backward-compatibility with legacy { tracks, scenes, activeSceneId }.
 */
export function validateProject(input: unknown): ValidationResult {
  if (!isPlainObject(input)) {
    return { ok: false, error: 'Invalid project data: expected an object.' };
  }

  const rawFrames = input.frames ?? input.tracks;
  if (!Array.isArray(rawFrames) || rawFrames.length === 0) {
    return { ok: false, error: 'Project must contain at least one frame/track.' };
  }

  const frames: Frame[] = [];
  for (let i = 0; i < rawFrames.length; i += 1) {
    const frameRes = validateFrame(rawFrames[i], i);
    if (!frameRes.ok) {
      return frameRes;
    }
    frames.push(frameRes.frame);
  }

  const rawSnapshots = input.snapshots ?? input.scenes;
  const rawActiveSnapshotId = input.activeSnapshotId ?? input.activeSceneId;

  return {
    ok: true,
    project: {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: sanitizeNonEmptyString(input.id, 'project-1'),
      name: sanitizeNonEmptyString(input.name, 'Untitled Project'),
      bpm: sanitizeBpm(input.bpm),
      scaleRoot: sanitizeNonEmptyString(input.scaleRoot, 'C'),
      scaleType: sanitizeNonEmptyString(input.scaleType, 'minor'),
      masterGain: sanitizeMasterGain(input.masterGain),
      frames,
      snapshots: sanitizeSnapshots(rawSnapshots),
      activeSnapshotId: typeof rawActiveSnapshotId === 'string' ? rawActiveSnapshotId : null,
      customCodeOverride:
        typeof input.customCodeOverride === 'string' ? input.customCodeOverride : null,
    },
  };
}

function migrateV1ToV2(raw: Record<string, unknown>): Record<string, unknown> {
  return {
    ...raw,
    schemaVersion: 2,
  };
}

function migrateV2Baseline(raw: Record<string, unknown>): Record<string, unknown> {
  return {
    ...raw,
    schemaVersion: CURRENT_SCHEMA_VERSION,
  };
}

/**
 * Validates the schemaVersion of an unknown project payload and runs sequential
 * migrations up to CURRENT_SCHEMA_VERSION before final structural validation.
 */
export function migrateProject(input: unknown): MigrationResult {
  if (!isPlainObject(input)) {
    return { ok: false, error: 'Invalid project data: expected an object.' };
  }

  const rawVersion = input.schemaVersion === undefined ? 2 : input.schemaVersion;
  if (typeof rawVersion !== 'number' || !Number.isInteger(rawVersion) || rawVersion < 1) {
    return { ok: false, error: 'Invalid project schemaVersion.' };
  }

  if (rawVersion > CURRENT_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Unsupported project version v${rawVersion} (max supported v${CURRENT_SCHEMA_VERSION}).`,
    };
  }

  let working: Record<string, unknown> = { ...input };

  if (rawVersion === 1) {
    working = migrateV1ToV2(working);
  }
  if (rawVersion <= 2) {
    working = migrateV2Baseline(working);
  }

  const validated = validateProject(working);
  if (!validated.ok) {
    return validated;
  }

  return {
    ok: true,
    project: validated.project,
    migratedFrom: rawVersion,
  };
}

function resolveStorage(storage?: ProjectStorage): ProjectStorage | undefined {
  if (storage !== undefined) return storage;
  try {
    return typeof window !== 'undefined' ? window.localStorage : undefined;
  } catch {
    return undefined;
  }
}

function cloneFallback(fallback: StudioProject): StudioProject {
  const cloned = JSON.parse(JSON.stringify(fallback)) as StudioProject;
  return {
    ...cloned,
    schemaVersion: CURRENT_SCHEMA_VERSION,
  };
}

/**
 * Loads the persisted project from storage, migrating and validating it,
 * or returns a deep clone of `fallback` stamped with CURRENT_SCHEMA_VERSION.
 */
export function loadStoredProject(
  fallback: StudioProject,
  storage?: ProjectStorage
): StudioProject {
  const target = resolveStorage(storage);
  if (!target) return cloneFallback(fallback);

  try {
    const raw = target.getItem(PROJECT_STORAGE_KEY);
    if (!raw) return cloneFallback(fallback);
    const parsed: unknown = JSON.parse(raw);
    const result = migrateProject(parsed);
    return result.ok ? result.project : cloneFallback(fallback);
  } catch {
    return cloneFallback(fallback);
  }
}

/**
 * Persists a StudioProject stamped with CURRENT_SCHEMA_VERSION, ignoring
 * storage quota or security errors.
 */
export function saveStoredProject(
  project: StudioProject,
  storage?: ProjectStorage
): void {
  const target = resolveStorage(storage);
  if (!target) return;

  try {
    target.setItem(
      PROJECT_STORAGE_KEY,
      JSON.stringify({
        ...project,
        schemaVersion: CURRENT_SCHEMA_VERSION,
      })
    );
  } catch {
    // Ignore storage quota or security errors.
  }
}

/**
 * Parses a JSON-encoded project import string and runs the migration/validation pipeline.
 */
export function parseImportedProject(rawJson: string): MigrationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Invalid JSON: unable to parse project data.' };
  }
  return migrateProject(parsed);
}
