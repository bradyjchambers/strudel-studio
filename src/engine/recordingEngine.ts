import type { RecordMode } from '../storage/prefs';
import {
  MAX_STEPS_PER_FRAME,
  type Cell,
  type Frame,
  type Lane,
  type LoopBars,
  type StudioProject,
} from '../types/studio';
import {
  getTargetCellCount,
  isLaneRole,
  makeEmptyCell,
  makeLane,
} from './frameHelpers';
import type { TimingContextSnapshot } from './strudelRuntime';

export interface CyclePositionOptions {
  latencyMs?: number;
  inputTrimMs?: number;
  manualCalibration?: boolean;
}

export interface QuantizedStepResult {
  rawStep: number;
  wrappedStep: number;
  baseStep: number;
  stepFrac: number;
  roundedAbsStep: number;
  stepIndex: number;
  barIndex: number;
  totalSteps: number;
}

export interface RecordedHitTarget {
  frameId: string;
  stepIndex: number;
  notes: string[];
  velocity: number;
  pendingUntilCycle?: number;
  laneId?: string;
  laneSound?: string;
  laneBank?: string;
}

export interface RecordHitResult {
  project: StudioProject;
  wrote: boolean;
  resolvedLaneId?: string;
}

export interface TakeRecord {
  id: string;
  timestamp: string;
  noteCount: number;
  frameId: string;
}

export interface CountInState {
  active: boolean;
  startCycle: number;
  targetArmCycle: number;
  lastClickedBeat: number;
}

export interface CountInAdvanceResult {
  state: CountInState;
  clicks: { beatIndex: number; accent: boolean; beatCycle: number }[];
  completed: boolean;
}

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 1;
  return Math.max(0, Math.min(1, val));
}

/**
 * Converts a DOM/MIDI `eventTimeMs` (`performance.now()` domain) into Strudel's
 * unquantized cycle position using S1/S2 speaker-output timestamp compensation.
 */
export function computeCyclePositionFromEvent(
  eventTimeMs: number,
  timing: TimingContextSnapshot,
  opts?: CyclePositionOptions,
): number {
  const latencyMs = opts?.latencyMs ?? 150;
  const inputTrimMs = opts?.inputTrimMs ?? 0;
  const manualCalibration = opts?.manualCalibration ?? false;
  const ts = timing.outputTimestamp;
  const hasValidOutputTs = Boolean(ts && ts.contextTime > 0 && ts.performanceTime > 0);
  const renderAtEvent = timing.ctxCurrentTime + (eventTimeMs - timing.perfNow) / 1000;

  let heardAudioTime: number;
  if (manualCalibration) {
    heardAudioTime = renderAtEvent - latencyMs / 1000;
  } else if (hasValidOutputTs && ts) {
    heardAudioTime =
      ts.contextTime + (eventTimeMs - ts.performanceTime) / 1000 - inputTrimMs / 1000;
  } else {
    const hwLatencySec = (timing.outputLatency || 0) + (timing.baseLatency || 0);
    heardAudioTime =
      renderAtEvent -
      (hwLatencySec > 0 ? hwLatencySec : latencyMs / 1000) -
      inputTrimMs / 1000;
  }

  const compensatedAudioTime = heardAudioTime - timing.schedulerLatency;
  return (
    timing.schedulerNow +
    (compensatedAudioTime - timing.ctxCurrentTime + timing.clockDuration) *
      timing.schedulerCps
  );
}

/**
 * Quantizes an unquantized `cyclePos` to `(barIndex, stepIndex)` using 40% forward
 * rounding (`stepFrac >= 0.6`) and post-wrap bar calculation.
 */
export function quantizeCycleToStep(
  cyclePos: number,
  loopBars: LoopBars,
  stepsPerBar: number,
): QuantizedStepResult {
  const safeStepsPerBar = Math.max(1, Math.round(stepsPerBar));
  const totalSteps = Math.max(
    1,
    Math.min(MAX_STEPS_PER_FRAME, loopBars * safeStepsPerBar),
  );
  const rawStep = (cyclePos / loopBars) * totalSteps;
  const wrappedStep = ((rawStep % totalSteps) + totalSteps) % totalSteps;
  const baseStep = Math.floor(wrappedStep);
  const stepFrac = wrappedStep - baseStep;
  const roundForward = stepFrac >= 0.6;
  const stepIndex = (roundForward ? baseStep + 1 : baseStep) % totalSteps;
  const barIndex = Math.floor(stepIndex / safeStepsPerBar);
  const roundedAbsStep = Math.floor(rawStep) + (roundForward ? 1 : 0);

  return {
    rawStep,
    wrappedStep,
    baseStep,
    stepFrac,
    roundedAbsStep,
    stepIndex,
    barIndex,
    totalSteps,
  };
}

/**
 * Returns the effective pattern speed multiplier `(fast / slow)` for a frame.
 */
export function getFrameSpeedFactor(frame: Pick<Frame, 'transforms'>): number {
  const fast =
    Number.isFinite(frame.transforms.fast) && frame.transforms.fast > 0
      ? frame.transforms.fast
      : 1;
  const slow =
    Number.isFinite(frame.transforms.slow) && frame.transforms.slow > 0
      ? frame.transforms.slow
      : 1;
  return fast / slow;
}

/**
 * Computes the D11 `pendingUntilCycle` threshold so a newly recorded cell is
 * suppressed during the current pass and matures cleanly before its next loop pass.
 */
export function computePendingUntilCycle(
  roundedAbsStep: number,
  totalSteps: number,
  loopBars: LoopBars,
  cps: number,
  speedFactor = 1,
): number {
  const safeTotalSteps = Math.max(1, totalSteps);
  const safeCps = Number.isFinite(cps) && cps > 0 ? cps : 0.5;
  const safeSpeed = Number.isFinite(speedFactor) && speedFactor > 0 ? speedFactor : 1;

  const targetHitCycle = (roundedAbsStep / safeTotalSteps) * loopBars;
  const effectiveLoopCycles = loopBars / safeSpeed;
  const lookaheadBudget = 0.35 * safeCps;
  const holdCycles =
    effectiveLoopCycles <= lookaheadBudget
      ? 0.5 * effectiveLoopCycles
      : Math.min(0.5, effectiveLoopCycles - lookaheadBudget);

  return targetHitCycle + holdCycles;
}

/**
 * Computes held-note length in grid steps (`>= 1`) from note-on and note-off cycle positions.
 */
export function computeHeldStepLength(
  noteOnCyclePos: number,
  noteOffCyclePos: number,
  loopBars: LoopBars,
  stepsPerBar: number,
): number {
  const safeStepsPerBar = Math.max(1, Math.round(stepsPerBar));
  const totalSteps = Math.max(
    1,
    Math.min(MAX_STEPS_PER_FRAME, loopBars * safeStepsPerBar),
  );
  const deltaCycles = Math.max(0, noteOffCyclePos - noteOnCyclePos);
  const rawSteps = (deltaCycles / loopBars) * totalSteps;
  return Math.max(1, Math.round(rawSteps));
}

function cellsHavePending(cells?: Cell[]): boolean {
  return Boolean(cells?.some((c) => c.pendingUntilCycle !== undefined));
}

/** Returns true if any cell in the project currently carries `pendingUntilCycle`. */
export function hasPendingCells(project: StudioProject): boolean {
  return project.frames.some(
    (f) =>
      cellsHavePending(f.cells) ||
      Boolean(f.lanes?.some((l) => cellsHavePending(l.cells))),
  );
}

/** Returns the minimum `pendingUntilCycle` across all frames/lanes, or `null` if none. */
export function getEarliestPendingUntilCycle(project: StudioProject): number | null {
  let earliest: number | null = null;
  const checkCells = (cells?: Cell[]) => {
    if (!cells) return;
    for (const c of cells) {
      if (
        typeof c.pendingUntilCycle === 'number' &&
        Number.isFinite(c.pendingUntilCycle) &&
        (earliest === null || c.pendingUntilCycle < earliest)
      ) {
        earliest = c.pendingUntilCycle;
      }
    }
  };
  for (const frame of project.frames) {
    checkCells(frame.cells);
    if (frame.lanes) {
      for (const lane of frame.lanes) {
        checkCells(lane.cells);
      }
    }
  }
  return earliest;
}

function mapCellsIfChanged(
  cells: Cell[],
  mapper: (cell: Cell) => Cell,
): Cell[] {
  let changed = false;
  const next = cells.map((cell) => {
    const updated = mapper(cell);
    if (updated !== cell) changed = true;
    return updated;
  });
  return changed ? next : cells;
}

function clearPendingOnCell(cell: Cell, currentCycle?: number): Cell {
  if (cell.pendingUntilCycle === undefined) return cell;
  if (currentCycle !== undefined && currentCycle < cell.pendingUntilCycle) {
    return cell;
  }
  const { pendingUntilCycle: _removed, ...rest } = cell;
  return rest;
}

function updatePendingAcrossProject(
  project: StudioProject,
  currentCycle?: number,
): StudioProject {
  let framesChanged = false;
  const nextFrames = project.frames.map((frame) => {
    let frameChanged = false;
    let nextCells = frame.cells;
    if (frame.cells) {
      const mapped = mapCellsIfChanged(frame.cells, (c) =>
        clearPendingOnCell(c, currentCycle),
      );
      if (mapped !== frame.cells) {
        nextCells = mapped;
        frameChanged = true;
      }
    }

    let nextLanes = frame.lanes;
    if (frame.lanes) {
      let lanesChanged = false;
      const mappedLanes = frame.lanes.map((lane) => {
        const mapped = mapCellsIfChanged(lane.cells, (c) =>
          clearPendingOnCell(c, currentCycle),
        );
        if (mapped !== lane.cells) {
          lanesChanged = true;
          return { ...lane, cells: mapped };
        }
        return lane;
      });
      if (lanesChanged) {
        nextLanes = mappedLanes;
        frameChanged = true;
      }
    }

    if (!frameChanged) return frame;
    framesChanged = true;
    return {
      ...frame,
      ...(nextCells !== undefined ? { cells: nextCells } : {}),
      ...(nextLanes !== undefined ? { lanes: nextLanes } : {}),
    };
  });

  return framesChanged ? { ...project, frames: nextFrames } : project;
}

/**
 * Clears `pendingUntilCycle` on cells whose maturation cycle `<= currentCycle`.
 * Preserves object identity when nothing matures.
 */
export function maturePendingCellsInProject(
  project: StudioProject,
  currentCycle: number,
): StudioProject {
  return updatePendingAcrossProject(project, currentCycle);
}

/**
 * Strips all `pendingUntilCycle` markers across a project (used on transport stop).
 */
export function stripPendingCellsInProject(project: StudioProject): StudioProject {
  return updatePendingAcrossProject(project, undefined);
}

function isCellEmptyOrInactive(cell: Cell): boolean {
  return !cell.active || cell.notes.length === 0;
}

function writeCellForMode(
  cell: Cell,
  notes: string[],
  velocity: number,
  pendingUntilCycle: number | undefined,
  mode: RecordMode,
  isMelodicStackable: boolean,
  cellKey: string,
  touchedCellKeys?: Set<string>,
): { cell: Cell; wrote: boolean } {
  const cleanVel = clamp01(velocity);
  const empty = isCellEmptyOrInactive(cell);

  if (mode === 'fillRests') {
    if (!empty) return { cell, wrote: false };
    return {
      wrote: true,
      cell: {
        id: cell.id,
        notes: [...notes],
        length: 1,
        active: true,
        velocity: cleanVel,
        ...(pendingUntilCycle !== undefined ? { pendingUntilCycle } : {}),
      },
    };
  }

  if (mode === 'overdub') {
    if (isMelodicStackable && !empty) {
      const merged = [...cell.notes];
      for (const n of notes) {
        if (!merged.includes(n)) merged.push(n);
      }
      const { altValues: _droppedAlt, ...rest } = cell;
      return {
        wrote: true,
        cell: {
          ...rest,
          notes: merged,
          active: true,
          velocity: cleanVel,
          ...(pendingUntilCycle !== undefined ? { pendingUntilCycle } : {}),
        },
      };
    }

    return {
      wrote: true,
      cell: {
        id: cell.id,
        notes: [...notes],
        length: 1,
        active: true,
        velocity: cleanVel,
        ...(pendingUntilCycle !== undefined ? { pendingUntilCycle } : {}),
      },
    };
  }

  // mode === 'replace'
  const alreadyTouchedInTake = Boolean(touchedCellKeys?.has(cellKey));
  if (alreadyTouchedInTake && isMelodicStackable && !empty) {
    const merged = [...cell.notes];
    for (const n of notes) {
      if (!merged.includes(n)) merged.push(n);
    }
    return {
      wrote: true,
      cell: {
        ...cell,
        notes: merged,
        active: true,
        velocity: cleanVel,
        ...(pendingUntilCycle !== undefined ? { pendingUntilCycle } : {}),
      },
    };
  }

  touchedCellKeys?.add(cellKey);
  return {
    wrote: true,
    cell: {
      id: cell.id,
      notes: [...notes],
      length: 1,
      active: true,
      velocity: cleanVel,
      ...(pendingUntilCycle !== undefined ? { pendingUntilCycle } : {}),
    },
  };
}

/**
 * Pure cell writer for a quantized live-recorded hit (`fillRests`, `overdub`, `replace`).
 */
export function applyRecordedNoteOn(
  project: StudioProject,
  target: RecordedHitTarget,
  mode: RecordMode,
  touchedCellKeys?: Set<string>,
): RecordHitResult {
  const frameIdx = project.frames.findIndex((f) => f.id === target.frameId);
  if (frameIdx === -1) return { project, wrote: false };

  const frame = project.frames[frameIdx];
  if (frame.role === 'custom') return { project, wrote: false };

  if (isLaneRole(frame.role)) {
    const lanes = frame.lanes ?? [];
    let laneIdx = target.laneId
      ? lanes.findIndex((l) => l.id === target.laneId)
      : -1;
    if (laneIdx === -1 && target.laneSound) {
      const needle = target.laneSound.toLowerCase();
      laneIdx = lanes.findIndex((l) => l.sound.toLowerCase() === needle);
    }

    let nextLanes: Lane[];
    let targetLane: Lane;
    if (laneIdx === -1) {
      if (!target.laneSound) return { project, wrote: false };
      const targetCount =
        lanes[0]?.cells.length ??
        getTargetCellCount(frame, project.loopBars, project.grid);
      targetLane = makeLane(
        target.laneSound,
        Array.from({ length: targetCount }, () => makeEmptyCell()),
        target.laneBank !== undefined ? { bank: target.laneBank } : undefined,
      );
      nextLanes = [...lanes, targetLane];
      laneIdx = nextLanes.length - 1;
    } else {
      targetLane = lanes[laneIdx];
      nextLanes = lanes.slice();
    }

    const cells = targetLane.cells;
    if (target.stepIndex < 0 || target.stepIndex >= cells.length) {
      return { project, wrote: false };
    }

    const cellKey = `${frame.id}:${targetLane.id}:${target.stepIndex}`;
    const hitNotes = target.notes.length > 0 ? target.notes : [targetLane.sound];
    const { cell: nextCell, wrote } = writeCellForMode(
      cells[target.stepIndex],
      hitNotes,
      target.velocity,
      target.pendingUntilCycle,
      mode,
      false,
      cellKey,
      touchedCellKeys,
    );

    if (!wrote) {
      return { project, wrote: false, resolvedLaneId: targetLane.id };
    }

    const nextCells = cells.slice();
    nextCells[target.stepIndex] = nextCell;
    nextLanes[laneIdx] = { ...targetLane, cells: nextCells };

    const nextFrames = project.frames.slice();
    nextFrames[frameIdx] = { ...frame, lanes: nextLanes };
    return {
      project: { ...project, frames: nextFrames },
      wrote: true,
      resolvedLaneId: targetLane.id,
    };
  }

  // Non-lane frames (melodic, chords, sampler, texture)
  const cells = frame.cells ?? [];
  if (target.stepIndex < 0 || target.stepIndex >= cells.length) {
    return { project, wrote: false };
  }

  const isMelodicStackable =
    frame.role !== 'sampler' && frame.role !== 'texture';
  const cellKey = `${frame.id}::${target.stepIndex}`;
  const { cell: nextCell, wrote } = writeCellForMode(
    cells[target.stepIndex],
    target.notes,
    target.velocity,
    target.pendingUntilCycle,
    mode,
    isMelodicStackable,
    cellKey,
    touchedCellKeys,
  );

  if (!wrote) return { project, wrote: false };

  const nextCells = cells.slice();
  nextCells[target.stepIndex] = nextCell;
  const nextFrames = project.frames.slice();
  nextFrames[frameIdx] = { ...frame, cells: nextCells };
  return { project: { ...project, frames: nextFrames }, wrote: true };
}

/**
 * Updates `cell.length` on note-off for a held recorded note, clamped to frame bounds.
 */
export function applyRecordedNoteLength(
  project: StudioProject,
  params: {
    frameId: string;
    laneId?: string;
    stepIndex: number;
    stepLength: number;
  },
): StudioProject {
  const frameIdx = project.frames.findIndex((f) => f.id === params.frameId);
  if (frameIdx === -1) return project;
  const frame = project.frames[frameIdx];

  if (isLaneRole(frame.role)) {
    if (!frame.lanes || !params.laneId) return project;
    const laneIdx = frame.lanes.findIndex((l) => l.id === params.laneId);
    if (laneIdx === -1) return project;
    const lane = frame.lanes[laneIdx];
    const cell = lane.cells[params.stepIndex];
    if (!cell || !cell.active) return project;

    const maxLen = Math.max(1, lane.cells.length - params.stepIndex);
    const nextLen = Math.max(cell.length || 1, Math.min(maxLen, Math.round(params.stepLength)));
    if (cell.length === nextLen) return project;

    const nextCells = lane.cells.slice();
    nextCells[params.stepIndex] = { ...cell, length: nextLen };
    const nextLanes = frame.lanes.slice();
    nextLanes[laneIdx] = { ...lane, cells: nextCells };
    const nextFrames = project.frames.slice();
    nextFrames[frameIdx] = { ...frame, lanes: nextLanes };
    return { ...project, frames: nextFrames };
  }

  const cells = frame.cells ?? [];
  const cell = cells[params.stepIndex];
  if (!cell || !cell.active) return project;

  const maxLen = Math.max(1, cells.length - params.stepIndex);
  const nextLen = Math.max(cell.length || 1, Math.min(maxLen, Math.round(params.stepLength)));
  if (cell.length === nextLen) return project;

  const nextCells = cells.slice();
  nextCells[params.stepIndex] = { ...cell, length: nextLen };
  const nextFrames = project.frames.slice();
  nextFrames[frameIdx] = { ...frame, cells: nextCells };
  return { ...project, frames: nextFrames };
}

let takeCounter = 0;

/** Creates a take summary record for the Perform Mode Takes list. */
export function createTakeRecord(
  frameId: string,
  noteCount: number,
  id?: string,
): TakeRecord {
  takeCounter += 1;
  return {
    id: id ?? `tk_${Date.now().toString(36)}_${takeCounter.toString(36)}`,
    timestamp: new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    noteCount: Math.max(0, Math.round(noteCount)),
    frameId,
  };
}

/** Prepends a take record and caps the list to the most recent `maxTakes` (default 5). */
export function appendTakeRecord(
  takes: TakeRecord[],
  next: TakeRecord,
  maxTakes = 5,
): TakeRecord[] {
  return [next, ...takes].slice(0, Math.max(1, maxTakes));
}

/**
 * Initializes a 1-bar (4-beat) count-in state aligned to the next whole bar boundary.
 */
export function createCountInState(cycleNow: number): CountInState {
  const safeNow = Number.isFinite(cycleNow) && cycleNow >= 0 ? cycleNow : 0;
  const startCycle = safeNow < 0.05 ? 0 : Math.ceil(safeNow);
  return {
    active: true,
    startCycle,
    targetArmCycle: startCycle + 1,
    lastClickedBeat: -1,
  };
}

/**
 * Advances a 1-bar count-in state against `cycleNow`, emitting any quarter-note clicks
 * due and signaling `completed: true` once `cycleNow >= targetArmCycle`.
 */
export function advanceCountInState(
  state: CountInState,
  cycleNow: number,
): CountInAdvanceResult {
  if (!state.active) {
    return { state, clicks: [], completed: false };
  }

  if (cycleNow >= state.targetArmCycle) {
    return {
      state: { ...state, active: false },
      clicks: [],
      completed: true,
    };
  }

  if (cycleNow < state.startCycle) {
    return { state, clicks: [], completed: false };
  }

  const currentBeat = Math.min(3, Math.floor((cycleNow - state.startCycle) * 4));
  const clicks: { beatIndex: number; accent: boolean; beatCycle: number }[] = [];
  for (let b = state.lastClickedBeat + 1; b <= currentBeat; b += 1) {
    clicks.push({
      beatIndex: b,
      accent: b === 0,
      beatCycle: state.startCycle + b / 4,
    });
  }

  if (clicks.length === 0) {
    return { state, clicks: [], completed: false };
  }

  return {
    state: { ...state, lastClickedBeat: currentBeat },
    clicks,
    completed: false,
  };
}
