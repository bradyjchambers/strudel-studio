import { describe, expect, it } from 'vitest';
import {
  COMPUTER_KEYBOARD_VELOCITY,
  DEFAULT_DRUM_PAD_SOUNDS,
  mapKeyboardCodeToPerformInput,
  midiNoteToStrudelName,
  strudelNameToMidiNote,
} from '../noteEvents';

describe('noteEvents', () => {
  it('exports the 12 default drum pad sounds in order', () => {
    expect(DEFAULT_DRUM_PAD_SOUNDS).toEqual([
      'bd',
      'sd',
      'cp',
      'hh',
      'oh',
      'rim',
      'lt',
      'mt',
      'ht',
      'cb',
      'rd',
      'cr',
    ]);
  });

  describe('midiNoteToStrudelName & strudelNameToMidiNote', () => {
    it('converts MIDI numbers to Strudel flat note names', () => {
      expect(midiNoteToStrudelName(60)).toBe('c4');
      expect(midiNoteToStrudelName(61)).toBe('db4');
      expect(midiNoteToStrudelName(69)).toBe('a4');
      expect(midiNoteToStrudelName(48)).toBe('c3');
      expect(midiNoteToStrudelName(0)).toBe('c-1');
      expect(midiNoteToStrudelName(127)).toBe('g9');
    });

    it('parses flat, sharp, and natural Strudel note names to MIDI numbers', () => {
      expect(strudelNameToMidiNote('c4')).toBe(60);
      expect(strudelNameToMidiNote('C4')).toBe(60);
      expect(strudelNameToMidiNote('db4')).toBe(61);
      expect(strudelNameToMidiNote('c#4')).toBe(61);
      expect(strudelNameToMidiNote('bb3')).toBe(58);
      expect(strudelNameToMidiNote('f#5')).toBe(78);
      expect(strudelNameToMidiNote('c-1')).toBe(0);
      expect(strudelNameToMidiNote('g9')).toBe(127);
    });

    it('returns null for invalid or non-note tokens', () => {
      expect(strudelNameToMidiNote('~')).toBeNull();
      expect(strudelNameToMidiNote('')).toBeNull();
      expect(strudelNameToMidiNote('bd')).toBeNull();
      expect(strudelNameToMidiNote('h4')).toBeNull();
    });

    it('round-trips every MIDI note 0..127', () => {
      for (let midi = 0; midi <= 127; midi++) {
        const name = midiNoteToStrudelName(midi);
        expect(strudelNameToMidiNote(name)).toBe(midi);
      }
    });
  });

  describe('mapKeyboardCodeToPerformInput', () => {
    it('maps 4x4 pad keys for drums, percussion, and sampler roles', () => {
      const expectedPads: Array<[string, number]> = [
        ['KeyZ', 0],
        ['KeyX', 1],
        ['KeyC', 2],
        ['KeyV', 3],
        ['KeyA', 4],
        ['KeyS', 5],
        ['KeyD', 6],
        ['KeyF', 7],
        ['KeyQ', 8],
        ['KeyW', 9],
        ['KeyE', 10],
        ['KeyR', 11],
        ['Digit1', 12],
        ['Digit2', 13],
        ['Digit3', 14],
        ['Digit4', 15],
      ];

      for (const role of ['drums', 'percussion', 'sampler'] as const) {
        for (const [code, padIndex] of expectedPads) {
          expect(mapKeyboardCodeToPerformInput(code, role, 'none', 3)).toEqual({
            kind: 'pad',
            padIndex,
            velocity: COMPUTER_KEYBOARD_VELOCITY,
          });
        }
        expect(mapKeyboardCodeToPerformInput('Digit5', role, 'none', 3)).toBeNull();
        expect(mapKeyboardCodeToPerformInput('KeyP', role, 'none', 3)).toBeNull();
      }
    });

    it('maps piano (notes) keys to semitones 0..16 and Z/X to octave shifts', () => {
      const pianoCodes = [
        'KeyA',
        'KeyW',
        'KeyS',
        'KeyE',
        'KeyD',
        'KeyF',
        'KeyT',
        'KeyG',
        'KeyY',
        'KeyH',
        'KeyU',
        'KeyJ',
        'KeyK',
        'KeyO',
        'KeyL',
        'KeyP',
        'Semicolon',
      ];

      pianoCodes.forEach((code, semitone) => {
        expect(mapKeyboardCodeToPerformInput(code, 'bass', 'notes', 4)).toEqual({
          kind: 'note',
          note: 60 + semitone,
          velocity: COMPUTER_KEYBOARD_VELOCITY,
        });
      });

      expect(mapKeyboardCodeToPerformInput('KeyZ', 'lead', 'notes', 4)).toEqual({
        kind: 'octave',
        delta: -1,
      });
      expect(mapKeyboardCodeToPerformInput('KeyX', 'lead', 'notes', 4)).toEqual({
        kind: 'octave',
        delta: 1,
      });
      expect(mapKeyboardCodeToPerformInput('KeyQ', 'bass', 'notes', 4)).toBeNull();
    });

    it('maps degrees keys to degrees 0..14 and Z/X to octave shifts', () => {
      const lower = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK'];
      const upper = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI'];

      lower.forEach((code, degree) => {
        expect(mapKeyboardCodeToPerformInput(code, 'lead', 'degrees', 3)).toEqual({
          kind: 'degree',
          degree,
          octave: 3,
          velocity: COMPUTER_KEYBOARD_VELOCITY,
        });
      });

      upper.forEach((code, idx) => {
        expect(mapKeyboardCodeToPerformInput(code, 'lead', 'degrees', 3)).toEqual({
          kind: 'degree',
          degree: 7 + idx,
          octave: 3,
          velocity: COMPUTER_KEYBOARD_VELOCITY,
        });
      });

      expect(mapKeyboardCodeToPerformInput('KeyZ', 'lead', 'degrees', 3)).toEqual({
        kind: 'octave',
        delta: -1,
      });
      expect(mapKeyboardCodeToPerformInput('KeyX', 'lead', 'degrees', 3)).toEqual({
        kind: 'octave',
        delta: 1,
      });
    });

    it('maps chord pad keys with Shift (add 7th) and Alt (inversion) modifiers', () => {
      const chordCodes = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ'];

      for (const role of ['chords', 'pad', 'arp'] as const) {
        chordCodes.forEach((code, chordIndex) => {
          expect(mapKeyboardCodeToPerformInput(code, role, 'chords', 3)).toEqual({
            kind: 'chord',
            chordIndex,
            octave: 3,
            add7th: false,
            inversion: 0,
            velocity: COMPUTER_KEYBOARD_VELOCITY,
          });
        });

        expect(
          mapKeyboardCodeToPerformInput('KeyA', role, 'chords', 3, {
            shiftKey: true,
            altKey: true,
          }),
        ).toEqual({
          kind: 'chord',
          chordIndex: 0,
          octave: 3,
          add7th: true,
          inversion: 1,
          velocity: COMPUTER_KEYBOARD_VELOCITY,
        });
      }

      expect(mapKeyboardCodeToPerformInput('KeyZ', 'chords', 'chords', 3)).toEqual({
        kind: 'octave',
        delta: -1,
      });
      expect(mapKeyboardCodeToPerformInput('KeyX', 'chords', 'chords', 3)).toEqual({
        kind: 'octave',
        delta: 1,
      });
    });

    it('blocks ctrl/meta chords across all modes and alt outside chords mode', () => {
      expect(
        mapKeyboardCodeToPerformInput('KeyZ', 'drums', 'none', 3, { ctrlKey: true }),
      ).toBeNull();
      expect(
        mapKeyboardCodeToPerformInput('KeyA', 'bass', 'notes', 4, { metaKey: true }),
      ).toBeNull();
      expect(
        mapKeyboardCodeToPerformInput('KeyA', 'bass', 'notes', 4, { altKey: true }),
      ).toBeNull();
      expect(mapKeyboardCodeToPerformInput('KeyA', 'texture', 'none', 3)).toBeNull();
    });
  });
});
