import { applyPresetToFrame, buildStarterFrame, changeFrameRole } from '../data/roleCatalog';
import { FRAME_COLORS } from '../data/soundCatalog';
import { compileProject } from '../engine/compiler';
import {
  getTargetCellCount,
  isLaneRole,
  makeEmptyCell,
  makeLane,
  nextCellId,
  nextLaneId,
  resizeCellsToCount,
} from '../engine/frameHelpers';
import type {
  ArpConfig,
  Cell,
  Frame,
  GridResolution,
  Lane,
  LoopBars,
  ProjectKey,
  Role,
  SamplerConfig,
  Snapshot,
  StudioProject,
  TextureConfig,
} from '../types/studio';

export type ProjectAction =
  | { type: 'LOAD_PROJECT'; project: StudioProject }
  | { type: 'SET_BPM'; bpm: number }
  | { type: 'SET_PROJECT_KEY'; root: string; scale: string }
  | { type: 'SET_LOOP_BARS'; loopBars: LoopBars }
  | { type: 'SET_GRID'; grid: GridResolution }
  | { type: 'SET_MASTER_GAIN'; masterGain: number }
  | { type: 'ADD_FRAME'; frame: Frame }
  | { type: 'DUPLICATE_FRAME'; copy: Frame }
  | { type: 'DELETE_FRAME'; frameId: string }
  | { type: 'UPDATE_FRAME'; frameId: string; updater: (frame: Frame) => Frame }
  | { type: 'APPLY_BANK'; frameId: string; bank: string }
  | { type: 'APPLY_SYNTH'; frameId: string; sound: string }
  | { type: 'APPLY_PRESET'; frameId: string; presetId: string; useFallback?: boolean }
  | {
      type: 'CHANGE_FRAME_ROLE';
      frameId: string;
      role: Role;
      mode: 'apply-defaults' | 'keep-sound';
      projectKey?: ProjectKey;
      useFallback?: boolean;
    }
  | { type: 'ADD_LANE'; frameId: string; sound?: string }
  | { type: 'DELETE_LANE'; frameId: string; laneId: string }
  | { type: 'UPDATE_LANE'; frameId: string; laneId: string; updater: (lane: Lane) => Lane }
  | { type: 'TOGGLE_CELL_ACTIVE'; frameId: string; cellId: string; laneId?: string }
  | { type: 'CLEAR_CELL'; frameId: string; cellId: string; laneId?: string }
  | {
      type: 'UPDATE_CELL';
      frameId: string;
      cellId: string;
      laneId?: string;
      updater: (cell: Cell) => Cell;
    }
  | { type: 'DELETE_CELL'; frameId: string; cellId: string; laneId?: string }
  | { type: 'REMOVE_LAST_CELL'; frameId: string; laneId?: string }
  | { type: 'TRIGGER_SNAPSHOT'; snapshotId: string }
  | { type: 'CAPTURE_SNAPSHOT'; id?: string }
  | { type: 'TOGGLE_CODE_OVERRIDE'; enabled: boolean }
  | { type: 'SET_CUSTOM_CODE'; code: string };

const NUMERIC_TRANSFORM_KEYS = new Set(['fast', 'slow', 'degradeBy', 'earlyLate']);
const NUMERIC_ARP_KEYS = new Set(['rate', 'gate']);
const DEFAULT_ARP_CONFIG: ArpConfig = {
  enabled: true,
  mode: 'up',
  rate: 1,
  octaves: 1,
  gate: 1,
};
const DEFAULT_SAMPLER_CONFIG: SamplerConfig = {
  mode: 'slice',
  sliceCount: 8,
  loopAt: null,
  fit: false,
};
const DEFAULT_TEXTURE_CONFIG: TextureConfig = {
  filterMode: 'lpf',
  movementCycles: 4,
};

/**
 * Creates a new v3 Frame with starter defaults, cells/lanes, synth/drum params, and transforms for any of the 10 roles.
 */
export function createFrameForRole(
  role: Role,
  existingFrameCount: number,
  loopBars: LoopBars = 1,
  grid: GridResolution = '1/16',
  projectKey: ProjectKey = { root: 'C', scale: 'minor' },
  opts?: { useFallback?: boolean },
): Frame {
  return buildStarterFrame(role, existingFrameCount, loopBars, grid, projectKey, opts);
}

/**
 * Deep-clones an existing Frame with fresh frame, lane, and cell IDs and next frame color.
 */
export function duplicateFrameItem(src: Frame, existingFrameCount: number): Frame {
  const safeCount = Math.max(0, existingFrameCount);
  const copy = JSON.parse(JSON.stringify(src)) as Frame;
  copy.id = `frm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  copy.name = `${src.name} Copy`;
  copy.color = FRAME_COLORS[safeCount % FRAME_COLORS.length];
  if (copy.lanes) {
    copy.lanes = copy.lanes.map((lane) => ({
      ...lane,
      id: nextLaneId(),
      cells: lane.cells.map((c) => ({ ...c, id: nextCellId() })),
    }));
  }
  if (copy.cells) {
    copy.cells = copy.cells.map((c) => ({ ...c, id: nextCellId() }));
  }
  return copy;
}

function updateFrameAt(
  state: StudioProject,
  frameId: string,
  updater: (frame: Frame) => Frame,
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

function updateLaneAt(
  frame: Frame,
  laneId: string,
  updater: (lane: Lane) => Lane,
): Frame {
  if (!frame.lanes) return frame;
  const idx = frame.lanes.findIndex((l) => l.id === laneId);
  if (idx === -1) return frame;
  const prevLane = frame.lanes[idx];
  const nextLane = updater(prevLane);
  if (nextLane === prevLane) return frame;
  const lanes = frame.lanes.slice();
  lanes[idx] = nextLane;
  return { ...frame, lanes };
}

function updateCellInArray(
  cells: Cell[],
  cellId: string,
  updater: (cell: Cell) => Cell,
): Cell[] {
  const idx = cells.findIndex((c) => c.id === cellId);
  if (idx === -1) return cells;
  const prev = cells[idx];
  const next = updater(prev);
  if (next === prev) return cells;
  const copy = cells.slice();
  copy[idx] = next;
  return copy;
}

function updateCellOnFrame(
  frame: Frame,
  cellId: string,
  laneId: string | undefined,
  updater: (cell: Cell, lane?: Lane) => Cell,
): Frame {
  if (isLaneRole(frame.role) && frame.lanes) {
    const targetLaneIdx = laneId
      ? frame.lanes.findIndex((l) => l.id === laneId)
      : frame.lanes.findIndex((l) => l.cells.some((c) => c.id === cellId));
    if (targetLaneIdx === -1) return frame;
    const lane = frame.lanes[targetLaneIdx];
    const nextCells = updateCellInArray(lane.cells, cellId, (c) => updater(c, lane));
    if (nextCells === lane.cells) return frame;
    const lanes = frame.lanes.slice();
    lanes[targetLaneIdx] = { ...lane, cells: nextCells };
    return { ...frame, lanes };
  }

  if (!frame.cells) return frame;
  const nextCells = updateCellInArray(frame.cells, cellId, (c) => updater(c));
  if (nextCells === frame.cells) return frame;
  return { ...frame, cells: nextCells };
}

function fallbackCellNotes(frame: Frame, lane?: Lane): string[] {
  if (lane) return [lane.sound || 'bd'];
  if (frame.pitchInput === 'chords') return ['Cm7'];
  if (frame.pitchInput === 'degrees') return ['0'];
  if (frame.pitchInput === 'notes') return [`c${frame.octave ?? frame.params.noteOctave}`];
  return [frame.source.sound || frame.params.sound || 'bd'];
}

function resizeFrameCells(
  frame: Frame,
  loopBars: LoopBars,
  grid: GridResolution,
): Frame {
  if (frame.role === 'custom') return frame;
  const targetCount = getTargetCellCount(frame, loopBars, grid);
  if (isLaneRole(frame.role) && frame.lanes) {
    return {
      ...frame,
      lanes: frame.lanes.map((lane) => ({
        ...lane,
        cells: resizeCellsToCount(lane.cells, targetCount),
      })),
    };
  }
  if (frame.cells) {
    return {
      ...frame,
      cells: resizeCellsToCount(frame.cells, targetCount),
    };
  }
  return frame;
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

    case 'SET_PROJECT_KEY':
      return state.key.root === action.root && state.key.scale === action.scale
        ? state
        : { ...state, key: { root: action.root, scale: action.scale } };

    case 'SET_LOOP_BARS': {
      if (state.loopBars === action.loopBars) return state;
      return {
        ...state,
        loopBars: action.loopBars,
        frames: state.frames.map((frame) =>
          resizeFrameCells(frame, action.loopBars, state.grid),
        ),
      };
    }

    case 'SET_GRID': {
      if (state.grid === action.grid) return state;
      return {
        ...state,
        grid: action.grid,
        frames: state.frames.map((frame) =>
          frame.stepsPerBar !== undefined
            ? frame
            : resizeFrameCells(frame, state.loopBars, action.grid),
        ),
      };
    }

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

    case 'APPLY_BANK':
      return updateFrameAt(state, action.frameId, (f) => {
        if (
          f.source.bank === action.bank &&
          f.params.bank === action.bank &&
          f.presetId === undefined
        ) {
          return f;
        }
        const { presetId: _discarded, ...rest } = f;
        return {
          ...rest,
          source: { ...f.source, bank: action.bank },
          params: { ...f.params, bank: action.bank },
        };
      });

    case 'APPLY_SYNTH':
      return updateFrameAt(state, action.frameId, (f) => {
        if (
          f.source.sound === action.sound &&
          f.params.sound === action.sound &&
          f.presetId === undefined
        ) {
          return f;
        }
        const { presetId: _discarded, ...rest } = f;
        return {
          ...rest,
          source: { ...f.source, sound: action.sound },
          params: { ...f.params, sound: action.sound },
        };
      });

    case 'APPLY_PRESET':
      return updateFrameAt(state, action.frameId, (f) =>
        applyPresetToFrame(f, action.presetId, { useFallback: action.useFallback }),
      );

    case 'CHANGE_FRAME_ROLE':
      return updateFrameAt(state, action.frameId, (f) =>
        changeFrameRole(
          f,
          action.role,
          action.mode,
          state.loopBars,
          state.grid,
          action.projectKey ?? state.key,
          { useFallback: action.useFallback },
        ),
      );

    case 'ADD_LANE':
      return updateFrameAt(state, action.frameId, (f) => {
        if (!isLaneRole(f.role)) return f;
        const existingLanes = f.lanes ?? [];
        const targetCount =
          existingLanes[0]?.cells.length ?? getTargetCellCount(f, state.loopBars, state.grid);
        const newLane = makeLane(
          action.sound || 'rim',
          Array.from({ length: targetCount }, () => makeEmptyCell()),
        );
        return { ...f, lanes: [...existingLanes, newLane] };
      });

    case 'DELETE_LANE':
      return updateFrameAt(state, action.frameId, (f) => {
        if (!f.lanes || f.lanes.length <= 1) return f;
        if (!f.lanes.some((l) => l.id === action.laneId)) return f;
        return { ...f, lanes: f.lanes.filter((l) => l.id !== action.laneId) };
      });

    case 'UPDATE_LANE':
      return updateFrameAt(state, action.frameId, (f) =>
        updateLaneAt(f, action.laneId, action.updater),
      );

    case 'TOGGLE_CELL_ACTIVE':
      return updateFrameAt(state, action.frameId, (f) =>
        updateCellOnFrame(f, action.cellId, action.laneId, (c, lane) =>
          c.notes.length === 0
            ? { ...c, notes: fallbackCellNotes(f, lane), active: true }
            : { ...c, active: !c.active },
        ),
      );

    case 'CLEAR_CELL':
      return updateFrameAt(state, action.frameId, (f) =>
        updateCellOnFrame(f, action.cellId, action.laneId, (c) => {
          if (
            c.notes.length === 0 &&
            !c.active &&
            c.length === 1 &&
            c.variant === undefined &&
            c.subdiv === undefined &&
            c.probability === undefined &&
            c.altValues === undefined &&
            c.velocity === undefined &&
            c.pendingUntilCycle === undefined
          ) {
            return c;
          }
          return {
            id: c.id,
            notes: [],
            length: 1,
            active: false,
          };
        }),
      );

    case 'UPDATE_CELL':
      return updateFrameAt(state, action.frameId, (f) =>
        updateCellOnFrame(f, action.cellId, action.laneId, (c) => action.updater(c)),
      );

    case 'DELETE_CELL':
      return updateFrameAt(state, action.frameId, (f) => {
        if (isLaneRole(f.role) && f.lanes) {
          const targetIdx = action.laneId
            ? f.lanes.findIndex((l) => l.id === action.laneId)
            : f.lanes.findIndex((l) => l.cells.some((c) => c.id === action.cellId));
          if (targetIdx === -1) return f;
          const lane = f.lanes[targetIdx];
          if (lane.cells.length <= 1 || !lane.cells.some((c) => c.id === action.cellId)) {
            return f;
          }
          const lanes = f.lanes.slice();
          lanes[targetIdx] = {
            ...lane,
            cells: lane.cells.filter((c) => c.id !== action.cellId),
          };
          return { ...f, lanes };
        }
        if (!f.cells || f.cells.length <= 1) return f;
        if (!f.cells.some((c) => c.id === action.cellId)) return f;
        return { ...f, cells: f.cells.filter((c) => c.id !== action.cellId) };
      });

    case 'REMOVE_LAST_CELL':
      return updateFrameAt(state, action.frameId, (f) => {
        if (isLaneRole(f.role) && f.lanes) {
          if (action.laneId) {
            return updateLaneAt(f, action.laneId, (lane) =>
              lane.cells.length > 1 ? { ...lane, cells: lane.cells.slice(0, -1) } : lane,
            );
          }
          const canShrink = f.lanes.some((l) => l.cells.length > 1);
          if (!canShrink) return f;
          return {
            ...f,
            lanes: f.lanes.map((lane) =>
              lane.cells.length > 1 ? { ...lane, cells: lane.cells.slice(0, -1) } : lane,
            ),
          };
        }
        if (!f.cells || f.cells.length <= 1) return f;
        return { ...f, cells: f.cells.slice(0, -1) };
      });

    case 'TRIGGER_SNAPSHOT': {
      const snap = state.snapshots.find((s) => s.id === action.snapshotId);
      if (!snap) return state;
      const clonedFrames = JSON.parse(JSON.stringify(snap.frames)) as Frame[];
      return {
        ...state,
        bpm: snap.bpm,
        key: { ...snap.key },
        loopBars: snap.loopBars,
        grid: snap.grid,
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
        key: { ...state.key },
        loopBars: state.loopBars,
        grid: state.grid,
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
  action: ProjectAction,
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
      if (
        changedFrameKeys.length === 2 &&
        changedFrameKeys.includes('params') &&
        changedFrameKeys.includes('texture') &&
        nextFrame.texture
      ) {
        const changedParams = getChangedKeys(prevFrame.params, nextFrame.params);
        const changedTex = getChangedKeys(
          prevFrame.texture ?? DEFAULT_TEXTURE_CONFIG,
          nextFrame.texture,
        );
        if (
          changedParams.length === 1 &&
          changedParams[0] === 'mods' &&
          changedTex.length === 1 &&
          changedTex[0] === 'movementCycles' &&
          typeof nextFrame.texture.movementCycles === 'number'
        ) {
          return `frame:${prevFrame.id}:texture:movementCycles`;
        }
        return undefined;
      }
      if (changedFrameKeys.length !== 1) return undefined;

      const onlyKey = changedFrameKeys[0];
      if (onlyKey === 'name') return `frame:${prevFrame.id}:name`;
      if (onlyKey === 'rawMini') return `frame:${prevFrame.id}:rawMini`;
      if (onlyKey === 'customCode') return `frame:${prevFrame.id}:customCode`;

      if (onlyKey === 'arp' && nextFrame.arp) {
        const prevArp = prevFrame.arp ?? DEFAULT_ARP_CONFIG;
        const changedArp = getChangedKeys(prevArp, nextFrame.arp);
        if (changedArp.length !== 1) return undefined;
        const arpKey = changedArp[0];
        if (
          NUMERIC_ARP_KEYS.has(String(arpKey)) &&
          typeof prevArp[arpKey] === 'number' &&
          typeof nextFrame.arp[arpKey] === 'number'
        ) {
          return `frame:${prevFrame.id}:arp:${String(arpKey)}`;
        }
        return undefined;
      }

      if (onlyKey === 'sampler' && nextFrame.sampler) {
        const prevSampler = prevFrame.sampler ?? DEFAULT_SAMPLER_CONFIG;
        const changedSampler = getChangedKeys(prevSampler, nextFrame.sampler);
        if (changedSampler.length !== 1) return undefined;
        if (
          changedSampler[0] === 'sliceCount' &&
          typeof prevSampler.sliceCount === 'number' &&
          typeof nextFrame.sampler.sliceCount === 'number'
        ) {
          return `frame:${prevFrame.id}:sampler:sliceCount`;
        }
        return undefined;
      }

      if (onlyKey === 'texture' && nextFrame.texture) {
        const prevTex = prevFrame.texture ?? DEFAULT_TEXTURE_CONFIG;
        const changedTex = getChangedKeys(prevTex, nextFrame.texture);
        if (changedTex.length !== 1) return undefined;
        if (
          changedTex[0] === 'movementCycles' &&
          typeof prevTex.movementCycles === 'number' &&
          typeof nextFrame.texture.movementCycles === 'number'
        ) {
          return `frame:${prevFrame.id}:texture:movementCycles`;
        }
        return undefined;
      }

      if (onlyKey === 'params') {
        const changedParams = getChangedKeys(prevFrame.params, nextFrame.params);
        if (changedParams.length !== 1) return undefined;
        const paramKey = changedParams[0];
        if (paramKey === 'mods') {
          const changedMods = getChangedKeys(prevFrame.params.mods, nextFrame.params.mods);
          if (changedMods.length === 1) {
            return `frame:${prevFrame.id}:param:mods:${String(changedMods[0])}`;
          }
          return `frame:${prevFrame.id}:param:mods`;
        }
        if (
          (paramKey === 'crush' || paramKey === 'coarse') &&
          (typeof prevFrame.params[paramKey] === 'number' || prevFrame.params[paramKey] === null) &&
          (typeof nextFrame.params[paramKey] === 'number' || nextFrame.params[paramKey] === null)
        ) {
          return `frame:${prevFrame.id}:param:${String(paramKey)}`;
        }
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
