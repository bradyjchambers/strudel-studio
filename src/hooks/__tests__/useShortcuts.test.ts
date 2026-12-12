import { describe, expect, it } from 'vitest';
import {
  classifyShortcutTarget,
  resolveShortcutAction,
  type ShortcutContext,
  type ShortcutKeyEvent,
} from '../useShortcuts';

function makeEvent(overrides: Partial<ShortcutKeyEvent> = {}): ShortcutKeyEvent {
  return {
    key: '',
    code: '',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...overrides,
  };
}

function makeCtx(overrides: Partial<ShortcutContext> = {}): ShortcutContext {
  return {
    isEditingText: false,
    helpOpen: false,
    hasSelectedCell: true,
    snapshotCount: 4,
    ...overrides,
  };
}

describe('resolveShortcutAction', () => {
  describe('undo / redo', () => {
    it('maps Ctrl+Z and Cmd+Z to UNDO', () => {
      expect(
        resolveShortcutAction(makeEvent({ key: 'z', ctrlKey: true }), makeCtx())
      ).toEqual({ type: 'UNDO' });
      expect(
        resolveShortcutAction(makeEvent({ key: 'Z', metaKey: true }), makeCtx())
      ).toEqual({ type: 'UNDO' });
    });

    it('maps Ctrl+Shift+Z, Cmd+Shift+Z, and Ctrl+Y to REDO', () => {
      expect(
        resolveShortcutAction(makeEvent({ key: 'Z', ctrlKey: true, shiftKey: true }), makeCtx())
      ).toEqual({ type: 'REDO' });
      expect(
        resolveShortcutAction(makeEvent({ key: 'z', metaKey: true, shiftKey: true }), makeCtx())
      ).toEqual({ type: 'REDO' });
      expect(
        resolveShortcutAction(makeEvent({ key: 'y', ctrlKey: true }), makeCtx())
      ).toEqual({ type: 'REDO' });
      expect(
        resolveShortcutAction(makeEvent({ key: 'Y', ctrlKey: true }), makeCtx())
      ).toEqual({ type: 'REDO' });
    });

    it('ignores Alt-modified Z/Y and Cmd+Y', () => {
      expect(
        resolveShortcutAction(makeEvent({ key: 'z', ctrlKey: true, altKey: true }), makeCtx())
      ).toBeNull();
      expect(
        resolveShortcutAction(makeEvent({ key: 'y', metaKey: true }), makeCtx())
      ).toBeNull();
    });
  });

  describe('text editing suppression and Escape', () => {
    it('blocks Ctrl+Z, Space, Delete, and 1-6 while editing text', () => {
      const ctx = makeCtx({ isEditingText: true });
      expect(resolveShortcutAction(makeEvent({ key: 'z', ctrlKey: true }), ctx)).toBeNull();
      expect(resolveShortcutAction(makeEvent({ key: ' ', code: 'Space' }), ctx)).toBeNull();
      expect(resolveShortcutAction(makeEvent({ key: 'Delete' }), ctx)).toBeNull();
      expect(resolveShortcutAction(makeEvent({ key: '1' }), ctx)).toBeNull();
    });

    it('allows Undo/Redo on non-text form controls while blocking Space, Delete, and 1-6', () => {
      const ctx = makeCtx({ isEditingText: false, isFormControl: true });
      expect(resolveShortcutAction(makeEvent({ key: 'z', ctrlKey: true }), ctx)).toEqual({
        type: 'UNDO',
      });
      expect(
        resolveShortcutAction(makeEvent({ key: 'Z', ctrlKey: true, shiftKey: true }), ctx)
      ).toEqual({ type: 'REDO' });
      expect(resolveShortcutAction(makeEvent({ key: 'y', ctrlKey: true }), ctx)).toEqual({
        type: 'REDO',
      });
      expect(resolveShortcutAction(makeEvent({ key: ' ', code: 'Space' }), ctx)).toBeNull();
      expect(resolveShortcutAction(makeEvent({ key: 'Delete' }), ctx)).toBeNull();
      expect(resolveShortcutAction(makeEvent({ key: '1' }), ctx)).toBeNull();
    });

    it('classifies text inputs vs non-text form controls accurately', () => {
      expect(classifyShortcutTarget(null)).toEqual({ isEditingText: false, isFormControl: false });
      expect(classifyShortcutTarget({ tagName: 'DIV', isContentEditable: false })).toEqual({
        isEditingText: false,
        isFormControl: false,
      });
      expect(classifyShortcutTarget({ tagName: 'TEXTAREA', isContentEditable: false })).toEqual({
        isEditingText: true,
        isFormControl: true,
      });
      expect(classifyShortcutTarget({ tagName: 'DIV', isContentEditable: true })).toEqual({
        isEditingText: true,
        isFormControl: true,
      });
      expect(
        classifyShortcutTarget({ tagName: 'INPUT', type: 'text', isContentEditable: false })
      ).toEqual({ isEditingText: true, isFormControl: true });
      expect(
        classifyShortcutTarget({ tagName: 'INPUT', type: 'number', isContentEditable: false })
      ).toEqual({ isEditingText: true, isFormControl: true });
      expect(classifyShortcutTarget({ tagName: 'SELECT', isContentEditable: false })).toEqual({
        isEditingText: false,
        isFormControl: true,
      });
      expect(
        classifyShortcutTarget({ tagName: 'INPUT', type: 'range', isContentEditable: false })
      ).toEqual({ isEditingText: false, isFormControl: true });
      expect(
        classifyShortcutTarget({ tagName: 'INPUT', type: 'checkbox', isContentEditable: false })
      ).toEqual({ isEditingText: false, isFormControl: true });
    });

    it('still fires HUSH on Escape while editing text when help is closed', () => {
      expect(
        resolveShortcutAction(
          makeEvent({ key: 'Escape', code: 'Escape' }),
          makeCtx({ isEditingText: true, helpOpen: false })
        )
      ).toEqual({ type: 'HUSH' });
    });

    it('ignores Escape when help modal is open', () => {
      expect(
        resolveShortcutAction(
          makeEvent({ key: 'Escape', code: 'Escape' }),
          makeCtx({ helpOpen: true })
        )
      ).toBeNull();
    });
  });

  describe('playback, step clearing, and snapshots', () => {
    it('maps unmodified Space to TOGGLE_PLAY', () => {
      expect(
        resolveShortcutAction(makeEvent({ key: ' ', code: 'Space' }), makeCtx())
      ).toEqual({ type: 'TOGGLE_PLAY' });
      expect(
        resolveShortcutAction(makeEvent({ key: ' ', code: 'Space', ctrlKey: true }), makeCtx())
      ).toBeNull();
    });

    it('maps Delete and Backspace to CLEAR_SELECTED_CELL only when a cell is selected', () => {
      expect(
        resolveShortcutAction(makeEvent({ key: 'Delete' }), makeCtx({ hasSelectedCell: true }))
      ).toEqual({ type: 'CLEAR_SELECTED_CELL' });
      expect(
        resolveShortcutAction(makeEvent({ key: 'Backspace' }), makeCtx({ hasSelectedCell: true }))
      ).toEqual({ type: 'CLEAR_SELECTED_CELL' });
      expect(
        resolveShortcutAction(makeEvent({ key: 'Delete' }), makeCtx({ hasSelectedCell: false }))
      ).toBeNull();
      expect(
        resolveShortcutAction(makeEvent({ key: 'Backspace' }), makeCtx({ hasSelectedCell: false }))
      ).toBeNull();
    });

    it('maps keys 1-6 to TRIGGER_SNAPSHOT within snapshotCount bounds', () => {
      expect(
        resolveShortcutAction(makeEvent({ key: '1' }), makeCtx({ snapshotCount: 3 }))
      ).toEqual({ type: 'TRIGGER_SNAPSHOT', index: 0 });
      expect(
        resolveShortcutAction(makeEvent({ key: '3' }), makeCtx({ snapshotCount: 3 }))
      ).toEqual({ type: 'TRIGGER_SNAPSHOT', index: 2 });
      expect(
        resolveShortcutAction(makeEvent({ key: '4' }), makeCtx({ snapshotCount: 3 }))
      ).toBeNull();
      expect(
        resolveShortcutAction(makeEvent({ key: '6' }), makeCtx({ snapshotCount: 6 }))
      ).toEqual({ type: 'TRIGGER_SNAPSHOT', index: 5 });
      expect(
        resolveShortcutAction(makeEvent({ key: '7' }), makeCtx({ snapshotCount: 8 }))
      ).toBeNull();
      expect(
        resolveShortcutAction(makeEvent({ key: '1', ctrlKey: true }), makeCtx({ snapshotCount: 4 }))
      ).toBeNull();
    });

    it('maps unmodified / to FOCUS_EXPLORER_SEARCH only when not editing text or in a form control', () => {
      expect(
        resolveShortcutAction(makeEvent({ key: '/', code: 'Slash' }), makeCtx())
      ).toEqual({ type: 'FOCUS_EXPLORER_SEARCH' });

      expect(
        resolveShortcutAction(
          makeEvent({ key: '/', code: 'Slash' }),
          makeCtx({ isEditingText: true })
        )
      ).toBeNull();

      expect(
        resolveShortcutAction(
          makeEvent({ key: '/', code: 'Slash' }),
          makeCtx({ isEditingText: false, isFormControl: true })
        )
      ).toBeNull();

      expect(
        resolveShortcutAction(makeEvent({ key: '/', ctrlKey: true }), makeCtx())
      ).toBeNull();
      expect(
        resolveShortcutAction(makeEvent({ key: '/', metaKey: true }), makeCtx())
      ).toBeNull();
      expect(
        resolveShortcutAction(makeEvent({ key: '/', altKey: true }), makeCtx())
      ).toBeNull();
    });

    it('maps unmodified P to ENTER_PERFORM in scene scope and blocks when modified or in form controls', () => {
      expect(
        resolveShortcutAction(makeEvent({ key: 'p', code: 'KeyP' }), makeCtx())
      ).toEqual({ type: 'ENTER_PERFORM' });

      expect(
        resolveShortcutAction(makeEvent({ key: 'P', code: 'KeyP', shiftKey: true }), makeCtx())
      ).toBeNull();
      expect(
        resolveShortcutAction(makeEvent({ key: 'p', code: 'KeyP', ctrlKey: true }), makeCtx())
      ).toBeNull();
      expect(
        resolveShortcutAction(
          makeEvent({ key: 'p', code: 'KeyP' }),
          makeCtx({ isEditingText: true })
        )
      ).toBeNull();
      expect(
        resolveShortcutAction(
          makeEvent({ key: 'p', code: 'KeyP' }),
          makeCtx({ isFormControl: true })
        )
      ).toBeNull();
    });
  });

  describe('modal and perform scope delegation', () => {
    it('routes Escape to CLOSE_MODAL and blocks scene/perform keys when modalOpen is true', () => {
      const ctx = makeCtx({ modalOpen: true, performModeOpen: true });
      expect(
        resolveShortcutAction(makeEvent({ key: 'Escape', code: 'Escape' }), ctx)
      ).toEqual({ type: 'CLOSE_MODAL' });
      expect(resolveShortcutAction(makeEvent({ key: ' ', code: 'Space' }), ctx)).toBeNull();
      expect(resolveShortcutAction(makeEvent({ key: 'p', code: 'KeyP' }), ctx)).toBeNull();
      expect(resolveShortcutAction(makeEvent({ key: '1', code: 'Digit1' }), ctx)).toBeNull();
    });

    it('delegates performModeOpen keys to perform scope without leaking to scene', () => {
      const ctx = makeCtx({
        performModeOpen: true,
        performRole: 'drums',
        performPitchInput: 'none',
      });
      expect(
        resolveShortcutAction(makeEvent({ key: 'Escape', code: 'Escape' }), ctx)
      ).toEqual({ type: 'EXIT_PERFORM' });
      expect(
        resolveShortcutAction(makeEvent({ key: 'Enter', code: 'Enter' }), ctx)
      ).toEqual({ type: 'TOGGLE_ARM' });
      expect(
        resolveShortcutAction(makeEvent({ key: '1', code: 'Digit1' }), ctx)
      ).toEqual({
        type: 'PERFORM_INSTRUMENT_KEY',
        code: 'Digit1',
        mapping: { kind: 'pad', padIndex: 12, velocity: 0.8 },
      });
      expect(resolveShortcutAction(makeEvent({ key: '5', code: 'Digit5' }), ctx)).toBeNull();
      expect(resolveShortcutAction(makeEvent({ key: 'p', code: 'KeyP' }), ctx)).toBeNull();
    });
  });
});
