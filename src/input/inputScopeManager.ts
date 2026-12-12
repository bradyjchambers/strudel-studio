import type { PitchInputMode, Role } from '../types/studio';
import {
  mapKeyboardCodeToPerformInput,
  type PerformInputMapping,
} from './noteEvents';

export type InputScope = 'text' | 'modal' | 'perform' | 'scene';

export type TrialNavDirection = 'left' | 'right' | 'up' | 'down';

export type InputKeyEvent = Pick<
  KeyboardEvent,
  'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'
> & {
  repeat?: boolean;
};

export interface InputScopeContext {
  isEditingText: boolean;
  isFormControl?: boolean;
  modalOpen: boolean;
  performModeOpen: boolean;
  trialActive?: boolean;
  hasSelectedCell: boolean;
  snapshotCount: number;
  performRole?: Role;
  performPitchInput?: PitchInputMode;
  performOctave?: number;
}

export type ScopedInputAction =
  | { type: 'HUSH' }
  | { type: 'CLOSE_MODAL' }
  | { type: 'BLUR_TEXT' }
  | { type: 'ENTER_PERFORM' }
  | { type: 'EXIT_PERFORM' }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'TOGGLE_PLAY' }
  | { type: 'CLEAR_SELECTED_CELL' }
  | { type: 'TRIGGER_SNAPSHOT'; index: number }
  | { type: 'FOCUS_EXPLORER_SEARCH' }
  | { type: 'TOGGLE_ARM' }
  | { type: 'UNDO_TAKE' }
  | { type: 'TOGGLE_TRIAL' }
  | { type: 'COMMIT_TRIAL' }
  | { type: 'CANCEL_TRIAL' }
  | { type: 'LOOP_BARS_DEC' }
  | { type: 'LOOP_BARS_INC' }
  | { type: 'TRIAL_NAV'; direction: TrialNavDirection }
  | { type: 'PERFORM_INSTRUMENT_KEY'; code: string; mapping: PerformInputMapping }
  | { type: 'PERFORM_OCTAVE_SHIFT'; delta: -1 | 1 };

const ARROW_DIRECTION_MAP: Readonly<Record<string, TrialNavDirection>> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

function isEscapeKey(e: InputKeyEvent): boolean {
  return e.key === 'Escape' || e.code === 'Escape';
}

function resolveUndoRedo(e: InputKeyEvent): ScopedInputAction | null {
  const lowerKey = (e.key || '').toLowerCase();
  const isZ = lowerKey === 'z' || (!e.key && e.code === 'KeyZ');
  const isY = lowerKey === 'y' || (!e.key && e.code === 'KeyY');

  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && isZ) {
    return { type: 'UNDO' };
  }

  if (
    ((e.ctrlKey || e.metaKey) && !e.altKey && e.shiftKey && isZ) ||
    (e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && isY)
  ) {
    return { type: 'REDO' };
  }

  return null;
}

function resolveTextScope(e: InputKeyEvent, ctx: InputScopeContext): ScopedInputAction | null {
  if (!isEscapeKey(e)) {
    return null;
  }
  if (ctx.modalOpen) return { type: 'CLOSE_MODAL' };
  if (ctx.performModeOpen) return { type: 'EXIT_PERFORM' };
  return { type: 'BLUR_TEXT' };
}

function resolveModalScope(e: InputKeyEvent): ScopedInputAction | null {
  return isEscapeKey(e) ? { type: 'CLOSE_MODAL' } : null;
}

function resolvePerformScope(e: InputKeyEvent, ctx: InputScopeContext): ScopedInputAction | null {
  if (isEscapeKey(e)) {
    if (e.repeat) return null;
    return ctx.trialActive ? { type: 'CANCEL_TRIAL' } : { type: 'EXIT_PERFORM' };
  }

  const undoRedo = resolveUndoRedo(e);
  if (undoRedo) return undoRedo;

  if (ctx.isFormControl) {
    return null;
  }

  const noCmdAlt = !e.ctrlKey && !e.metaKey && !e.altKey;

  if (noCmdAlt) {
    const arrowDir = ARROW_DIRECTION_MAP[e.code] ?? ARROW_DIRECTION_MAP[e.key];
    if (arrowDir) {
      return { type: 'TRIAL_NAV', direction: arrowDir };
    }
  }

  if (e.repeat) {
    return null;
  }

  if (noCmdAlt) {
    if (e.code === 'Space' || (!e.code && e.key === ' ')) {
      return { type: 'TOGGLE_PLAY' };
    }
    if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.key === 'Enter') {
      return ctx.trialActive ? { type: 'COMMIT_TRIAL' } : { type: 'TOGGLE_ARM' };
    }
    if (e.code === 'Backspace' || e.key === 'Backspace') {
      return { type: 'UNDO_TAKE' };
    }
    if (e.code === 'Tab' || e.key === 'Tab') {
      return { type: 'TOGGLE_TRIAL' };
    }
    if (e.code === 'BracketLeft' || e.key === '[') {
      return { type: 'LOOP_BARS_DEC' };
    }
    if (e.code === 'BracketRight' || e.key === ']') {
      return { type: 'LOOP_BARS_INC' };
    }
  }

  const mapping = mapKeyboardCodeToPerformInput(
    e.code,
    ctx.performRole ?? 'drums',
    ctx.performPitchInput ?? 'none',
    ctx.performOctave ?? 3,
    {
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
    },
  );

  if (!mapping) {
    return null;
  }

  if (mapping.kind === 'octave') {
    return { type: 'PERFORM_OCTAVE_SHIFT', delta: mapping.delta };
  }

  return { type: 'PERFORM_INSTRUMENT_KEY', code: e.code, mapping };
}

function resolveSceneScope(e: InputKeyEvent, ctx: InputScopeContext): ScopedInputAction | null {
  if (isEscapeKey(e)) {
    return ctx.trialActive ? { type: 'CANCEL_TRIAL' } : { type: 'HUSH' };
  }

  const undoRedo = resolveUndoRedo(e);
  if (undoRedo) return undoRedo;

  if (ctx.isFormControl) {
    return null;
  }

  const noCmdAlt = !e.ctrlKey && !e.metaKey && !e.altKey;

  if (ctx.trialActive && noCmdAlt) {
    const arrowDir = ARROW_DIRECTION_MAP[e.code] ?? ARROW_DIRECTION_MAP[e.key];
    if (arrowDir) {
      return { type: 'TRIAL_NAV', direction: arrowDir };
    }
    if (!e.repeat && (e.code === 'Enter' || e.code === 'NumpadEnter' || e.key === 'Enter')) {
      return { type: 'COMMIT_TRIAL' };
    }
  }

  if ((e.code === 'Space' || (!e.code && e.key === ' ')) && noCmdAlt) {
    return { type: 'TOGGLE_PLAY' };
  }

  if (
    (e.key === 'Delete' ||
      e.key === 'Backspace' ||
      e.code === 'Delete' ||
      e.code === 'Backspace') &&
    ctx.hasSelectedCell &&
    noCmdAlt
  ) {
    return { type: 'CLEAR_SELECTED_CELL' };
  }

  if (noCmdAlt) {
    let digitMatch = /^[1-6]$/.exec(e.key);
    if (!digitMatch && !e.key && !e.shiftKey) {
      const codeMatch = /^Digit([1-6])$/.exec(e.code);
      if (codeMatch) {
        digitMatch = codeMatch;
      }
    }
    if (digitMatch) {
      const index = Number(digitMatch[0].replace('Digit', '')) - 1;
      if (index < ctx.snapshotCount) {
        return { type: 'TRIGGER_SNAPSHOT', index };
      }
    }
  }

  if (e.key === '/' && noCmdAlt) {
    return { type: 'FOCUS_EXPLORER_SEARCH' };
  }

  if (
    !e.repeat &&
    noCmdAlt &&
    !e.shiftKey &&
    (e.code === 'KeyP' || (!e.code && e.key.toLowerCase() === 'p'))
  ) {
    return { type: 'ENTER_PERFORM' };
  }

  return null;
}

/**
 * Returns the active input scope in strict priority order:
 * `text > modal > perform > scene`.
 */
export function getActiveInputScope(
  ctx: Pick<InputScopeContext, 'isEditingText' | 'modalOpen' | 'performModeOpen'>,
): InputScope {
  if (ctx.isEditingText) return 'text';
  if (ctx.modalOpen) return 'modal';
  if (ctx.performModeOpen) return 'perform';
  return 'scene';
}

/**
 * Resolves a keyboard event within the highest-priority active scope.
 * Lower-priority scopes never receive keys handled or shadowed by a higher scope.
 */
export function resolveScopedInput(
  e: InputKeyEvent,
  ctx: InputScopeContext,
): ScopedInputAction | null {
  const scope = getActiveInputScope(ctx);
  switch (scope) {
    case 'text':
      return resolveTextScope(e, ctx);
    case 'modal':
      return resolveModalScope(e);
    case 'perform':
      return resolvePerformScope(e, ctx);
    case 'scene':
      return resolveSceneScope(e, ctx);
  }
}

export class InputScopeManager {
  getScope(ctx: Pick<InputScopeContext, 'isEditingText' | 'modalOpen' | 'performModeOpen'>): InputScope {
    return getActiveInputScope(ctx);
  }

  resolve(e: InputKeyEvent, ctx: InputScopeContext): ScopedInputAction | null {
    return resolveScopedInput(e, ctx);
  }
}

export const inputScopeManager = new InputScopeManager();
