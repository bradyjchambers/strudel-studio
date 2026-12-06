export type Role = 'drum' | 'scale' | 'note' | 'chord' | 'custom';

export interface StepItem {
  id: string;
  /** Token value: 'bd', '0', 'c3', 'Cm9', '~', etc. */
  value: string;
  /** When false, compiles as '~' while preserving value for non-destructive toggling */
  active: boolean;
  /** Optional sample index :0..:15 */
  variant?: number;
  /** Optional ratchet / subdivision *1..*8 */
  subdiv?: number;
  /** Optional probability ?0.1..?1.0 (undefined or 1 means 100%) */
  probability?: number;
  /** Optional cycle alternation values <a b c> */
  altValues?: string[];
}

export type ModTarget = 'lpf' | 'hpf' | 'pan' | 'fm' | 'gain' | 'detune' | 'speed';

export type ModWave = 'sine' | 'saw' | 'tri' | 'square' | 'perlin' | 'rand';

export interface ModConfig {
  enabled: boolean;
  wave: ModWave;
  min: number;
  max: number;
  cycles: number;
}

export interface FrameParams {
  // Source / Synth
  sound: string;
  bank: string;
  noteOctave: number;
  detune: number;
  fm: number;
  fmh: number;
  speed: number;
  cut: number | null;
  clip: number;

  // Amp ADSR
  gain: number;
  pan: number;
  attack: number;
  decay: number;
  sustain: number;
  release: number;

  // Filter & Vowel
  lpf: number;
  lpq: number;
  hpf: number;
  hpq: number;
  bpf: number | null;
  lpenv: number;
  lpa: number;
  lpd: number;
  vowel: '' | 'a' | 'e' | 'i' | 'o' | 'u';

  // Drive & Lo-Fi
  crush: number | null;
  coarse: number | null;
  shape: number;
  distort: number;

  // Space & Bus
  room: number;
  size: number;
  delay: number;
  delayTime: number;
  delayFeedback: number;
  orbit: number;
  juxRev: boolean;

  // Signal LFO Modulators
  mods: Partial<Record<ModTarget, ModConfig>>;
}

export type EveryAction =
  | 'fast2'
  | 'slow2'
  | 'rev'
  | 'crush4'
  | 'juxRev'
  | 'add7'
  | 'add12'
  | 'degrade';

export type SometimesAction = 'fast2' | 'rev' | 'add12' | 'crush4';

export interface TransformConfig {
  fast: number;
  slow: number;
  rev: boolean;
  palindrome: boolean;
  degradeBy: number;
  earlyLate: number;
  euclid: {
    enabled: boolean;
    sound: string;
    pulses: number;
    steps: number;
    offset: number;
  };
  every: {
    enabled: boolean;
    cycles: number;
    action: EveryAction;
  };
  sometimes: {
    enabled: boolean;
    prob: number;
    action: SometimesAction;
  };
  off: {
    enabled: boolean;
    time: '1/16' | '1/8' | '3/16' | '1/4';
    semitones: number;
  };
}

export interface Frame {
  id: string;
  name: string;
  color: string;
  role: Role;
  muted: boolean;
  solo: boolean;
  steps: StepItem[];
  rawMini: string;
  useRawMini: boolean;
  customCode: string;
  params: FrameParams;
  transforms: TransformConfig;
}

export interface Snapshot {
  id: string;
  name: string;
  color: string;
  bpm: number;
  scaleRoot: string;
  scaleType: string;
  frames: Frame[];
}

export interface StudioProject {
  schemaVersion?: number;
  id: string;
  name: string;
  bpm: number;
  scaleRoot: string;
  scaleType: string;
  masterGain: number;
  frames: Frame[];
  snapshots: Snapshot[];
  activeSnapshotId: string | null;
  customCodeOverride: string | null;
}

export type PadInteractionMode = 'stamp' | 'replace' | 'audition';

export type BrowserCategory = 'banks' | 'drums' | 'samples' | 'synths' | 'chords';

export interface EvalResult {
  ok: boolean;
  error?: string;
}

// ---------------------------------------------------------------------------
// v3 Data Model Types (OVERHAUL.md §2 D3–D7, D14–D15, §5, §6.1)
// ---------------------------------------------------------------------------

export type RoleId =
  | 'drums'
  | 'percussion'
  | 'bass'
  | 'lead'
  | 'chords'
  | 'pad'
  | 'arp'
  | 'sampler'
  | 'texture';

export type V3Role = RoleId | 'custom';
export type LoopBars = 1 | 2 | 4 | 8;
export type GridResolution = '1/4' | '1/8' | '1/16' | '1/8T' | '1/16T';
export type PitchInputMode = 'notes' | 'degrees' | 'chords' | 'none';
export type FrameKeyMode = 'follow' | 'custom' | 'free';

export interface ProjectKey {
  root: string;
  scale: string;
}

export interface FrameKeyConfig {
  mode: FrameKeyMode;
  root?: string;
  scale?: string;
}

export interface FrameSource {
  sound: string;
  bank?: string;
}

export interface Cell {
  id: string;
  /** Empty array = rest (~). Single note/hit/chord or multi-note stack [c3,e3,g3]. */
  notes: string[];
  /** Length in grid steps (>= 1). */
  length: number;
  /** When false, compiles as '~' while preserving notes for non-destructive toggling. */
  active: boolean;
  variant?: number;
  subdiv?: number;
  probability?: number;
  altValues?: string[];
  velocity?: number;
  pendingUntilCycle?: number;
}

export interface Lane {
  id: string;
  sound: string;
  bank?: string;
  cells: Cell[];
  gain?: number;
  tune?: number;
  mute?: boolean;
}

export interface V3Frame {
  id: string;
  name: string;
  color: string;
  role: V3Role;
  muted: boolean;
  solo: boolean;
  source: FrameSource;
  params: FrameParams;
  transforms: TransformConfig;
  pitchInput: PitchInputMode;
  key: FrameKeyConfig;
  octave: number;
  stepsPerBar?: number;
  lanes?: Lane[];
  cells?: Cell[];
  rawMini: string;
  useRawMini: boolean;
  presetId?: string;
  customCode: string;
}

export interface V3Snapshot {
  id: string;
  name: string;
  color: string;
  bpm: number;
  key: ProjectKey;
  loopBars: LoopBars;
  grid: GridResolution;
  frames: V3Frame[];
}

export interface V3StudioProject {
  schemaVersion: 3;
  id: string;
  name: string;
  bpm: number;
  masterGain: number;
  key: ProjectKey;
  loopBars: LoopBars;
  grid: GridResolution;
  frames: V3Frame[];
  snapshots: V3Snapshot[];
  activeSnapshotId: string | null;
  customCodeOverride: string | null;
}

export const MAX_STEPS_PER_FRAME = 256;
