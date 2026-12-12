import { midiNoteToStrudelName } from '../input/noteEvents';
import type { Frame, Lane, ProjectKey } from '../types/studio';
import {
  buildDiatonicChordSymbol,
  getDiatonicChords,
  resolveScaleDegreeMidi,
} from './musicTheory';
import { strudelRuntime } from './strudelRuntime';

export const AUDITION_LIMITATION_NOTE =
  'Audition uses static resolved params; LFOs and pattern transforms apply on loop playback.';

export interface AuditionOptions {
  note?: string;
  notes?: string[];
  sound?: string;
  bank?: string;
  sliceIndex?: number;
  sliceCount?: number;
  lane?: Lane;
  velocity?: number;
  variant?: number;
}

/**
 * Builds a complete static `superdough(...)` payload from `frame.params` and optional trigger overrides.
 * Maps Studio parameter names to superdough's resolved control keys (`cutoff`, `resonance`,
 * `hcutoff`, `hresonance`, `bandf`, `lpattack`, `lpdecay`, `roomsize`, `fmi`, `delaytime`,
 * `delayfeedback`) so filter, drive, envelope, and space settings sound faithfully during live audition.
 */
export function buildAuditionParams(
  frame: Frame,
  opts: AuditionOptions = {},
): Record<string, unknown> {
  const p = frame.params;
  const lane = opts.lane;

  const sound = (opts.sound ?? lane?.sound ?? (frame.source.sound || p.sound) ?? 'triangle').trim() || 'triangle';
  const rawBank = opts.bank ?? lane?.bank ?? (frame.source.bank ?? p.bank) ?? '';
  const bank = rawBank.trim();

  const velocity =
    typeof opts.velocity === 'number' && Number.isFinite(opts.velocity)
      ? Math.max(0, Math.min(1.5, opts.velocity))
      : 1;
  const laneGain =
    typeof lane?.gain === 'number' && Number.isFinite(lane.gain) ? Math.max(0, lane.gain) : 1;
  const effGain = Math.max(0, Math.min(1.5, p.gain * laneGain * velocity));

  const laneTune =
    typeof lane?.tune === 'number' && Number.isFinite(lane.tune) ? lane.tune : 1;
  const effSpeed = p.speed * laneTune;

  const payload: Record<string, unknown> = {
    s: sound,
    gain: effGain,
    orbit: Math.max(1, Math.round(p.orbit || 1)),
    attack: p.attack,
    decay: p.decay,
    sustain: p.sustain,
    release: p.release,
  };

  if (bank) {
    payload.bank = bank;
  }

  if (opts.note) {
    payload.note = opts.note;
  }

  if (typeof opts.variant === 'number' && Number.isFinite(opts.variant) && opts.variant >= 0) {
    payload.n = Math.round(opts.variant);
  }

  if (typeof opts.sliceIndex === 'number' && Number.isFinite(opts.sliceIndex)) {
    const count =
      typeof opts.sliceCount === 'number' && Number.isFinite(opts.sliceCount) && opts.sliceCount >= 1
        ? Math.round(opts.sliceCount)
        : 16;
    const idx = Math.max(0, Math.min(count - 1, Math.round(opts.sliceIndex)));
    payload.begin = idx / count;
    payload.end = (idx + 1) / count;
  }

  if (Math.abs(effSpeed - 1) > 0.005) {
    payload.speed = effSpeed;
  }

  if (Math.abs(p.pan - 0.5) > 0.005) {
    payload.pan = p.pan;
  }

  if (Number.isFinite(p.clip) && Math.abs(p.clip - 1) > 0.01) {
    payload.clip = p.clip;
  }

  if (sound === 'supersaw' || Math.abs(p.detune - 0.15) > 0.005) {
    payload.detune = p.detune;
  }

  if (p.fm > 0.005) {
    payload.fmi = p.fm;
    payload.fmh = p.fmh;
  }

  // Filter & Vowel
  if (p.lpf < 20000) {
    payload.cutoff = Math.max(20, p.lpf);
  }
  if (p.lpq > 1.01) {
    payload.resonance = p.lpq;
  }
  if (p.hpf > 20) {
    payload.hcutoff = p.hpf;
  }
  if (p.hpq > 1.01) {
    payload.hresonance = p.hpq;
  }
  if (p.bpf !== null && Number.isFinite(p.bpf) && p.bpf > 20) {
    payload.bandf = p.bpf;
  }
  if (p.vowel) {
    payload.vowel = p.vowel;
  }
  if (Math.abs(p.lpenv) > 0.01) {
    payload.lpenv = p.lpenv;
    payload.lpattack = p.lpa;
    payload.lpdecay = p.lpd;
  }

  // Drive & Lo-Fi
  if (p.shape > 0.005) {
    payload.shape = p.shape;
  }
  if (p.distort > 0.005) {
    payload.distort = p.distort;
  }
  if (p.crush !== null && Number.isFinite(p.crush) && p.crush < 16) {
    payload.crush = p.crush;
  }
  if (p.coarse !== null && Number.isFinite(p.coarse) && p.coarse > 1) {
    payload.coarse = Math.round(p.coarse);
  }

  // Space
  if (p.room > 0.005) {
    payload.room = p.room;
    payload.roomsize = p.size;
  }
  if (p.delay > 0.005) {
    payload.delay = p.delay;
    payload.delaytime = p.delayTime;
    payload.delayfeedback = p.delayFeedback;
  }

  return payload;
}

/**
 * Triggers instant audition for single hits, notes, slices, or polyphonic chord note arrays
 * via `strudelRuntime.audition(...)`.
 */
export async function auditionFrame(
  frame: Frame,
  opts: AuditionOptions = {},
  durationSec?: number,
): Promise<void> {
  const defaultDur =
    frame.role === 'pad' || frame.role === 'texture'
      ? Math.max(0.45, Math.min(0.9, frame.params.attack + 0.35))
      : frame.role === 'chords'
        ? 0.5
        : 0.35;
  const dur = typeof durationSec === 'number' && durationSec > 0 ? durationSec : defaultDur;

  if (opts.notes && opts.notes.length > 0) {
    const cleanNotes = opts.notes.filter((n) => Boolean(n) && n !== '~');
    if (cleanNotes.length === 0) return;

    const baseVel =
      typeof opts.velocity === 'number' && Number.isFinite(opts.velocity) ? opts.velocity : 1;
    const polyVel = baseVel / Math.sqrt(cleanNotes.length);

    await Promise.all(
      cleanNotes.map((note) =>
        strudelRuntime.audition(
          buildAuditionParams(frame, {
            ...opts,
            note,
            notes: undefined,
            velocity: polyVel,
          }),
          dur,
        ),
      ),
    );
    return;
  }

  await strudelRuntime.audition(buildAuditionParams(frame, opts), dur);
}

/**
 * Resolves Strudel note names for a diatonic chord degree (0..6) with optional 7th and inversion.
 */
export function resolvePerformChordNotes(
  chordIndex: number,
  effectiveKey: ProjectKey,
  octave: number,
  add7th = false,
  inversion = 0,
): string[] {
  const deg = Math.max(0, Math.round(chordIndex));
  const degreeOffsets = add7th ? [0, 2, 4, 6] : [0, 2, 4];
  const midis = degreeOffsets.map((offset) =>
    resolveScaleDegreeMidi(deg + offset, effectiveKey.root, effectiveKey.scale, octave),
  );

  const invCount = Math.max(0, Math.round(inversion));
  for (let i = 0; i < invCount; i += 1) {
    let minIdx = 0;
    for (let j = 1; j < midis.length; j += 1) {
      if (midis[j] < midis[minIdx]) minIdx = j;
    }
    midis[minIdx] += 12;
  }

  midis.sort((a, b) => a - b);
  return midis.map((m) => midiNoteToStrudelName(m));
}

/**
 * Returns display symbol and Roman numeral for a diatonic chord pad (`0..6`).
 */
export function getPerformChordPadMeta(
  chordIndex: number,
  effectiveKey: ProjectKey,
  add7th = false,
): { symbol: string; roman: string } {
  const diatonic = getDiatonicChords(effectiveKey.root, effectiveKey.scale);
  const entry = diatonic[chordIndex];
  if (add7th && entry) {
    return { symbol: entry.symbol, roman: entry.roman };
  }
  const triadSymbol = buildDiatonicChordSymbol(chordIndex, effectiveKey.root, effectiveKey.scale);
  const romansUpper = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  const baseRoman = romansUpper[chordIndex] ?? `${chordIndex + 1}`;
  const isDim = triadSymbol.endsWith('dim');
  const isMinor = !isDim && triadSymbol.endsWith('m');
  const roman = isDim ? `${baseRoman.toLowerCase()}°` : isMinor ? baseRoman.toLowerCase() : baseRoman;
  return { symbol: triadSymbol, roman };
}
