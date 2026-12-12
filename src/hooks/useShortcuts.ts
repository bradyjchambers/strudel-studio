import { useEffect } from 'react';

export type ShortcutKeyEvent = Pick<
  KeyboardEvent,
  'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'
>;

export interface ShortcutContext {
  isEditingText: boolean;
  isFormControl?: boolean;
  helpOpen: boolean;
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
  target: (Pick<HTMLElement, 'tagName' | 'isContentEditable'> & { type?: string }) | null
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

export type ShortcutAction =
  | { type: 'HUSH' }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'TOGGLE_PLAY' }
  | { type: 'CLEAR_SELECTED_CELL' }
  | { type: 'TRIGGER_SNAPSHOT'; index: number }
  | { type: 'FOCUS_EXPLORER_SEARCH' };

export function resolveShortcutAction(
  e: ShortcutKeyEvent,
  ctx: ShortcutContext
): ShortcutAction | null {
  if (e.key === 'Escape') {
    return ctx.helpOpen ? null : { type: 'HUSH' };
  }

  if (ctx.isEditingText) {
    return null;
  }

  const lowerKey = e.key.toLowerCase();

  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && lowerKey === 'z') {
    return { type: 'UNDO' };
  }

  if (
    ((e.ctrlKey || e.metaKey) && !e.altKey && e.shiftKey && lowerKey === 'z') ||
    (e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && lowerKey === 'y')
  ) {
    return { type: 'REDO' };
  }

  if (ctx.isFormControl) {
    return null;
  }

  if (e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    return { type: 'TOGGLE_PLAY' };
  }

  if ((e.key === 'Delete' || e.key === 'Backspace') && ctx.hasSelectedCell) {
    return { type: 'CLEAR_SELECTED_CELL' };
  }

  if (/^[1-6]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const index = Number(e.key) - 1;
    if (index < ctx.snapshotCount) {
      return { type: 'TRIGGER_SNAPSHOT', index };
    }
  }

  if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    return { type: 'FOCUS_EXPLORER_SEARCH' };
  }

  return null;
}

export interface UseShortcutsOptions {
  helpOpen: boolean;
  hasSelectedCell: boolean;
  snapshotCount: number;
  onHush: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onTogglePlay: () => void;
  onClearSelectedCell: () => void;
  onTriggerSnapshot: (index: number) => void;
  onFocusExplorerSearch?: () => void;
}

export function useShortcuts({
  helpOpen,
  hasSelectedCell,
  snapshotCount,
  onHush,
  onUndo,
  onRedo,
  onTogglePlay,
  onClearSelectedCell,
  onTriggerSnapshot,
  onFocusExplorerSearch,
}: UseShortcutsOptions): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as (HTMLElement & { type?: string }) | null;
      const { isEditingText, isFormControl } = classifyShortcutTarget(target);

      const action = resolveShortcutAction(e, {
        isEditingText,
        isFormControl,
        helpOpen,
        hasSelectedCell,
        snapshotCount,
      });

      if (!action) return;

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
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    helpOpen,
    hasSelectedCell,
    snapshotCount,
    onHush,
    onUndo,
    onRedo,
    onTogglePlay,
    onClearSelectedCell,
    onTriggerSnapshot,
    onFocusExplorerSearch,
  ]);
}
