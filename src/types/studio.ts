export type TrackMode = 'drum' | 'scale' | 'note' | 'chord' | 'custom';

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

export interface TrackParams {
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

export interface Track {
  id: string;
  name: string;
  color: string;
  mode: TrackMode;
  muted: boolean;
  solo: boolean;
  steps: StepItem[];
  rawMini: string;
  useRawMini: boolean;
  customCode: string;
  params: TrackParams;
  transforms: TransformConfig;
}

export interface SceneSnapshot {
  id: string;
  name: string;
  color: string;
  bpm: number;
  scaleRoot: string;
  scaleType: string;
  tracks: Track[];
}

export interface StudioProject {
  schemaVersion?: number;
  id: string;
  name: string;
  bpm: number;
  scaleRoot: string;
  scaleType: string;
  masterGain: number;
  tracks: Track[];
  scenes: SceneSnapshot[];
  activeSceneId: string | null;
  customCodeOverride: string | null;
}

export type PadInteractionMode = 'stamp' | 'replace' | 'audition';

export type BrowserCategory = 'banks' | 'drums' | 'samples' | 'synths' | 'chords';

export interface EvalResult {
  ok: boolean;
  error?: string;
}
