import { describe, expect, it } from 'vitest';
import {
  resolveShortcutAction,
  type ShortcutContext,
  type ShortcutKeyEvent,
} from '../useShortcuts';

function keyEvent(overrides: Partial<ShortcutKeyEvent> = {}): ShortcutKeyEvent {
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

function context(overrides: Partial<ShortcutContext> = {}): ShortcutContext {
  return {
    isEditingText: false,
    helpOpen: false,
    hasSelectedStep: false,
    sceneCount: 4,
    ...overrides,
  };
}

describe('resolveShortcutAction', () => {
  it('resolves Ctrl+Z and Cmd+Z to UNDO', () => {
    expect(resolveShortcutAction(keyEvent({ key: 'z', ctrlKey: true }), context())).toEqual({
      type: 'UNDO',
    });
    expect(resolveShortcutAction(keyEvent({ key: 'Z', metaKey: true }), context())).toEqual({
      type: 'UNDO',
    });
  });

  it('resolves Ctrl+Shift+Z, Cmd+Shift+Z, and Ctrl+Y to REDO', () => {
    expect(
      resolveShortcutAction(keyEvent({ key: 'Z', ctrlKey: true, shiftKey: true }), context())
    ).toEqual({ type: 'REDO' });
    expect(
      resolveShortcutAction(keyEvent({ key: 'z', metaKey: true, shiftKey: true }), context())
    ).toEqual({ type: 'REDO' });
    expect(resolveShortcutAction(keyEvent({ key: 'y', ctrlKey: true }), context())).toEqual({
      type: 'REDO',
    });
    expect(resolveShortcutAction(keyEvent({ key: 'y', metaKey: true }), context())).toBeNull();
  });

  it('blocks shortcuts when isEditingText is true, except Escape when helpOpen is false', () => {
    const editingCtx = context({ isEditingText: true, hasSelectedStep: true, sceneCount: 6 });

    expect(resolveShortcutAction(keyEvent({ key: 'z', ctrlKey: true }), editingCtx)).toBeNull();
    expect(resolveShortcutAction(keyEvent({ key: ' ', code: 'Space' }), editingCtx)).toBeNull();
    expect(resolveShortcutAction(keyEvent({ key: 'Delete' }), editingCtx)).toBeNull();
    expect(resolveShortcutAction(keyEvent({ key: '1' }), editingCtx)).toBeNull();

    expect(resolveShortcutAction(keyEvent({ key: 'Escape' }), editingCtx)).toEqual({
      type: 'HUSH',
    });
  });

  it('ignores Escape when helpOpen is true', () => {
    expect(
      resolveShortcutAction(keyEvent({ key: 'Escape' }), context({ helpOpen: true }))
    ).toBeNull();
    expect(
      resolveShortcutAction(
        keyEvent({ key: 'Escape' }),
        context({ helpOpen: true, isEditingText: true })
      )
    ).toBeNull();
  });

  it('resolves Space to TOGGLE_PLAY when no modifiers are pressed', () => {
    expect(resolveShortcutAction(keyEvent({ key: ' ', code: 'Space' }), context())).toEqual({
      type: 'TOGGLE_PLAY',
    });
    expect(
      resolveShortcutAction(keyEvent({ key: ' ', code: 'Space', ctrlKey: true }), context())
    ).toBeNull();
  });

  it('resolves Delete and Backspace to CLEAR_SELECTED_STEP only when hasSelectedStep is true', () => {
    expect(
      resolveShortcutAction(keyEvent({ key: 'Delete' }), context({ hasSelectedStep: true }))
    ).toEqual({ type: 'CLEAR_SELECTED_STEP' });
    expect(
      resolveShortcutAction(keyEvent({ key: 'Backspace' }), context({ hasSelectedStep: true }))
    ).toEqual({ type: 'CLEAR_SELECTED_STEP' });

    expect(
      resolveShortcutAction(keyEvent({ key: 'Delete' }), context({ hasSelectedStep: false }))
    ).toBeNull();
    expect(
      resolveShortcutAction(keyEvent({ key: 'Backspace' }), context({ hasSelectedStep: false }))
    ).toBeNull();
  });

  it('resolves keys 1-6 to TRIGGER_SCENE only within sceneCount bounds', () => {
    const ctx = context({ sceneCount: 3 });

    expect(resolveShortcutAction(keyEvent({ key: '1' }), ctx)).toEqual({
      type: 'TRIGGER_SCENE',
      index: 0,
    });
    expect(resolveShortcutAction(keyEvent({ key: '3' }), ctx)).toEqual({
      type: 'TRIGGER_SCENE',
      index: 2,
    });
    expect(resolveShortcutAction(keyEvent({ key: '4' }), ctx)).toBeNull();
    expect(resolveShortcutAction(keyEvent({ key: '6' }), ctx)).toBeNull();
    expect(resolveShortcutAction(keyEvent({ key: '1', ctrlKey: true }), ctx)).toBeNull();
  });
});
