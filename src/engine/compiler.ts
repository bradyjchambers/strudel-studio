import type {
  ArpConfig,
  ArpMode,
  Cell,
  EveryAction,
  Frame,
  FrameParams,
  Lane,
  ModConfig,
  ModTarget,
  PitchInputMode,
  SamplerConfig,
  SometimesAction,
  StudioProject,
  TransformConfig,
} from '../types/studio';
import { getEffectiveStepsPerBar, isLaneRole, resolveEffectiveKey } from './frameHelpers';
import { expandChordSymbol } from './musicTheory';

export interface CompileOptions {
  currentCycle?: number;
}

const DEFAULT_ARP: ArpConfig = {
  enabled: true,
  mode: 'up',
  rate: 1,
  octaves: 1,
  gate: 1,
};

const DEFAULT_SAMPLER: SamplerConfig = {
  mode: 'slice',
  sliceCount: 8,
  loopAt: null,
  fit: false,
};

function fmt(num: number, decimals = 2): string {
  if (!Number.isFinite(num)) return '0';
  const fixed = num.toFixed(decimals);
  return fixed.replace(/\.?0+$/, '') || '0';
}

function safeStr(val: string): string {
  return val.replace(/["`\\]/g, '').trim();
}

function compileSignal(mod: ModConfig): string {
  const min = fmt(mod.min, 2);
  const max = fmt(mod.max, 2);
  const cycles = Math.max(0.25, mod.cycles);
  let expr = `${mod.wave}.range(${min}, ${max})`;
  if (Math.abs(cycles - 1) > 0.01) {
    expr += `.slow(${fmt(cycles, 2)})`;
  }
  return expr;
}

function getParamOrMod(
  modTarget: ModTarget,
  staticExpr: string | null,
  mods: FrameParams['mods'],
): string | null {
  const mod = mods[modTarget];
  if (mod && mod.enabled) {
    return compileSignal(mod);
  }
  return staticExpr;
}

function compileEveryTransform(action: EveryAction): string {
  switch (action) {
    case 'fast2':
      return 'x => x.fast(2)';
    case 'slow2':
      return 'x => x.slow(2)';
    case 'rev':
      return 'rev';
    case 'crush4':
      return 'x => x.crush(4)';
    case 'juxRev':
      return 'x => x.jux(rev)';
    case 'add7':
      return 'x => x.add(note(7))';
    case 'add12':
      return 'x => x.add(note(12))';
    case 'degrade':
      return 'x => x.degradeBy(0.35)';
  }
}

function compileSometimesTransform(action: SometimesAction): string {
  switch (action) {
    case 'fast2':
      return 'x => x.fast(2)';
    case 'rev':
      return 'rev';
    case 'add12':
      return 'x => x.add(note(12))';
    case 'crush4':
      return 'x => x.crush(4)';
  }
}

function compileEuclidMini(euclid: TransformConfig['euclid']): string {
  const { sound, pulses, steps, offset } = euclid;
  const base = safeStr(sound) || 'bd';
  const p = Math.max(0, Math.round(pulses));
  const n = Math.max(1, Math.round(steps));
  const r = Math.round(offset);
  return r !== 0 ? `${base}(${p},${n},${r})` : `${base}(${p},${n})`;
}

/**
 * Formats a single cell atom for Strudel mini-notation, expanding chord symbols
 * when `pitchInput === 'chords'` unless the token is already a pitched note.
 */
export function compileCellAtom(
  raw: string,
  pitchInput: PitchInputMode,
  octave?: number,
): string {
  const clean = safeStr(raw);
  if (!clean || clean === '~') return '~';
  if (pitchInput === 'chords' && !/^[a-g][#b]?-?[0-8]$/.test(clean)) {
    return expandChordSymbol(clean, octave);
  }
  return clean;
}

/**
 * Compiles a `Cell[]` array into a Strudel mini-notation string.
 * Supports pending cells (`pendingUntilCycle`), multi-note stacks `[c3,e3,g3]`,
 * length weights (`@len` with trailing rest-cell consumption), variants, ratchets, and probability.
 */
export function compileCellsMini(
  cells: Cell[],
  pitchInput: PitchInputMode,
  octave = 3,
  isDrum = false,
  opts?: CompileOptions,
): string {
  if (cells.length === 0) return '~';

  const tokens: string[] = [];
  let i = 0;

  while (i < cells.length) {
    const cell = cells[i];
    const isPending =
      opts?.currentCycle !== undefined &&
      cell.pendingUntilCycle !== undefined &&
      opts.currentCycle < cell.pendingUntilCycle;

    if (!cell.active || isPending || cell.notes.length === 0) {
      tokens.push('~');
      i += 1;
      continue;
    }

    let token: string;
    if (cell.altValues && cell.altValues.length > 1) {
      const alts = cell.altValues
        .map((a) => compileCellAtom(a, pitchInput, octave))
        .join(' ');
      token = `<${alts}>`;
    } else if (cell.notes.length > 1) {
      const stacked = cell.notes
        .map((n) => compileCellAtom(n, pitchInput, octave))
        .filter((n) => n !== '~');
      token = stacked.length === 0 ? '~' : `[${stacked.join(',')}]`;
    } else {
      token = compileCellAtom(cell.notes[0], pitchInput, octave);
    }

    if (token === '~') {
      tokens.push('~');
      i += 1;
      continue;
    }

    if (
      isDrum &&
      typeof cell.variant === 'number' &&
      cell.variant > 0 &&
      !token.includes(':')
    ) {
      token = `${token}:${Math.round(cell.variant)}`;
    }

    const len = Math.max(1, Math.round(cell.length || 1));
    if (len > 1) {
      token = `${token}@${len}`;
    }

    if (typeof cell.subdiv === 'number' && cell.subdiv > 1) {
      token = `${token}*${Math.min(8, Math.round(cell.subdiv))}`;
    }

    if (
      typeof cell.probability === 'number' &&
      cell.probability > 0 &&
      cell.probability < 0.99
    ) {
      token = `${token}?${fmt(cell.probability, 2)}`;
    }

    tokens.push(token);

    let consume = 1;
    while (consume < len && i + consume < cells.length) {
      const next = cells[i + consume];
      const nextLen = Math.max(1, Math.round(next.length || 1));
      const nextIsEmpty =
        !next.active ||
        next.notes.length === 0 ||
        (next.notes.length === 1 && next.notes[0] === '~');
      if (nextIsEmpty && nextLen === 1) {
        consume += 1;
      } else {
        break;
      }
    }
    i += consume;
  }

  if (tokens.every((t) => t === '~')) return '~';
  return tokens.join(' ');
}

function consumeTrailingRestCells(cells: Cell[], startIdx: number, len: number): number {
  let consume = 1;
  while (consume < len && startIdx + consume < cells.length) {
    const next = cells[startIdx + consume];
    const nextLen = Math.max(1, Math.round(next.length || 1));
    const nextIsEmpty =
      !next.active ||
      next.notes.length === 0 ||
      (next.notes.length === 1 && next.notes[0] === '~');
    if (nextIsEmpty && nextLen === 1) {
      consume += 1;
    } else {
      break;
    }
  }
  return consume;
}

function isArpActive(frame: Frame): boolean {
  return (
    ((frame.role === 'arp' && frame.arp?.enabled !== false) || frame.arp?.enabled === true) &&
    !frame.useRawMini &&
    !frame.transforms.euclid?.enabled
  );
}

function transposeStrudelNote(noteStr: string, octaveShift: number): string {
  if (octaveShift === 0) return noteStr;
  const match = /^([a-g])([#b]?)(-?\d+)$/i.exec(noteStr.trim());
  if (!match) return noteStr;
  const oct = Number(match[3]);
  if (!Number.isFinite(oct)) return noteStr;
  return `${match[1].toLowerCase()}${match[2].toLowerCase()}${oct + octaveShift}`;
}

function expandNoteStack(notes: string[], octaves: 1 | 2 | 3): string[] {
  if (octaves <= 1) return notes;
  const out: string[] = [];
  const seen = new Set<string>();
  for (let oct = 0; oct < octaves; oct += 1) {
    for (const n of notes) {
      const transposed = transposeStrudelNote(n, oct);
      if (!seen.has(transposed)) {
        seen.add(transposed);
        out.push(transposed);
      }
    }
  }
  return out;
}

function expandChordStacksInMini(mini: string, octaves: 1 | 2 | 3): string {
  if (octaves <= 1) return mini;
  return mini.replace(
    /\[([a-g][#b]?-?\d+(?:\s*,\s*[a-g][#b]?-?\d+)*)\]|(^|[\s<])([a-g][#b]?-?\d+)(?=$|[\s>@*?])/gi,
    (full, stackInner?: string, prefix?: string, bareNote?: string) => {
      if (stackInner) {
        const notes = stackInner
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        return `[${expandNoteStack(notes, octaves).join(',')}]`;
      }
      if (bareNote) {
        return `${prefix ?? ''}[${expandNoteStack([bareNote], octaves).join(',')}]`;
      }
      return full;
    },
  );
}

function inferArpStackLength(mini: string, octaves: 1 | 2 | 3): number {
  let maxLen = 0;
  const stackRegex = /\[([a-g][#b]?-?\d+(?:\s*,\s*[a-g][#b]?-?\d+)*)\]/gi;
  let match: RegExpExecArray | null;
  while ((match = stackRegex.exec(mini)) !== null) {
    const count = match[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean).length;
    if (count > maxLen) maxLen = count;
  }
  return maxLen > 0 ? maxLen : octaves * 4;
}

function buildArpIndexPattern(mode: ArpMode, stackLen: number, hitsPerBar: number): string {
  const n = Math.max(1, stackLen);
  const hits = Math.max(1, hitsPerBar);

  if (mode === 'random') {
    const choices = Array.from({ length: n }, (_, i) => i).join('|');
    return `[${choices}]*${hits}`;
  }

  const up = Array.from({ length: n }, (_, i) => i);
  const down = [...up].reverse();
  let seq: number[];

  switch (mode) {
    case 'up':
      seq = up;
      break;
    case 'down':
      seq = down;
      break;
    case 'updown':
      seq = n <= 2 ? up : [...up, ...down.slice(1, -1)];
      break;
    case 'downup':
      seq = n <= 2 ? down : [...down, ...up.slice(1, -1)];
      break;
    case 'converge': {
      seq = [];
      let lo = 0;
      let hi = n - 1;
      while (lo <= hi) {
        seq.push(lo);
        if (lo !== hi) seq.push(hi);
        lo += 1;
        hi -= 1;
      }
      break;
    }
    case 'diverge': {
      const conv: number[] = [];
      let lo = 0;
      let hi = n - 1;
      while (lo <= hi) {
        conv.push(lo);
        if (lo !== hi) conv.push(hi);
        lo += 1;
        hi -= 1;
      }
      seq = conv.reverse();
      break;
    }
  }

  return Array.from({ length: hits }, (_, idx) => seq[idx % seq.length]).join(' ');
}

function parseSamplerSliceIndex(
  raw: string,
  fallbackVariant: number | undefined,
  sliceCount: number,
): string {
  const clean = safeStr(raw);
  if (!clean || clean === '~') return '~';

  let parsed: number;
  if (/^\d+$/.test(clean)) {
    parsed = parseInt(clean, 10);
  } else {
    const colonMatch = /:(\d+)$/.exec(clean);
    if (colonMatch) {
      parsed = parseInt(colonMatch[1], 10);
    } else {
      parsed =
        typeof fallbackVariant === 'number' && Number.isFinite(fallbackVariant)
          ? Math.max(0, Math.round(fallbackVariant))
          : 0;
    }
  }
  const wrapped = ((parsed % sliceCount) + sliceCount) % sliceCount;
  return String(wrapped);
}

function appendCellModifiers(token: string, cell: Cell): string {
  let out = token;
  const len = Math.max(1, Math.round(cell.length || 1));
  if (len > 1) {
    out = `${out}@${len}`;
  }
  if (typeof cell.subdiv === 'number' && cell.subdiv > 1) {
    out = `${out}*${Math.min(8, Math.round(cell.subdiv))}`;
  }
  if (
    typeof cell.probability === 'number' &&
    cell.probability > 0 &&
    cell.probability < 0.99
  ) {
    out = `${out}?${fmt(cell.probability, 2)}`;
  }
  return out;
}

/**
 * Compiles a Sampler frame's `cells` into a slice-index mini-notation string (`0..sliceCount-1`),
 * reading numeric tokens `'0'..'31'`, trailing `:N`, or legacy `cell.variant ?? 0`.
 */
export function compileSamplerSliceMini(frame: Frame, opts?: CompileOptions): string {
  const cells = frame.cells ?? [];
  if (cells.length === 0) return '~';

  const sliceCount = Math.max(1, Math.round(frame.sampler?.sliceCount ?? DEFAULT_SAMPLER.sliceCount));
  const tokens: string[] = [];
  let i = 0;

  while (i < cells.length) {
    const cell = cells[i];
    if (isCellRest(cell, opts)) {
      tokens.push('~');
      i += 1;
      continue;
    }

    let token: string;
    if (cell.altValues && cell.altValues.length > 1) {
      const alts = cell.altValues.map((a) =>
        parseSamplerSliceIndex(a, cell.variant, sliceCount),
      );
      token = `<${alts.join(' ')}>`;
    } else if (cell.notes.length > 1) {
      const stacked = cell.notes
        .map((n) => parseSamplerSliceIndex(n, cell.variant, sliceCount))
        .filter((n) => n !== '~');
      token = stacked.length === 0 ? '~' : `[${stacked.join(',')}]`;
    } else {
      token = parseSamplerSliceIndex(cell.notes[0], cell.variant, sliceCount);
    }

    if (token === '~') {
      tokens.push('~');
      i += 1;
      continue;
    }

    const len = Math.max(1, Math.round(cell.length || 1));
    tokens.push(appendCellModifiers(token, cell));
    i += consumeTrailingRestCells(cells, i, len);
  }

  if (tokens.every((t) => t === '~')) return '~';
  return tokens.join(' ');
}

function compileSamplerChopMini(
  frame: Frame,
  sound: string,
  opts?: CompileOptions,
): string {
  const cells = frame.cells ?? [];
  if (cells.length === 0) return '~';

  const mapAtom = (raw: string): string => {
    const clean = safeStr(raw);
    if (!clean || clean === '~') return '~';
    return /^\d+$/.test(clean) ? sound : clean;
  };

  const tokens: string[] = [];
  let i = 0;

  while (i < cells.length) {
    const cell = cells[i];
    if (isCellRest(cell, opts)) {
      tokens.push('~');
      i += 1;
      continue;
    }

    let token: string;
    if (cell.altValues && cell.altValues.length > 1) {
      token = `<${cell.altValues.map(mapAtom).join(' ')}>`;
    } else if (cell.notes.length > 1) {
      const stacked = cell.notes.map(mapAtom).filter((n) => n !== '~');
      token = stacked.length === 0 ? '~' : `[${stacked.join(',')}]`;
    } else {
      token = mapAtom(cell.notes[0]);
    }

    if (token === '~') {
      tokens.push('~');
      i += 1;
      continue;
    }

    const len = Math.max(1, Math.round(cell.length || 1));
    tokens.push(appendCellModifiers(token, cell));
    i += consumeTrailingRestCells(cells, i, len);
  }

  if (tokens.every((t) => t === '~')) return '~';
  return tokens.join(' ');
}

/**
 * Builds a mini-notation preview string for any frame (used by UI previews and raw-mini seeding).
 */
export function compileFrameMiniNotation(frame: Frame, opts?: CompileOptions): string {
  if (frame.useRawMini && frame.rawMini.trim()) {
    return safeStr(frame.rawMini);
  }
  if (frame.transforms.euclid?.enabled) {
    return compileEuclidMini(frame.transforms.euclid);
  }
  if (isLaneRole(frame.role)) {
    const laneMinis = (frame.lanes ?? [])
      .filter((lane) => !lane.mute)
      .map((lane) => compileCellsMini(lane.cells, 'none', frame.octave, true, opts))
      .filter((mini) => mini && mini !== '~');
    if (laneMinis.length === 0) return '~';
    if (laneMinis.length === 1) return laneMinis[0];
    return `[${laneMinis.join(', ')}]`;
  }
  if (frame.role === 'sampler') {
    return compileSamplerSliceMini(frame, opts);
  }
  let mini = compileCellsMini(
    frame.cells ?? [],
    frame.pitchInput,
    frame.octave,
    frame.pitchInput === 'none',
    opts,
  );
  if (isArpActive(frame) && frame.pitchInput === 'chords') {
    const octaves = frame.arp?.octaves ?? DEFAULT_ARP.octaves;
    if (octaves > 1) {
      mini = expandChordStacksInMini(mini, octaves);
    }
  }
  return mini;
}

function clamp01(num: number): number {
  if (!Number.isFinite(num)) return 1;
  return Math.max(0, Math.min(1, num));
}

function isCellRest(cell: Cell, opts?: CompileOptions): boolean {
  const isPending =
    opts?.currentCycle !== undefined &&
    cell.pendingUntilCycle !== undefined &&
    opts.currentCycle < cell.pendingUntilCycle;
  if (!cell.active || isPending || cell.notes.length === 0) return true;
  return cell.notes.every((n) => {
    const clean = safeStr(n);
    return !clean || clean === '~';
  });
}

/**
 * Compiles a `.velocity("...")` mini-notation string matching `compileCellsMini`
 * length and trailing-rest consumption, or `null` when all active non-pending
 * cells have default velocity (~1.0).
 */
export function compileVelocityMini(cells: Cell[], opts?: CompileOptions): string | null {
  if (cells.length === 0) return null;

  const hasNonDefaultVelocity = cells.some(
    (cell) =>
      !isCellRest(cell, opts) &&
      typeof cell.velocity === 'number' &&
      Number.isFinite(cell.velocity) &&
      Math.abs(clamp01(cell.velocity) - 1) > 0.01,
  );
  if (!hasNonDefaultVelocity) return null;

  const tokens: string[] = [];
  let i = 0;

  while (i < cells.length) {
    const cell = cells[i];
    if (isCellRest(cell, opts)) {
      tokens.push('1');
      i += 1;
      continue;
    }

    const vel =
      typeof cell.velocity === 'number' && Number.isFinite(cell.velocity)
        ? clamp01(cell.velocity)
        : 1;
    let token = fmt(vel, 2);

    const len = Math.max(1, Math.round(cell.length || 1));
    if (len > 1) {
      token = `${token}@${len}`;
    }
    tokens.push(token);

    let consume = 1;
    while (consume < len && i + consume < cells.length) {
      const next = cells[i + consume];
      const nextLen = Math.max(1, Math.round(next.length || 1));
      const nextIsEmpty =
        !next.active ||
        next.notes.length === 0 ||
        (next.notes.length === 1 && next.notes[0] === '~');
      if (nextIsEmpty && nextLen === 1) {
        consume += 1;
      } else {
        break;
      }
    }
    i += consume;
  }

  return tokens.join(' ');
}

function appendParamsAndTransforms(
  chains: string[],
  frame: Frame,
  project: StudioProject,
  overrides?: {
    speedMult?: number;
    gainMult?: number;
    velocityMini?: string | null;
    omitLoopSlow?: boolean;
    omitSpeed?: boolean;
    clipOverride?: number;
  },
): void {
  const p = frame.params;
  const tf = frame.transforms;
  const isLane = isLaneRole(frame.role);
  const soundId = safeStr(frame.source.sound || p.sound);

  // Synth voicing / sample playback
  if (soundId === 'supersaw' && Math.abs(p.detune - 0.15) > 0.01 && !p.mods.detune?.enabled) {
    chains.push(`.detune(${fmt(p.detune, 2)})`);
  } else if (p.mods.detune?.enabled) {
    chains.push(`.detune(${compileSignal(p.mods.detune)})`);
  }

  const fmExpr = getParamOrMod('fm', p.fm > 0.01 ? fmt(p.fm, 2) : null, p.mods);
  if (fmExpr) {
    chains.push(`.fm(${fmExpr})`);
    if (Math.abs(p.fmh - 2) > 0.01) {
      chains.push(`.fmh(${fmt(p.fmh, 2)})`);
    }
  }

  if (!overrides?.omitSpeed) {
    const speedMult =
      typeof overrides?.speedMult === 'number' && Number.isFinite(overrides.speedMult)
        ? overrides.speedMult
        : 1;
    const effSpeed = p.speed * speedMult;
    const speedExpr = getParamOrMod(
      'speed',
      Math.abs(effSpeed - 1) > 0.01 ? fmt(effSpeed, 2) : null,
      p.mods,
    );
    if (speedExpr) chains.push(`.speed(${speedExpr})`);
  }

  if (p.cut !== null && p.cut >= 1) {
    chains.push(`.cut(${Math.round(p.cut)})`);
  }
  const effClip = overrides?.clipOverride ?? p.clip;
  if (Math.abs(effClip - 1) > 0.02) {
    chains.push(`.clip(${fmt(effClip, 2)})`);
  }

  // Amp ADSR (only emit when non-default or melodic)
  if (!isLane || p.attack > 0.01 || p.release !== 0.15) {
    if (p.attack > 0.008) chains.push(`.attack(${fmt(p.attack, 3)})`);
    if (Math.abs(p.decay - 0.25) > 0.02) chains.push(`.decay(${fmt(p.decay, 2)})`);
    if (Math.abs(p.sustain - 0.6) > 0.02) chains.push(`.sustain(${fmt(p.sustain, 2)})`);
    if (Math.abs(p.release - 0.15) > 0.02) chains.push(`.release(${fmt(p.release, 2)})`);
  }

  // Filter & Acid Env
  const lpfExpr = getParamOrMod('lpf', p.lpf < 19500 ? String(Math.round(p.lpf)) : null, p.mods);
  if (lpfExpr) chains.push(`.lpf(${lpfExpr})`);
  if (p.lpq > 1.2) chains.push(`.lpq(${fmt(p.lpq, 1)})`);

  const hpfExpr = getParamOrMod('hpf', p.hpf > 25 ? String(Math.round(p.hpf)) : null, p.mods);
  if (hpfExpr) chains.push(`.hpf(${hpfExpr})`);
  if (p.hpq > 1.2) chains.push(`.hpq(${fmt(p.hpq, 1)})`);

  if (p.bpf !== null && p.bpf > 20) {
    chains.push(`.bpf(${Math.round(p.bpf)})`);
  }

  if (Math.abs(p.lpenv) > 0.05) {
    chains.push(`.lpenv(${fmt(p.lpenv, 2)})`);
    if (p.lpa > 0.015) chains.push(`.lpa(${fmt(p.lpa, 3)})`);
    if (Math.abs(p.lpd - 0.2) > 0.02) chains.push(`.lpd(${fmt(p.lpd, 2)})`);
  }

  if (p.vowel) {
    chains.push(`.vowel("${p.vowel}")`);
  }

  // Drive & Lo-Fi
  if (p.crush !== null && p.crush < 16) {
    chains.push(`.crush(${fmt(p.crush, 1)})`);
  }
  if (p.coarse !== null && p.coarse > 1) {
    chains.push(`.coarse(${Math.round(p.coarse)})`);
  }
  if (p.shape > 0.01) {
    chains.push(`.shape(${fmt(p.shape, 2)})`);
  }
  if (p.distort > 0.01) {
    chains.push(`.distort(${fmt(p.distort, 2)})`);
  }

  // Space & Stereo
  if (p.room > 0.01) {
    chains.push(`.room(${fmt(p.room, 2)})`);
    if (Math.abs(p.size - 2.0) > 0.1) chains.push(`.size(${fmt(p.size, 2)})`);
  }
  if (p.delay > 0.01) {
    chains.push(`.delay(${fmt(p.delay, 2)})`);
    if (Math.abs(p.delayTime - 0.1875) > 0.01) {
      chains.push(`.delaytime(${fmt(p.delayTime, 4)})`);
    }
    if (Math.abs(p.delayFeedback - 0.4) > 0.02) {
      chains.push(`.delayfeedback(${fmt(p.delayFeedback, 2)})`);
    }
  }

  const panExpr = getParamOrMod('pan', Math.abs(p.pan - 0.5) > 0.02 ? fmt(p.pan, 2) : null, p.mods);
  if (panExpr) chains.push(`.pan(${panExpr})`);

  if (p.juxRev) {
    chains.push('.jux(rev)');
  }

  // Gain (unscaled by project.masterGain; masterGain is applied at the audio output stage) & Orbit
  const gainMult =
    typeof overrides?.gainMult === 'number' && Number.isFinite(overrides.gainMult)
      ? overrides.gainMult
      : 1;
  const effGain = Math.max(0, Math.min(1.5, p.gain * gainMult));
  const gainExpr = getParamOrMod(
    'gain',
    Math.abs(effGain - 0.8) > 0.02 ? fmt(effGain, 2) : null,
    p.mods,
  );
  if (gainExpr) chains.push(`.gain(${gainExpr})`);

  if (p.orbit !== 1) {
    chains.push(`.orbit(${Math.max(1, Math.round(p.orbit))})`);
  }

  if (overrides?.velocityMini) {
    chains.push(`.velocity("${overrides.velocityMini}")`);
  }

  // Multi-bar loop scaling (.slow(loopBars)) runs before user .fast/.slow transforms
  if (!overrides?.omitLoopSlow && project.loopBars > 1) {
    chains.push('// Multi-bar loop scaling (.slow(loopBars)) runs before user .fast/.slow transforms');
    chains.push(`.slow(${project.loopBars})`);
  }

  // Algorithmic Pattern Transformers
  if (Math.abs(tf.fast - 1) > 0.01) chains.push(`.fast(${fmt(tf.fast, 2)})`);
  if (Math.abs(tf.slow - 1) > 0.01) chains.push(`.slow(${fmt(tf.slow, 2)})`);
  if (tf.rev) chains.push('.rev()');
  if (tf.palindrome) chains.push('.palindrome()');
  if (tf.degradeBy > 0.01) chains.push(`.degradeBy(${fmt(tf.degradeBy, 2)})`);
  if (Math.abs(tf.earlyLate) > 0.001) {
    if (tf.earlyLate > 0) chains.push(`.late(${fmt(tf.earlyLate, 3)})`);
    else chains.push(`.early(${fmt(Math.abs(tf.earlyLate), 3)})`);
  }

  if (tf.every?.enabled && tf.every.cycles >= 2) {
    chains.push(`.every(${Math.round(tf.every.cycles)}, ${compileEveryTransform(tf.every.action)})`);
  }

  if (tf.sometimes?.enabled && tf.sometimes.prob > 0) {
    chains.push(
      `.sometimesBy(${fmt(tf.sometimes.prob, 2)}, ${compileSometimesTransform(tf.sometimes.action)})`,
    );
  }

  if (tf.off?.enabled && !isLane) {
    const semi = Math.round(tf.off.semitones);
    chains.push(`.off(${tf.off.time}, x => x.add(note(${semi})))`);
  }
}

/**
 * Compiles a single drum/percussion `Lane` into a Strudel expression chain,
 * applying frame parameters and per-lane overrides (`bank`, `gain`, `tune`).
 */
export function compileLane(
  lane: Lane,
  frame: Frame,
  project: StudioProject,
  opts?: CompileOptions,
): string | null {
  if (lane.mute) return null;

  const mini = compileCellsMini(lane.cells, 'none', frame.octave, true, opts);
  if (!mini || mini === '~') return null;

  const chains: string[] = [`s("${mini}")`];
  const rawBank = lane.bank !== undefined ? lane.bank : (frame.source.bank ?? frame.params.bank);
  const bank = safeStr(rawBank || '');
  if (bank) {
    chains.push(`.bank("${bank}")`);
  }

  const velocityMini = compileVelocityMini(lane.cells, opts);
  appendParamsAndTransforms(chains, frame, project, {
    speedMult: lane.tune ?? 1,
    gainMult: lane.gain ?? 1,
    velocityMini,
  });

  return chains.join('\n    ');
}

/**
 * Compiles a single `Frame` into executable Strudel code, or `null` if silent.
 */
export function compileFrame(
  frame: Frame,
  project: StudioProject,
  opts?: CompileOptions,
): string | null {
  if (frame.role === 'custom') {
    const raw = frame.customCode.trim();
    return raw ? raw : null;
  }

  const p = frame.params;
  const tf = frame.transforms;

  if (isLaneRole(frame.role)) {
    if ((frame.useRawMini && frame.rawMini.trim()) || tf.euclid?.enabled) {
      const mini =
        frame.useRawMini && frame.rawMini.trim()
          ? safeStr(frame.rawMini)
          : compileEuclidMini(tf.euclid);
      if (!mini || mini === '~') return null;

      const chains: string[] = [`s("${mini}")`];
      const bank = safeStr((frame.source.bank ?? p.bank) || '');
      if (bank) {
        chains.push(`.bank("${bank}")`);
      }
      appendParamsAndTransforms(chains, frame, project);
      return chains.join('\n    ');
    }

    const audible = (frame.lanes ?? [])
      .map((lane) => compileLane(lane, frame, project, opts))
      .filter((code): code is string => Boolean(code));

    if (audible.length === 0) return null;
    if (audible.length === 1) return audible[0];
    return `stack(\n    ${audible.join(',\n    ')}\n  )`;
  }

  // Sampler role (slice / splice / chop)
  if (frame.role === 'sampler' && !frame.useRawMini && !tf.euclid?.enabled) {
    const sampler = frame.sampler ?? DEFAULT_SAMPLER;
    const sliceCount = Math.max(1, Math.round(sampler.sliceCount || DEFAULT_SAMPLER.sliceCount));
    const sound = safeStr(frame.source.sound || p.sound) || 'amen';
    const bank = safeStr((frame.source.bank ?? p.bank) || '');
    const chains: string[] = [];

    if (sampler.mode === 'chop') {
      const chopMini = compileSamplerChopMini(frame, sound, opts);
      if (!chopMini || chopMini === '~') return null;
      chains.push(`s("${chopMini}")`);
      if (bank) {
        chains.push(`.bank("${bank}")`);
      }
      chains.push(`.chop(${sliceCount})`);
      if (sampler.loopAt) {
        chains.push(`.loopAt(${sampler.loopAt})`);
      } else if (project.loopBars > 1) {
        chains.push('// Multi-bar loop scaling (.slow(loopBars)) runs before user .fast/.slow transforms');
        chains.push(`.slow(${project.loopBars})`);
      }
    } else {
      const sliceMini = compileSamplerSliceMini(frame, opts);
      if (!sliceMini || sliceMini === '~') return null;
      chains.push(`s("${sound}")`);
      if (bank) {
        chains.push(`.bank("${bank}")`);
      }
      if (sampler.mode === 'splice') {
        const patArg =
          project.loopBars > 1 ? `"${sliceMini}".slow(${project.loopBars})` : `"${sliceMini}"`;
        chains.push(`.splice(${sliceCount}, ${patArg})`);
      } else {
        chains.push(`.slice(${sliceCount}, "${sliceMini}")`);
        if (project.loopBars > 1 && !sampler.loopAt) {
          chains.push('// Multi-bar loop scaling (.slow(loopBars)) runs before user .fast/.slow transforms');
          chains.push(`.slow(${project.loopBars})`);
        }
        if (sampler.loopAt) {
          chains.push(`.loopAt(${sampler.loopAt})`);
        } else if (sampler.fit) {
          chains.push('.fit()');
        }
      }
    }

    const velocityMini = compileVelocityMini(frame.cells ?? [], opts);
    const omitSpeed = sampler.mode === 'splice' || sampler.fit || Boolean(sampler.loopAt);
    appendParamsAndTransforms(chains, frame, project, {
      velocityMini,
      omitLoopSlow: true,
      omitSpeed,
    });
    return chains.join('\n    ');
  }

  // Non-lane roles: bass, lead, chords, pad, arp, sampler (rawMini/euclid), texture
  const mini = compileFrameMiniNotation(frame, opts);
  if (!mini || mini === '~') return null;

  const chains: string[] = [];

  if (frame.pitchInput === 'degrees') {
    chains.push(`n("${mini}")`);
    const effKey = resolveEffectiveKey(frame.key, project.key);
    if (effKey) {
      const oct = Math.max(0, Math.min(7, Math.round(frame.octave ?? p.noteOctave ?? 3)));
      chains.push(`.scale("${safeStr(effKey.root)}${oct}:${safeStr(effKey.scale)}")`);
    }
    const sound = safeStr(frame.source.sound || p.sound) || 'sawtooth';
    chains.push(`.s("${sound}")`);
  } else if (frame.pitchInput === 'notes' || frame.pitchInput === 'chords') {
    chains.push(`note("${mini}")`);
    const sound = safeStr(frame.source.sound || p.sound) || 'supersaw';
    chains.push(`.s("${sound}")`);
  } else {
    chains.push(`s("${mini}")`);
    const bank = safeStr((frame.source.bank ?? p.bank) || '');
    if (bank) {
      chains.push(`.bank("${bank}")`);
    }
  }

  const velocityMini =
    !frame.useRawMini && !tf.euclid?.enabled
      ? compileVelocityMini(frame.cells ?? [], opts)
      : null;

  if (isArpActive(frame)) {
    const arp = frame.arp ?? DEFAULT_ARP;
    if (project.loopBars > 1) {
      chains.push('// Multi-bar loop scaling (.slow(loopBars)) runs before .arp() and user transforms');
      chains.push(`.slow(${project.loopBars})`);
    }
    const hitsPerBar = Math.max(1, Math.round(getEffectiveStepsPerBar(frame, project.grid) * arp.rate));
    const stackLen = inferArpStackLength(mini, arp.octaves);
    const arpPattern = buildArpIndexPattern(arp.mode, stackLen, hitsPerBar);
    chains.push(`.arp("${arpPattern}")`);
    appendParamsAndTransforms(chains, frame, project, {
      velocityMini,
      omitLoopSlow: true,
      clipOverride: Math.abs(arp.gate - 1) > 0.02 ? arp.gate : undefined,
    });
    return chains.join('\n    ');
  }

  appendParamsAndTransforms(chains, frame, project, { velocityMini });
  return chains.join('\n    ');
}

/**
 * Compiles a full `StudioProject` (respecting Mute/Solo, `loopBars`, and `customCodeOverride`)
 * into executable Strudel code. `project.masterGain` is applied at the output stage, not here.
 */
export function compileProject(
  project: StudioProject,
  opts?: CompileOptions,
): string {
  if (project.customCodeOverride !== null) {
    return project.customCodeOverride;
  }

  const cpm = Math.max(10, Math.min(90, project.bpm / 4));
  const hasSolo = project.frames.some((f) => f.solo);

  const audibleFrames = project.frames.filter((f) => {
    if (f.muted) return false;
    if (hasSolo && !f.solo) return false;
    return true;
  });

  const compiledFrames = audibleFrames
    .map((f) => ({ frame: f, code: compileFrame(f, project, opts) }))
    .filter((x): x is { frame: Frame; code: string } => Boolean(x.code));

  if (compiledFrames.length === 0) {
    return `setcpm(${fmt(cpm, 2)})\nsilence`;
  }

  if (compiledFrames.length === 1) {
    return `setcpm(${fmt(cpm, 2)})\n\n// ${compiledFrames[0].frame.name}\n${compiledFrames[0].code.replace(/\n    /g, '\n  ')}`;
  }

  const body = compiledFrames
    .map(({ frame, code }) => `  // ${frame.name}\n  ${code}`)
    .join(',\n\n');

  return `setcpm(${fmt(cpm, 2)})\n\nstack(\n${body}\n)`;
}
