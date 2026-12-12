import { useEffect } from 'react';
import {
  inputScopeManager,
  type ScopedInputAction,
  type TrialNavDirection,
} from '../input/inputScopeManager';
import {
  mapKeyboardCodeToPerformInput,
  type PerformInputMapping,
} from '../input/noteEvents';
import type { PitchInputMode, Role } from '../types/studio';

export type ShortcutKeyEvent = Pick<
  KeyboardEvent,
  'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'
> & {
  repeat?: boolean;
};

export interface ShortcutContext {
  isEditingText: boolean;
  isFormControl?: boolean;
  helpOpen: boolean;
  modalOpen?: boolean;
  performModeOpen?: boolean;
  trialActive?: boolean;
  performRole?: Role;
  performPitchInput?: PitchInputMode;
  performOctave?: number;
  hasSelectedCell: boolean;
  snapshotCount: number;
}

const NON_TEXT_INPUT_TYPES = new Set([
  'range',
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'file',
  'color',
  'image',
]);

export interface TargetFocusClassification {
  isEditingText: boolean;
  isFormControl: boolean;
}

export function classifyShortcutTarget(
  target: (Pick<HTMLElement, 'tagName' | 'isContentEditable'> & { type?: string }) | null,
): TargetFocusClassification {
  if (!target) {
    return { isEditingText: false, isFormControl: false };
  }

  const tag = target.tagName.toUpperCase();
  if (tag === 'TEXTAREA' || target.isContentEditable) {
    return { isEditingText: true, isFormControl: true };
  }

  if (tag === 'SELECT') {
    return { isEditingText: false, isFormControl: true };
  }

  if (tag === 'INPUT') {
    const inputType = (target.type || 'text').toLowerCase();
    const isTextEntry = !NON_TEXT_INPUT_TYPES.has(inputType);
    return { isEditingText: isTextEntry, isFormControl: true };
  }

  return { isEditingText: false, isFormControl: false };
}

export type ShortcutAction = ScopedInputAction;

export function resolveShortcutAction(
  e: ShortcutKeyEvent,
  ctx: ShortcutContext,
): ShortcutAction | null {
  const modalOpen = ctx.modalOpen ?? ctx.helpOpen;
  const performModeOpen = ctx.performModeOpen ?? false;

  const action = inputScopeManager.resolve(e, {
    isEditingText: ctx.isEditingText,
    isFormControl: ctx.isFormControl,
    modalOpen,
    performModeOpen,
    trialActive: ctx.trialActive,
    hasSelectedCell: ctx.hasSelectedCell,
    snapshotCount: ctx.snapshotCount,
    performRole: ctx.performRole,
    performPitchInput: ctx.performPitchInput,
    performOctave: ctx.performOctave,
  });

  // Preserve backward-compatible resolveShortcutAction semantics for legacy callers
  // that only pass `helpOpen` without explicit `modalOpen` / `performModeOpen`.
  if (ctx.modalOpen === undefined && ctx.helpOpen && action?.type === 'CLOSE_MODAL') {
    return null;
  }
  if (
    ctx.modalOpen === undefined &&
    ctx.performModeOpen === undefined &&
    ctx.isEditingText &&
    !ctx.helpOpen &&
    action?.type === 'BLUR_TEXT'
  ) {
    return { type: 'HUSH' };
  }

  return action;
}

export interface UseShortcutsOptions {
  helpOpen: boolean;
  modalOpen?: boolean;
  performModeOpen?: boolean;
  trialActive?: boolean;
  performRole?: Role;
  performPitchInput?: PitchInputMode;
  performOctave?: number;
  hasSelectedCell: boolean;
  snapshotCount: number;
  onHush: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onTogglePlay: () => void;
  onClearSelectedCell: () => void;
  onTriggerSnapshot: (index: number) => void;
  onFocusExplorerSearch?: () => void;
  onCloseModal?: () => void;
  onEnterPerform?: () => void;
  onExitPerform?: () => void;
  onToggleArm?: () => void;
  onUndoTake?: () => void;
  onToggleTrial?: () => void;
  onCommitTrial?: () => void;
  onCancelTrial?: () => void;
  onLoopBarsDec?: () => void;
  onLoopBarsInc?: () => void;
  onTrialNav?: (direction: TrialNavDirection) => void;
  onPerformInstrumentKey?: (mapping: PerformInputMapping, code: string) => void;
  onPerformInstrumentKeyUp?: (code: string) => void;
  onPerformOctaveShift?: (delta: -1 | 1) => void;
}

export function useShortcuts({
  helpOpen,
  modalOpen,
  performModeOpen = false,
  trialActive = false,
  performRole = 'drums',
  performPitchInput = 'none',
  performOctave = 3,
  hasSelectedCell,
  snapshotCount,
  onHush,
  onUndo,
  onRedo,
  onTogglePlay,
  onClearSelectedCell,
  onTriggerSnapshot,
  onFocusExplorerSearch,
  onCloseModal,
  onEnterPerform,
  onExitPerform,
  onToggleArm,
  onUndoTake,
  onToggleTrial,
  onCommitTrial,
  onCancelTrial,
  onLoopBarsDec,
  onLoopBarsInc,
  onTrialNav,
  onPerformInstrumentKey,
  onPerformInstrumentKeyUp,
  onPerformOctaveShift,
}: UseShortcutsOptions): void {
  const effectiveModalOpen = modalOpen ?? helpOpen;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as (HTMLElement & { type?: string }) | null;
      const { isEditingText, isFormControl } = classifyShortcutTarget(target);

      const action = inputScopeManager.resolve(e, {
        isEditingText,
        isFormControl,
        modalOpen: effectiveModalOpen,
        performModeOpen,
        trialActive,
        hasSelectedCell,
        snapshotCount,
        performRole,
        performPitchInput,
        performOctave,
      });

      if (!action) return;

      if (action.type === 'CLOSE_MODAL') {
        if (onCloseModal) {
          e.preventDefault();
          onCloseModal();
        }
        return;
      }

      if (action.type === 'BLUR_TEXT') {
        if (target && typeof target.blur === 'function') {
          target.blur();
        }
        return;
      }

      e.preventDefault();
      switch (action.type) {
        case 'HUSH':
          onHush();
          break;
        case 'UNDO':
          onUndo();
          break;
        case 'REDO':
          onRedo();
          break;
        case 'TOGGLE_PLAY':
          onTogglePlay();
          break;
        case 'CLEAR_SELECTED_CELL':
          onClearSelectedCell();
          break;
        case 'TRIGGER_SNAPSHOT':
          onTriggerSnapshot(action.index);
          break;
        case 'FOCUS_EXPLORER_SEARCH':
          onFocusExplorerSearch?.();
          break;
        case 'ENTER_PERFORM':
          onEnterPerform?.();
          break;
        case 'EXIT_PERFORM':
          onExitPerform?.();
          break;
        case 'TOGGLE_ARM':
          onToggleArm?.();
          break;
        case 'UNDO_TAKE':
          onUndoTake?.();
          break;
        case 'TOGGLE_TRIAL':
          onToggleTrial?.();
          break;
        case 'COMMIT_TRIAL':
          onCommitTrial?.();
          break;
        case 'CANCEL_TRIAL':
          onCancelTrial?.();
          break;
        case 'LOOP_BARS_DEC':
          onLoopBarsDec?.();
          break;
        case 'LOOP_BARS_INC':
          onLoopBarsInc?.();
          break;
        case 'TRIAL_NAV':
          onTrialNav?.(action.direction);
          break;
        case 'PERFORM_INSTRUMENT_KEY':
          onPerformInstrumentKey?.(action.mapping, action.code);
          break;
        case 'PERFORM_OCTAVE_SHIFT':
          onPerformOctaveShift?.(action.delta);
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (!performModeOpen || !onPerformInstrumentKeyUp) return;
      const target = e.target as (HTMLElement & { type?: string }) | null;
      const { isEditingText, isFormControl } = classifyShortcutTarget(target);
      const scope = inputScopeManager.getScope({
        isEditingText,
        modalOpen: effectiveModalOpen,
        performModeOpen,
      });
      if (scope !== 'perform' || isFormControl) return;

      const mapping = mapKeyboardCodeToPerformInput(
        e.code,
        performRole,
        performPitchInput,
        performOctave,
        {
          shiftKey: e.shiftKey,
          altKey: e.altKey,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
        },
      );
      if (mapping && mapping.kind !== 'octave') {
        onPerformInstrumentKeyUp(e.code);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    if (performModeOpen && onPerformInstrumentKeyUp) {
      window.addEventListener('keyup', onKeyUp);
    }
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (performModeOpen && onPerformInstrumentKeyUp) {
        window.removeEventListener('keyup', onKeyUp);
      }
    };
  }, [
    effectiveModalOpen,
    performModeOpen,
    trialActive,
    performRole,
    performPitchInput,
    performOctave,
    hasSelectedCell,
    snapshotCount,
    onHush,
    onUndo,
    onRedo,
    onTogglePlay,
    onClearSelectedCell,
    onTriggerSnapshot,
    onFocusExplorerSearch,
    onCloseModal,
    onEnterPerform,
    onExitPerform,
    onToggleArm,
    onUndoTake,
    onToggleTrial,
    onCommitTrial,
    onCancelTrial,
    onLoopBarsDec,
    onLoopBarsInc,
    onTrialNav,
    onPerformInstrumentKey,
    onPerformInstrumentKeyUp,
    onPerformOctaveShift,
  ]);
}
