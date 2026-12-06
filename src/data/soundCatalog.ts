import type { FrameParams, TransformConfig } from '../types/studio';

export interface DrumBankInfo {
  id: string;
  label: string;
  era: string;
  character: string;
}

export interface SoundEntry {
  id: string;
  label: string;
  shortLabel: string;
  category: 'drum' | 'bass' | 'keys' | 'perc' | 'fx' | 'synth';
  description: string;
  defaultOctave?: number;
  color?: string;
}

export const DRUM_BANKS: DrumBankInfo[] = [
  { id: '',             label: 'Dirt Default',   era: 'Classic',  character: 'Iconic TidalCycles default kit' },
  { id: 'RolandTR909',  label: 'Roland TR-909',  era: '1983',     character: 'Punchy house & Berlin techno' },
  { id: 'RolandTR808',  label: 'Roland TR-808',  era: '1980',     character: 'Deep sub kicks, crisp claps, trap' },
  { id: 'RolandTR707',  label: 'Roland TR-707',  era: '1985',     character: 'Tight electro & synth-pop drums' },
  { id: 'RolandTR606',  label: 'Roland TR-606',  era: '1981',     character: 'Acid companion analog percussion' },
  { id: 'LinnDrum',     label: 'LinnDrum',       era: '1982',     character: 'Warm 80s studio sample punch' },
  { id: 'AkaiLinn',     label: 'Akai / Linn',    era: '1988',     character: 'Crispy hip-hop & boombap snaps' },
  { id: 'EmuSP12',      label: 'E-mu SP-12',     era: '1986',     character: 'Gritty 12-bit golden-era crunch' },
  { id: 'BossDR110',    label: 'Boss DR-110',    era: '1983',     character: 'Raw lo-fi analog drum box' },
  { id: 'OberheimDMX',  label: 'Oberheim DMX',   era: '1980',     character: 'Huge new-wave & electro hits' },
];

export const DRUM_HITS: SoundEntry[] = [
  { id: 'bd',  label: 'Kick',       shortLabel: 'BD',  category: 'drum', description: 'Bass drum kick', color: 'var(--role-drums)' },
  { id: 'sd',  label: 'Snare',      shortLabel: 'SD',  category: 'drum', description: 'Snare drum', color: 'var(--role-percussion)' },
  { id: 'cp',  label: 'Clap',       shortLabel: 'CP',  category: 'drum', description: 'Handclap', color: 'var(--role-sampler)' },
  { id: 'hh',  label: 'Closed Hat', shortLabel: 'HH',  category: 'drum', description: 'Closed hi-hat', color: 'var(--role-lead)' },
  { id: 'oh',  label: 'Open Hat',   shortLabel: 'OH',  category: 'drum', description: 'Open hi-hat', color: 'var(--role-arp)' },
  { id: 'rim', label: 'Rimshot',    shortLabel: 'RIM', category: 'drum', description: 'Snappy rimshot', color: 'var(--role-chords)' },
  { id: 'lt',  label: 'Low Tom',    shortLabel: 'LT',  category: 'drum', description: 'Low analog tom', color: 'var(--role-sampler)' },
  { id: 'mt',  label: 'Mid Tom',    shortLabel: 'MT',  category: 'drum', description: 'Mid analog tom', color: 'var(--role-bass)' },
  { id: 'ht',  label: 'High Tom',   shortLabel: 'HT',  category: 'drum', description: 'High analog tom', color: 'var(--role-pad)' },
  { id: 'cb',  label: 'Cowbell',    shortLabel: 'CB',  category: 'drum', description: '808/909 cowbell', color: 'var(--role-texture)' },
  { id: 'rd',  label: 'Ride',       shortLabel: 'RD',  category: 'drum', description: 'Ride cymbal', color: 'var(--role-arp)' },
  { id: 'cr',  label: 'Crash',      shortLabel: 'CR',  category: 'drum', description: 'Crash cymbal', color: 'var(--role-percussion)' },
];

export const DIRT_SAMPLES: SoundEntry[] = [
  // Bass & Sub
  { id: 'bass',     label: 'Sub Bass',    shortLabel: 'BASS', category: 'bass', description: 'Warm electric & sub bass hits' },
  { id: 'bass3',    label: 'Acid Bass 3', shortLabel: 'BS3',  category: 'bass', description: 'Resonant synth bass shots' },
  { id: 'jungbass', label: 'Jungle Bass', shortLabel: 'JNG',  category: 'bass', description: '90s DnB & jungle wobble subs' },
  { id: 'jvbass',   label: 'JV Bass',     shortLabel: 'JV',   category: 'bass', description: 'Classic ROMpler synth bass' },
  { id: 'moog',     label: 'Moog Bass',   shortLabel: 'MOOG', category: 'bass', description: 'Fat analog Moog basslines' },

  // Keys & Stabs
  { id: 'piano',    label: 'Acoustic Piano', shortLabel: 'PNO', category: 'keys', description: 'Sampled acoustic piano notes' },
  { id: 'arpy',     label: 'Arpy Synth',     shortLabel: 'ARP', category: 'keys', description: 'Bright chip-arp tones' },
  { id: 'pluck',    label: 'Pluck',          shortLabel: 'PLK', category: 'keys', description: 'Short percussive synth pluck' },
  { id: 'stab',     label: 'House Stab',     shortLabel: 'STB', category: 'keys', description: '90s rave & house chord stabs' },
  { id: 'rave',     label: 'Rave Hits',      shortLabel: 'RAV', category: 'keys', description: 'Classic rave stabs & organs' },
  { id: 'casio',    label: 'Casio Keys',     shortLabel: 'CAS', category: 'keys', description: 'Lo-fi toy keyboard samples' },

  // Breaks & Percussion
  { id: 'amen',     label: 'Amen Break',     shortLabel: 'AMN', category: 'perc', description: 'Sliced classic jungle breakbeats' },
  { id: 'breaks125',label: 'Break 125',      shortLabel: 'BRK', category: 'perc', description: 'Groovy sliced drum loop' },
  { id: 'tabla',    label: 'Tabla',          shortLabel: 'TBL', category: 'perc', description: 'Expressive hand percussion' },
  { id: 'east',     label: 'East Perc',      shortLabel: 'EST', category: 'perc', description: 'World & tonal percussion' },
  { id: 'jazz',     label: 'Jazz Kit',       shortLabel: 'JAZ', category: 'perc', description: 'Brush & acoustic jazz hits' },
  { id: 'hand',     label: 'Hand Perc',      shortLabel: 'HND', category: 'perc', description: 'Organic snaps, knocks & claps' },
  { id: 'metal',    label: 'Metal Perc',     shortLabel: 'MTL', category: 'perc', description: 'Industrial metallic hits' },

  // Vocal & FX
  { id: 'vox',      label: 'Vocal Chops',    shortLabel: 'VOX', category: 'fx',   description: 'Short vocal syllables & cuts' },
  { id: 'space',    label: 'Space FX',       shortLabel: 'SPC', category: 'fx',   description: 'Sci-fi textures & sweeps' },
  { id: 'wind',     label: 'Wind & Air',     shortLabel: 'WND', category: 'fx',   description: 'Atmospheric noise & swells' },
  { id: 'glitch',   label: 'Glitch',         shortLabel: 'GLT', category: 'fx',   description: 'Micro clicks & IDM artifacts' },
];

export const SYNTH_VOICES: SoundEntry[] = [
  { id: 'supersaw', label: 'Supersaw',  shortLabel: 'SSAW', category: 'synth', description: 'Wide stacked trance/EDM sawtooths' },
  { id: 'sawtooth', label: 'Sawtooth',  shortLabel: 'SAW',  category: 'synth', description: 'Rich harmonics, ideal for 303 & leads' },
  { id: 'square',   label: 'Square',    shortLabel: 'SQR',  category: 'synth', description: 'Hollow woody & chiptune wave' },
  { id: 'triangle', label: 'Triangle',  shortLabel: 'TRI',  category: 'synth', description: 'Soft warm keys & sub-leads' },
  { id: 'sine',     label: 'Sine Sub',  shortLabel: 'SIN',  category: 'synth', description: 'Pure sub bass & FM carrier' },
  { id: 'white',    label: 'White Noise', shortLabel: 'WHT', category: 'synth', description: 'Crisp hi-hats & sweep risers' },
  { id: 'pink',     label: 'Pink Noise',  shortLabel: 'PNK', category: 'synth', description: 'Warm analog texture & snares' },
];

export const FRAME_COLORS = [
  'var(--frame-color-0)', // Coral (Drums)
  'var(--frame-color-1)', // Teal (Lead)
  'var(--frame-color-2)', // Sage (Chords)
  'var(--frame-color-3)', // Coral Light (Percussion)
  'var(--frame-color-4)', // Teal Light (Arp)
  'var(--frame-color-5)', // Sage Light (Pad)
  'var(--frame-color-6)', // Coral Deep (Sampler)
  'var(--frame-color-7)', // Teal Deep (Bass)
] as const;

export const COMMON_CHORDS = [
  'Cm9', 'Fm7', 'Abmaj7', 'G7',
  'Am7', 'Dm9', 'Fmaj7', 'Em7',
  'Bbmaj7', 'Eb7', 'Gm7', 'Cm7',
];

export function createDefaultParams(overrides?: Partial<FrameParams>): FrameParams {
  return {
    sound: 'bd',
    bank: 'RolandTR909',
    noteOctave: 3,
    detune: 0.15,
    fm: 0,
    fmh: 2,
    speed: 1,
    cut: null,
    clip: 1,

    gain: 0.75,
    pan: 0.5,
    attack: 0.005,
    decay: 0.25,
    sustain: 0.6,
    release: 0.15,

    lpf: 20000,
    lpq: 1,
    hpf: 20,
    hpq: 1,
    bpf: null,
    lpenv: 0,
    lpa: 0.01,
    lpd: 0.2,
    vowel: '',

    crush: null,
    coarse: null,
    shape: 0,
    distort: 0,

    room: 0,
    size: 2.0,
    delay: 0,
    delayTime: 0.1875,
    delayFeedback: 0.4,
    orbit: 1,
    juxRev: false,

    mods: {},
    ...overrides,
  };
}

export function createDefaultTransforms(overrides?: Partial<TransformConfig>): TransformConfig {
  return {
    fast: 1,
    slow: 1,
    rev: false,
    palindrome: false,
    degradeBy: 0,
    earlyLate: 0,
    euclid: {
      enabled: false,
      sound: 'bd',
      pulses: 5,
      steps: 16,
      offset: 0,
    },
    every: {
      enabled: false,
      cycles: 4,
      action: 'rev',
    },
    sometimes: {
      enabled: false,
      prob: 0.25,
      action: 'fast2',
    },
    off: {
      enabled: false,
      time: '1/8',
      semitones: 7,
    },
    ...overrides,
  };
}
