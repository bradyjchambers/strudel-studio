import type { PitchInputMode, Role } from '../types/studio';

export type InputSource = 'keyboard' | 'midi' | 'pointer';

export interface NoteEvent {
  kind: 'on' | 'off';
  note?: number;
  padIndex?: number;
  velocity: number;
  timestamp: number;
  source: InputSource;
}

export interface SustainEvent {
  kind: 'sustain';
  held: boolean;
  timestamp: number;
  source: 'midi' | 'keyboard';
}

export interface PerformKeyModifiers {
  shiftKey?: boolean;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
}

export type PerformInputMapping =
  | { kind: 'pad'; padIndex: number; velocity: number }
  | { kind: 'note'; note: number; velocity: number }
  | { kind: 'degree'; degree: number; octave: number; velocity: number }
  | {
      kind: 'chord';
      chordIndex: number;
      octave: number;
      add7th: boolean;
      inversion: number;
      velocity: number;
    }
  | { kind: 'octave'; delta: -1 | 1 };

export const COMPUTER_KEYBOARD_VELOCITY = 0.8;

/** Default 12 drum hits mapped to pads 0..11 of the 4x4 drum pad grid (pads 12..15 empty). */
export const DEFAULT_DRUM_PAD_SOUNDS: readonly string[] = [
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
] as const;

const CHROMATIC_FLAT = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'] as const;

const NOTE_BASE_SEMITONE: Record<string, number> = {
  c: 0,
  d: 2,
  e: 4,
  f: 5,
  g: 7,
  a: 9,
  b: 11,
};

/** 4x4 physical KeyboardEvent.code -> padIndex (0 = bottom-left, 15 = top-right). */
export const PAD_KEY_MAP: Readonly<Record<string, number>> = {
  // Row 1 (bottom)
  KeyZ: 0,
  KeyX: 1,
  KeyC: 2,
  KeyV: 3,
  // Row 2
  KeyA: 4,
  KeyS: 5,
  KeyD: 6,
  KeyF: 7,
  // Row 3
  KeyQ: 8,
  KeyW: 9,
  KeyE: 10,
  KeyR: 11,
  // Row 4 (top)
  Digit1: 12,
  Digit2: 13,
  Digit3: 14,
  Digit4: 15,
};

/** Physical KeyboardEvent.code -> semitone offset 0..16 for Piano (notes) mode. */
export const PIANO_KEY_MAP: Readonly<Record<string, number>> = {
  KeyA: 0,
  KeyW: 1,
  KeyS: 2,
  KeyE: 3,
  KeyD: 4,
  KeyF: 5,
  KeyT: 6,
  KeyG: 7,
  KeyY: 8,
  KeyH: 9,
  KeyU: 10,
  KeyJ: 11,
  KeyK: 12,
  KeyO: 13,
  KeyL: 14,
  KeyP: 15,
  Semicolon: 16,
};

/** Physical KeyboardEvent.code -> 0-based scale degree 0..14 for Degrees mode. */
export const DEGREE_KEY_MAP: Readonly<Record<string, number>> = {
  // Lower row: degrees 0..7
  KeyA: 0,
  KeyS: 1,
  KeyD: 2,
  KeyF: 3,
  KeyG: 4,
  KeyH: 5,
  KeyJ: 6,
  KeyK: 7,
  // Upper row (octave up): degrees 7..14
  KeyQ: 7,
  KeyW: 8,
  KeyE: 9,
  KeyR: 10,
  KeyT: 11,
  KeyY: 12,
  KeyU: 13,
  KeyI: 14,
};

/** Physical KeyboardEvent.code -> diatonic chord index 0..6 (I..vii°) for Chords mode. */
export const CHORD_KEY_MAP: Readonly<Record<string, number>> = {
  KeyA: 0,
  KeyS: 1,
  KeyD: 2,
  KeyF: 3,
  KeyG: 4,
  KeyH: 5,
  KeyJ: 6,
};

const OCTAVE_SHIFT_KEY_MAP: Readonly<Record<string, -1 | 1>> = {
  KeyZ: -1,
  KeyX: 1,
};

/** Returns true for roles that use the 4x4 pad surface in Perform Mode. */
export function isPadPerformRole(role: Role): boolean {
  return role === 'drums' || role === 'percussion' || role === 'sampler';
}

/** Converts a MIDI note number (e.g. 60) to Strudel note notation (e.g. "c4"). */
export function midiNoteToStrudelName(midi: number): string {
  const m = Number.isFinite(midi) ? Math.round(midi) : 60;
  const octave = Math.floor(m / 12) - 1;
  const pc = ((m % 12) + 12) % 12;
  return `${CHROMATIC_FLAT[pc]}${octave}`;
}

/** Parses a Strudel note string (e.g. "c4", "eb3", "f#5") into a MIDI note number, or null if invalid. */
export function strudelNameToMidiNote(name: string): number | null {
  const match = /^\s*([a-gA-G])([#b]?)(-?\d+)\s*$/.exec(name);
  if (!match) return null;
  const [, letter, accidental, octStr] = match;
  const base = NOTE_BASE_SEMITONE[letter.toLowerCase()];
  if (base === undefined) return null;
  const octave = Number.parseInt(octStr, 10);
  if (!Number.isFinite(octave)) return null;
  const accOffset = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;
  return (octave + 1) * 12 + base + accOffset;
}

/**
 * Maps a physical KeyboardEvent.code to a Perform Mode instrument or octave action
 * according to the locked §7.6 keyboard maps. Returns null if unmapped or blocked by modifiers.
 */
export function mapKeyboardCodeToPerformInput(
  code: string,
  role: Role,
  pitchInput: PitchInputMode,
  octave: number,
  modifiers: PerformKeyModifiers = {},
): PerformInputMapping | null {
  if (!code || modifiers.ctrlKey || modifiers.metaKey) {
    return null;
  }

  if (isPadPerformRole(role)) {
    if (modifiers.altKey) return null;
    const padIndex = PAD_KEY_MAP[code];
    if (padIndex === undefined) return null;
    return { kind: 'pad', padIndex, velocity: COMPUTER_KEYBOARD_VELOCITY };
  }

  if (pitchInput === 'chords') {
    const chordIndex = CHORD_KEY_MAP[code];
    if (chordIndex !== undefined) {
      return {
        kind: 'chord',
        chordIndex,
        octave,
        add7th: Boolean(modifiers.shiftKey),
        inversion: modifiers.altKey ? 1 : 0,
        velocity: COMPUTER_KEYBOARD_VELOCITY,
      };
    }
    if (!modifiers.altKey) {
      const delta = OCTAVE_SHIFT_KEY_MAP[code];
      if (delta !== undefined) return { kind: 'octave', delta };
    }
    return null;
  }

  if (modifiers.altKey) return null;

  if (pitchInput === 'notes') {
    const semitone = PIANO_KEY_MAP[code];
    if (semitone !== undefined) {
      const midi = Math.max(0, Math.min(127, (octave + 1) * 12 + semitone));
      return { kind: 'note', note: midi, velocity: COMPUTER_KEYBOARD_VELOCITY };
    }
    const delta = OCTAVE_SHIFT_KEY_MAP[code];
    if (delta !== undefined) return { kind: 'octave', delta };
    return null;
  }

  if (pitchInput === 'degrees') {
    const degree = DEGREE_KEY_MAP[code];
    if (degree !== undefined) {
      return { kind: 'degree', degree, octave, velocity: COMPUTER_KEYBOARD_VELOCITY };
    }
    const delta = OCTAVE_SHIFT_KEY_MAP[code];
    if (delta !== undefined) return { kind: 'octave', delta };
    return null;
  }

  return null;
}
