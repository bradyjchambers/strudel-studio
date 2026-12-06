import {
  defaultKeyModeForRole,
  defaultPitchInputForRole,
  makeCell,
  makeEmptyCell,
  makeLane,
  roleColorToken,
} from '../engine/frameHelpers';
import type {
  Frame,
  FrameKeyConfig,
  FrameSource,
  GridResolution,
  LoopBars,
  PitchInputMode,
  Snapshot,
  StudioProject,
} from '../types/studio';
import { createDefaultParams, createDefaultTransforms } from './soundCatalog';

export { makeCell };

let frameCounter = 1;

function makeFrame(
  partial: Omit<
    Frame,
    'id' | 'rawMini' | 'useRawMini' | 'customCode' | 'source' | 'pitchInput' | 'key' | 'octave'
  > &
    Partial<
      Pick<
        Frame,
        'id' | 'rawMini' | 'useRawMini' | 'customCode' | 'source' | 'pitchInput' | 'key' | 'octave'
      >
    >,
): Frame {
  const source: FrameSource = partial.source ?? {
    sound: partial.params.sound,
    ...(partial.params.bank ? { bank: partial.params.bank } : {}),
  };
  const pitchInput: PitchInputMode = partial.pitchInput ?? defaultPitchInputForRole(partial.role);
  const key: FrameKeyConfig = partial.key ?? { mode: defaultKeyModeForRole(partial.role) };
  const octave = partial.octave ?? partial.params.noteOctave;

  return {
    id: partial.id || `frm_${frameCounter++}_${Math.random().toString(36).slice(2, 7)}`,
    rawMini: '',
    useRawMini: false,
    customCode: '',
    ...partial,
    source,
    pitchInput,
    key,
    octave,
  };
}

function cloneFrames(frames: Frame[]): Frame[] {
  return JSON.parse(JSON.stringify(frames)) as Frame[];
}

function makeSnapshot(
  id: string,
  name: string,
  color: string,
  bpm: number,
  root: string,
  scale: string,
  frames: Frame[],
  loopBars: LoopBars = 1,
  grid: GridResolution = '1/16',
): Snapshot {
  return {
    id,
    name,
    color,
    bpm,
    key: { root, scale },
    loopBars,
    grid,
    frames: cloneFrames(frames),
  };
}

export function createFactoryProjects(): StudioProject[] {
  // 1. Berlin 909 Hypnotic Techno
  const technoMain: Frame[] = [
    makeFrame({
      name: '909 Kick',
      color: roleColorToken('drums'),
      role: 'drums',
      muted: false,
      solo: false,
      stepsPerBar: 4,
      source: { sound: 'bd', bank: 'RolandTR909' },
      lanes: [
        makeLane('bd', [
          makeCell(['bd']),
          makeCell(['bd']),
          makeCell(['bd']),
          makeCell(['bd']),
        ]),
      ],
      params: createDefaultParams({
        sound: 'bd',
        bank: 'RolandTR909',
        gain: 0.78,
        shape: 0.16,
        lpf: 6500,
        orbit: 1,
      }),
      transforms: createDefaultTransforms(),
    }),
    makeFrame({
      name: 'Offbeat Hats',
      color: roleColorToken('drums'),
      role: 'drums',
      muted: false,
      solo: false,
      stepsPerBar: 8,
      source: { sound: 'hh', bank: 'RolandTR909' },
      lanes: [
        makeLane('hh', [
          makeCell(['hh'], { active: false }),
          makeEmptyCell(),
          makeCell(['hh'], { subdiv: 2, probability: 0.85 }),
          makeEmptyCell(),
          makeCell(['hh'], { active: false }),
          makeEmptyCell(),
          makeCell(['hh'], { subdiv: 2 }),
          makeEmptyCell(),
        ]),
        makeLane('oh', [
          makeEmptyCell(),
          makeCell(['oh'], { variant: 1 }),
          makeEmptyCell(),
          makeCell(['oh'], { variant: 1 }),
          makeEmptyCell(),
          makeCell(['oh'], { variant: 1 }),
          makeEmptyCell(),
          makeCell(['oh'], { variant: 2, probability: 0.7 }),
        ]),
      ],
      params: createDefaultParams({
        sound: 'hh',
        bank: 'RolandTR909',
        gain: 0.55,
        hpf: 2400,
        pan: 0.62,
        delay: 0.18,
        delayTime: 0.125,
        orbit: 2,
      }),
      transforms: createDefaultTransforms(),
    }),
    makeFrame({
      name: 'Euclid Rim & Clap',
      color: roleColorToken('drums'),
      role: 'drums',
      muted: false,
      solo: false,
      stepsPerBar: 4,
      source: { sound: 'rim', bank: 'RolandTR909' },
      lanes: [
        makeLane('rim', [makeCell(['rim']), makeEmptyCell(), makeCell(['rim']), makeEmptyCell()]),
        makeLane('cp', [makeEmptyCell(), makeCell(['cp']), makeEmptyCell(), makeEmptyCell()]),
        makeLane('sd', [
          makeEmptyCell(),
          makeEmptyCell(),
          makeEmptyCell(),
          makeCell(['sd'], { probability: 0.4 }),
        ]),
      ],
      params: createDefaultParams({
        sound: 'rim',
        bank: 'RolandTR909',
        gain: 0.58,
        room: 0.3,
        delay: 0.22,
        orbit: 3,
      }),
      transforms: createDefaultTransforms({
        euclid: { enabled: true, sound: 'rim', pulses: 5, steps: 16, offset: 2 },
        every: { enabled: true, cycles: 4, action: 'rev' },
      }),
    }),
    makeFrame({
      name: '303 Acid Bass',
      color: roleColorToken('bass'),
      role: 'bass',
      pitchInput: 'degrees',
      key: { mode: 'follow' },
      muted: false,
      solo: false,
      stepsPerBar: 8,
      source: { sound: 'sawtooth' },
      cells: [
        makeCell(['0']),
        makeCell(['0'], { active: false }),
        makeCell(['3']),
        makeCell(['0']),
        makeCell(['4']),
        makeCell(['2'], { altValues: ['2', '6'] }),
        makeCell(['0'], { subdiv: 2 }),
        makeCell(['-1']),
      ],
      params: createDefaultParams({
        sound: 'sawtooth',
        noteOctave: 2,
        gain: 0.62,
        lpf: 520,
        lpq: 7.5,
        lpenv: 4.0,
        lpa: 0.005,
        lpd: 0.18,
        shape: 0.18,
        delay: 0.2,
        delayTime: 0.1875,
        delayFeedback: 0.42,
        orbit: 4,
        mods: {
          lpf: { enabled: true, wave: 'sine', min: 320, max: 2200, cycles: 8 },
        },
      }),
      transforms: createDefaultTransforms(),
    }),
    makeFrame({
      name: 'Dub Chord Stab',
      color: roleColorToken('chords'),
      role: 'chords',
      pitchInput: 'chords',
      key: { mode: 'follow' },
      muted: false,
      solo: false,
      stepsPerBar: 4,
      source: { sound: 'supersaw' },
      cells: [
        makeCell(['Cm7'], { active: false }),
        makeCell(['Cm7'], { probability: 0.85 }),
        makeCell(['Fm7'], { active: false }),
        makeCell(['Cm9'], { active: false }),
      ],
      params: createDefaultParams({
        sound: 'supersaw',
        noteOctave: 3,
        detune: 0.35,
        gain: 0.42,
        attack: 0.01,
        decay: 0.18,
        sustain: 0.15,
        release: 0.28,
        lpf: 1900,
        lpq: 4.0,
        hpf: 260,
        room: 0.55,
        size: 2.8,
        delay: 0.48,
        delayTime: 0.1875,
        delayFeedback: 0.56,
        orbit: 5,
      }),
      transforms: createDefaultTransforms(),
    }),
  ];

  const technoBreakdown = cloneFrames(technoMain);
  technoBreakdown[0].muted = true;
  technoBreakdown[2].transforms.euclid = {
    enabled: true,
    sound: 'cp',
    pulses: 3,
    steps: 8,
    offset: 0,
  };

  const technoPeak = cloneFrames(technoMain);
  technoPeak[3].transforms.every = { enabled: true, cycles: 4, action: 'add12' };
  technoPeak[4].cells![3].active = true;

  const technoProject: StudioProject = {
    schemaVersion: 3,
    id: 'proj_techno_909',
    name: 'Berlin 909 Hypnotic Techno',
    bpm: 134,
    key: { root: 'C', scale: 'minor' },
    loopBars: 1,
    grid: '1/16',
    masterGain: 0.9,
    frames: cloneFrames(technoMain),
    activeSnapshotId: 'sc_tech_1',
    customCodeOverride: null,
    snapshots: [
      makeSnapshot('sc_tech_1', '1 · Main Groove', roleColorToken('drums'), 134, 'C', 'minor', technoMain),
      makeSnapshot('sc_tech_2', '2 · Dub Breakdown', roleColorToken('chords'), 134, 'C', 'minor', technoBreakdown),
      makeSnapshot('sc_tech_3', '3 · Peak Rave', roleColorToken('lead'), 134, 'C', 'minor', technoPeak),
    ],
  };

  // 2. UK Garage 2-Step
  const ukgMain: Frame[] = [
    makeFrame({
      name: '2-Step Kick/Snare',
      color: roleColorToken('drums'),
      role: 'drums',
      muted: false,
      solo: false,
      stepsPerBar: 8,
      source: { sound: 'bd', bank: 'RolandTR909' },
      lanes: [
        makeLane('bd', [
          makeCell(['bd']),
          makeEmptyCell(),
          makeEmptyCell(),
          makeEmptyCell(),
          makeEmptyCell(),
          makeCell(['bd'], { probability: 0.85 }),
          makeEmptyCell(),
          makeCell(['bd'], { active: false }),
        ]),
        makeLane('sd', [
          makeEmptyCell(),
          makeEmptyCell(),
          makeCell(['sd']),
          makeEmptyCell(),
          makeEmptyCell(),
          makeEmptyCell(),
          makeCell(['sd']),
          makeEmptyCell(),
        ]),
      ],
      params: createDefaultParams({
        bank: 'RolandTR909',
        gain: 0.94,
        orbit: 1,
      }),
      transforms: createDefaultTransforms(),
    }),
    makeFrame({
      name: 'Shuffled Hats',
      color: roleColorToken('drums'),
      role: 'drums',
      muted: false,
      solo: false,
      stepsPerBar: 6,
      source: { sound: 'hh', bank: 'RolandTR707' },
      lanes: [
        makeLane('hh', [
          makeCell(['hh']),
          makeCell(['hh'], { subdiv: 2 }),
          makeEmptyCell(),
          makeCell(['hh']),
          makeCell(['hh'], { probability: 0.75 }),
          makeEmptyCell(),
        ]),
        makeLane('oh', [
          makeEmptyCell(),
          makeEmptyCell(),
          makeCell(['oh']),
          makeEmptyCell(),
          makeEmptyCell(),
          makeEmptyCell(),
        ]),
        makeLane('rim', [
          makeEmptyCell(),
          makeEmptyCell(),
          makeEmptyCell(),
          makeEmptyCell(),
          makeEmptyCell(),
          makeCell(['rim'], { variant: 1 }),
        ]),
      ],
      params: createDefaultParams({
        sound: 'hh',
        bank: 'RolandTR707',
        gain: 0.66,
        hpf: 1800,
        orbit: 2,
      }),
      transforms: createDefaultTransforms({ earlyLate: 0.015 }),
    }),
    makeFrame({
      name: 'Sub Organ Bass',
      color: roleColorToken('bass'),
      role: 'bass',
      pitchInput: 'degrees',
      key: { mode: 'follow' },
      muted: false,
      solo: false,
      stepsPerBar: 6,
      source: { sound: 'triangle' },
      cells: [
        makeCell(['0']),
        makeEmptyCell(),
        makeCell(['0']),
        makeCell(['2']),
        makeCell(['4']),
        makeCell(['3'], { altValues: ['3', '5'] }),
      ],
      params: createDefaultParams({
        sound: 'triangle',
        noteOctave: 2,
        fm: 1.8,
        fmh: 2,
        gain: 0.86,
        lpf: 920,
        lpenv: 2.2,
        lpd: 0.14,
        orbit: 3,
      }),
      transforms: createDefaultTransforms(),
    }),
    makeFrame({
      name: 'Lush Garage Chords',
      color: roleColorToken('chords'),
      role: 'chords',
      pitchInput: 'chords',
      key: { mode: 'follow' },
      muted: false,
      solo: false,
      stepsPerBar: 5,
      source: { sound: 'supersaw' },
      cells: [
        makeCell(['Fm9']),
        makeCell(['Fm9'], { active: false }),
        makeCell(['Bbmaj7']),
        makeCell(['Eb7']),
        makeCell(['Abmaj7']),
      ],
      params: createDefaultParams({
        sound: 'supersaw',
        detune: 0.25,
        gain: 0.52,
        lpf: 2400,
        hpf: 220,
        room: 0.45,
        delay: 0.3,
        orbit: 4,
      }),
      transforms: createDefaultTransforms(),
    }),
  ];

  const ukgProject: StudioProject = {
    schemaVersion: 3,
    id: 'proj_ukg',
    name: 'UK Garage 2-Step',
    bpm: 132,
    key: { root: 'F', scale: 'dorian' },
    loopBars: 1,
    grid: '1/16',
    masterGain: 0.9,
    frames: cloneFrames(ukgMain),
    activeSnapshotId: 'sc_ukg_1',
    customCodeOverride: null,
    snapshots: [
      makeSnapshot('sc_ukg_1', '1 · 2-Step Bounce', roleColorToken('lead'), 132, 'F', 'dorian', ukgMain),
    ],
  };

  // 3. Atmospheric Jungle / DnB
  const jungleMain: Frame[] = [
    makeFrame({
      name: 'Amen Chopped',
      color: roleColorToken('drums'),
      role: 'drums',
      muted: false,
      solo: false,
      stepsPerBar: 8,
      source: { sound: 'amen', bank: '' },
      lanes: [
        makeLane('amen', [
          makeCell(['amen'], { variant: 0 }),
          makeCell(['amen'], { variant: 2 }),
          makeCell(['amen'], { variant: 4, subdiv: 2 }),
          makeCell(['amen'], { variant: 1 }),
          makeCell(['amen'], { variant: 6 }),
          makeCell(['amen'], { variant: 3, probability: 0.8 }),
          makeCell(['amen'], { variant: 5 }),
          makeCell(['amen'], { variant: 7, subdiv: 2 }),
        ]),
      ],
      params: createDefaultParams({
        sound: 'amen',
        bank: '',
        gain: 0.88,
        clip: 0.95,
        cut: 1,
        orbit: 1,
      }),
      transforms: createDefaultTransforms({
        every: { enabled: true, cycles: 4, action: 'fast2' },
        sometimes: { enabled: true, prob: 0.2, action: 'rev' },
      }),
    }),
    makeFrame({
      name: 'Reese Sub Bass',
      color: roleColorToken('bass'),
      role: 'bass',
      pitchInput: 'degrees',
      key: { mode: 'follow' },
      muted: false,
      solo: false,
      stepsPerBar: 4,
      source: { sound: 'supersaw' },
      cells: [
        makeCell(['0']),
        makeCell(['0'], { active: false }),
        makeCell(['2']),
        makeCell(['4']),
      ],
      params: createDefaultParams({
        sound: 'supersaw',
        noteOctave: 2,
        detune: 0.45,
        gain: 0.84,
        lpf: 680,
        lpq: 5.5,
        shape: 0.25,
        clip: 1.1,
        orbit: 2,
        mods: {
          lpf: { enabled: true, wave: 'tri', min: 260, max: 1400, cycles: 4 },
        },
      }),
      transforms: createDefaultTransforms({ slow: 2 }),
    }),
    makeFrame({
      name: 'Liquid Pad Chords',
      color: roleColorToken('pad'),
      role: 'pad',
      pitchInput: 'chords',
      key: { mode: 'follow' },
      muted: false,
      solo: false,
      stepsPerBar: 4,
      source: { sound: 'supersaw' },
      cells: [
        makeCell(['Am9']),
        makeCell(['Fmaj7']),
        makeCell(['Dm9']),
        makeCell(['Em7']),
      ],
      params: createDefaultParams({
        sound: 'supersaw',
        detune: 0.3,
        gain: 0.45,
        attack: 0.22,
        release: 0.7,
        lpf: 2100,
        hpf: 240,
        room: 0.65,
        size: 3.2,
        delay: 0.35,
        orbit: 3,
      }),
      transforms: createDefaultTransforms({ slow: 2 }),
    }),
  ];

  const jungleProject: StudioProject = {
    schemaVersion: 3,
    id: 'proj_jungle',
    name: 'Atmospheric Jungle / DnB',
    bpm: 172,
    key: { root: 'A', scale: 'minor' },
    loopBars: 1,
    grid: '1/16',
    masterGain: 0.9,
    frames: cloneFrames(jungleMain),
    activeSnapshotId: 'sc_jng_1',
    customCodeOverride: null,
    snapshots: [
      makeSnapshot('sc_jng_1', '1 · Liquid Break', roleColorToken('pad'), 172, 'A', 'minor', jungleMain),
    ],
  };

  // 4. Dusty Lo-Fi Boom Bap
  const lofiMain: Frame[] = [
    makeFrame({
      name: 'SP-12 Dusty Drums',
      color: roleColorToken('drums'),
      role: 'drums',
      muted: false,
      solo: false,
      stepsPerBar: 8,
      source: { sound: 'bd', bank: 'EmuSP12' },
      lanes: [
        makeLane('bd', [
          makeCell(['bd']),
          makeEmptyCell(),
          makeEmptyCell(),
          makeEmptyCell(),
          makeEmptyCell(),
          makeCell(['bd']),
          makeEmptyCell(),
          makeEmptyCell(),
        ]),
        makeLane('hh', [
          makeEmptyCell(),
          makeCell(['hh']),
          makeEmptyCell(),
          makeCell(['hh'], { probability: 0.75 }),
          makeCell(['hh']),
          makeEmptyCell(),
          makeEmptyCell(),
          makeCell(['hh'], { subdiv: 2 }),
        ]),
        makeLane('sd', [
          makeEmptyCell(),
          makeEmptyCell(),
          makeCell(['sd']),
          makeEmptyCell(),
          makeEmptyCell(),
          makeEmptyCell(),
          makeCell(['sd']),
          makeEmptyCell(),
        ]),
      ],
      params: createDefaultParams({
        bank: 'EmuSP12',
        gain: 0.88,
        lpf: 4800,
        crush: 11,
        room: 0.18,
        orbit: 1,
      }),
      transforms: createDefaultTransforms(),
    }),
    makeFrame({
      name: 'Warm Piano Rhodes',
      color: roleColorToken('chords'),
      role: 'chords',
      pitchInput: 'chords',
      key: { mode: 'follow' },
      muted: false,
      solo: false,
      stepsPerBar: 4,
      source: { sound: 'triangle' },
      cells: [
        makeCell(['Dm9']),
        makeCell(['G7']),
        makeCell(['Cmaj7']),
        makeCell(['Am7']),
      ],
      params: createDefaultParams({
        sound: 'triangle',
        gain: 0.62,
        attack: 0.02,
        decay: 0.5,
        sustain: 0.4,
        release: 0.45,
        lpf: 1650,
        coarse: 2,
        room: 0.45,
        delay: 0.25,
        orbit: 2,
        mods: {
          pan: { enabled: true, wave: 'sine', min: 0.35, max: 0.65, cycles: 4 },
        },
      }),
      transforms: createDefaultTransforms({ slow: 2 }),
    }),
    makeFrame({
      name: 'Walk-Up Bass',
      color: roleColorToken('bass'),
      role: 'bass',
      pitchInput: 'degrees',
      key: { mode: 'follow' },
      muted: false,
      solo: false,
      stepsPerBar: 4,
      source: { sound: 'sine' },
      cells: [makeCell(['1']), makeCell(['4']), makeCell(['0']), makeCell(['5'])],
      params: createDefaultParams({
        sound: 'sine',
        noteOctave: 2,
        gain: 0.85,
        lpf: 650,
        orbit: 3,
      }),
      transforms: createDefaultTransforms({ slow: 2 }),
    }),
  ];

  const lofiProject: StudioProject = {
    schemaVersion: 3,
    id: 'proj_lofi',
    name: 'Dusty Lo-Fi Boom Bap',
    bpm: 88,
    key: { root: 'C', scale: 'major' },
    loopBars: 1,
    grid: '1/16',
    masterGain: 0.9,
    frames: cloneFrames(lofiMain),
    activeSnapshotId: 'sc_lofi_1',
    customCodeOverride: null,
    snapshots: [
      makeSnapshot('sc_lofi_1', '1 · Tape Chill', roleColorToken('sampler'), 88, 'C', 'major', lofiMain),
    ],
  };

  // 5. Polyrhythmic IDM Lab
  const idmMain: Frame[] = [
    makeFrame({
      name: '5-Step Glitch Perc',
      color: roleColorToken('drums'),
      role: 'drums',
      muted: false,
      solo: false,
      stepsPerBar: 5,
      source: { sound: 'bd', bank: 'RolandTR808' },
      lanes: [
        makeLane('bd', [makeCell(['bd']), makeEmptyCell(), makeEmptyCell(), makeEmptyCell(), makeEmptyCell()]),
        makeLane('rim', [makeEmptyCell(), makeCell(['rim']), makeEmptyCell(), makeEmptyCell(), makeEmptyCell()]),
        makeLane('hh', [makeEmptyCell(), makeEmptyCell(), makeCell(['hh'], { subdiv: 3 }), makeEmptyCell(), makeEmptyCell()]),
        makeLane('cp', [makeEmptyCell(), makeEmptyCell(), makeEmptyCell(), makeCell(['cp'], { probability: 0.7 }), makeEmptyCell()]),
        makeLane('lt', [makeEmptyCell(), makeEmptyCell(), makeEmptyCell(), makeEmptyCell(), makeCell(['lt'])]),
      ],
      params: createDefaultParams({
        bank: 'RolandTR808',
        gain: 0.85,
        juxRev: true,
        orbit: 1,
      }),
      transforms: createDefaultTransforms({
        every: { enabled: true, cycles: 3, action: 'crush4' },
      }),
    }),
    makeFrame({
      name: '3-Step Pentatonic Harp',
      color: roleColorToken('lead'),
      role: 'lead',
      pitchInput: 'degrees',
      key: { mode: 'follow' },
      muted: false,
      solo: false,
      stepsPerBar: 6,
      source: { sound: 'triangle' },
      cells: [
        makeCell(['0']),
        makeCell(['0']),
        makeCell(['3']),
        makeCell(['0']),
        makeCell(['0']),
        makeCell(['4']),
      ],
      params: createDefaultParams({
        sound: 'triangle',
        noteOctave: 4,
        fm: 2.4,
        fmh: 3,
        gain: 0.68,
        lpf: 3600,
        room: 0.45,
        delay: 0.42,
        delayTime: 0.125,
        orbit: 2,
      }),
      transforms: createDefaultTransforms({
        off: { enabled: true, time: '1/8', semitones: 7 },
      }),
    }),
    makeFrame({
      name: '7-Step Euclid Bass',
      color: roleColorToken('bass'),
      role: 'bass',
      pitchInput: 'degrees',
      key: { mode: 'follow' },
      muted: false,
      solo: false,
      stepsPerBar: 5,
      source: { sound: 'sawtooth' },
      cells: [
        makeCell(['0']),
        makeCell(['2']),
        makeCell(['4']),
        makeCell(['-1']),
        makeCell(['3']),
      ],
      params: createDefaultParams({
        sound: 'sawtooth',
        noteOctave: 2,
        gain: 0.78,
        lpf: 850,
        lpq: 7,
        lpenv: 3.5,
        orbit: 3,
      }),
      transforms: createDefaultTransforms({ palindrome: true }),
    }),
  ];

  const idmProject: StudioProject = {
    schemaVersion: 3,
    id: 'proj_idm',
    name: 'Polyrhythmic IDM Lab',
    bpm: 122,
    key: { root: 'D', scale: 'minor pentatonic' },
    loopBars: 1,
    grid: '1/16',
    masterGain: 0.9,
    frames: cloneFrames(idmMain),
    activeSnapshotId: 'sc_idm_1',
    customCodeOverride: null,
    snapshots: [
      makeSnapshot(
        'sc_idm_1',
        '1 · 5 vs 6 Polyrhythm',
        roleColorToken('chords'),
        122,
        'D',
        'minor pentatonic',
        idmMain,
      ),
    ],
  };

  // 6. Clean Studio Init
  const cleanMain: Frame[] = [
    makeFrame({
      name: 'Drums',
      color: roleColorToken('drums'),
      role: 'drums',
      muted: false,
      solo: false,
      stepsPerBar: 4,
      source: { sound: 'bd', bank: 'RolandTR909' },
      lanes: [
        makeLane('bd', [makeCell(['bd']), makeEmptyCell(), makeEmptyCell(), makeEmptyCell()]),
        makeLane('hh', [makeEmptyCell(), makeCell(['hh']), makeEmptyCell(), makeCell(['hh'])]),
        makeLane('sd', [makeEmptyCell(), makeEmptyCell(), makeCell(['sd']), makeEmptyCell()]),
      ],
      params: createDefaultParams({ bank: 'RolandTR909', orbit: 1 }),
      transforms: createDefaultTransforms(),
    }),
    makeFrame({
      name: 'Synth Bass',
      color: roleColorToken('bass'),
      role: 'bass',
      pitchInput: 'degrees',
      key: { mode: 'follow' },
      muted: false,
      solo: false,
      stepsPerBar: 4,
      source: { sound: 'sawtooth' },
      cells: [makeCell(['0']), makeCell(['0']), makeCell(['2']), makeCell(['4'])],
      params: createDefaultParams({
        sound: 'sawtooth',
        noteOctave: 2,
        lpf: 900,
        lpq: 4,
        lpenv: 2.5,
        orbit: 2,
      }),
      transforms: createDefaultTransforms(),
    }),
  ];

  const cleanProject: StudioProject = {
    schemaVersion: 3,
    id: 'proj_init',
    name: 'Clean Studio Init',
    bpm: 124,
    key: { root: 'C', scale: 'minor' },
    loopBars: 1,
    grid: '1/16',
    masterGain: 0.9,
    frames: cloneFrames(cleanMain),
    activeSnapshotId: 'sc_init_1',
    customCodeOverride: null,
    snapshots: [
      makeSnapshot('sc_init_1', '1 · Starter Kit', roleColorToken('drums'), 124, 'C', 'minor', cleanMain),
    ],
  };

  return [
    technoProject,
    ukgProject,
    jungleProject,
    lofiProject,
    idmProject,
    cleanProject,
  ];
}
