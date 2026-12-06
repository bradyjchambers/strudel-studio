const CHROMATIC_FLAT = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'] as const;
const CHROMATIC_LABELS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

const ROOT_SEMITONE_MAP: Record<string, number> = {
  c: 0, 'c#': 1, db: 1, d: 2, 'd#': 3, eb: 3, e: 4, f: 5,
  'f#': 6, gb: 6, g: 7, 'g#': 8, ab: 8, a: 9, 'a#': 10, bb: 10, b: 11,
};

export const SCALE_INTERVALS: Record<string, number[]> = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  'harmonic minor': [0, 2, 3, 5, 7, 8, 11],
  'melodic minor': [0, 2, 3, 5, 7, 9, 11],
  'minor pentatonic': [0, 3, 5, 7, 10],
  'major pentatonic': [0, 2, 4, 7, 9],
  blues: [0, 3, 5, 6, 7, 10],
};

export const SCALE_ROOTS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
export const SCALE_TYPES = Object.keys(SCALE_INTERVALS);

const CHORD_INTERVALS: Array<[RegExp, number[]]> = [
  [/^maj9$/i, [0, 4, 7, 11, 14]],
  [/^maj7$/i, [0, 4, 7, 11]],
  [/^m9$/i, [0, 3, 7, 10, 14]],
  [/^m7b5$/i, [0, 3, 6, 10]],
  [/^m7$/i, [0, 3, 7, 10]],
  [/^m6$/i, [0, 3, 7, 9]],
  [/^m$/i, [0, 3, 7]],
  [/^9$/i, [0, 4, 7, 10, 14]],
  [/^7$/i, [0, 4, 7, 10]],
  [/^sus4$/i, [0, 5, 7]],
  [/^sus2$/i, [0, 2, 7]],
  [/^dim7$/i, [0, 3, 6, 9]],
  [/^dim$/i, [0, 3, 6]],
  [/^aug$/i, [0, 4, 8]],
  [/^add9$/i, [0, 4, 7, 14]],
  [/^5$/i, [0, 7, 12]],
  [/^$/, [0, 4, 7]],
];

/**
 * Bjorklund Euclidean rhythm generator with rotation offset.
 * Distributes `pulses` beats as evenly as possible across `steps` slots.
 */
export function generateEuclidean(pulses: number, steps: number, offset = 0): boolean[] {
  const n = Math.max(1, Math.min(32, Math.round(steps)));
  const k = Math.max(0, Math.min(n, Math.round(pulses)));

  if (k === 0) return Array(n).fill(false);
  if (k === n) return Array(n).fill(true);

  let pattern: number[][] = [];
  let remainder: number[][] = [];

  for (let i = 0; i < k; i++) pattern.push([1]);
  for (let i = 0; i < n - k; i++) remainder.push([0]);

  while (remainder.length > 1) {
    const nextPattern: number[][] = [];
    const minLen = Math.min(pattern.length, remainder.length);
    for (let i = 0; i < minLen; i++) {
      nextPattern.push([...pattern[i], ...remainder[i]]);
    }
    const leftoverPattern = pattern.slice(minLen);
    const leftoverRem = remainder.slice(minLen);
    pattern = nextPattern;
    remainder = leftoverPattern.length > 0 ? leftoverPattern : leftoverRem;
  }

  const flat = [...pattern.flat(), ...remainder.flat()].map((v) => v === 1);
  const rot = ((Math.round(offset) % n) + n) % n;
  if (rot === 0) return flat;

  // Rotate forward by `rot` steps
  return flat.map((_, idx) => flat[(idx - rot + n) % n]);
}

function midiToStrudelNote(midi: number): string {
  const octave = Math.floor(midi / 12) - 1;
  const pc = ((midi % 12) + 12) % 12;
  return `${CHROMATIC_FLAT[pc]}${octave}`;
}

function midiToDisplayNote(midi: number): string {
  const octave = Math.floor(midi / 12) - 1;
  const pc = ((midi % 12) + 12) % 12;
  return `${CHROMATIC_LABELS[pc]}${octave}`;
}

/**
 * Resolves a scale degree integer (can be negative or > 6) to a MIDI note and display label.
 */
export function resolveScaleDegreeMidi(
  degree: number,
  root: string,
  scaleType: string,
  baseOctave = 3
): number {
  const intervals = SCALE_INTERVALS[scaleType.toLowerCase()] || SCALE_INTERVALS.minor;
  const rootPc = ROOT_SEMITONE_MAP[root.toLowerCase()] ?? 0;
  const len = intervals.length;
  const octShift = Math.floor(degree / len);
  const idx = ((degree % len) + len) % len;
  return (baseOctave + 1 + octShift) * 12 + rootPc + intervals[idx];
}

export function resolveScaleDegreeLabel(
  degree: number,
  root: string,
  scaleType: string,
  baseOctave = 3
): string {
  return midiToDisplayNote(resolveScaleDegreeMidi(degree, root, scaleType, baseOctave));
}

export function resolveScaleDegreeStrudelNote(
  degree: number,
  root: string,
  scaleType: string,
  baseOctave = 3
): string {
  return midiToStrudelNote(resolveScaleDegreeMidi(degree, root, scaleType, baseOctave));
}

/**
 * Expands a chord symbol like "Cm9", "Abmaj7", "G7" into Strudel polyphonic bracket notation
 * e.g. "[c3,eb3,g3,bb3,d4]". Returns original token if already bracketed or unparsed.
 */
export function expandChordSymbol(symbol: string, octave = 3): string {
  const trimmed = symbol.trim();
  if (!trimmed || trimmed === '~') return '~';
  if (trimmed.startsWith('[')) return trimmed;

  const match = /^([A-Ga-g])([#b]?)(.*)$/.exec(trimmed);
  if (!match) return trimmed.toLowerCase();

  const [, letter, accidental, qualityRaw] = match;
  const rootKey = `${letter.toLowerCase()}${accidental.toLowerCase()}`;
  const rootPc = ROOT_SEMITONE_MAP[rootKey];
  if (rootPc === undefined) return trimmed.toLowerCase();

  const quality = qualityRaw.trim();
  let intervals = [0, 4, 7];
  for (const [regex, ints] of CHORD_INTERVALS) {
    if (regex.test(quality)) {
      intervals = ints;
      break;
    }
  }

  const baseMidi = (octave + 1) * 12 + rootPc;
  const notes = intervals.map((semi) => midiToStrudelNote(baseMidi + semi));
  return `[${notes.join(',')}]`;
}

/**
 * Generates diatonic triads & seventh chords for a given global scale root & type.
 */
export function getDiatonicChords(
  root: string,
  scaleType: string
): Array<{ symbol: string; roman: string; notes: string }> {
  const intervals = SCALE_INTERVALS[scaleType.toLowerCase()] || SCALE_INTERVALS.minor;
  const rootPc = ROOT_SEMITONE_MAP[root.toLowerCase()] ?? 0;
  const romansUpper = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

  const chords: Array<{ symbol: string; roman: string; notes: string }> = [];
  const len = Math.min(7, intervals.length);

  for (let deg = 0; deg < len; deg++) {
    const getInterval = (offset: number) => {
      const idx = deg + offset;
      const oct = Math.floor(idx / intervals.length);
      return intervals[idx % intervals.length] + oct * 12;
    };

    const r = intervals[deg];
    const third = getInterval(2) - r;
    const fifth = getInterval(4) - r;
    const seventh = getInterval(6) - r;

    const noteName = CHROMATIC_LABELS[(rootPc + r) % 12];
    let quality = '';
    let roman = romansUpper[deg] || `${deg + 1}`;

    if (third === 3 && fifth === 7 && seventh === 10) {
      quality = 'm7';
      roman = roman.toLowerCase() + '7';
    } else if (third === 3 && fifth === 7 && seventh === 11) {
      quality = 'm';
      roman = roman.toLowerCase();
    } else if (third === 4 && fifth === 7 && seventh === 11) {
      quality = 'maj7';
      roman = roman + 'maj7';
    } else if (third === 4 && fifth === 7 && seventh === 10) {
      quality = '7';
      roman = roman + '7';
    } else if (third === 3 && fifth === 6 && seventh === 10) {
      quality = 'm7b5';
      roman = roman.toLowerCase() + 'ø7';
    } else if (third === 3 && fifth === 6) {
      quality = 'dim';
      roman = roman.toLowerCase() + '°';
    } else if (third === 3) {
      quality = 'm';
      roman = roman.toLowerCase();
    }

    const symbol = `${noteName}${quality}`;
    chords.push({
      symbol,
      roman,
      notes: expandChordSymbol(symbol, 3),
    });
  }

  return chords;
}

/**
 * Builds a diatonic triad chord symbol (e.g. "Cm", "Fm", "Ddim", "C") for a scale degree.
 */
export function buildDiatonicChordSymbol(
  degreeIndex: number,
  root: string,
  scaleType: string,
): string {
  const intervals = SCALE_INTERVALS[scaleType.toLowerCase()] || SCALE_INTERVALS.minor;
  const rootPc = ROOT_SEMITONE_MAP[root.toLowerCase()] ?? 0;
  const len = intervals.length;
  const deg = ((Math.round(degreeIndex) % len) + len) % len;

  const getInterval = (offset: number) => {
    const idx = deg + offset;
    const oct = Math.floor(idx / len);
    return intervals[idx % len] + oct * 12;
  };

  const r = intervals[deg];
  const third = getInterval(2) - r;
  const fifth = getInterval(4) - r;
  const chordRootLabel = CHROMATIC_LABELS[(rootPc + r) % 12];

  let quality = '';
  if (third === 3 && fifth === 6) {
    quality = 'dim';
  } else if (third === 3 && fifth === 7) {
    quality = 'm';
  } else if (third === 4 && fifth === 8) {
    quality = 'aug';
  } else if (third === 4 && fifth === 7) {
    quality = '';
  } else if (third === 3) {
    quality = 'm';
  }

  return `${chordRootLabel}${quality}`;
}

/**
 * Returns 4 Strudel note strings (triad + octave root) for a diatonic scale degree.
 */
export function getDiatonicChordNotes(
  degreeIndex: number,
  root: string,
  scaleType: string,
  octave = 3,
): string[] {
  const intervals = SCALE_INTERVALS[scaleType.toLowerCase()] || SCALE_INTERVALS.minor;
  const len = intervals.length;
  const deg = Math.round(degreeIndex);
  return [
    resolveScaleDegreeStrudelNote(deg, root, scaleType, octave),
    resolveScaleDegreeStrudelNote(deg + 2, root, scaleType, octave),
    resolveScaleDegreeStrudelNote(deg + 4, root, scaleType, octave),
    resolveScaleDegreeStrudelNote(deg + len, root, scaleType, octave),
  ];
}
