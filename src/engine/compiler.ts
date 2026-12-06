import type {
  EveryAction,
  ModConfig,
  ModTarget,
  SometimesAction,
  StepItem,
  StudioProject,
  Track,
  TrackMode,
} from '../types/studio';
import { expandChordSymbol } from './musicTheory';

function fmt(num: number, decimals = 2): string {
  if (!Number.isFinite(num)) return '0';
  const fixed = num.toFixed(decimals);
  return fixed.replace(/\.?0+$/, '') || '0';
}

function safeStr(val: string): string {
  return val.replace(/["`\\]/g, '').trim();
}

/**
 * Formats a single StepItem into Strudel mini-notation token syntax.
 */
export function compileStepMini(
  step: StepItem,
  mode: TrackMode,
  defaultOctave = 3
): string {
  if (!step.active) return '~';

  const formatAtom = (raw: string): string => {
    const clean = safeStr(raw);
    if (!clean || clean === '~') return '~';
    if (mode === 'chord') {
      return expandChordSymbol(clean, defaultOctave);
    }
    return clean;
  };

  let token: string;
  if (step.altValues && step.altValues.length > 1) {
    const alts = step.altValues.map(formatAtom).join(' ');
    token = `<${alts}>`;
  } else {
    token = formatAtom(step.value);
  }

  if (token === '~') return '~';

  if (mode === 'drum' && typeof step.variant === 'number' && step.variant > 0 && !token.includes(':')) {
    token = `${token}:${Math.round(step.variant)}`;
  }

  if (typeof step.subdiv === 'number' && step.subdiv > 1) {
    token = `${token}*${Math.min(8, Math.round(step.subdiv))}`;
  }

  if (typeof step.probability === 'number' && step.probability > 0 && step.probability < 0.99) {
    token = `${token}?${fmt(step.probability, 2)}`;
  }

  return token;
}

/**
 * Builds the full mini-notation string for a track's step array (or Euclidean mode).
 */
export function compileTrackMiniNotation(track: Track): string {
  if (track.useRawMini && track.rawMini.trim()) {
    return safeStr(track.rawMini);
  }

  if (track.transforms.euclid?.enabled) {
    const { sound, pulses, steps, offset } = track.transforms.euclid;
    const base = safeStr(sound) || 'bd';
    const p = Math.max(0, Math.round(pulses));
    const n = Math.max(1, Math.round(steps));
    const r = Math.round(offset);
    return r !== 0 ? `${base}(${p},${n},${r})` : `${base}(${p},${n})`;
  }

  if (track.steps.length === 0) return '~';

  return track.steps
    .map((s) => compileStepMini(s, track.mode, track.params.noteOctave))
    .join(' ');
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
  mods: Track['params']['mods']
): string | null {
  const mod = mods[modTarget];
  if (mod && mod.enabled) {
    return compileSignal(mod);
  }
  return staticExpr;
}

function compileEveryTransform(action: EveryAction): string {
  switch (action) {
    case 'fast2':   return 'x => x.fast(2)';
    case 'slow2':   return 'x => x.slow(2)';
    case 'rev':     return 'rev';
    case 'crush4':  return 'x => x.crush(4)';
    case 'juxRev':  return 'x => x.jux(rev)';
    case 'add7':    return 'x => x.add(note(7))';
    case 'add12':   return 'x => x.add(note(12))';
    case 'degrade': return 'x => x.degradeBy(0.35)';
  }
}

function compileSometimesTransform(action: SometimesAction): string {
  switch (action) {
    case 'fast2':  return 'x => x.fast(2)';
    case 'rev':    return 'rev';
    case 'add12':  return 'x => x.add(note(12))';
    case 'crush4': return 'x => x.crush(4)';
  }
}

/**
 * Compiles a single Track into an idiomatic, formatted Strudel expression.
 * Returns null if the track has no active audible content.
 */
export function compileTrack(track: Track, project: StudioProject): string | null {
  if (track.mode === 'custom') {
    const raw = track.customCode.trim();
    return raw ? raw : null;
  }

  const mini = compileTrackMiniNotation(track);
  if (!mini || mini === '~') return null;

  const p = track.params;
  const tf = track.transforms;
  const chains: string[] = [];

  // Source root expression
  if (track.mode === 'drum') {
    chains.push(`s("${mini}")`);
    if (p.bank) {
      chains.push(`.bank("${safeStr(p.bank)}")`);
    }
  } else if (track.mode === 'scale') {
    const oct = Math.max(0, Math.min(7, Math.round(p.noteOctave)));
    chains.push(`n("${mini}")`);
    chains.push(`.scale("${safeStr(project.scaleRoot)}${oct}:${safeStr(project.scaleType)}")`);
    chains.push(`.s("${safeStr(p.sound) || 'sawtooth'}")`);
  } else {
    // 'note' or 'chord'
    chains.push(`note("${mini}")`);
    chains.push(`.s("${safeStr(p.sound) || 'supersaw'}")`);
  }

  // Synth voicing / sample playback
  if (p.sound === 'supersaw' && Math.abs(p.detune - 0.15) > 0.01 && !(p.mods.detune?.enabled)) {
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

  const speedExpr = getParamOrMod('speed', Math.abs(p.speed - 1) > 0.01 ? fmt(p.speed, 2) : null, p.mods);
  if (speedExpr) chains.push(`.speed(${speedExpr})`);

  if (p.cut !== null && p.cut >= 1) {
    chains.push(`.cut(${Math.round(p.cut)})`);
  }
  if (Math.abs(p.clip - 1) > 0.02) {
    chains.push(`.clip(${fmt(p.clip, 2)})`);
  }

  // Amp ADSR (only emit when non-default or melodic)
  if (track.mode !== 'drum' || p.attack > 0.01 || p.release !== 0.15) {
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
    if (Math.abs(p.delayTime - 0.1875) > 0.01) chains.push(`.delaytime(${fmt(p.delayTime, 4)})`);
    if (Math.abs(p.delayFeedback - 0.4) > 0.02) chains.push(`.delayfeedback(${fmt(p.delayFeedback, 2)})`);
  }

  const panExpr = getParamOrMod('pan', Math.abs(p.pan - 0.5) > 0.02 ? fmt(p.pan, 2) : null, p.mods);
  if (panExpr) chains.push(`.pan(${panExpr})`);

  if (p.juxRev) {
    chains.push(`.jux(rev)`);
  }

  // Gain (scaled by project masterGain) & Orbit
  const effGain = Math.max(0, Math.min(1.5, p.gain * project.masterGain));
  const gainExpr = getParamOrMod('gain', Math.abs(effGain - 0.8) > 0.02 ? fmt(effGain, 2) : null, p.mods);
  if (gainExpr) chains.push(`.gain(${gainExpr})`);

  if (p.orbit !== 1) {
    chains.push(`.orbit(${Math.max(1, Math.round(p.orbit))})`);
  }

  // Algorithmic Pattern Transformers
  if (Math.abs(tf.fast - 1) > 0.01) chains.push(`.fast(${fmt(tf.fast, 2)})`);
  if (Math.abs(tf.slow - 1) > 0.01) chains.push(`.slow(${fmt(tf.slow, 2)})`);
  if (tf.rev) chains.push(`.rev()`);
  if (tf.palindrome) chains.push(`.palindrome()`);
  if (tf.degradeBy > 0.01) chains.push(`.degradeBy(${fmt(tf.degradeBy, 2)})`);
  if (Math.abs(tf.earlyLate) > 0.001) {
    if (tf.earlyLate > 0) chains.push(`.late(${fmt(tf.earlyLate, 3)})`);
    else chains.push(`.early(${fmt(Math.abs(tf.earlyLate), 3)})`);
  }

  if (tf.every?.enabled && tf.every.cycles >= 2) {
    chains.push(`.every(${Math.round(tf.every.cycles)}, ${compileEveryTransform(tf.every.action)})`);
  }

  if (tf.sometimes?.enabled && tf.sometimes.prob > 0) {
    chains.push(`.sometimesBy(${fmt(tf.sometimes.prob, 2)}, ${compileSometimesTransform(tf.sometimes.action)})`);
  }

  if (tf.off?.enabled && track.mode !== 'drum') {
    const semi = Math.round(tf.off.semitones);
    chains.push(`.off(${tf.off.time}, x => x.add(note(${semi})))`);
  }

  return chains.join('\n    ');
}

/**
 * Compiles the full StudioProject (respecting Mute/Solo and Custom Code Override)
 * into executable Strudel code.
 */
export function compileProject(project: StudioProject): string {
  if (project.customCodeOverride !== null) {
    return project.customCodeOverride;
  }

  const cpm = Math.max(10, Math.min(90, project.bpm / 4));
  const hasSolo = project.tracks.some((t) => t.solo);

  const audibleTracks = project.tracks.filter((t) => {
    if (t.muted) return false;
    if (hasSolo && !t.solo) return false;
    return true;
  });

  const compiledTracks = audibleTracks
    .map((t) => ({ track: t, code: compileTrack(t, project) }))
    .filter((x): x is { track: Track; code: string } => Boolean(x.code));

  if (compiledTracks.length === 0) {
    return `setcpm(${fmt(cpm, 2)})\nsilence`;
  }

  if (compiledTracks.length === 1) {
    return `setcpm(${fmt(cpm, 2)})\n\n// ${compiledTracks[0].track.name}\n${compiledTracks[0].code.replace(/\n    /g, '\n  ')}`;
  }

  const body = compiledTracks
    .map(({ track, code }) => `  // ${track.name}\n  ${code}`)
    .join(',\n\n');

  return `setcpm(${fmt(cpm, 2)})\n\nstack(\n${body}\n)`;
}
