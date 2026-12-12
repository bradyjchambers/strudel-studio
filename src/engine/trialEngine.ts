import { DIRT_SAMPLES, DRUM_HITS } from '../data/soundCatalog';
import type { Cell, Frame, Lane, ProjectKey, StudioProject } from '../types/studio';
import type { AuditionOptions } from './auditionHelper';
import { isLaneRole, resolveEffectiveKey } from './frameHelpers';
import {
  SCALE_INTERVALS,
  buildDiatonicChordSymbol,
  expandChordSymbol,
  resolveScaleDegreeMidi,
  resolveScaleDegreeStrudelNote,
} from './musicTheory';
import type { SoundIndex } from './soundIndex';

export const TRIAL_STEP_THROTTLE_MS = 250;
export const MIN_TRIAL_OCTAVE = 1;
export const MAX_TRIAL_OCTAVE = 6;
export const MAX_TRIAL_VARIANT = 15;
export const SAMPLER_SLICE_COUNT = 16;

const CHROMATIC_FLAT = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'] as const;
const CHROMATIC_LABELS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
const ROMANS_UPPER = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const;
const ROOT_SEMITONE_MAP: Record<string, number> = {
  c: 0, 'c#': 1, db: 1, d: 2, 'd#': 3, eb: 3, e: 4, f: 5,
  'f#': 6, gb: 6, g: 7, 'g#': 8, ab: 8, a: 9, 'a#': 10, bb: 10, b: 11,
};

export type TrialDirection = 'left' | 'right' | 'up' | 'down';
export type TrialAxisKind = 'drums' | 'notes' | 'degrees' | 'chords' | 'sampler' | 'texture';
export type TrialChordQuality = 'triad' | '7th' | 'sus' | '9th';

export const TRIAL_CHORD_QUALITIES: readonly TrialChordQuality[] = [
  'triad',
  '7th',
  'sus',
  '9th',
] as const;

export interface TrialCandidate {
  notes: string[];
  variant?: number;
  label: string;
  subLabel?: string;
  primaryAxisLabel: string;
  secondaryAxisLabel: string;
  audition: {
    sound?: string;
    note?: string;
    notes?: string[];
    variant?: number;
    sliceIndex?: number;
  };
}

export interface TrialState {
  frameId: string;
  cellId: string;
  laneId?: string;
  axisKind: TrialAxisKind;
  primaryIndex: number;
  secondaryIndex: number;
  candidate: TrialCandidate;
}

export interface TrialContext {
  frame: Frame;
  projectKey: ProjectKey;
  soundIndex?: SoundIndex;
}

export interface TrialSlotTarget {
  frameId: string;
  cellId: string;
  laneId?: string;
  stepIndex: number;
}

export function isEmptyRestCell(cell: Cell): boolean {
  return !cell.active && cell.notes.length === 0;
}

export function shouldThrottleTrialStep(
  lastStepAtMs: number | null,
  nowMs: number,
  throttleMs = TRIAL_STEP_THROTTLE_MS,
): boolean {
  return lastStepAtMs !== null && nowMs - lastStepAtMs < throttleMs;
}

function wrapIndex(index: number, length: number): number {
  if (length <= 0) return 0;
  return ((index % length) + length) % length;
}

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function midiToDisplayNote(midi: number): string {
  const octave = Math.floor(midi / 12) - 1;
  const pc = ((midi % 12) + 12) % 12;
  return `${CHROMATIC_LABELS[pc]}${octave}`;
}

export function resolveTrialAxisKind(
  frame: Pick<Frame, 'role' | 'pitchInput'>,
): TrialAxisKind | null {
  if (frame.role === 'custom') return null;
  if (isLaneRole(frame.role)) return 'drums';
  if (frame.role === 'sampler') return 'sampler';
  if (
    frame.role === 'chords' ||
    frame.role === 'pad' ||
    frame.role === 'arp' ||
    frame.pitchInput === 'chords'
  ) {
    return 'chords';
  }
  if (frame.pitchInput === 'degrees') return 'degrees';
  if (frame.pitchInput === 'notes') return 'notes';
  return 'texture';
}

export function getSamplerCandidateSounds(
  frame: Frame,
  soundIndex?: SoundIndex,
): string[] {
  const currentSound = (frame.source.sound || frame.params.sound || '').trim();
  const availableSamples = soundIndex
    ? soundIndex.items
        .filter((item) => item.section === 'samples' && item.available)
        .map((item) => item.id)
    : [];
  const fallbackList =
    availableSamples.length > 0
      ? availableSamples
      : soundIndex
        ? soundIndex.items
            .filter((item) => item.section === 'samples' || item.section === 'synths')
            .map((item) => item.id)
        : DIRT_SAMPLES.map((s) => s.id);

  const list: string[] = [];
  const seen = new Set<string>();
  for (const id of fallbackList) {
    const lower = id.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      list.push(id);
    }
  }
  if (currentSound && !seen.has(currentSound.toLowerCase())) {
    list.unshift(currentSound);
  }
  return list.length > 0 ? list : ['amen'];
}

function getTextureCandidateSounds(frame: Frame, soundIndex?: SoundIndex): string[] {
  const currentSound = (frame.source.sound || frame.params.sound || '').trim();
  const fromIndex = soundIndex
    ? soundIndex.items
        .filter(
          (item) =>
            (item.section === 'noise' || item.section === 'samples' || item.section === 'synths') &&
            item.available,
        )
        .map((item) => item.id)
    : ['pink', 'white', 'brown', 'crackle', 'space', 'wind'];

  const list: string[] = [];
  const seen = new Set<string>();
  for (const id of fromIndex) {
    const lower = id.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      list.push(id);
    }
  }
  if (currentSound && !seen.has(currentSound.toLowerCase())) {
    list.unshift(currentSound);
  }
  return list.length > 0 ? list : ['pink'];
}

/**
 * Builds a chord symbol and Roman numeral for a diatonic scale degree and quality.
 */
export function buildTrialChordCandidate(
  degreeIndex: number,
  quality: TrialChordQuality,
  root: string,
  scaleType: string,
): { symbol: string; roman: string } {
  const intervals = SCALE_INTERVALS[scaleType.toLowerCase()] || SCALE_INTERVALS.minor;
  const rootPc = ROOT_SEMITONE_MAP[root.toLowerCase()] ?? 0;
  const len = intervals.length;
  const deg = wrapIndex(Math.round(degreeIndex), len);

  const getInterval = (offset: number) => {
    const idx = deg + offset;
    const oct = Math.floor(idx / len);
    return intervals[idx % len] + oct * 12;
  };

  const r = intervals[deg];
  const third = getInterval(2) - r;
  const fifth = getInterval(4) - r;
  const seventh = getInterval(6) - r;
  const chordRootLabel = CHROMATIC_LABELS[(rootPc + r) % 12];
  const upperRoman = ROMANS_UPPER[deg] ?? `${deg + 1}`;

  let baseRoman = String(upperRoman);
  if (third === 3 && fifth === 6) {
    baseRoman = `${upperRoman.toLowerCase()}°`;
  } else if (third === 3) {
    baseRoman = upperRoman.toLowerCase();
  } else if (third === 4 && fifth === 8) {
    baseRoman = `${upperRoman}+`;
  }

  if (quality === 'triad') {
    return {
      symbol: buildDiatonicChordSymbol(deg, root, scaleType),
      roman: baseRoman,
    };
  }

  if (quality === 'sus') {
    return {
      symbol: `${chordRootLabel}sus4`,
      roman: `${upperRoman}sus4`,
    };
  }

  if (quality === '7th') {
    if (third === 3 && fifth === 6 && seventh === 10) {
      return { symbol: `${chordRootLabel}m7b5`, roman: `${upperRoman.toLowerCase()}ø7` };
    }
    if (third === 3 && fifth === 6) {
      return { symbol: `${chordRootLabel}dim7`, roman: `${upperRoman.toLowerCase()}°7` };
    }
    if (third === 3) {
      return { symbol: `${chordRootLabel}m7`, roman: `${upperRoman.toLowerCase()}7` };
    }
    if (third === 4 && fifth === 7 && seventh === 11) {
      return { symbol: `${chordRootLabel}maj7`, roman: `${upperRoman}maj7` };
    }
    return { symbol: `${chordRootLabel}7`, roman: `${upperRoman}7` };
  }

  // quality === '9th'
  if (third === 3 && fifth === 6) {
    return { symbol: `${chordRootLabel}add9`, roman: `${baseRoman}add9` };
  }
  if (third === 3) {
    return { symbol: `${chordRootLabel}m9`, roman: `${upperRoman.toLowerCase()}9` };
  }
  if (third === 4 && fifth === 7 && seventh === 11) {
    return { symbol: `${chordRootLabel}maj9`, roman: `${upperRoman}maj9` };
  }
  return { symbol: `${chordRootLabel}9`, roman: `${upperRoman}9` };
}

function resolveTrialCandidate(
  ctx: TrialContext,
  axisKind: TrialAxisKind,
  primaryIndex: number,
  secondaryIndex: number,
): { primaryIndex: number; secondaryIndex: number; candidate: TrialCandidate } {
  const { frame, projectKey, soundIndex } = ctx;
  const baseOctave = clampInt(
    frame.octave ?? frame.params.noteOctave ?? 3,
    MIN_TRIAL_OCTAVE,
    MAX_TRIAL_OCTAVE,
  );

  if (axisKind === 'drums') {
    const pIdx = wrapIndex(primaryIndex, DRUM_HITS.length);
    const variant = clampInt(secondaryIndex, 0, MAX_TRIAL_VARIANT);
    const hit = DRUM_HITS[pIdx];
    return {
      primaryIndex: pIdx,
      secondaryIndex: variant,
      candidate: {
        notes: [hit.id],
        ...(variant > 0 ? { variant } : {}),
        label: variant > 0 ? `${hit.id}:${variant}` : hit.id,
        subLabel: variant > 0 ? `${hit.label} · :${variant}` : hit.label,
        primaryAxisLabel: 'Hit',
        secondaryAxisLabel: 'Variant',
        audition: { sound: hit.id, variant },
      },
    };
  }

  if (axisKind === 'notes') {
    const effKey = resolveEffectiveKey(frame.key, projectKey);
    const oct = clampInt(secondaryIndex, MIN_TRIAL_OCTAVE, MAX_TRIAL_OCTAVE);

    if (effKey === null) {
      const pIdx = wrapIndex(primaryIndex, CHROMATIC_FLAT.length);
      const strudelNote = `${CHROMATIC_FLAT[pIdx]}${oct}`;
      const displayNote = `${CHROMATIC_LABELS[pIdx]}${oct}`;
      return {
        primaryIndex: pIdx,
        secondaryIndex: oct,
        candidate: {
          notes: [strudelNote],
          label: displayNote,
          subLabel: 'Chromatic (Free)',
          primaryAxisLabel: 'Note',
          secondaryAxisLabel: 'Octave',
          audition: { note: strudelNote },
        },
      };
    }

    const intervals = SCALE_INTERVALS[effKey.scale.toLowerCase()] || SCALE_INTERVALS.minor;
    const pIdx = wrapIndex(primaryIndex, intervals.length);
    const midi = resolveScaleDegreeMidi(pIdx, effKey.root, effKey.scale, oct);
    const strudelNote = resolveScaleDegreeStrudelNote(pIdx, effKey.root, effKey.scale, oct);
    const displayNote = midiToDisplayNote(midi);
    return {
      primaryIndex: pIdx,
      secondaryIndex: oct,
      candidate: {
        notes: [strudelNote],
        label: displayNote,
        subLabel: `${effKey.root} ${effKey.scale}`,
        primaryAxisLabel: 'Scale Note',
        secondaryAxisLabel: 'Octave',
        audition: { note: strudelNote },
      },
    };
  }

  if (axisKind === 'degrees') {
    const effKey = resolveEffectiveKey(frame.key, projectKey) ?? projectKey;
    const intervals = SCALE_INTERVALS[effKey.scale.toLowerCase()] || SCALE_INTERVALS.minor;
    const pIdx = wrapIndex(primaryIndex, 8); // 0..7
    const oct = clampInt(secondaryIndex, MIN_TRIAL_OCTAVE, MAX_TRIAL_OCTAVE);
    const octDelta = oct - baseOctave;
    const encodedDegree = pIdx + octDelta * intervals.length;
    const midi = resolveScaleDegreeMidi(encodedDegree, effKey.root, effKey.scale, baseOctave);
    const strudelNote = resolveScaleDegreeStrudelNote(
      encodedDegree,
      effKey.root,
      effKey.scale,
      baseOctave,
    );
    const displayNote = midiToDisplayNote(midi);
    return {
      primaryIndex: pIdx,
      secondaryIndex: oct,
      candidate: {
        notes: [String(encodedDegree)],
        label: String(encodedDegree),
        subLabel: `${displayNote} · Oct ${oct}`,
        primaryAxisLabel: 'Degree',
        secondaryAxisLabel: 'Octave',
        audition: { note: strudelNote },
      },
    };
  }

  if (axisKind === 'chords') {
    const effKey =
      resolveEffectiveKey(frame.key, projectKey) ?? {
        root: projectKey.root || 'C',
        scale: 'major',
      };
    const intervals = SCALE_INTERVALS[effKey.scale.toLowerCase()] || SCALE_INTERVALS.minor;
    const degreeCount = Math.min(7, intervals.length);
    const pIdx = wrapIndex(primaryIndex, degreeCount);
    const qIdx = wrapIndex(secondaryIndex, TRIAL_CHORD_QUALITIES.length);
    const quality = TRIAL_CHORD_QUALITIES[qIdx];
    const { symbol, roman } = buildTrialChordCandidate(pIdx, quality, effKey.root, effKey.scale);
    const expanded = expandChordSymbol(symbol, baseOctave)
      .replace(/^\[|\]$/g, '')
      .split(',')
      .map((n) => n.trim())
      .filter(Boolean);

    return {
      primaryIndex: pIdx,
      secondaryIndex: qIdx,
      candidate: {
        notes: [symbol],
        label: symbol,
        subLabel: `${roman} · ${quality}`,
        primaryAxisLabel: 'Chord',
        secondaryAxisLabel: 'Quality',
        audition: { notes: expanded },
      },
    };
  }

  if (axisKind === 'sampler') {
    const samples = getSamplerCandidateSounds(frame, soundIndex);
    const sliceIdx = wrapIndex(primaryIndex, SAMPLER_SLICE_COUNT);
    const sampleIdx = wrapIndex(secondaryIndex, samples.length);
    const sound = samples[sampleIdx];
    return {
      primaryIndex: sliceIdx,
      secondaryIndex: sampleIdx,
      candidate: {
        notes: [sound],
        ...(sliceIdx > 0 ? { variant: sliceIdx } : {}),
        label: sliceIdx > 0 ? `${sound}:${sliceIdx}` : sound,
        subLabel: `Slice ${sliceIdx + 1}/${SAMPLER_SLICE_COUNT}`,
        primaryAxisLabel: 'Slice',
        secondaryAxisLabel: 'Sample',
        audition: { sound, sliceIndex: sliceIdx },
      },
    };
  }

  // axisKind === 'texture'
  const sounds = getTextureCandidateSounds(frame, soundIndex);
  const pIdx = wrapIndex(primaryIndex, sounds.length);
  const variant = clampInt(secondaryIndex, 0, MAX_TRIAL_VARIANT);
  const sound = sounds[pIdx];
  return {
    primaryIndex: pIdx,
    secondaryIndex: variant,
    candidate: {
      notes: [sound],
      ...(variant > 0 ? { variant } : {}),
      label: variant > 0 ? `${sound}:${variant}` : sound,
      subLabel: variant > 0 ? `Texture · :${variant}` : 'Texture',
      primaryAxisLabel: 'Sound',
      secondaryAxisLabel: 'Variant',
      audition: { sound, variant },
    },
  };
}

/**
 * Finds the next empty cell after `playheadStep` (wrapping around), or the first empty cell
 * when playback is stopped (`playheadStep < 0`). Returns `null` when no empty slots exist.
 */
export function findNextEmptySlot(
  frame: Frame,
  options?: { playheadStep?: number; laneId?: string | null; fallbackOtherLanes?: boolean },
): TrialSlotTarget | null {
  if (frame.role === 'custom') return null;

  const playheadStep =
    typeof options?.playheadStep === 'number' &&
    Number.isFinite(options.playheadStep) &&
    options.playheadStep >= 0
      ? Math.floor(options.playheadStep)
      : -1;

  const scanCells = (cells: Cell[]): number => {
    const len = cells.length;
    if (len === 0) return -1;
    if (playheadStep < 0) {
      return cells.findIndex(isEmptyRestCell);
    }
    for (let offset = 1; offset <= len; offset += 1) {
      const idx = (playheadStep + offset) % len;
      if (isEmptyRestCell(cells[idx])) return idx;
    }
    return -1;
  };

  if (isLaneRole(frame.role)) {
    const lanes = frame.lanes ?? [];
    if (lanes.length === 0) return null;
    const preferredLane = options?.laneId
      ? lanes.find((l) => l.id === options.laneId)
      : lanes[0];
    if (preferredLane) {
      const idx = scanCells(preferredLane.cells);
      if (idx >= 0) {
        return {
          frameId: frame.id,
          laneId: preferredLane.id,
          cellId: preferredLane.cells[idx].id,
          stepIndex: idx,
        };
      }
    }
    if (options?.fallbackOtherLanes || !options?.laneId) {
      for (const lane of lanes) {
        if (lane.id === preferredLane?.id) continue;
        const idx = scanCells(lane.cells);
        if (idx >= 0) {
          return {
            frameId: frame.id,
            laneId: lane.id,
            cellId: lane.cells[idx].id,
            stepIndex: idx,
          };
        }
      }
    }
    return null;
  }

  const cells = frame.cells ?? [];
  const idx = scanCells(cells);
  if (idx < 0) return null;
  return {
    frameId: frame.id,
    cellId: cells[idx].id,
    stepIndex: idx,
  };
}

function findTargetCellAndLane(
  frame: Frame,
  cellId: string,
  laneId?: string,
): { cell: Cell; lane?: Lane } | null {
  if (isLaneRole(frame.role)) {
    const lanes = frame.lanes ?? [];
    const targetLane = laneId
      ? lanes.find((l) => l.id === laneId)
      : lanes.find((l) => l.cells.some((c) => c.id === cellId));
    if (!targetLane) return null;
    const cell = targetLane.cells.find((c) => c.id === cellId);
    return cell ? { cell, lane: targetLane } : null;
  }
  const cell = (frame.cells ?? []).find((c) => c.id === cellId);
  return cell ? { cell } : null;
}

/**
 * Initializes a TrialState on a target empty slot for the given frame/lane context.
 */
export function createTrialState(
  ctx: TrialContext,
  target: { cellId: string; laneId?: string },
): TrialState | null {
  const { frame, soundIndex } = ctx;
  const axisKind = resolveTrialAxisKind(frame);
  if (!axisKind) return null;

  const found = findTargetCellAndLane(frame, target.cellId, target.laneId);
  if (!found) return null;

  const resolvedLaneId = found.lane?.id;
  const baseOctave = clampInt(
    frame.octave ?? frame.params.noteOctave ?? 3,
    MIN_TRIAL_OCTAVE,
    MAX_TRIAL_OCTAVE,
  );

  let initialPrimary = 0;
  let initialSecondary = 0;

  if (axisKind === 'drums') {
    const laneSound = (found.lane?.sound || frame.source.sound || frame.params.sound || '').toLowerCase();
    const hitIdx = DRUM_HITS.findIndex((h) => h.id.toLowerCase() === laneSound);
    initialPrimary = hitIdx >= 0 ? hitIdx : 0;
    initialSecondary = 0;
  } else if (axisKind === 'notes' || axisKind === 'degrees') {
    initialPrimary = 0;
    initialSecondary = baseOctave;
  } else if (axisKind === 'chords') {
    initialPrimary = 0;
    initialSecondary = 0;
  } else if (axisKind === 'sampler') {
    const samples = getSamplerCandidateSounds(frame, soundIndex);
    const cur = (frame.source.sound || frame.params.sound || '').toLowerCase();
    const sIdx = samples.findIndex((s) => s.toLowerCase() === cur);
    initialPrimary = 0;
    initialSecondary = sIdx >= 0 ? sIdx : 0;
  } else if (axisKind === 'texture') {
    const sounds = getTextureCandidateSounds(frame, soundIndex);
    const cur = (frame.source.sound || frame.params.sound || '').toLowerCase();
    const sIdx = sounds.findIndex((s) => s.toLowerCase() === cur);
    initialPrimary = sIdx >= 0 ? sIdx : 0;
    initialSecondary = 0;
  }

  const resolved = resolveTrialCandidate(ctx, axisKind, initialPrimary, initialSecondary);
  return {
    frameId: frame.id,
    cellId: target.cellId,
    ...(resolvedLaneId ? { laneId: resolvedLaneId } : {}),
    axisKind,
    primaryIndex: resolved.primaryIndex,
    secondaryIndex: resolved.secondaryIndex,
    candidate: resolved.candidate,
  };
}

/**
 * Purely steps a TrialState along the primary (`left`/`right`) or secondary (`up`/`down`) axis.
 */
export function stepTrialCandidate(
  state: TrialState,
  direction: TrialDirection,
  ctx: TrialContext,
): TrialState {
  const primaryDelta = direction === 'right' ? 1 : direction === 'left' ? -1 : 0;
  const secondaryDelta = direction === 'up' ? 1 : direction === 'down' ? -1 : 0;

  const resolved = resolveTrialCandidate(
    ctx,
    state.axisKind,
    state.primaryIndex + primaryDelta,
    state.secondaryIndex + secondaryDelta,
  );

  return {
    ...state,
    primaryIndex: resolved.primaryIndex,
    secondaryIndex: resolved.secondaryIndex,
    candidate: resolved.candidate,
  };
}

/**
 * Produces the updated `Cell` for either the non-persisted overlay or an undoable commit.
 */
export function applyTrialCandidateToCell(cell: Cell, trial: TrialState): Cell {
  const next: Cell = {
    ...cell,
    notes: [...trial.candidate.notes],
    active: true,
  };
  if (typeof trial.candidate.variant === 'number' && trial.candidate.variant > 0) {
    next.variant = trial.candidate.variant;
  } else {
    delete next.variant;
  }
  return next;
}

/**
 * Non-mutatingly overlays the active Trial candidate onto a cloned project for live compilation
 * without polluting `history` or `localStorage`.
 */
export function applyTrialOverlay(
  project: StudioProject,
  trial: TrialState | null,
): StudioProject {
  if (!trial) return project;

  const frameIdx = project.frames.findIndex((f) => f.id === trial.frameId);
  if (frameIdx === -1) return project;

  const targetFrame = project.frames[frameIdx];
  let nextFrame: Frame | null = null;

  if (isLaneRole(targetFrame.role) && targetFrame.lanes) {
    const laneIdx = trial.laneId
      ? targetFrame.lanes.findIndex((l) => l.id === trial.laneId)
      : targetFrame.lanes.findIndex((l) => l.cells.some((c) => c.id === trial.cellId));
    if (laneIdx === -1) return project;

    const lane = targetFrame.lanes[laneIdx];
    const cellIdx = lane.cells.findIndex((c) => c.id === trial.cellId);
    if (cellIdx === -1) return project;

    const nextCells = lane.cells.slice();
    nextCells[cellIdx] = applyTrialCandidateToCell(lane.cells[cellIdx], trial);
    const nextLanes = targetFrame.lanes.slice();
    nextLanes[laneIdx] = { ...lane, cells: nextCells };
    nextFrame = { ...targetFrame, lanes: nextLanes };
  } else if (targetFrame.cells) {
    const cellIdx = targetFrame.cells.findIndex((c) => c.id === trial.cellId);
    if (cellIdx === -1) return project;

    const nextCells = targetFrame.cells.slice();
    nextCells[cellIdx] = applyTrialCandidateToCell(targetFrame.cells[cellIdx], trial);
    nextFrame = { ...targetFrame, cells: nextCells };
  }

  if (!nextFrame) return project;

  const nextFrames = project.frames.slice();
  nextFrames[frameIdx] = nextFrame;
  return {
    ...project,
    frames: nextFrames,
  };
}

/**
 * Builds `AuditionOptions` for immediate auditioning of the current Trial candidate.
 */
export function buildTrialAuditionOptions(
  frame: Frame,
  trial: TrialState,
): AuditionOptions {
  const lane = trial.laneId
    ? frame.lanes?.find((l) => l.id === trial.laneId)
    : undefined;
  const aud = trial.candidate.audition;

  return {
    ...(lane ? { lane } : {}),
    ...(aud.sound !== undefined ? { sound: aud.sound } : {}),
    ...(aud.note !== undefined ? { note: aud.note } : {}),
    ...(aud.notes !== undefined ? { notes: aud.notes } : {}),
    ...(aud.variant !== undefined ? { variant: aud.variant } : {}),
    ...(aud.sliceIndex !== undefined
      ? { sliceIndex: aud.sliceIndex, sliceCount: SAMPLER_SLICE_COUNT }
      : {}),
  };
}
