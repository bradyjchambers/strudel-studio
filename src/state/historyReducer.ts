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
}

export type HistoryAction =
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'BEGIN_GESTURE'; coalesceKey?: string }
  | { type: 'END_GESTURE' }
  | { type: 'RESET_HISTORY'; project: StudioProject }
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

/**
 * Pure 100-step undo/redo history reducer with time-window and pointer-gesture coalescing.
 */
export function historyReducer(
  state: HistoryState,
  action: HistoryAction
): HistoryState {
  switch (action.type) {
    case 'UNDO': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return {
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future],
        lastCoalesceKey: null,
        lastCoalesceAt: 0,
        gestureActive: false,
      };
    }

    case 'REDO': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      return {
        past: [...state.past, state.present].slice(-MAX_HISTORY),
        present: next,
        future: state.future.slice(1),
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

    case 'PROJECT_ACTION': {
      const nextPresent = projectReducer(state.present, action.action);
      if (nextPresent === state.present) return state;

      const key =
        action.coalesceKey ??
        deriveCoalesceKey(state.present, nextPresent, action.action);
      const ts = action.timestamp ?? Date.now();
      const shouldCoalesce =
        Boolean(key) &&
        key === state.lastCoalesceKey &&
        (state.gestureActive || ts - state.lastCoalesceAt <= COALESCE_WINDOW_MS);

      if (shouldCoalesce) {
        return {
          ...state,
          present: nextPresent,
          future: [],
          lastCoalesceAt: ts,
        };
      }

      const nextPast = [...state.past, state.present].slice(-MAX_HISTORY);
      return {
        ...state,
        past: nextPast,
        present: nextPresent,
        future: [],
        lastCoalesceKey: key || null,
        lastCoalesceAt: ts,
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
