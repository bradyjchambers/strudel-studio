import { describe, expect, it } from 'vitest';
import {
  getActiveInputScope,
  inputScopeManager,
  resolveScopedInput,
  type InputKeyEvent,
  type InputScopeContext,
} from '../inputScopeManager';
import { COMPUTER_KEYBOARD_VELOCITY } from '../noteEvents';

function makeKey(overrides: Partial<InputKeyEvent> = {}): InputKeyEvent {
  return {
    key: '',
    code: '',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    ...overrides,
  };
}

function makeCtx(overrides: Partial<InputScopeContext> = {}): InputScopeContext {
  return {
    isEditingText: false,
    isFormControl: false,
    modalOpen: false,
    performModeOpen: false,
    hasSelectedCell: true,
    snapshotCount: 6,
    performRole: 'drums',
    performPitchInput: 'none',
    performOctave: 3,
    ...overrides,
  };
}

describe('inputScopeManager', () => {
  describe('scope priority (text > modal > perform > scene)', () => {
    it('resolves active scope in strict priority order', () => {
      expect(
        getActiveInputScope({ isEditingText: true, modalOpen: true, performModeOpen: true }),
      ).toBe('text');
      expect(
        getActiveInputScope({ isEditingText: false, modalOpen: true, performModeOpen: true }),
      ).toBe('modal');
      expect(
        getActiveInputScope({ isEditingText: false, modalOpen: false, performModeOpen: true }),
      ).toBe('perform');
      expect(
        getActiveInputScope({ isEditingText: false, modalOpen: false, performModeOpen: false }),
      ).toBe('scene');
    });
  });

  describe('text scope', () => {
    it('routes Escape based on modalOpen / performModeOpen and blurs otherwise', () => {
      expect(
        resolveScopedInput(
          makeKey({ key: 'Escape', code: 'Escape' }),
          makeCtx({ isEditingText: true, modalOpen: true, performModeOpen: true }),
        ),
      ).toEqual({ type: 'CLOSE_MODAL' });

      expect(
        resolveScopedInput(
          makeKey({ key: 'Escape', code: 'Escape' }),
          makeCtx({ isEditingText: true, modalOpen: false, performModeOpen: true }),
        ),
      ).toEqual({ type: 'EXIT_PERFORM' });

      expect(
        resolveScopedInput(
          makeKey({ key: 'Escape', code: 'Escape' }),
          makeCtx({ isEditingText: true, modalOpen: false, performModeOpen: false }),
        ),
      ).toEqual({ type: 'BLUR_TEXT' });
    });

    it('blocks all non-Escape keys while editing text', () => {
      const ctx = makeCtx({ isEditingText: true, performModeOpen: true });
      expect(resolveScopedInput(makeKey({ key: 'z', code: 'KeyZ', ctrlKey: true }), ctx)).toBeNull();
      expect(resolveScopedInput(makeKey({ key: ' ', code: 'Space' }), ctx)).toBeNull();
      expect(resolveScopedInput(makeKey({ key: 'p', code: 'KeyP' }), ctx)).toBeNull();
      expect(resolveScopedInput(makeKey({ key: '1', code: 'Digit1' }), ctx)).toBeNull();
      expect(resolveScopedInput(makeKey({ key: 'Enter', code: 'Enter' }), ctx)).toBeNull();
      expect(resolveScopedInput(makeKey({ key: 'a', code: 'KeyA' }), ctx)).toBeNull();
    });
  });

  describe('modal scope', () => {
    it('closes modal on Escape and blocks all scene and perform keys', () => {
      const ctx = makeCtx({ modalOpen: true, performModeOpen: true });
      expect(resolveScopedInput(makeKey({ key: 'Escape', code: 'Escape' }), ctx)).toEqual({
        type: 'CLOSE_MODAL',
      });
      expect(resolveScopedInput(makeKey({ key: ' ', code: 'Space' }), ctx)).toBeNull();
      expect(resolveScopedInput(makeKey({ key: 'z', code: 'KeyZ', ctrlKey: true }), ctx)).toBeNull();
      expect(resolveScopedInput(makeKey({ key: '1', code: 'Digit1' }), ctx)).toBeNull();
      expect(resolveScopedInput(makeKey({ key: 'p', code: 'KeyP' }), ctx)).toBeNull();
      expect(resolveScopedInput(makeKey({ key: 'Enter', code: 'Enter' }), ctx)).toBeNull();
      expect(resolveScopedInput(makeKey({ key: 'a', code: 'KeyA' }), ctx)).toBeNull();
    });
  });

  describe('perform scope', () => {
    it('maps all Perform Mode control keys', () => {
      const ctx = makeCtx({ performModeOpen: true });

      expect(resolveScopedInput(makeKey({ key: ' ', code: 'Space' }), ctx)).toEqual({
        type: 'TOGGLE_PLAY',
      });
      expect(resolveScopedInput(makeKey({ key: 'Enter', code: 'Enter' }), ctx)).toEqual({
        type: 'TOGGLE_ARM',
      });
      expect(resolveScopedInput(makeKey({ key: 'Backspace', code: 'Backspace' }), ctx)).toEqual({
        type: 'UNDO_TAKE',
      });
      expect(resolveScopedInput(makeKey({ key: 'Escape', code: 'Escape' }), ctx)).toEqual({
        type: 'EXIT_PERFORM',
      });
      expect(resolveScopedInput(makeKey({ key: 'Tab', code: 'Tab' }), ctx)).toEqual({
        type: 'TOGGLE_TRIAL',
      });
      expect(resolveScopedInput(makeKey({ key: '[', code: 'BracketLeft' }), ctx)).toEqual({
        type: 'LOOP_BARS_DEC',
      });
      expect(resolveScopedInput(makeKey({ key: ']', code: 'BracketRight' }), ctx)).toEqual({
        type: 'LOOP_BARS_INC',
      });
      expect(resolveScopedInput(makeKey({ key: 'ArrowLeft', code: 'ArrowLeft' }), ctx)).toEqual({
        type: 'TRIAL_NAV',
        direction: 'left',
      });
      expect(resolveScopedInput(makeKey({ key: 'ArrowRight', code: 'ArrowRight' }), ctx)).toEqual({
        type: 'TRIAL_NAV',
        direction: 'right',
      });
      expect(resolveScopedInput(makeKey({ key: 'ArrowUp', code: 'ArrowUp' }), ctx)).toEqual({
        type: 'TRIAL_NAV',
        direction: 'up',
      });
      expect(resolveScopedInput(makeKey({ key: 'ArrowDown', code: 'ArrowDown' }), ctx)).toEqual({
        type: 'TRIAL_NAV',
        direction: 'down',
      });
      expect(resolveScopedInput(makeKey({ key: 'z', code: 'KeyZ', ctrlKey: true }), ctx)).toEqual({
        type: 'UNDO',
      });
      expect(
        resolveScopedInput(makeKey({ key: 'Z', code: 'KeyZ', metaKey: true, shiftKey: true }), ctx),
      ).toEqual({
        type: 'REDO',
      });
    });

    it('claims instrument keys in perform scope and never leaks 1-6, Delete, /, or P to scene', () => {
      const padCtx = makeCtx({
        performModeOpen: true,
        performRole: 'drums',
        performPitchInput: 'none',
      });

      // Digit1..Digit4 map to pads 12..15 in drum pad mode, NOT TRIGGER_SNAPSHOT
      expect(resolveScopedInput(makeKey({ key: '1', code: 'Digit1' }), padCtx)).toEqual({
        type: 'PERFORM_INSTRUMENT_KEY',
        code: 'Digit1',
        mapping: { kind: 'pad', padIndex: 12, velocity: COMPUTER_KEYBOARD_VELOCITY },
      });
      // Digit5..Digit6 are unmapped in pad mode and MUST NOT leak to TRIGGER_SNAPSHOT
      expect(resolveScopedInput(makeKey({ key: '5', code: 'Digit5' }), padCtx)).toBeNull();
      expect(resolveScopedInput(makeKey({ key: '6', code: 'Digit6' }), padCtx)).toBeNull();
      // Delete / Slash / P do not leak to scene actions
      expect(resolveScopedInput(makeKey({ key: 'Delete', code: 'Delete' }), padCtx)).toBeNull();
      expect(resolveScopedInput(makeKey({ key: '/', code: 'Slash' }), padCtx)).toBeNull();
      expect(resolveScopedInput(makeKey({ key: 'p', code: 'KeyP' }), padCtx)).toBeNull();

      // Piano mode: KeyP is D# (MIDI 75) and KeyZ/KeyX shift octave
      const pianoCtx = makeCtx({
        performModeOpen: true,
        performRole: 'bass',
        performPitchInput: 'notes',
        performOctave: 4,
      });
      expect(resolveScopedInput(makeKey({ key: 'p', code: 'KeyP' }), pianoCtx)).toEqual({
        type: 'PERFORM_INSTRUMENT_KEY',
        code: 'KeyP',
        mapping: { kind: 'note', note: 75, velocity: COMPUTER_KEYBOARD_VELOCITY },
      });
      expect(resolveScopedInput(makeKey({ key: 'z', code: 'KeyZ' }), pianoCtx)).toEqual({
        type: 'PERFORM_OCTAVE_SHIFT',
        delta: -1,
      });
      expect(resolveScopedInput(makeKey({ key: 'x', code: 'KeyX' }), pianoCtx)).toEqual({
        type: 'PERFORM_OCTAVE_SHIFT',
        delta: 1,
      });
      expect(resolveScopedInput(makeKey({ key: '1', code: 'Digit1' }), pianoCtx)).toBeNull();
    });

    it('ignores key repeat for instrument hits and toggle controls', () => {
      const ctx = makeCtx({
        performModeOpen: true,
        performRole: 'drums',
        performPitchInput: 'none',
      });
      expect(
        resolveScopedInput(makeKey({ key: 'a', code: 'KeyA', repeat: true }), ctx),
      ).toBeNull();
      expect(
        resolveScopedInput(makeKey({ key: ' ', code: 'Space', repeat: true }), ctx),
      ).toBeNull();
      expect(
        resolveScopedInput(makeKey({ key: 'ArrowRight', code: 'ArrowRight', repeat: true }), ctx),
      ).toEqual({ type: 'TRIAL_NAV', direction: 'right' });
    });
  });

  describe('scene scope', () => {
    it('maps unmodified KeyP to ENTER_PERFORM and preserves scene shortcuts', () => {
      const ctx = makeCtx();
      expect(inputScopeManager.resolve(makeKey({ key: 'p', code: 'KeyP' }), ctx)).toEqual({
        type: 'ENTER_PERFORM',
      });
      expect(
        inputScopeManager.resolve(makeKey({ key: 'P', code: 'KeyP', shiftKey: true }), ctx),
      ).toBeNull();
      expect(
        inputScopeManager.resolve(makeKey({ key: 'p', code: 'KeyP', ctrlKey: true }), ctx),
      ).toBeNull();
      expect(
        inputScopeManager.resolve(makeKey({ key: 'p', code: 'KeyP' }), makeCtx({ isFormControl: true })),
      ).toBeNull();
      expect(inputScopeManager.resolve(makeKey({ key: 'Escape', code: 'Escape' }), ctx)).toEqual({
        type: 'HUSH',
      });
      expect(inputScopeManager.resolve(makeKey({ key: '2', code: 'Digit2' }), ctx)).toEqual({
        type: 'TRIGGER_SNAPSHOT',
        index: 1,
      });
    });
  });

  describe('trialActive key routing', () => {
    it('routes Enter to COMMIT_TRIAL and Escape to CANCEL_TRIAL in perform scope when trialActive', () => {
      const ctx = makeCtx({ performModeOpen: true, trialActive: true });
      expect(resolveScopedInput(makeKey({ key: 'Enter', code: 'Enter' }), ctx)).toEqual({
        type: 'COMMIT_TRIAL',
      });
      expect(resolveScopedInput(makeKey({ key: 'Escape', code: 'Escape' }), ctx)).toEqual({
        type: 'CANCEL_TRIAL',
      });
      expect(resolveScopedInput(makeKey({ key: 'ArrowRight', code: 'ArrowRight' }), ctx)).toEqual({
        type: 'TRIAL_NAV',
        direction: 'right',
      });
    });

    it('routes Arrow*, Enter, and Escape to Trial actions in scene scope when trialActive', () => {
      const ctx = makeCtx({ performModeOpen: false, trialActive: true });
      expect(resolveScopedInput(makeKey({ key: 'ArrowLeft', code: 'ArrowLeft' }), ctx)).toEqual({
        type: 'TRIAL_NAV',
        direction: 'left',
      });
      expect(resolveScopedInput(makeKey({ key: 'ArrowUp', code: 'ArrowUp' }), ctx)).toEqual({
        type: 'TRIAL_NAV',
        direction: 'up',
      });
      expect(resolveScopedInput(makeKey({ key: 'Enter', code: 'Enter' }), ctx)).toEqual({
        type: 'COMMIT_TRIAL',
      });
      expect(resolveScopedInput(makeKey({ key: 'Escape', code: 'Escape' }), ctx)).toEqual({
        type: 'CANCEL_TRIAL',
      });
    });
  });
});
