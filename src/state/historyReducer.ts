import {
  maturePendingCellsInProject,
  stripPendingCellsInProject,
} from '../engine/recordingEngine';
import type { StudioProject } from '../types/studio';
import {
  deriveCoalesceKey,
  projectReducer,
  type ProjectAction,
} from './projectReducer';

export const MAX_HISTORY = 100;
export const COALESCE_WINDOW_MS = 600;

export interface HistoryState<T = StudioProject> {
  past: T[];
  present: T;
  future: T[];
  lastCoalesceKey: string | null;
  lastCoalesceAt: number;
  gestureActive: boolean;
  takeBaseline?: T | null;
}

export type HistoryAction =
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'BEGIN_GESTURE'; coalesceKey?: string }
  | { type: 'END_GESTURE' }
  | { type: 'RESET_HISTORY'; project: StudioProject }
  | { type: 'BEGIN_TAKE' }
  | { type: 'UPDATE_LIVE_PROJECT'; updater: (project: StudioProject) => StudioProject }
  | { type: 'COMMIT_TAKE' }
  | { type: 'MATURE_PENDING_CELLS'; currentCycle: number }
  | { type: 'CLEAR_PENDING_CELLS' }
  | { type: 'PROJECT_ACTION'; action: ProjectAction; coalesceKey?: string; timestamp?: number };

/**
 * Creates a fresh HistoryState with empty undo/redo stacks for the given initial project.
 */
export function createHistoryState<T = StudioProject>(initial: T): HistoryState<T> {
  return {
    past: [],
    present: initial,
    future: [],
    lastCoalesceKey: null,
    lastCoalesceAt: 0,
    gestureActive: false,
  };
}

function finalizeTakeBaseline(state: HistoryState): HistoryState {
  const baseline = state.takeBaseline;
  if (!baseline) return state;
  const { takeBaseline: _cleared, ...rest } = state;
  if (state.present === baseline) {
    return rest;
  }
  return {
    ...rest,
    past: [...state.past, baseline].slice(-MAX_HISTORY),
    future: [],
    lastCoalesceKey: null,
    lastCoalesceAt: 0,
  };
}

/**
 * Pure 100-step undo/redo history reducer with time-window and pointer-gesture coalescing.
 */
export function historyReducer(
  state: HistoryState,
  action: HistoryAction
): HistoryState {
  switch (action.type) {
    case 'UNDO': {
      const base = finalizeTakeBaseline(state);
      if (base.past.length === 0) return base;
      const previous = base.past[base.past.length - 1];
      return {
        past: base.past.slice(0, -1),
        present: previous,
        future: [base.present, ...base.future],
        lastCoalesceKey: null,
        lastCoalesceAt: 0,
        gestureActive: false,
      };
    }

    case 'REDO': {
      const base = finalizeTakeBaseline(state);
      if (base.future.length === 0) return base;
      const next = base.future[0];
      return {
        past: [...base.past, base.present].slice(-MAX_HISTORY),
        present: next,
        future: base.future.slice(1),
        lastCoalesceKey: null,
        lastCoalesceAt: 0,
        gestureActive: false,
      };
    }

    case 'BEGIN_GESTURE': {
      // Clear previous coalesce key/timestamp so separate gestures never merge,
      // and the first edit in this gesture always pushes an undo checkpoint.
      return {
        ...state,
        gestureActive: true,
        lastCoalesceKey: null,
        lastCoalesceAt: 0,
      };
    }

    case 'END_GESTURE': {
      return {
        ...state,
        gestureActive: false,
        lastCoalesceKey: null,
        lastCoalesceAt: 0,
      };
    }

    case 'RESET_HISTORY':
      return createHistoryState(action.project);

    case 'BEGIN_TAKE':
      if (state.takeBaseline) return state;
      return {
        ...state,
        takeBaseline: state.present,
      };

    case 'UPDATE_LIVE_PROJECT': {
      const nextPresent = action.updater(state.present);
      if (nextPresent === state.present) return state;
      return {
        ...state,
        present: nextPresent,
      };
    }

    case 'COMMIT_TAKE':
      return finalizeTakeBaseline(state);

    case 'MATURE_PENDING_CELLS': {
      const nextPresent = maturePendingCellsInProject(state.present, action.currentCycle);
      if (nextPresent === state.present) return state;
      return {
        ...state,
        present: nextPresent,
      };
    }

    case 'CLEAR_PENDING_CELLS': {
      const nextPresent = stripPendingCellsInProject(state.present);
      let pastChanged = false;
      const nextPast = state.past.map((p) => {
        const stripped = stripPendingCellsInProject(p);
        if (stripped !== p) pastChanged = true;
        return stripped;
      });
      let futureChanged = false;
      const nextFuture = state.future.map((f) => {
        const stripped = stripPendingCellsInProject(f);
        if (stripped !== f) futureChanged = true;
        return stripped;
      });
      const nextBaseline = state.takeBaseline
        ? stripPendingCellsInProject(state.takeBaseline)
        : state.takeBaseline;
      if (
        nextPresent === state.present &&
        !pastChanged &&
        !futureChanged &&
        nextBaseline === state.takeBaseline
      ) {
        return state;
      }
      return {
        ...state,
        present: nextPresent,
        past: pastChanged ? nextPast : state.past,
        future: futureChanged ? nextFuture : state.future,
        ...(state.takeBaseline !== undefined ? { takeBaseline: nextBaseline } : {}),
      };
    }

    case 'PROJECT_ACTION': {
      const nextPresent = projectReducer(state.present, action.action);
      if (nextPresent === state.present) return state;

      const hadActiveTake = Boolean(state.takeBaseline);
      const base = finalizeTakeBaseline(state);

      const key =
        action.coalesceKey ??
        deriveCoalesceKey(base.present, nextPresent, action.action);
      const ts = action.timestamp ?? Date.now();
      const shouldCoalesce =
        Boolean(key) &&
        key === base.lastCoalesceKey &&
        (base.gestureActive || ts - base.lastCoalesceAt <= COALESCE_WINDOW_MS);

      if (shouldCoalesce) {
        return {
          ...base,
          present: nextPresent,
          future: [],
          lastCoalesceAt: ts,
          ...(hadActiveTake ? { takeBaseline: nextPresent } : {}),
        };
      }

      const nextPast = [...base.past, base.present].slice(-MAX_HISTORY);
      return {
        ...base,
        past: nextPast,
        present: nextPresent,
        future: [],
        lastCoalesceKey: key || null,
        lastCoalesceAt: ts,
        ...(hadActiveTake ? { takeBaseline: nextPresent } : {}),
      };
    }
  }
}

export function canUndo<T = StudioProject>(state: HistoryState<T>): boolean {
  return state.past.length > 0;
}

export function canRedo<T = StudioProject>(state: HistoryState<T>): boolean {
  return state.future.length > 0;
}
