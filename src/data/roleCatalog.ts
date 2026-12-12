import {
  defaultKeyModeForRole,
  defaultPitchInputForRole,
  getTargetCellCount,
  isLaneRole,
  makeCell,
  makeEmptyCell,
  makeLane,
  resizeCellsToCount,
  roleColorToken,
} from '../engine/frameHelpers';
import {
  buildDiatonicChordSymbol,
  generateEuclidean,
} from '../engine/musicTheory';
import type {
  ArpConfig,
  Cell,
  Frame,
  FrameKeyMode,
  FrameParams,
  FrameSource,
  GridResolution,
  Lane,
  LoopBars,
  ModTarget,
  PitchInputMode,
  ProjectKey,
  Role,
  RoleId,
  SamplerConfig,
  TextureConfig,
} from '../types/studio';
import {
  DIRT_SAMPLES,
  createDefaultParams,
  createDefaultTransforms,
} from './soundCatalog';

export type RoleFamily = 'rhythm' | 'low-lead' | 'harmony-space' | 'custom';

export type RoleIconName =
  | 'drum'
  | 'sparkles'
  | 'waves'
  | 'music'
  | 'layers'
  | 'cloud'
  | 'repeat'
  | 'scissors'
  | 'wind'
  | 'code';

export interface RoleMeta {
  id: Role;
  name: string;
  shortLabel: string;
  oneLiner: string;
  family: RoleFamily;
  icon: RoleIconName;
  defaultOctave: number;
  colorToken: string;
  defaultPitchInput: PitchInputMode;
  defaultKeyMode: FrameKeyMode;
}

function defineRoleMeta(
  id: Role,
  name: string,
  shortLabel: string,
  oneLiner: string,
  family: RoleFamily,
  icon: RoleIconName,
  defaultOctave: number,
): RoleMeta {
  return {
    id,
    name,
    shortLabel,
    oneLiner,
    family,
    icon,
    defaultOctave,
    colorToken: roleColorToken(id),
    defaultPitchInput: defaultPitchInputForRole(id),
    defaultKeyMode: defaultKeyModeForRole(id),
  };
}

/** Single source of truth for all 10 Strudel Studio frame roles. */
export const ROLE_CATALOG: readonly RoleMeta[] = [
  defineRoleMeta('drums', 'Drums', 'DRUMS', 'Kick, snare, hats — the backbone', 'rhythm', 'drum', 3),
  defineRoleMeta('percussion', 'Percussion', 'PERC', 'Rimshots, toms, cowbells, rhythmic color', 'rhythm', 'sparkles', 3),
  defineRoleMeta('bass', 'Bass', 'BASS', 'Sub, acid, reese — the low end', 'low-lead', 'waves', 1),
  defineRoleMeta('lead', 'Lead Synth', 'LEAD', 'The melody that sings on top', 'low-lead', 'music', 4),
  defineRoleMeta('chords', 'Chords', 'CHORDS', 'Stabs, keys, harmony', 'harmony-space', 'layers', 3),
  defineRoleMeta('pad', 'Pad', 'PAD', 'Long evolving harmonic bed', 'harmony-space', 'cloud', 3),
  defineRoleMeta('arp', 'Arp', 'ARP', 'Chords played as moving patterns', 'low-lead', 'repeat', 3),
  defineRoleMeta('sampler', 'Sampler / Breaks', 'SAMPLER', 'Chopped loops, one-shots, vocals', 'rhythm', 'scissors', 3),
  defineRoleMeta('texture', 'Texture / FX', 'TEXTURE', 'Noise, risers, atmosphere', 'harmony-space', 'wind', 3),
  defineRoleMeta('custom', 'Custom', 'RAW', 'Write raw Strudel', 'custom', 'code', 3),
] as const;

const ROLE_META_MAP = new Map<Role, RoleMeta>(ROLE_CATALOG.map((meta) => [meta.id, meta]));

/** Returns role metadata for any valid Role. */
export function getRoleMeta(role: Role): RoleMeta {
  return ROLE_META_MAP.get(role) ?? ROLE_CATALOG[ROLE_CATALOG.length - 1];
}

export interface RolePreset {
  id: string;
  role: RoleId;
  name: string;
  description: string;
  sound: string;
  bank?: string;
  octave?: number;
  requiresSample?: boolean;
  fallbackSound?: string;
  params: Partial<FrameParams>;
  arp?: Partial<ArpConfig>;
  sampler?: Partial<SamplerConfig>;
  texture?: Partial<TextureConfig>;
}

/** All 31 built-in presets across the 9 non-custom roles. */
export const ROLE_PRESETS: readonly RolePreset[] = [
  // drums
  {
    id: 'drums-909-club',
    role: 'drums',
    name: '909 Club',
    description: 'Punchy Roland TR-909 house & techno kit',
    sound: 'bd',
    bank: 'RolandTR909',
    requiresSample: true,
    fallbackSound: 'sine',
    params: { gain: 0.82, shape: 0.1, lpf: 16000 },
  },
  {
    id: 'drums-808-deep',
    role: 'drums',
    name: '808 Deep',
    description: 'Deep TR-808 sub boom & crisp hats',
    sound: 'bd',
    bank: 'RolandTR808',
    requiresSample: true,
    fallbackSound: 'sine',
    params: { gain: 0.85, decay: 0.55, release: 0.45, lpf: 12000 },
  },
  {
    id: 'drums-boom-bap',
    role: 'drums',
    name: 'Boom Bap',
    description: 'Crispy 12-bit Akai/Linn hip-hop punch',
    sound: 'bd',
    bank: 'AkaiLinn',
    requiresSample: true,
    fallbackSound: 'triangle',
    params: { gain: 0.82, crush: 12, shape: 0.12, lpf: 10000 },
  },
  {
    id: 'drums-lofi-dust',
    role: 'drums',
    name: 'Lo-Fi Dust',
    description: 'Warm filtered Boss DR-110 box in a small room',
    sound: 'bd',
    bank: 'BossDR110',
    requiresSample: true,
    fallbackSound: 'triangle',
    params: { gain: 0.78, crush: 8, lpf: 5000, room: 0.15 },
  },

  // percussion
  {
    id: 'perc-808',
    role: 'percussion',
    name: '808 Percs',
    description: 'Classic TR-808 rimshots, cowbells, and analog toms',
    sound: 'rim',
    bank: 'RolandTR808',
    requiresSample: true,
    fallbackSound: 'triangle',
    params: { gain: 0.75 },
  },
  {
    id: 'perc-latin',
    role: 'percussion',
    name: 'Latin-ish',
    description: 'Tight TR-707 syncopated percussion with light room',
    sound: 'rim',
    bank: 'RolandTR707',
    requiresSample: true,
    fallbackSound: 'triangle',
    params: { gain: 0.75, room: 0.15 },
  },
  {
    id: 'perc-metallic',
    role: 'percussion',
    name: 'Metallic',
    description: 'High-passed Oberheim DMX metallic rhythmic color',
    sound: 'rim',
    bank: 'OberheimDMX',
    requiresSample: true,
    fallbackSound: 'square',
    params: { gain: 0.72, hpf: 600, room: 0.2 },
  },

  // bass
  {
    id: 'bass-sub-sine',
    role: 'bass',
    name: 'Sub Sine',
    description: 'Pure clean sine sub weight',
    sound: 'sine',
    octave: 1,
    params: { lpf: 20000, release: 0.2, sustain: 0.85, gain: 0.85 },
  },
  {
    id: 'bass-acid-303',
    role: 'bass',
    name: 'Acid 303',
    description: 'Resonant squelchy sawtooth filter envelope',
    sound: 'sawtooth',
    octave: 1,
    params: { lpf: 600, lpq: 12, lpenv: 4, decay: 0.2, sustain: 0.2, release: 0.12, shape: 0.18, gain: 0.8 },
  },
  {
    id: 'bass-reese',
    role: 'bass',
    name: 'Reese',
    description: 'Detuned supersaw DnB/jungle low-end growl',
    sound: 'supersaw',
    octave: 1,
    params: { detune: 0.3, lpf: 500, lpq: 2.5, sustain: 0.8, release: 0.25, gain: 0.78 },
  },
  {
    id: 'bass-moog-sample',
    role: 'bass',
    name: 'Moog Sample',
    description: 'Fat sampled analog Moog bass hits',
    sound: 'moog',
    octave: 1,
    requiresSample: true,
    fallbackSound: 'sawtooth',
    params: { lpf: 1400, release: 0.2, gain: 0.82 },
  },

  // lead
  {
    id: 'lead-saw',
    role: 'lead',
    name: 'Saw Lead',
    description: 'Focused filtered sawtooth synth lead with echo',
    sound: 'sawtooth',
    octave: 4,
    params: { lpf: 3500, release: 0.2, delay: 0.25, gain: 0.72 },
  },
  {
    id: 'lead-chip-square',
    role: 'lead',
    name: 'Chip Square',
    description: 'Plucky retro square wave chiptune lead',
    sound: 'square',
    octave: 4,
    params: { lpf: 6000, decay: 0.15, sustain: 0.35, release: 0.08, gain: 0.68 },
  },
  {
    id: 'lead-fm-bell',
    role: 'lead',
    name: 'FM Bell',
    description: 'Glassy harmonic FM bell tones in reverb',
    sound: 'sine',
    octave: 4,
    params: { fm: 2, fmh: 3.5, decay: 0.6, sustain: 0.1, release: 0.4, room: 0.3, gain: 0.72 },
  },
  {
    id: 'lead-supersaw',
    role: 'lead',
    name: 'Supersaw Lead',
    description: 'Wide detuned supersaw anthem lead',
    sound: 'supersaw',
    octave: 4,
    params: { detune: 0.2, lpf: 5000, release: 0.22, room: 0.2, gain: 0.68 },
  },

  // chords
  {
    id: 'chords-super-stab',
    role: 'chords',
    name: 'Super Stab',
    description: 'Punchy short supersaw chord stabs',
    sound: 'supersaw',
    octave: 3,
    params: { lpf: 3000, sustain: 0, decay: 0.3, release: 0.2, gain: 0.65 },
  },
  {
    id: 'chords-warm-keys',
    role: 'chords',
    name: 'Warm Keys',
    description: 'Soft triangle keys with gentle release',
    sound: 'triangle',
    octave: 3,
    params: { lpf: 2500, release: 0.4, room: 0.2, gain: 0.7 },
  },
  {
    id: 'chords-house-piano',
    role: 'chords',
    name: 'House Piano',
    description: 'Classic sampled acoustic house piano chords',
    sound: 'piano',
    octave: 3,
    requiresSample: true,
    fallbackSound: 'triangle',
    params: { release: 0.35, room: 0.22, gain: 0.75 },
  },
  {
    id: 'chords-rave-stab',
    role: 'chords',
    name: 'Rave Stab',
    description: '90s warehouse rave chord stab samples',
    sound: 'stab',
    octave: 3,
    requiresSample: true,
    fallbackSound: 'supersaw',
    params: { lpf: 4200, release: 0.2, room: 0.25, gain: 0.7 },
  },

  // pad
  {
    id: 'pad-warm',
    role: 'pad',
    name: 'Warm Pad',
    description: 'Lush slow-attack supersaw harmonic bed',
    sound: 'supersaw',
    octave: 3,
    params: { attack: 0.8, release: 1.5, sustain: 0.85, lpf: 1800, room: 0.6, size: 3.5, gain: 0.55 },
  },
  {
    id: 'pad-glass',
    role: 'pad',
    name: 'Glass Pad',
    description: 'Shimmering FM-tinted triangle pad',
    sound: 'triangle',
    octave: 3,
    params: { fm: 0.5, fmh: 2, attack: 0.5, release: 1.2, sustain: 0.8, room: 0.7, size: 4.0, gain: 0.55 },
  },
  {
    id: 'pad-dark-drone',
    role: 'pad',
    name: 'Dark Drone',
    description: 'Low-octave filtered sawtooth drone',
    sound: 'sawtooth',
    octave: 2,
    params: { lpf: 600, detune: 0.25, attack: 1.2, release: 1.5, sustain: 0.9, room: 0.5, gain: 0.55 },
  },

  // arp
  {
    id: 'arp-pluck',
    role: 'arp',
    name: 'Pluck Arp',
    description: 'Tight percussive triangle pluck',
    sound: 'triangle',
    octave: 3,
    params: { decay: 0.2, sustain: 0, release: 0.15, gain: 0.72 },
    arp: { enabled: true, mode: 'up', rate: 1, octaves: 1, gate: 1 },
  },
  {
    id: 'arp-bright',
    role: 'arp',
    name: 'Bright Arp',
    description: 'Crisp square arp with stereo delay',
    sound: 'square',
    octave: 3,
    params: { lpf: 5000, decay: 0.18, sustain: 0.15, delay: 0.3, gain: 0.66 },
    arp: { enabled: true, mode: 'updown', rate: 2, octaves: 2, gate: 0.9 },
  },
  {
    id: 'arp-soft',
    role: 'arp',
    name: 'Soft Arp',
    description: 'Gentle sine arp in warm reverb',
    sound: 'sine',
    octave: 3,
    params: { release: 0.3, decay: 0.25, sustain: 0.2, room: 0.3, gain: 0.72 },
    arp: { enabled: true, mode: 'up', rate: 1, octaves: 1, gate: 1 },
  },

  // sampler
  {
    id: 'sampler-amen-chop',
    role: 'sampler',
    name: 'Amen Chop',
    description: 'Classic jungle Amen break slices',
    sound: 'amen',
    bank: '',
    requiresSample: true,
    fallbackSound: 'sawtooth',
    params: { clip: 1, gain: 0.8 },
    sampler: { mode: 'slice', sliceCount: 8, loopAt: null, fit: false },
  },
  {
    id: 'sampler-break-125',
    role: 'sampler',
    name: 'Break 125',
    description: 'Groovy sliced 125 BPM drum loop',
    sound: 'breaks125',
    bank: '',
    requiresSample: true,
    fallbackSound: 'sawtooth',
    params: { clip: 1, gain: 0.8 },
    sampler: { mode: 'slice', sliceCount: 8 },
  },
  {
    id: 'sampler-tabla-slices',
    role: 'sampler',
    name: 'Tabla Slices',
    description: 'Expressive sliced tabla hits',
    sound: 'tabla',
    bank: '',
    requiresSample: true,
    fallbackSound: 'triangle',
    params: { clip: 1, gain: 0.8 },
    sampler: { mode: 'slice', sliceCount: 8 },
  },

  // texture
  {
    id: 'texture-wind',
    role: 'texture',
    name: 'Wind',
    description: 'Pink noise swept by a slow resonant LFO',
    sound: 'pink',
    bank: '',
    params: {
      lpf: 1200,
      lpq: 3,
      room: 0.7,
      size: 4.0,
      attack: 0.8,
      release: 1.2,
      gain: 0.45,
      mods: { lpf: { enabled: true, wave: 'sine', min: 300, max: 2200, cycles: 4 } },
    },
    texture: { filterMode: 'lpf', movementCycles: 4 },
  },
  {
    id: 'texture-vinyl-crackle',
    role: 'texture',
    name: 'Vinyl Crackle',
    description: 'Dusty analog crackle bed',
    sound: 'crackle',
    bank: '',
    params: { lpf: 6500, hpf: 300, attack: 0.2, release: 0.4, gain: 0.45 },
    texture: { filterMode: 'lpf', movementCycles: 4 },
  },
  {
    id: 'texture-riser',
    role: 'texture',
    name: 'Riser',
    description: 'White noise sweep with rising HPF LFO over 4 cycles',
    sound: 'white',
    bank: '',
    params: {
      hpf: 400,
      lpf: 8000,
      attack: 1.2,
      release: 0.6,
      room: 0.5,
      gain: 0.4,
      mods: { hpf: { enabled: true, wave: 'saw', min: 200, max: 4500, cycles: 4 } },
    },
    texture: { filterMode: 'hpf', movementCycles: 4 },
  },
] as const;

const PRESET_BY_ID = new Map<string, RolePreset>(ROLE_PRESETS.map((p) => [p.id, p]));

/** Returns all presets belonging to a given role (empty for `custom`). */
export function getPresetsForRole(role: Role): RolePreset[] {
  return ROLE_PRESETS.filter((p) => p.role === role);
}

/** Looks up a preset by its unique ID. */
export function getPresetById(id: string): RolePreset | undefined {
  return PRESET_BY_ID.get(id);
}

/** Returns the default (first) preset for a role, or `undefined` for `custom`. */
export function getDefaultPresetForRole(role: Role): RolePreset | undefined {
  return ROLE_PRESETS.find((p) => p.role === role);
}

const KNOWN_SAMPLER_TEXTURE_TOKENS = new Set<string>([
  ...DIRT_SAMPLES.map((s) => s.id.toLowerCase()),
  'white',
  'pink',
  'brown',
  'crackle',
  'wind',
]);

function cloneMods(mods?: Partial<Record<ModTarget, FrameParams['mods'][ModTarget]>>): FrameParams['mods'] {
  const result: FrameParams['mods'] = {};
  if (!mods) return result;
  for (const [k, v] of Object.entries(mods)) {
    if (v) result[k as ModTarget] = { ...v };
  }
  return result;
}

function buildPresetParams(
  preset: RolePreset,
  effectiveSound: string,
  orbit: number,
  pan: number,
  fallbackOctave: number,
  fallbackBank: string,
  laneRole: boolean,
  clearBank = false,
): FrameParams {
  const nextOctave = preset.octave ?? fallbackOctave;
  const nextBank = clearBank
    ? ''
    : preset.bank !== undefined
      ? preset.bank
      : laneRole
        ? fallbackBank
        : '';

  return createDefaultParams({
    orbit,
    pan,
    sound: effectiveSound,
    bank: nextBank,
    noteOctave: nextOctave,
    ...preset.params,
    mods: cloneMods(preset.params.mods),
  });
}

function make16StepPattern(hits: Set<number>, token: string): Cell[] {
  return Array.from({ length: 16 }, (_, idx) =>
    hits.has(idx) ? makeCell([token]) : makeEmptyCell(),
  );
}

function makeEmpty16(): Cell[] {
  return Array.from({ length: 16 }, () => makeEmptyCell());
}

/**
 * Builds an immediately audible, musically inoffensive starter Frame for any of the 10 roles (§6.2).
 */
export function buildStarterFrame(
  role: Role,
  existingFrameCount: number,
  loopBars: LoopBars = 1,
  grid: GridResolution = '1/16',
  projectKey: ProjectKey = { root: 'C', scale: 'minor' },
  opts?: { useFallback?: boolean },
): Frame {
  const safeCount = Math.max(0, existingFrameCount);
  const orbit = Math.min(6, safeCount + 1);
  const id = `frm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const targetCount = getTargetCellCount({}, loopBars, grid);
  const meta = getRoleMeta(role);
  const defaultPreset = getDefaultPresetForRole(role);

  const root = projectKey.root || 'C';
  const scale = projectKey.scale || 'minor';

  if (role === 'custom' || !defaultPreset) {
    return {
      id,
      name: meta.name,
      color: meta.colorToken,
      role,
      muted: false,
      solo: false,
      source: { sound: 'sawtooth' },
      params: createDefaultParams({ orbit, sound: 'sawtooth', bank: '' }),
      transforms: createDefaultTransforms(),
      pitchInput: meta.defaultPitchInput,
      key: { mode: meta.defaultKeyMode },
      octave: meta.defaultOctave,
      cells: [],
      rawMini: '',
      useRawMini: false,
      customCode: 's("bd cp bd*2 hh").bank("RolandTR808").room(0.3)',
    };
  }

  const octave = defaultPreset.octave ?? meta.defaultOctave;
  const source: FrameSource = {
    sound: defaultPreset.sound,
    ...(defaultPreset.bank !== undefined ? { bank: defaultPreset.bank } : {}),
  };
  const params = buildPresetParams(
    defaultPreset,
    defaultPreset.sound,
    orbit,
    0.5,
    octave,
    defaultPreset.bank ?? '',
    isLaneRole(role),
  );

  const baseFrame: Frame = {
    id,
    name: meta.name,
    color: meta.colorToken,
    role,
    muted: false,
    solo: false,
    source,
    params,
    transforms: createDefaultTransforms(),
    pitchInput: meta.defaultPitchInput,
    key: { mode: meta.defaultKeyMode },
    octave,
    rawMini: '',
    useRawMini: false,
    presetId: defaultPreset.id,
    customCode: '',
  };

  const finalizeStarter = (frame: Frame): Frame =>
    opts?.useFallback ? applyPresetToFrame(frame, defaultPreset.id, { useFallback: true }) : frame;

  if (role === 'drums') {
    const scaleLane = (cells: Cell[]) =>
      targetCount === 16 ? cells : resizeCellsToCount(cells, targetCount);
    baseFrame.lanes = [
      makeLane('bd', scaleLane(make16StepPattern(new Set([0, 4, 8, 12]), 'bd'))),
      makeLane('cp', scaleLane(make16StepPattern(new Set([4, 12]), 'cp'))),
      makeLane('hh', scaleLane(make16StepPattern(new Set([2, 6, 10, 14]), 'hh'))),
      makeLane('oh', scaleLane(makeEmpty16())),
    ];
    return finalizeStarter(baseFrame);
  }

  if (role === 'percussion') {
    const scaleLane = (cells: Cell[]) =>
      targetCount === 16 ? cells : resizeCellsToCount(cells, targetCount);
    const euclid = generateEuclidean(3, 16);
    const rimCells = euclid.map((hit) => (hit ? makeCell(['rim']) : makeEmptyCell()));
    baseFrame.lanes = [
      makeLane('rim', scaleLane(rimCells)),
      makeLane('cb', scaleLane(makeEmpty16())),
      makeLane('ht', scaleLane(makeEmpty16())),
      makeLane('lt', scaleLane(makeEmpty16())),
    ];
    return finalizeStarter(baseFrame);
  }

  if (role === 'bass') {
    const rootNote = `${root.trim().toLowerCase() || 'c'}1`;
    const base16 = make16StepPattern(new Set([0, 3, 6, 10]), rootNote);
    baseFrame.cells = targetCount === 16 ? base16 : resizeCellsToCount(base16, targetCount);
    return finalizeStarter(baseFrame);
  }

  if (role === 'lead') {
    const degreeByStep = new Map<number, string>([
      [0, '0'],
      [4, '2'],
      [8, '4'],
      [12, '7'],
    ]);
    const base16 = Array.from({ length: 16 }, (_, idx) => {
      const deg = degreeByStep.get(idx);
      return deg !== undefined ? makeCell([deg]) : makeEmptyCell();
    });
    baseFrame.cells = targetCount === 16 ? base16 : resizeCellsToCount(base16, targetCount);
    return finalizeStarter(baseFrame);
  }

  if (role === 'chords') {
    const tonic = buildDiatonicChordSymbol(0, root, scale);
    const subdominant = buildDiatonicChordSymbol(3, root, scale);
    const base16 = Array.from({ length: 16 }, (_, idx) => {
      if (idx === 0) return makeCell([tonic]);
      if (idx === 8) return makeCell([subdominant]);
      return makeEmptyCell();
    });
    baseFrame.cells = targetCount === 16 ? base16 : resizeCellsToCount(base16, targetCount);
    return finalizeStarter(baseFrame);
  }

  if (role === 'pad') {
    const tonic = buildDiatonicChordSymbol(0, root, scale);
    baseFrame.cells = [
      makeCell([tonic], { length: targetCount }),
      ...Array.from({ length: Math.max(0, targetCount - 1) }, () => makeEmptyCell()),
    ];
    return finalizeStarter(baseFrame);
  }

  if (role === 'arp') {
    const tonic = buildDiatonicChordSymbol(0, root, scale);
    baseFrame.cells = [
      makeCell([tonic], { length: targetCount }),
      ...Array.from({ length: Math.max(0, targetCount - 1) }, () => makeEmptyCell()),
    ];
    baseFrame.arp = {
      enabled: true,
      mode: 'up',
      rate: 1,
      octaves: 1,
      gate: 1,
      ...(defaultPreset.arp ?? {}),
    };
    return finalizeStarter(baseFrame);
  }

  if (role === 'sampler') {
    const base16 = Array.from({ length: 16 }, (_, idx) =>
      idx % 2 === 0
        ? makeCell([String(idx / 2)], { length: 2 })
        : makeEmptyCell(),
    );
    baseFrame.cells = targetCount === 16 ? base16 : resizeCellsToCount(base16, targetCount);
    baseFrame.sampler = {
      mode: 'slice',
      sliceCount: 8,
      loopAt: null,
      fit: false,
      ...(defaultPreset.sampler ?? {}),
    };
    return finalizeStarter(baseFrame);
  }

  // texture
  baseFrame.cells = [
    makeCell([defaultPreset.sound], { length: targetCount }),
    ...Array.from({ length: Math.max(0, targetCount - 1) }, () => makeEmptyCell()),
  ];
  baseFrame.texture = {
    filterMode: 'lpf',
    movementCycles: 4,
    ...(defaultPreset.texture ?? {}),
  };
  return finalizeStarter(baseFrame);
}

/**
 * Applies a preset's sound and parameter block to an existing Frame without altering
 * drum/melodic patterns (except swapping sample/noise tokens on `pitchInput === 'none'` non-lane frames).
 */
export function applyPresetToFrame(
  frame: Frame,
  presetId: string,
  opts?: { useFallback?: boolean },
): Frame {
  const preset = getPresetById(presetId);
  if (!preset) return frame;

  const useFallback = Boolean(opts?.useFallback && preset.fallbackSound);
  const effectiveSound = useFallback && preset.fallbackSound ? preset.fallbackSound : preset.sound;
  const clearBank = useFallback && Boolean(preset.requiresSample);
  const laneRole = isLaneRole(frame.role);
  const nextOctave = preset.octave ?? frame.octave;

  const nextParams = buildPresetParams(
    preset,
    effectiveSound,
    frame.params.orbit,
    frame.params.pan,
    nextOctave,
    frame.params.bank,
    laneRole,
    clearBank,
  );

  const nextSource: FrameSource = {
    sound: effectiveSound,
    ...(clearBank
      ? {}
      : preset.bank !== undefined
        ? { bank: preset.bank }
        : laneRole && frame.source.bank !== undefined
          ? { bank: frame.source.bank }
          : {}),
  };

  let nextLanes = frame.lanes;
  if (laneRole && frame.lanes && useFallback) {
    nextLanes = frame.lanes.map((lane) => ({
      ...lane,
      sound: effectiveSound,
      bank: '',
      cells: lane.cells.map((cell) =>
        cell.active && cell.notes.length > 0
          ? { ...cell, notes: cell.notes.map(() => effectiveSound) }
          : cell,
      ),
    }));
  }

  let nextCells = frame.cells;
  if (
    !laneRole &&
    frame.role !== 'custom' &&
    frame.pitchInput === 'none' &&
    frame.cells
  ) {
    const prevSound = (frame.source.sound || frame.params.sound || '').toLowerCase();
    nextCells = frame.cells.map((cell) => {
      if (cell.notes.length === 0) return cell;
      const updatedNotes = cell.notes.map((tok) => {
        const lower = tok.toLowerCase();
        if (lower === prevSound || KNOWN_SAMPLER_TEXTURE_TOKENS.has(lower)) {
          return effectiveSound;
        }
        return tok;
      });
      return updatedNotes.some((n, idx) => n !== cell.notes[idx])
        ? { ...cell, notes: updatedNotes }
        : cell;
    });
  }

  const nextArp: ArpConfig | undefined =
    preset.arp || frame.role === 'arp'
      ? {
          enabled: true,
          mode: 'up',
          rate: 1,
          octaves: 1,
          gate: 1,
          ...(frame.arp ?? {}),
          ...(preset.arp ?? {}),
        }
      : frame.arp;

  const nextSampler: SamplerConfig | undefined =
    preset.sampler || frame.role === 'sampler'
      ? {
          mode: 'slice',
          sliceCount: 8,
          loopAt: null,
          fit: false,
          ...(frame.sampler ?? {}),
          ...(preset.sampler ?? {}),
        }
      : frame.sampler;

  const nextTexture: TextureConfig | undefined =
    preset.texture || frame.role === 'texture'
      ? {
          filterMode: 'lpf',
          movementCycles: 4,
          ...(frame.texture ?? {}),
          ...(preset.texture ?? {}),
        }
      : frame.texture;

  return {
    ...frame,
    source: nextSource,
    params: nextParams,
    octave: nextOctave,
    presetId: preset.id,
    ...(nextLanes !== undefined ? { lanes: nextLanes } : {}),
    ...(nextCells !== undefined ? { cells: nextCells } : {}),
    ...(nextArp !== undefined ? { arp: nextArp } : {}),
    ...(nextSampler !== undefined ? { sampler: nextSampler } : {}),
    ...(nextTexture !== undefined ? { texture: nextTexture } : {}),
  };
}

function convertLanesToCells(lanes: Lane[] | undefined): Cell[] | undefined {
  if (!lanes || lanes.length === 0) return undefined;
  const activeLane = lanes.find((lane) =>
    lane.cells.some((c) => c.active && c.notes.length > 0),
  );
  if (!activeLane || activeLane.cells.length === 0) return undefined;
  return activeLane.cells.map((c) => ({
    ...c,
    notes: [...c.notes],
    ...(c.altValues ? { altValues: [...c.altValues] } : {}),
  }));
}

function convertCellsToLanes(
  cells: Cell[] | undefined,
  laneSound: string,
  preserveNotes: boolean,
): Lane[] | undefined {
  if (!cells || cells.length === 0) return undefined;
  const hasAnyHit = cells.some((c) => c.active && c.notes.length > 0);
  if (!hasAnyHit) return undefined;

  const converted = cells.map((c) => ({
    ...c,
    notes:
      c.active && c.notes.length > 0
        ? preserveNotes
          ? [...c.notes]
          : [laneSound]
        : [],
    ...(c.altValues ? { altValues: [...c.altValues] } : {}),
  }));
  return [makeLane(laneSound, converted)];
}

/**
 * Transitions a Frame to a new Role, safely converting `lanes <-> cells` and either
 * applying the new role's default preset (`'apply-defaults'`) or keeping existing sound/params (`'keep-sound'`).
 */
export function changeFrameRole(
  frame: Frame,
  nextRole: Role,
  mode: 'apply-defaults' | 'keep-sound',
  loopBars: LoopBars = 1,
  grid: GridResolution = '1/16',
  projectKey: ProjectKey = { root: 'C', scale: 'minor' },
  opts?: { useFallback?: boolean },
): Frame {
  let resolvedPitchInput = defaultPitchInputForRole(nextRole);
  let resolvedKey: Frame['key'] = { mode: defaultKeyModeForRole(nextRole) };
  const nextColor = roleColorToken(nextRole);
  const starter = buildStarterFrame(
    nextRole,
    Math.max(0, frame.params.orbit - 1),
    loopBars,
    grid,
    projectKey,
    opts,
  );

  if (nextRole === 'custom') {
    const customCode = frame.customCode.trim() ? frame.customCode : starter.customCode;
    return {
      ...frame,
      role: nextRole,
      color: nextColor,
      pitchInput: resolvedPitchInput,
      key: resolvedKey,
      lanes: undefined,
      cells: [],
      presetId: undefined,
      customCode,
    };
  }

  const prevIsLane = isLaneRole(frame.role);
  const nextIsLane = isLaneRole(nextRole);

  let nextLanes: Lane[] | undefined;
  let nextCells: Cell[] | undefined;

  if (nextIsLane) {
    if (prevIsLane && frame.lanes && frame.lanes.length > 0) {
      nextLanes = frame.lanes;
    } else if (mode === 'keep-sound') {
      const laneSound = frame.source.sound || frame.params.sound || 'rim';
      nextLanes =
        convertCellsToLanes(frame.cells, laneSound, frame.pitchInput === 'none') ??
        starter.lanes;
    } else {
      nextLanes = starter.lanes;
    }
  } else if (!prevIsLane && frame.role !== 'custom' && frame.cells && frame.cells.length > 0) {
    if (mode === 'keep-sound') {
      nextCells = frame.cells;
      resolvedPitchInput = frame.pitchInput;
      resolvedKey = { ...frame.key };
    } else if (frame.pitchInput === resolvedPitchInput) {
      nextCells = frame.cells;
    } else {
      nextCells = starter.cells;
    }
  } else if (prevIsLane && mode === 'keep-sound') {
    const converted = convertLanesToCells(frame.lanes);
    if (converted) {
      nextCells = converted;
      resolvedPitchInput = 'none';
      resolvedKey = { mode: 'free' };
    } else {
      nextCells = starter.cells;
    }
  } else {
    nextCells = starter.cells;
  }

  const baseUpdated: Frame = {
    ...frame,
    role: nextRole,
    color: nextColor,
    pitchInput: resolvedPitchInput,
    key: resolvedKey,
    lanes: nextLanes,
    cells: nextCells,
    arp: nextRole === 'arp' ? (frame.arp ?? starter.arp) : undefined,
    sampler: nextRole === 'sampler' ? (frame.sampler ?? starter.sampler) : undefined,
    texture: nextRole === 'texture' ? (frame.texture ?? starter.texture) : undefined,
  };

  if (mode === 'keep-sound') {
    const { presetId: _discarded, ...rest } = baseUpdated;
    return rest;
  }

  const defaultPreset = getDefaultPresetForRole(nextRole);
  if (!defaultPreset) {
    return baseUpdated;
  }
  return applyPresetToFrame(baseUpdated, defaultPreset.id, opts);
}

// ---------------------------------------------------------------------------
// Macros (6 featured knobs per role, §6.5)
// ---------------------------------------------------------------------------

export interface MacroSpec {
  id: string;
  label: string;
  strudelMethod: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  logarithmic?: boolean;
  bipolar?: boolean;
  modTarget?: ModTarget;
  format: (v: number) => string;
  getValue: (frame: Frame) => number;
  setValue: (frame: Frame, val: number) => Frame;
}

const formatPct = (v: number) => `${Math.round(v * 100)}%`;
const formatSec = (v: number) => `${v.toFixed(2)}s`;
const formatAttack = (v: number) => (v < 0.1 ? `${Math.round(v * 1000)}ms` : `${v.toFixed(2)}s`);
const formatFreq = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}Hz`);

function setFrameParam<K extends keyof FrameParams>(
  frame: Frame,
  key: K,
  val: FrameParams[K],
): Frame {
  return {
    ...frame,
    params: { ...frame.params, [key]: val },
  };
}

function makeNumericParamMacro(
  spec: Omit<MacroSpec, 'getValue' | 'setValue'> & { paramKey: keyof FrameParams },
): MacroSpec {
  const { paramKey, ...rest } = spec;
  return {
    ...rest,
    getValue: (frame) => Number(frame.params[paramKey]),
    setValue: (frame, val) => setFrameParam(frame, paramKey, val as FrameParams[typeof paramKey]),
  };
}

const macroCutoff = (id = 'cutoff', label = 'Cutoff', defaultValue = 3500): MacroSpec =>
  makeNumericParamMacro({
    id,
    label,
    strudelMethod: '.lpf()',
    min: 80,
    max: 20000,
    step: 10,
    defaultValue,
    logarithmic: true,
    modTarget: 'lpf',
    format: formatFreq,
    paramKey: 'lpf',
  });

const macroResonance = (): MacroSpec =>
  makeNumericParamMacro({
    id: 'resonance',
    label: 'Resonance',
    strudelMethod: '.lpq()',
    min: 1,
    max: 20,
    step: 0.5,
    defaultValue: 1,
    format: (v) => v.toFixed(1),
    paramKey: 'lpq',
  });

const macroAttack = (defaultValue = 0.005): MacroSpec =>
  makeNumericParamMacro({
    id: 'attack',
    label: 'Attack',
    strudelMethod: '.attack()',
    min: 0.001,
    max: 1.5,
    step: 0.005,
    defaultValue,
    logarithmic: true,
    format: formatAttack,
    paramKey: 'attack',
  });

const macroDecay = (defaultValue = 0.25): MacroSpec =>
  makeNumericParamMacro({
    id: 'decay',
    label: 'Decay',
    strudelMethod: '.decay()',
    min: 0.02,
    max: 2,
    step: 0.02,
    defaultValue,
    format: formatSec,
    paramKey: 'decay',
  });

const macroRelease = (id = 'release', label = 'Release', defaultValue = 0.2): MacroSpec =>
  makeNumericParamMacro({
    id,
    label,
    strudelMethod: '.release()',
    min: 0.02,
    max: 2.5,
    step: 0.02,
    defaultValue,
    format: formatSec,
    paramKey: 'release',
  });

const macroDetune = (): MacroSpec =>
  makeNumericParamMacro({
    id: 'detune',
    label: 'Detune',
    strudelMethod: '.detune()',
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 0.15,
    modTarget: 'detune',
    format: (v) => v.toFixed(2),
    paramKey: 'detune',
  });

const macroShape = (id = 'punch', label = 'Punch'): MacroSpec =>
  makeNumericParamMacro({
    id,
    label,
    strudelMethod: '.shape()',
    min: 0,
    max: 0.95,
    step: 0.02,
    defaultValue: 0,
    format: formatPct,
    paramKey: 'shape',
  });

const macroSpace = (defaultValue = 0): MacroSpec =>
  makeNumericParamMacro({
    id: 'space',
    label: 'Space',
    strudelMethod: '.room()',
    min: 0,
    max: 1,
    step: 0.02,
    defaultValue,
    format: formatPct,
    paramKey: 'room',
  });

const macroDelay = (): MacroSpec =>
  makeNumericParamMacro({
    id: 'delay',
    label: 'Delay',
    strudelMethod: '.delay()',
    min: 0,
    max: 1,
    step: 0.02,
    defaultValue: 0,
    format: formatPct,
    paramKey: 'delay',
  });

const macroLevel = (defaultValue = 0.8): MacroSpec =>
  makeNumericParamMacro({
    id: 'level',
    label: 'Level',
    strudelMethod: '.gain()',
    min: 0,
    max: 1.3,
    step: 0.02,
    defaultValue,
    modTarget: 'gain',
    format: formatPct,
    paramKey: 'gain',
  });

const macroSpeed = (id = 'tune', label = 'Tune', bipolar = false): MacroSpec =>
  makeNumericParamMacro({
    id,
    label,
    strudelMethod: '.speed()',
    min: bipolar ? -2 : 0.25,
    max: 2,
    step: 0.05,
    defaultValue: 1,
    ...(bipolar ? { bipolar: true } : {}),
    modTarget: 'speed',
    format: (v) => `${v.toFixed(2)}x`,
    paramKey: 'speed',
  });

const DRUM_PERC_MACROS: MacroSpec[] = [
  macroSpeed('tune', 'Tune', false),
  macroRelease('decay', 'Decay', 0.15),
  macroCutoff('tone', 'Tone', 16000),
  macroShape('punch', 'Punch'),
  macroSpace(0),
  macroLevel(0.82),
];

function computeTextureLfoSpans(lpf: number): { center: number; spanDown: number; spanUp: number } {
  const center = Math.max(80, Math.min(12000, lpf));
  const spanDown = Math.min(Math.max(0, center - 80), Math.max(200, center * 0.85));
  const spanUp = Math.min(Math.max(0, 12000 - center), Math.max(400, center * 1.25));
  return { center, spanDown, spanUp };
}

export const ROLE_MACROS: Record<Role, MacroSpec[]> = {
  drums: DRUM_PERC_MACROS,
  percussion: DRUM_PERC_MACROS,
  bass: [
    macroCutoff('cutoff', 'Cutoff', 600),
    macroResonance(),
    makeNumericParamMacro({
      id: 'envAmount',
      label: 'Env Amount',
      strudelMethod: '.lpenv()',
      min: -6,
      max: 8,
      step: 0.2,
      defaultValue: 0,
      bipolar: true,
      format: (v) => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1)),
      paramKey: 'lpenv',
    }),
    macroDecay(0.25),
    macroShape('drive', 'Drive'),
    macroLevel(0.82),
  ],
  lead: [
    macroCutoff('cutoff', 'Cutoff', 3500),
    macroResonance(),
    macroAttack(0.005),
    macroRelease('release', 'Release', 0.2),
    macroDelay(),
    macroLevel(0.72),
  ],
  chords: [
    macroCutoff('cutoff', 'Cutoff', 3000),
    macroAttack(0.005),
    macroRelease('release', 'Release', 0.2),
    macroDetune(),
    macroSpace(0),
    macroLevel(0.7),
  ],
  pad: [
    macroAttack(0.8),
    macroRelease('release', 'Release', 1.5),
    macroCutoff('cutoff', 'Cutoff', 1800),
    macroDetune(),
    macroSpace(0.6),
    macroLevel(0.55),
  ],
  arp: [
    {
      id: 'rate',
      label: 'Rate',
      strudelMethod: '.arp()',
      min: 0.5,
      max: 4,
      step: 0.5,
      defaultValue: 1,
      format: (v) => `${v}×`,
      getValue: (frame) => frame.arp?.rate ?? 1,
      setValue: (frame, val) => ({
        ...frame,
        arp: {
          enabled: true,
          mode: 'up',
          octaves: 1,
          gate: 1,
          ...(frame.arp ?? {}),
          rate: Math.max(0.5, Math.min(4, val)),
        },
      }),
    },
    macroCutoff('cutoff', 'Cutoff', 5000),
    macroDecay(0.2),
    macroDelay(),
    macroSpace(0),
    macroLevel(0.72),
  ],
  sampler: [
    macroSpeed('speed', 'Speed', true),
    {
      id: 'chop',
      label: 'Chop',
      strudelMethod: '.slice()/.chop()',
      min: 2,
      max: 32,
      step: 1,
      defaultValue: 8,
      format: (v) => `${Math.round(v)} sl`,
      getValue: (frame) => frame.sampler?.sliceCount ?? 8,
      setValue: (frame, val) => ({
        ...frame,
        sampler: {
          mode: 'slice',
          loopAt: null,
          fit: false,
          ...(frame.sampler ?? {}),
          sliceCount: Math.max(2, Math.min(32, Math.round(val))),
        },
      }),
    },
    macroCutoff('tone', 'Tone', 20000),
    {
      id: 'crush',
      label: 'Crush',
      strudelMethod: '.crush()',
      min: 2,
      max: 16,
      step: 1,
      defaultValue: 16,
      format: (v) => (v >= 16 ? 'OFF' : `${Math.round(v)}b`),
      getValue: (frame) => frame.params.crush ?? 16,
      setValue: (frame, val) => setFrameParam(frame, 'crush', val >= 16 ? null : Math.round(val)),
    },
    macroSpace(0),
    macroLevel(0.8),
  ],
  texture: [
    macroCutoff('cutoff', 'Cutoff', 1200),
    {
      id: 'movement',
      label: 'Movement',
      strudelMethod: '.lpf(LFO)',
      min: 0,
      max: 1,
      step: 0.02,
      defaultValue: 0,
      format: formatPct,
      getValue: (frame) => {
        const rawMode = frame.texture?.filterMode;
        const target: 'lpf' | 'hpf' =
          rawMode === 'hpf'
            ? 'hpf'
            : rawMode === 'lpf'
              ? 'lpf'
              : frame.params.mods.hpf?.enabled
                ? 'hpf'
                : 'lpf';
        const mod = frame.params.mods[target];
        if (!mod || !mod.enabled) return 0;
        const centerFreq = target === 'hpf' ? frame.params.hpf : frame.params.lpf;
        const { spanDown, spanUp } = computeTextureLfoSpans(centerFreq);
        const totalMaxSpan = spanDown + spanUp;
        if (totalMaxSpan <= 0) return 0;
        const actualSpan = Math.max(0, mod.max - mod.min);
        return Math.max(0, Math.min(1, Number((actualSpan / totalMaxSpan).toFixed(2))));
      },
      setValue: (frame, val) => {
        const rawMode = frame.texture?.filterMode;
        const target: 'lpf' | 'hpf' =
          rawMode === 'hpf'
            ? 'hpf'
            : rawMode === 'lpf'
              ? 'lpf'
              : frame.params.mods.hpf?.enabled
                ? 'hpf'
                : 'lpf';
        const depth = Math.max(0, Math.min(1, val));
        const nextMods = { ...frame.params.mods };
        if (depth <= 0.005) {
          delete nextMods[target];
          return {
            ...frame,
            params: { ...frame.params, mods: nextMods },
          };
        }
        const existing = frame.params.mods[target];
        const centerFreq = target === 'hpf' ? frame.params.hpf : frame.params.lpf;
        const { center, spanDown, spanUp } = computeTextureLfoSpans(centerFreq);
        const min = Math.max(80, Math.round(center - depth * spanDown));
        const max = Math.min(12000, Math.round(center + depth * spanUp));
        nextMods[target] = {
          enabled: true,
          wave: existing?.wave ?? (target === 'hpf' ? 'saw' : 'sine'),
          min,
          max: Math.max(min, max),
          cycles: frame.texture?.movementCycles ?? existing?.cycles ?? 4,
        };
        return {
          ...frame,
          params: { ...frame.params, mods: nextMods },
        };
      },
    },
    macroAttack(0.8),
    macroSpace(0.7),
    macroDelay(),
    macroLevel(0.45),
  ],
  custom: [],
};

/** Returns the 6 featured Sound Designer macros for `role` (or `[]` for `custom`). */
export function getMacrosForRole(role: Role): MacroSpec[] {
  return ROLE_MACROS[role] ?? [];
}
