import { createDefaultParams, createDefaultTransforms } from '../data/soundCatalog';
import {
  ALL_V3_ROLES,
  GRID_RESOLUTIONS,
  LOOP_BAR_OPTIONS,
  defaultKeyModeForRole,
  defaultPitchInputForRole,
  isLaneRole,
  makeEmptyCell,
  makeLane,
} from '../engine/frameHelpers';
import {
  MAX_STEPS_PER_FRAME,
  type Cell,
  type EveryAction,
  type Frame,
  type FrameKeyConfig,
  type FrameKeyMode,
  type FrameParams,
  type FrameSource,
  type GridResolution,
  type Lane,
  type LoopBars,
  type ModConfig,
  type ModTarget,
  type ModWave,
  type PitchInputMode,
  type ProjectKey,
  type Role,
  type SometimesAction,
  type StepItem,
  type TransformConfig,
  type V3Frame,
  type V3Role,
  type V3Snapshot,
  type V3StudioProject,
} from '../types/studio';
import { validateProject, type ProjectStorage } from './projectSchema';

export type { ProjectStorage } from './projectSchema';

export const CURRENT_SCHEMA_VERSION_V3 = 3;
export const PROJECT_STORAGE_KEY_V3 = 'strudel_studio_project_v3';
export const LEGACY_PROJECT_STORAGE_KEY_V2 = 'strudel_studio_project_v2';

export type ValidationResultV3 =
  | { ok: true; project: V3StudioProject }
  | { ok: false; error: string };

export type MigrationResultV3 =
  | { ok: true; project: V3StudioProject; migratedFrom: number }
  | { ok: false; error: string };

const VALID_V3_ROLES: ReadonlySet<V3Role> = new Set(ALL_V3_ROLES);
const VALID_LOOP_BARS: ReadonlySet<LoopBars> = new Set(LOOP_BAR_OPTIONS);
const VALID_GRID_RESOLUTIONS: ReadonlySet<GridResolution> = new Set(GRID_RESOLUTIONS);
const VALID_PITCH_INPUTS: ReadonlySet<PitchInputMode> = new Set([
  'notes',
  'degrees',
  'chords',
  'none',
]);
const VALID_KEY_MODES: ReadonlySet<FrameKeyMode> = new Set(['follow', 'custom', 'free']);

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

const BASS_SOUND_NAMES: ReadonlySet<string> = new Set([
  'moog',
  'jvbass',
  'jungbass',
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

function sanitizeProjectKey(raw: unknown): ProjectKey {
  if (!isPlainObject(raw)) {
    return { root: 'C', scale: 'minor' };
  }
  return {
    root: sanitizeNonEmptyString(raw.root, 'C'),
    scale: sanitizeNonEmptyString(raw.scale, 'minor'),
  };
}

function sanitizeLoopBars(raw: unknown): LoopBars {
  return typeof raw === 'number' && VALID_LOOP_BARS.has(raw as LoopBars)
    ? (raw as LoopBars)
    : 1;
}

function sanitizeGrid(raw: unknown): GridResolution {
  return typeof raw === 'string' && VALID_GRID_RESOLUTIONS.has(raw as GridResolution)
    ? (raw as GridResolution)
    : '1/16';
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

function sanitizeFrameKeyConfig(raw: unknown, role: V3Role): FrameKeyConfig {
  if (!isPlainObject(raw) || typeof raw.mode !== 'string' || !VALID_KEY_MODES.has(raw.mode as FrameKeyMode)) {
    return { mode: defaultKeyModeForRole(role) };
  }
  const mode = raw.mode as FrameKeyMode;
  const config: FrameKeyConfig = { mode };
  if (typeof raw.root === 'string' && raw.root.trim().length > 0) {
    config.root = raw.root;
  }
  if (typeof raw.scale === 'string' && raw.scale.trim().length > 0) {
    config.scale = raw.scale;
  }
  return config;
}

function sanitizeFrameSource(raw: unknown, params: FrameParams): FrameSource {
  if (!isPlainObject(raw)) {
    return {
      sound: params.sound,
      ...(params.bank ? { bank: params.bank } : {}),
    };
  }
  const sound = sanitizeNonEmptyString(raw.sound, params.sound);
  return typeof raw.bank === 'string' ? { sound, bank: raw.bank } : { sound };
}

function sanitizeCell(
  raw: unknown,
  fallbackId: string,
  index: number,
  frameIndex: number,
): { ok: true; cell: Cell } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return {
      ok: false,
      error: `Invalid cell at frame ${frameIndex}, index ${index}: expected an object.`,
    };
  }

  const notes = Array.isArray(raw.notes)
    ? raw.notes.filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
    : [];

  const rawLength = isFiniteNumber(raw.length) ? Math.round(raw.length) : 1;
  const maxAllowedLength = Math.max(1, MAX_STEPS_PER_FRAME - index);
  const length = clamp(rawLength, 1, maxAllowedLength);

  const cell: Cell = {
    id: typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : fallbackId,
    notes,
    length,
    active: typeof raw.active === 'boolean' ? raw.active : notes.length > 0,
  };

  if (isFiniteNumber(raw.variant)) cell.variant = raw.variant;
  if (isFiniteNumber(raw.subdiv)) cell.subdiv = raw.subdiv;
  if (isFiniteNumber(raw.probability)) cell.probability = raw.probability;
  if (Array.isArray(raw.altValues)) {
    const alts = raw.altValues.filter((v): v is string => typeof v === 'string');
    if (alts.length > 0) cell.altValues = alts;
  }
  if (isFiniteNumber(raw.velocity)) cell.velocity = raw.velocity;
  if (isFiniteNumber(raw.pendingUntilCycle)) cell.pendingUntilCycle = raw.pendingUntilCycle;

  return { ok: true, cell };
}

function sanitizeCellsArray(
  rawCells: unknown[],
  frameIndex: number,
  idPrefix: string,
): { ok: true; cells: Cell[] } | { ok: false; error: string } {
  const limit = Math.min(rawCells.length, MAX_STEPS_PER_FRAME);
  const cells: Cell[] = [];
  for (let i = 0; i < limit; i += 1) {
    const res = sanitizeCell(rawCells[i], `${idPrefix}_${i}`, i, frameIndex);
    if (!res.ok) return res;
    cells.push(res.cell);
  }
  return { ok: true, cells };
}

function sanitizeLane(
  raw: unknown,
  frameIndex: number,
  laneIndex: number,
  fallbackSound: string,
): { ok: true; lane: Lane } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return {
      ok: false,
      error: `Invalid lane at frame ${frameIndex}, index ${laneIndex}: expected an object.`,
    };
  }
  if (!Array.isArray(raw.cells)) {
    return {
      ok: false,
      error: `Invalid lane at frame ${frameIndex}, index ${laneIndex}: cells must be an array.`,
    };
  }

  const cellsRes = sanitizeCellsArray(raw.cells, frameIndex, `cell_${frameIndex}_${laneIndex}`);
  if (!cellsRes.ok) return cellsRes;

  const lane: Lane = {
    id:
      typeof raw.id === 'string' && raw.id.length > 0
        ? raw.id
        : `lane_${frameIndex}_${laneIndex}`,
    sound: sanitizeNonEmptyString(raw.sound, fallbackSound),
    cells: cellsRes.cells,
  };

  if (typeof raw.bank === 'string') lane.bank = raw.bank;
  if (isFiniteNumber(raw.gain)) lane.gain = raw.gain;
  if (isFiniteNumber(raw.tune)) lane.tune = raw.tune;
  if (typeof raw.mute === 'boolean') lane.mute = raw.mute;

  return { ok: true, lane };
}

function validateFrameV3(
  raw: unknown,
  frameIndex: number,
): { ok: true; frame: V3Frame } | { ok: false; error: string } {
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
  if (typeof raw.role !== 'string' || !VALID_V3_ROLES.has(raw.role as V3Role)) {
    return {
      ok: false,
      error: `Invalid frame at index ${frameIndex}: unsupported role "${String(raw.role)}".`,
    };
  }

  const role = raw.role as V3Role;
  const params = sanitizeFrameParams(raw.params);
  const transforms = sanitizeTransforms(raw.transforms);
  const source = sanitizeFrameSource(raw.source, params);
  const pitchInput =
    typeof raw.pitchInput === 'string' &&
    VALID_PITCH_INPUTS.has(raw.pitchInput as PitchInputMode)
      ? (raw.pitchInput as PitchInputMode)
      : defaultPitchInputForRole(role);
  const key = sanitizeFrameKeyConfig(raw.key, role);
  const octave = isFiniteNumber(raw.octave) ? raw.octave : params.noteOctave;

  const frame: V3Frame = {
    id: raw.id,
    name: raw.name,
    color:
      typeof raw.color === 'string' && raw.color.length > 0
        ? raw.color
        : DEFAULT_FRAME_COLOR,
    role,
    muted: typeof raw.muted === 'boolean' ? raw.muted : false,
    solo: typeof raw.solo === 'boolean' ? raw.solo : false,
    source,
    params,
    transforms,
    pitchInput,
    key,
    octave,
    rawMini: typeof raw.rawMini === 'string' ? raw.rawMini : '',
    useRawMini: typeof raw.useRawMini === 'boolean' ? raw.useRawMini : false,
    customCode: typeof raw.customCode === 'string' ? raw.customCode : '',
  };

  if (isFiniteNumber(raw.stepsPerBar) && raw.stepsPerBar >= 1) {
    frame.stepsPerBar = clamp(Math.round(raw.stepsPerBar), 1, MAX_STEPS_PER_FRAME);
  }
  if (typeof raw.presetId === 'string' && raw.presetId.length > 0) {
    frame.presetId = raw.presetId;
  }

  if (isLaneRole(role)) {
    if (!Array.isArray(raw.lanes)) {
      return {
        ok: false,
        error: `Invalid frame at index ${frameIndex}: lanes must be an array for role "${role}".`,
      };
    }
    const lanes: Lane[] = [];
    for (let j = 0; j < raw.lanes.length; j += 1) {
      const laneRes = sanitizeLane(raw.lanes[j], frameIndex, j, source.sound || 'bd');
      if (!laneRes.ok) return laneRes;
      lanes.push(laneRes.lane);
    }
    frame.lanes = lanes;
  } else if (role === 'custom') {
    if (Array.isArray(raw.cells)) {
      const cellsRes = sanitizeCellsArray(raw.cells, frameIndex, `cell_${frameIndex}`);
      if (!cellsRes.ok) return cellsRes;
      frame.cells = cellsRes.cells;
    } else {
      frame.cells = [];
    }
  } else {
    if (!Array.isArray(raw.cells)) {
      return {
        ok: false,
        error: `Invalid frame at index ${frameIndex}: cells must be an array for role "${role}".`,
      };
    }
    const cellsRes = sanitizeCellsArray(raw.cells, frameIndex, `cell_${frameIndex}`);
    if (!cellsRes.ok) return cellsRes;
    frame.cells = cellsRes.cells;
  }

  return { ok: true, frame };
}

function sanitizeSnapshotsV3(rawSnapshots: unknown): V3Snapshot[] {
  if (!Array.isArray(rawSnapshots)) return [];
  const snapshots: V3Snapshot[] = [];

  for (const rawSnapshot of rawSnapshots) {
    if (!isPlainObject(rawSnapshot)) continue;
    if (typeof rawSnapshot.id !== 'string' || rawSnapshot.id.length === 0) continue;
    if (typeof rawSnapshot.name !== 'string') continue;
    if (!Array.isArray(rawSnapshot.frames) || rawSnapshot.frames.length === 0) continue;

    const frames: V3Frame[] = [];
    let allValid = true;
    for (let i = 0; i < rawSnapshot.frames.length; i += 1) {
      const frameRes = validateFrameV3(rawSnapshot.frames[i], i);
      if (!frameRes.ok) {
        allValid = false;
        break;
      }
      frames.push(frameRes.frame);
    }

    if (!allValid) continue;

    snapshots.push({
      id: rawSnapshot.id,
      name: rawSnapshot.name,
      color:
        typeof rawSnapshot.color === 'string' && rawSnapshot.color.length > 0
          ? rawSnapshot.color
          : DEFAULT_FRAME_COLOR,
      bpm: sanitizeBpm(rawSnapshot.bpm),
      key: sanitizeProjectKey(rawSnapshot.key),
      loopBars: sanitizeLoopBars(rawSnapshot.loopBars),
      grid: sanitizeGrid(rawSnapshot.grid),
      frames,
    });
  }

  return snapshots;
}

/**
 * Maps a v2 frame role plus name/sound hints to the lossless v3 role, pitchInput, and key config.
 */
export function mapV2RoleToV3(
  v2Role: Role,
  name: string,
  sound: string,
): { role: V3Role; pitchInput: PitchInputMode; key: FrameKeyConfig } {
  if (v2Role === 'drum') {
    return { role: 'drums', pitchInput: 'none', key: { mode: 'free' } };
  }
  if (v2Role === 'custom') {
    return { role: 'custom', pitchInput: 'none', key: { mode: 'free' } };
  }

  let baseRole: V3Role;
  let pitchInput: PitchInputMode;
  let key: FrameKeyConfig;

  switch (v2Role) {
    case 'scale':
      baseRole = 'lead';
      pitchInput = 'degrees';
      key = { mode: 'follow' };
      break;
    case 'note':
      baseRole = 'lead';
      pitchInput = 'notes';
      key = { mode: 'free' };
      break;
    case 'chord':
      baseRole = 'chords';
      pitchInput = 'chords';
      key = { mode: 'follow' };
      break;
  }

  const lowerName = name.toLowerCase();
  const lowerSound = sound.trim().toLowerCase();

  const impliesBass =
    lowerName.includes('bass') ||
    lowerName.includes('303') ||
    /\bsub\b/.test(lowerName) ||
    lowerSound.startsWith('bass') ||
    BASS_SOUND_NAMES.has(lowerSound);

  if (impliesBass) {
    return { role: 'bass', pitchInput, key };
  }

  if (v2Role === 'chord') {
    if (/\bpad\b/.test(lowerName) && !/chord\s+pad/.test(lowerName)) {
      return { role: 'pad', pitchInput, key };
    }
    if (/\barp(?:eggio)?\b/.test(lowerName)) {
      return { role: 'arp', pitchInput, key };
    }
  }

  return { role: baseRole, pitchInput, key };
}

function stepToCell(step: StepItem, notes: string[], active: boolean): Cell {
  const cell: Cell = {
    id: step.id,
    notes,
    length: 1,
    active,
  };
  if (step.variant !== undefined) cell.variant = step.variant;
  if (step.subdiv !== undefined) cell.subdiv = step.subdiv;
  if (step.probability !== undefined) cell.probability = step.probability;
  if (step.altValues !== undefined && step.altValues.length > 0) {
    cell.altValues = [...step.altValues];
  }
  return cell;
}

function migrateDrumStepsToLanes(v2Frame: Frame): Lane[] {
  const len = Math.max(1, v2Frame.steps.length);
  const distinctHits: string[] = [];
  const seenHits = new Set<string>();

  for (const step of v2Frame.steps) {
    const trimmed = step.value.trim();
    if (trimmed !== '' && trimmed !== '~' && !seenHits.has(trimmed)) {
      seenHits.add(trimmed);
      distinctHits.push(trimmed);
    }
  }

  if (distinctHits.length === 0) {
    return [
      makeLane(
        v2Frame.params.sound || 'bd',
        Array.from({ length: len }, () => makeEmptyCell()),
      ),
    ];
  }

  return distinctHits.map((hit) => {
    const cells: Cell[] = [];
    for (let i = 0; i < len; i += 1) {
      const step = v2Frame.steps[i];
      if (step && step.value.trim() === hit) {
        cells.push(stepToCell(step, [hit], step.active));
      } else {
        cells.push(makeEmptyCell());
      }
    }
    return makeLane(hit, cells);
  });
}

function migrateMelodicStepsToCells(steps: StepItem[]): Cell[] {
  return steps.map((step) => {
    const trimmed = step.value.trim();
    if (!trimmed || trimmed === '~') {
      return {
        id: step.id,
        notes: [],
        length: 1,
        active: false,
      };
    }
    return stepToCell(step, [trimmed], step.active);
  });
}

/**
 * Losslessly converts a v2 Frame into a v3 V3Frame, splitting multi-hit drum tracks into aligned lanes.
 */
export function migrateV2FrameToV3(v2Frame: Frame): V3Frame {
  const { role, pitchInput, key } = mapV2RoleToV3(
    v2Frame.role,
    v2Frame.name,
    v2Frame.params.sound,
  );

  const params = sanitizeFrameParams(v2Frame.params);
  const transforms = sanitizeTransforms(v2Frame.transforms);
  const source: FrameSource = {
    sound: v2Frame.params.sound,
    ...(v2Frame.params.bank ? { bank: v2Frame.params.bank } : {}),
  };

  const base: V3Frame = {
    id: v2Frame.id,
    name: v2Frame.name,
    color: v2Frame.color,
    role,
    muted: v2Frame.muted,
    solo: v2Frame.solo,
    source,
    params,
    transforms,
    pitchInput,
    key,
    octave: v2Frame.params.noteOctave,
    rawMini: v2Frame.rawMini,
    useRawMini: v2Frame.useRawMini,
    customCode: v2Frame.customCode,
  };

  if (v2Frame.role === 'drum') {
    base.lanes = migrateDrumStepsToLanes(v2Frame);
    base.stepsPerBar = v2Frame.steps.length > 0 ? v2Frame.steps.length : 16;
  } else if (v2Frame.role === 'custom') {
    base.cells = [];
  } else {
    base.cells = migrateMelodicStepsToCells(v2Frame.steps);
    base.stepsPerBar = v2Frame.steps.length > 0 ? v2Frame.steps.length : 16;
  }

  return base;
}

/**
 * Validates and normalizes an unknown input into a well-formed v3 V3StudioProject.
 */
export function validateProjectV3(input: unknown): ValidationResultV3 {
  if (!isPlainObject(input)) {
    return { ok: false, error: 'Invalid project data: expected an object.' };
  }

  if (!Array.isArray(input.frames) || input.frames.length === 0) {
    return { ok: false, error: 'Project must contain at least one frame.' };
  }

  const frames: V3Frame[] = [];
  for (let i = 0; i < input.frames.length; i += 1) {
    const frameRes = validateFrameV3(input.frames[i], i);
    if (!frameRes.ok) return frameRes;
    frames.push(frameRes.frame);
  }

  return {
    ok: true,
    project: {
      schemaVersion: CURRENT_SCHEMA_VERSION_V3,
      id: sanitizeNonEmptyString(input.id, 'project-1'),
      name: sanitizeNonEmptyString(input.name, 'Untitled Project'),
      bpm: sanitizeBpm(input.bpm),
      masterGain: sanitizeMasterGain(input.masterGain),
      key: sanitizeProjectKey(input.key),
      loopBars: sanitizeLoopBars(input.loopBars),
      grid: sanitizeGrid(input.grid),
      frames,
      snapshots: sanitizeSnapshotsV3(input.snapshots),
      activeSnapshotId:
        typeof input.activeSnapshotId === 'string' ? input.activeSnapshotId : null,
      customCodeOverride:
        typeof input.customCodeOverride === 'string' ? input.customCodeOverride : null,
    },
  };
}

/**
 * Validates schemaVersion and migrates v1, v2 (including legacy tracks/scenes), or v3 payloads to V3StudioProject.
 */
export function migrateProjectToV3(input: unknown): MigrationResultV3 {
  if (!isPlainObject(input)) {
    return { ok: false, error: 'Invalid project data: expected an object.' };
  }

  const rawVersion = input.schemaVersion === undefined ? 2 : input.schemaVersion;
  if (typeof rawVersion !== 'number' || !Number.isInteger(rawVersion) || rawVersion < 1) {
    return { ok: false, error: 'Invalid project schemaVersion.' };
  }

  if (rawVersion > CURRENT_SCHEMA_VERSION_V3) {
    return {
      ok: false,
      error: `Unsupported project version v${rawVersion} (max supported v${CURRENT_SCHEMA_VERSION_V3}).`,
    };
  }

  if (rawVersion === CURRENT_SCHEMA_VERSION_V3) {
    const validated = validateProjectV3(input);
    if (!validated.ok) return validated;
    return {
      ok: true,
      project: validated.project,
      migratedFrom: CURRENT_SCHEMA_VERSION_V3,
    };
  }

  const v2Validated = validateProject(input);
  if (!v2Validated.ok) {
    return v2Validated;
  }

  const v2 = v2Validated.project;
  const v3Candidate: V3StudioProject = {
    schemaVersion: CURRENT_SCHEMA_VERSION_V3,
    id: v2.id,
    name: v2.name,
    bpm: v2.bpm,
    masterGain: v2.masterGain,
    key: { root: v2.scaleRoot, scale: v2.scaleType },
    loopBars: 1,
    grid: '1/16',
    frames: v2.frames.map(migrateV2FrameToV3),
    snapshots: v2.snapshots.map((snap) => ({
      id: snap.id,
      name: snap.name,
      color: snap.color,
      bpm: snap.bpm,
      key: { root: snap.scaleRoot, scale: snap.scaleType },
      loopBars: 1,
      grid: '1/16',
      frames: snap.frames.map(migrateV2FrameToV3),
    })),
    activeSnapshotId: v2.activeSnapshotId,
    customCodeOverride: v2.customCodeOverride,
  };

  const validated = validateProjectV3(v3Candidate);
  if (!validated.ok) return validated;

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

function cloneFallbackV3(fallback: V3StudioProject): V3StudioProject {
  const cloned = JSON.parse(JSON.stringify(fallback)) as V3StudioProject;
  return {
    ...cloned,
    schemaVersion: CURRENT_SCHEMA_VERSION_V3,
  };
}

/**
 * Loads the persisted v3 project, or auto-migrates from legacy v2 storage while keeping `_v2` intact as a backup.
 */
export function loadStoredProjectV3(
  fallback: V3StudioProject,
  storage?: ProjectStorage,
): V3StudioProject {
  const target = resolveStorage(storage);
  if (!target) return cloneFallbackV3(fallback);

  try {
    const rawV3 = target.getItem(PROJECT_STORAGE_KEY_V3);
    if (rawV3) {
      const parsedV3: unknown = JSON.parse(rawV3);
      const resV3 = migrateProjectToV3(parsedV3);
      if (resV3.ok) {
        return resV3.project;
      }
    }
  } catch {
    // Fall through to legacy v2 check or fallback.
  }

  try {
    const rawV2 = target.getItem(LEGACY_PROJECT_STORAGE_KEY_V2);
    if (rawV2) {
      const parsedV2: unknown = JSON.parse(rawV2);
      const resV2 = migrateProjectToV3(parsedV2);
      if (resV2.ok) {
        try {
          target.setItem(PROJECT_STORAGE_KEY_V3, JSON.stringify(resV2.project));
        } catch {
          // Ignore storage quota errors while still returning migrated project.
        }
        return resV2.project;
      }
    }
  } catch {
    // Fall through to fallback.
  }

  return cloneFallbackV3(fallback);
}

/**
 * Persists a V3StudioProject under `strudel_studio_project_v3`, ignoring storage errors.
 */
export function saveStoredProjectV3(
  project: V3StudioProject,
  storage?: ProjectStorage,
): void {
  const target = resolveStorage(storage);
  if (!target) return;

  try {
    target.setItem(
      PROJECT_STORAGE_KEY_V3,
      JSON.stringify({
        ...project,
        schemaVersion: CURRENT_SCHEMA_VERSION_V3,
      }),
    );
  } catch {
    // Ignore storage quota or security errors.
  }
}

/**
 * Parses a JSON-encoded project export string (v1, v2, or v3) and migrates/validates it to v3.
 */
export function parseImportedProjectV3(rawJson: string): MigrationResultV3 {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Invalid JSON: unable to parse project data.' };
  }
  return migrateProjectToV3(parsed);
}
