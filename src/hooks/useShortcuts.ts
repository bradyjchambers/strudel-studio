import { useEffect } from 'react';

export type ShortcutKeyEvent = Pick<
  KeyboardEvent,
  'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'
>;

export interface ShortcutContext {
  isEditingText: boolean;
  helpOpen: boolean;
  hasSelectedStep: boolean;
  sceneCount: number;
}

export type ShortcutAction =
  | { type: 'HUSH' }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'TOGGLE_PLAY' }
  | { type: 'CLEAR_SELECTED_STEP' }
  | { type: 'TRIGGER_SCENE'; index: number };

export interface UseShortcutsOptions {
  helpOpen: boolean;
  hasSelectedStep: boolean;
  sceneCount: number;
  onHush: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onTogglePlay: () => void | Promise<void>;
  onClearSelectedStep: () => void;
  onTriggerScene: (index: number) => void;
}

/**
 * Pure resolver mapping a keyboard event and UI context to a global shortcut action.
 */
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

  if (e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    return { type: 'TOGGLE_PLAY' };
  }

  if ((e.key === 'Delete' || e.key === 'Backspace') && ctx.hasSelectedStep) {
    return { type: 'CLEAR_SELECTED_STEP' };
  }

  if (/^[1-6]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const index = Number(e.key) - 1;
    if (index < ctx.sceneCount) {
      return { type: 'TRIGGER_SCENE', index };
    }
  }

  return null;
}

/**
 * Registers the global window keydown shortcut listener for transport, undo/redo,
 * step clearing, and scene triggering.
 */
export function useShortcuts(options: UseShortcutsOptions): void {
  const {
    helpOpen,
    hasSelectedStep,
    sceneCount,
    onHush,
    onUndo,
    onRedo,
    onTogglePlay,
    onClearSelectedStep,
    onTriggerScene,
  } = options;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );

      const action = resolveShortcutAction(e, {
        isEditingText,
        helpOpen,
        hasSelectedStep,
        sceneCount,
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
          void onTogglePlay();
          break;
        case 'CLEAR_SELECTED_STEP':
          onClearSelectedStep();
          break;
        case 'TRIGGER_SCENE':
          onTriggerScene(action.index);
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    helpOpen,
    hasSelectedStep,
    sceneCount,
    onHush,
    onUndo,
    onRedo,
    onTogglePlay,
    onClearSelectedStep,
    onTriggerScene,
  ]);
}
