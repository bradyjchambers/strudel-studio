import { makeStep } from '../data/factoryProjects';
import { createDefaultParams, createDefaultTransforms, FRAME_COLORS } from '../data/soundCatalog';
import { compileProject } from '../engine/compiler';
import type {
  Snapshot,
  StepItem,
  StudioProject,
  Frame,
  Role,
} from '../types/studio';

export type ProjectAction =
  | { type: 'LOAD_PROJECT'; project: StudioProject }
  | { type: 'SET_BPM'; bpm: number }
  | { type: 'SET_SCALE'; scaleRoot: string; scaleType: string }
  | { type: 'SET_MASTER_GAIN'; masterGain: number }
  | { type: 'ADD_FRAME'; frame: Frame }
  | { type: 'DUPLICATE_FRAME'; copy: Frame }
  | { type: 'DELETE_FRAME'; frameId: string }
  | { type: 'UPDATE_FRAME'; frameId: string; updater: (frame: Frame) => Frame }
  | { type: 'TOGGLE_STEP_ACTIVE'; frameId: string; stepId: string }
  | { type: 'CLEAR_STEP'; frameId: string; stepId: string }
  | { type: 'APPLY_BANK'; frameId: string; bank: string }
  | { type: 'APPLY_SYNTH'; frameId: string; sound: string }
  | { type: 'REMOVE_LAST_STEP'; frameId: string }
  | { type: 'UPDATE_STEP'; frameId: string; stepId: string; updater: (step: StepItem) => StepItem }
  | { type: 'DELETE_STEP'; frameId: string; stepId: string }
  | { type: 'TRIGGER_SNAPSHOT'; snapshotId: string }
  | { type: 'CAPTURE_SNAPSHOT'; id?: string }
  | { type: 'TOGGLE_CODE_OVERRIDE'; enabled: boolean }
  | { type: 'SET_CUSTOM_CODE'; code: string };

const NUMERIC_TRANSFORM_KEYS = new Set(['fast', 'slow', 'degradeBy', 'earlyLate']);

/**
 * Creates a new Frame with v1 default steps, synth/drum params, and transforms for the given role.
 */
export function createFrameForRole(role: Role, existingFrameCount: number): Frame {
  const safeCount = Math.max(0, existingFrameCount);
  const color = FRAME_COLORS[safeCount % FRAME_COLORS.length];
  const orbit = Math.min(6, safeCount + 1);
  const id = `frm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const defaultsByRole: Record<Role, { name: string; steps: StepItem[]; sound: string }> = {
    drum:   { name: 'Perc Loop',   steps: [makeStep('bd'), makeStep('hh'), makeStep('sd'), makeStep('hh')], sound: 'bd' },
    scale:  { name: 'Scale Lead',  steps: [makeStep('0'), makeStep('2'), makeStep('4'), makeStep('7')], sound: 'sawtooth' },
    note:   { name: 'Note Synth',  steps: [makeStep('c3'), makeStep('eb3'), makeStep('g3'), makeStep('bb3')], sound: 'triangle' },
    chord:  { name: 'Chord Pad',   steps: [makeStep('Cm9'), makeStep('Fm7')], sound: 'supersaw' },
    custom: { name: 'Raw Strudel', steps: [], sound: 'sawtooth' },
  };

  const spec = defaultsByRole[role];
  return {
    id,
    name: spec.name,
    color,
    role,
    muted: false,
    solo: false,
    steps: spec.steps,
    rawMini: '',
    useRawMini: false,
    customCode: role === 'custom' ? 's("bd cp bd*2 hh").bank("RolandTR808").room(0.3)' : '',
    params: createDefaultParams({
      sound: spec.sound,
      bank: role === 'drum' ? 'RolandTR909' : '',
      orbit,
      lpf: role === 'scale' || role === 'chord' ? 2400 : 20000,
    }),
    transforms: createDefaultTransforms(),
  };
}

/**
 * Deep-clones an existing Frame with fresh frame/step IDs and next frame color.
 */
export function duplicateFrameItem(src: Frame, existingFrameCount: number): Frame {
  const safeCount = Math.max(0, existingFrameCount);
  const copy = JSON.parse(JSON.stringify(src)) as Frame;
  copy.id = `frm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  copy.name = `${src.name} Copy`;
  copy.color = FRAME_COLORS[safeCount % FRAME_COLORS.length];
  copy.steps = copy.steps.map((s) => ({
    ...s,
    id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  }));
  return copy;
}

function updateFrameAt(
  state: StudioProject,
  frameId: string,
  updater: (frame: Frame) => Frame
): StudioProject {
  const idx = state.frames.findIndex((f) => f.id === frameId);
  if (idx === -1) return state;
  const prevFrame = state.frames[idx];
  const nextFrame = updater(prevFrame);
  if (nextFrame === prevFrame) return state;
  const frames = state.frames.slice();
  frames[idx] = nextFrame;
  return { ...state, frames };
}

function updateStepAt(
  frame: Frame,
  stepId: string,
  updater: (step: StepItem) => StepItem
): Frame {
  const idx = frame.steps.findIndex((s) => s.id === stepId);
  if (idx === -1) return frame;
  const prevStep = frame.steps[idx];
  const nextStep = updater(prevStep);
  if (nextStep === prevStep) return frame;
  const steps = frame.steps.slice();
  steps[idx] = nextStep;
  return { ...frame, steps };
}

function fallbackStepValue(frame: Frame): string {
  if (frame.role === 'drum') return 'bd';
  if (frame.role === 'chord') return 'Cm7';
  if (frame.role === 'note') return `c${frame.params.noteOctave}`;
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

    case 'ADD_FRAME':
      return { ...state, frames: [...state.frames, action.frame] };

    case 'DUPLICATE_FRAME':
      return { ...state, frames: [...state.frames, action.copy] };

    case 'DELETE_FRAME': {
      if (state.frames.length <= 1) return state;
      if (!state.frames.some((f) => f.id === action.frameId)) return state;
      return {
        ...state,
        frames: state.frames.filter((f) => f.id !== action.frameId),
      };
    }

    case 'UPDATE_FRAME':
      return updateFrameAt(state, action.frameId, action.updater);

    case 'TOGGLE_STEP_ACTIVE':
      return updateFrameAt(state, action.frameId, (f) =>
        updateStepAt(f, action.stepId, (s) =>
          s.value === '~'
            ? { ...s, value: fallbackStepValue(f), active: true }
            : { ...s, active: !s.active }
        )
      );

    case 'CLEAR_STEP':
      return updateFrameAt(state, action.frameId, (f) =>
        updateStepAt(f, action.stepId, (s) => {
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
      return updateFrameAt(state, action.frameId, (f) =>
        f.role === 'drum' && f.params.bank === action.bank
          ? f
          : {
              ...f,
              role: 'drum',
              params: { ...f.params, bank: action.bank },
            }
      );

    case 'APPLY_SYNTH':
      return updateFrameAt(state, action.frameId, (f) => {
        const nextRole = f.role === 'drum' ? 'scale' : f.role;
        if (f.role === nextRole && f.params.sound === action.sound) return f;
        return {
          ...f,
          role: nextRole,
          params: { ...f.params, sound: action.sound },
        };
      });

    case 'REMOVE_LAST_STEP':
      return updateFrameAt(state, action.frameId, (f) =>
        f.steps.length > 1 ? { ...f, steps: f.steps.slice(0, -1) } : f
      );

    case 'UPDATE_STEP':
      return updateFrameAt(state, action.frameId, (f) =>
        updateStepAt(f, action.stepId, action.updater)
      );

    case 'DELETE_STEP':
      return updateFrameAt(state, action.frameId, (f) => {
        if (f.steps.length <= 1) return f;
        if (!f.steps.some((s) => s.id === action.stepId)) return f;
        return { ...f, steps: f.steps.filter((s) => s.id !== action.stepId) };
      });

    case 'TRIGGER_SNAPSHOT': {
      const snap = state.snapshots.find((s) => s.id === action.snapshotId);
      if (!snap) return state;
      const clonedFrames = JSON.parse(JSON.stringify(snap.frames)) as Frame[];
      return {
        ...state,
        bpm: snap.bpm,
        scaleRoot: snap.scaleRoot,
        scaleType: snap.scaleType,
        frames: clonedFrames,
        activeSnapshotId: snap.id,
        customCodeOverride: null,
      };
    }

    case 'CAPTURE_SNAPSHOT': {
      const idx = state.snapshots.length + 1;
      const id = action.id ?? `sc_${Date.now()}`;
      const newSnapshot: Snapshot = {
        id,
        name: `${idx} · Snapshot ${idx}`,
        color: FRAME_COLORS[(idx - 1) % FRAME_COLORS.length],
        bpm: state.bpm,
        scaleRoot: state.scaleRoot,
        scaleType: state.scaleType,
        frames: JSON.parse(JSON.stringify(state.frames)) as Frame[],
      };
      return {
        ...state,
        snapshots: [...state.snapshots.slice(0, 5), newSnapshot],
        activeSnapshotId: id,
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
    case 'UPDATE_FRAME': {
      const prevFrame = prev.frames.find((f) => f.id === action.frameId);
      const nextFrame = next.frames.find((f) => f.id === action.frameId);
      if (!prevFrame || !nextFrame || prevFrame.id !== nextFrame.id || prevFrame === nextFrame) {
        return undefined;
      }

      const changedFrameKeys = getChangedKeys(prevFrame, nextFrame);
      if (changedFrameKeys.length !== 1) return undefined;

      const onlyKey = changedFrameKeys[0];
      if (onlyKey === 'name') return `frame:${prevFrame.id}:name`;
      if (onlyKey === 'rawMini') return `frame:${prevFrame.id}:rawMini`;
      if (onlyKey === 'customCode') return `frame:${prevFrame.id}:customCode`;

      if (onlyKey === 'params') {
        const changedParams = getChangedKeys(prevFrame.params, nextFrame.params);
        if (changedParams.length !== 1) return undefined;
        const paramKey = changedParams[0];
        if (
          typeof prevFrame.params[paramKey] === 'number' &&
          typeof nextFrame.params[paramKey] === 'number'
        ) {
          return `frame:${prevFrame.id}:param:${String(paramKey)}`;
        }
        return undefined;
      }

      if (onlyKey === 'transforms') {
        const changedTransforms = getChangedKeys(prevFrame.transforms, nextFrame.transforms);
        if (changedTransforms.length !== 1) return undefined;
        const tfKey = changedTransforms[0];
        if (
          NUMERIC_TRANSFORM_KEYS.has(String(tfKey)) &&
          typeof prevFrame.transforms[tfKey] === 'number' &&
          typeof nextFrame.transforms[tfKey] === 'number'
        ) {
          return `frame:${prevFrame.id}:transform:${String(tfKey)}`;
        }
        return undefined;
      }

      return undefined;
    }
    default:
      return undefined;
  }
}
