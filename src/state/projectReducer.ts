import { makeStep } from '../data/factoryProjects';
import { createDefaultParams, createDefaultTransforms, TRACK_COLORS } from '../data/soundCatalog';
import { compileProject } from '../engine/compiler';
import type {
  SceneSnapshot,
  StepItem,
  StudioProject,
  Track,
  TrackMode,
} from '../types/studio';

export type ProjectAction =
  | { type: 'LOAD_PROJECT'; project: StudioProject }
  | { type: 'SET_BPM'; bpm: number }
  | { type: 'SET_SCALE'; scaleRoot: string; scaleType: string }
  | { type: 'SET_MASTER_GAIN'; masterGain: number }
  | { type: 'ADD_TRACK'; track: Track }
  | { type: 'DUPLICATE_TRACK'; copy: Track }
  | { type: 'DELETE_TRACK'; trackId: string }
  | { type: 'UPDATE_TRACK'; trackId: string; updater: (track: Track) => Track }
  | { type: 'TOGGLE_STEP_ACTIVE'; trackId: string; stepId: string }
  | { type: 'CLEAR_STEP'; trackId: string; stepId: string }
  | { type: 'APPLY_BANK'; trackId: string; bank: string }
  | { type: 'APPLY_SYNTH'; trackId: string; sound: string }
  | { type: 'REMOVE_LAST_STEP'; trackId: string }
  | { type: 'UPDATE_STEP'; trackId: string; stepId: string; updater: (step: StepItem) => StepItem }
  | { type: 'DELETE_STEP'; trackId: string; stepId: string }
  | { type: 'TRIGGER_SCENE'; sceneId: string }
  | { type: 'CAPTURE_SCENE'; id?: string }
  | { type: 'TOGGLE_CODE_OVERRIDE'; enabled: boolean }
  | { type: 'SET_CUSTOM_CODE'; code: string };

const NUMERIC_TRANSFORM_KEYS = new Set(['fast', 'slow', 'degradeBy', 'earlyLate']);

/**
 * Creates a new Track with v1 default steps, synth/drum params, and transforms for the given mode.
 */
export function createTrackForMode(mode: TrackMode, existingTrackCount: number): Track {
  const safeCount = Math.max(0, existingTrackCount);
  const color = TRACK_COLORS[safeCount % TRACK_COLORS.length];
  const orbit = Math.min(6, safeCount + 1);
  const id = `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const defaultsByMode: Record<TrackMode, { name: string; steps: StepItem[]; sound: string }> = {
    drum:   { name: 'Perc Loop',   steps: [makeStep('bd'), makeStep('hh'), makeStep('sd'), makeStep('hh')], sound: 'bd' },
    scale:  { name: 'Scale Lead',  steps: [makeStep('0'), makeStep('2'), makeStep('4'), makeStep('7')], sound: 'sawtooth' },
    note:   { name: 'Note Synth',  steps: [makeStep('c3'), makeStep('eb3'), makeStep('g3'), makeStep('bb3')], sound: 'triangle' },
    chord:  { name: 'Chord Pad',   steps: [makeStep('Cm9'), makeStep('Fm7')], sound: 'supersaw' },
    custom: { name: 'Raw Strudel', steps: [], sound: 'sawtooth' },
  };

  const spec = defaultsByMode[mode];
  return {
    id,
    name: spec.name,
    color,
    mode,
    muted: false,
    solo: false,
    steps: spec.steps,
    rawMini: '',
    useRawMini: false,
    customCode: mode === 'custom' ? 's("bd cp bd*2 hh").bank("RolandTR808").room(0.3)' : '',
    params: createDefaultParams({
      sound: spec.sound,
      bank: mode === 'drum' ? 'RolandTR909' : '',
      orbit,
      lpf: mode === 'scale' || mode === 'chord' ? 2400 : 20000,
    }),
    transforms: createDefaultTransforms(),
  };
}

/**
 * Deep-clones an existing Track with fresh track/step IDs and next rack color.
 */
export function duplicateTrackItem(src: Track, existingTrackCount: number): Track {
  const safeCount = Math.max(0, existingTrackCount);
  const copy = JSON.parse(JSON.stringify(src)) as Track;
  copy.id = `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  copy.name = `${src.name} Copy`;
  copy.color = TRACK_COLORS[safeCount % TRACK_COLORS.length];
  copy.steps = copy.steps.map((s) => ({
    ...s,
    id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  }));
  return copy;
}

function updateTrackAt(
  state: StudioProject,
  trackId: string,
  updater: (track: Track) => Track
): StudioProject {
  const idx = state.tracks.findIndex((t) => t.id === trackId);
  if (idx === -1) return state;
  const prevTrack = state.tracks[idx];
  const nextTrack = updater(prevTrack);
  if (nextTrack === prevTrack) return state;
  const tracks = state.tracks.slice();
  tracks[idx] = nextTrack;
  return { ...state, tracks };
}

function updateStepAt(
  track: Track,
  stepId: string,
  updater: (step: StepItem) => StepItem
): Track {
  const idx = track.steps.findIndex((s) => s.id === stepId);
  if (idx === -1) return track;
  const prevStep = track.steps[idx];
  const nextStep = updater(prevStep);
  if (nextStep === prevStep) return track;
  const steps = track.steps.slice();
  steps[idx] = nextStep;
  return { ...track, steps };
}

function fallbackStepValue(track: Track): string {
  if (track.mode === 'drum') return 'bd';
  if (track.mode === 'chord') return 'Cm7';
  if (track.mode === 'note') return `c${track.params.noteOctave}`;
  return '0';
}

/**
 * Pure reducer applying a single ProjectAction to StudioProject without mutating input state.
 */
export function projectReducer(state: StudioProject, action: ProjectAction): StudioProject {
  switch (action.type) {
    case 'LOAD_PROJECT':
      return action.project;

    case 'SET_BPM':
      return state.bpm === action.bpm ? state : { ...state, bpm: action.bpm };

    case 'SET_SCALE':
      return state.scaleRoot === action.scaleRoot && state.scaleType === action.scaleType
        ? state
        : { ...state, scaleRoot: action.scaleRoot, scaleType: action.scaleType };

    case 'SET_MASTER_GAIN':
      return state.masterGain === action.masterGain
        ? state
        : { ...state, masterGain: action.masterGain };

    case 'ADD_TRACK':
      return { ...state, tracks: [...state.tracks, action.track] };

    case 'DUPLICATE_TRACK':
      return { ...state, tracks: [...state.tracks, action.copy] };

    case 'DELETE_TRACK': {
      if (state.tracks.length <= 1) return state;
      if (!state.tracks.some((t) => t.id === action.trackId)) return state;
      return {
        ...state,
        tracks: state.tracks.filter((t) => t.id !== action.trackId),
      };
    }

    case 'UPDATE_TRACK':
      return updateTrackAt(state, action.trackId, action.updater);

    case 'TOGGLE_STEP_ACTIVE':
      return updateTrackAt(state, action.trackId, (t) =>
        updateStepAt(t, action.stepId, (s) =>
          s.value === '~'
            ? { ...s, value: fallbackStepValue(t), active: true }
            : { ...s, active: !s.active }
        )
      );

    case 'CLEAR_STEP':
      return updateTrackAt(state, action.trackId, (t) =>
        updateStepAt(t, action.stepId, (s) => {
          if (
            s.value === '~' &&
            !s.active &&
            s.variant === undefined &&
            s.subdiv === undefined &&
            s.probability === undefined &&
            s.altValues === undefined
          ) {
            return s;
          }
          return {
            ...s,
            value: '~',
            active: false,
            variant: undefined,
            subdiv: undefined,
            probability: undefined,
            altValues: undefined,
          };
        })
      );

    case 'APPLY_BANK':
      return updateTrackAt(state, action.trackId, (t) =>
        t.mode === 'drum' && t.params.bank === action.bank
          ? t
          : {
              ...t,
              mode: 'drum',
              params: { ...t.params, bank: action.bank },
            }
      );

    case 'APPLY_SYNTH':
      return updateTrackAt(state, action.trackId, (t) => {
        const nextMode = t.mode === 'drum' ? 'scale' : t.mode;
        if (t.mode === nextMode && t.params.sound === action.sound) return t;
        return {
          ...t,
          mode: nextMode,
          params: { ...t.params, sound: action.sound },
        };
      });

    case 'REMOVE_LAST_STEP':
      return updateTrackAt(state, action.trackId, (t) =>
        t.steps.length > 1 ? { ...t, steps: t.steps.slice(0, -1) } : t
      );

    case 'UPDATE_STEP':
      return updateTrackAt(state, action.trackId, (t) =>
        updateStepAt(t, action.stepId, action.updater)
      );

    case 'DELETE_STEP':
      return updateTrackAt(state, action.trackId, (t) => {
        if (t.steps.length <= 1) return t;
        if (!t.steps.some((s) => s.id === action.stepId)) return t;
        return { ...t, steps: t.steps.filter((s) => s.id !== action.stepId) };
      });

    case 'TRIGGER_SCENE': {
      const sc = state.scenes.find((s) => s.id === action.sceneId);
      if (!sc) return state;
      const clonedTracks = JSON.parse(JSON.stringify(sc.tracks)) as Track[];
      return {
        ...state,
        bpm: sc.bpm,
        scaleRoot: sc.scaleRoot,
        scaleType: sc.scaleType,
        tracks: clonedTracks,
        activeSceneId: sc.id,
        customCodeOverride: null,
      };
    }

    case 'CAPTURE_SCENE': {
      const idx = state.scenes.length + 1;
      const id = action.id ?? `sc_${Date.now()}`;
      const newScene: SceneSnapshot = {
        id,
        name: `${idx} · Scene ${idx}`,
        color: TRACK_COLORS[(idx - 1) % TRACK_COLORS.length],
        bpm: state.bpm,
        scaleRoot: state.scaleRoot,
        scaleType: state.scaleType,
        tracks: JSON.parse(JSON.stringify(state.tracks)) as Track[],
      };
      return {
        ...state,
        scenes: [...state.scenes.slice(0, 5), newScene],
        activeSceneId: id,
      };
    }

    case 'TOGGLE_CODE_OVERRIDE': {
      const nextOverride = action.enabled
        ? compileProject({ ...state, customCodeOverride: null })
        : null;
      if (state.customCodeOverride === nextOverride) return state;
      return { ...state, customCodeOverride: nextOverride };
    }

    case 'SET_CUSTOM_CODE':
      return state.customCodeOverride === action.code
        ? state
        : { ...state, customCodeOverride: action.code };
  }
}

function getChangedKeys<T extends object>(a: T, b: T): (keyof T)[] {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof T>;
  const changed: (keyof T)[] = [];
  for (const key of keys) {
    if (!Object.is(a[key], b[key])) {
      changed.push(key);
    }
  }
  return changed;
}

/**
 * Derives a coalesce key for continuous edits (knobs, BPM, masterGain, text fields)
 * while returning undefined for discrete edits that must never coalesce.
 */
export function deriveCoalesceKey(
  prev: StudioProject,
  next: StudioProject,
  action: ProjectAction
): string | undefined {
  switch (action.type) {
    case 'SET_BPM':
      return 'bpm';
    case 'SET_MASTER_GAIN':
      return 'masterGain';
    case 'SET_CUSTOM_CODE':
      return 'customCode';
    case 'UPDATE_TRACK': {
      const prevTrack = prev.tracks.find((t) => t.id === action.trackId);
      const nextTrack = next.tracks.find((t) => t.id === action.trackId);
      if (!prevTrack || !nextTrack || prevTrack.id !== nextTrack.id || prevTrack === nextTrack) {
        return undefined;
      }

      const changedTrackKeys = getChangedKeys(prevTrack, nextTrack);
      if (changedTrackKeys.length !== 1) return undefined;

      const onlyKey = changedTrackKeys[0];
      if (onlyKey === 'name') return `track:${prevTrack.id}:name`;
      if (onlyKey === 'rawMini') return `track:${prevTrack.id}:rawMini`;
      if (onlyKey === 'customCode') return `track:${prevTrack.id}:customCode`;

      if (onlyKey === 'params') {
        const changedParams = getChangedKeys(prevTrack.params, nextTrack.params);
        if (changedParams.length !== 1) return undefined;
        const paramKey = changedParams[0];
        if (
          typeof prevTrack.params[paramKey] === 'number' &&
          typeof nextTrack.params[paramKey] === 'number'
        ) {
          return `track:${prevTrack.id}:param:${String(paramKey)}`;
        }
        return undefined;
      }

      if (onlyKey === 'transforms') {
        const changedTransforms = getChangedKeys(prevTrack.transforms, nextTrack.transforms);
        if (changedTransforms.length !== 1) return undefined;
        const tfKey = changedTransforms[0];
        if (
          NUMERIC_TRANSFORM_KEYS.has(String(tfKey)) &&
          typeof prevTrack.transforms[tfKey] === 'number' &&
          typeof nextTrack.transforms[tfKey] === 'number'
        ) {
          return `track:${prevTrack.id}:transform:${String(tfKey)}`;
        }
        return undefined;
      }

      return undefined;
    }
    default:
      return undefined;
  }
}
