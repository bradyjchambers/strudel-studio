import type { SceneSnapshot, StepItem, StudioProject, Track } from '../types/studio';
import { createDefaultParams, createDefaultTransforms, TRACK_COLORS } from './soundCatalog';

let stepCounter = 1;
export function makeStep(
  value: string,
  opts?: Partial<Omit<StepItem, 'id' | 'value'>>
): StepItem {
  return {
    id: `st_${stepCounter++}_${Math.random().toString(36).slice(2, 6)}`,
    value,
    active: true,
    ...opts,
  };
}

function makeTrack(
  partial: Omit<Track, 'id' | 'rawMini' | 'useRawMini' | 'customCode'> &
    Partial<Pick<Track, 'id' | 'rawMini' | 'useRawMini' | 'customCode'>>
): Track {
  return {
    id: partial.id || `trk_${Math.random().toString(36).slice(2, 8)}`,
    rawMini: '',
    useRawMini: false,
    customCode: '',
    ...partial,
  };
}

function cloneTracks(tracks: Track[]): Track[] {
  return JSON.parse(JSON.stringify(tracks)) as Track[];
}

function makeScene(
  id: string,
  name: string,
  color: string,
  bpm: number,
  scaleRoot: string,
  scaleType: string,
  tracks: Track[]
): SceneSnapshot {
  return {
    id,
    name,
    color,
    bpm,
    scaleRoot,
    scaleType,
    tracks: cloneTracks(tracks),
  };
}

export function createFactoryProjects(): StudioProject[] {
  // 1. Berlin 909 Hypnotic Techno
  const technoMain: Track[] = [
    makeTrack({
      name: '909 Kick',
      color: TRACK_COLORS[0],
      mode: 'drum',
      muted: false,
      solo: false,
      steps: [makeStep('bd'), makeStep('bd'), makeStep('bd'), makeStep('bd')],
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
    makeTrack({
      name: 'Offbeat Hats',
      color: TRACK_COLORS[1],
      mode: 'drum',
      muted: false,
      solo: false,
      steps: [
        makeStep('hh', { active: false }),
        makeStep('oh', { variant: 1 }),
        makeStep('hh', { subdiv: 2, probability: 0.85 }),
        makeStep('oh', { variant: 1 }),
        makeStep('hh', { active: false }),
        makeStep('oh', { variant: 1 }),
        makeStep('hh', { subdiv: 2 }),
        makeStep('oh', { variant: 2, probability: 0.7 }),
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
    makeTrack({
      name: 'Euclid Rim & Clap',
      color: TRACK_COLORS[3],
      mode: 'drum',
      muted: false,
      solo: false,
      steps: [makeStep('rim'), makeStep('cp'), makeStep('rim'), makeStep('sd', { probability: 0.4 })],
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
    makeTrack({
      name: '303 Acid Bass',
      color: TRACK_COLORS[2],
      mode: 'scale',
      muted: false,
      solo: false,
      steps: [
        makeStep('0'),
        makeStep('0', { active: false }),
        makeStep('3'),
        makeStep('0'),
        makeStep('4'),
        makeStep('2', { altValues: ['2', '6'] }),
        makeStep('0', { subdiv: 2 }),
        makeStep('-1'),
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
    makeTrack({
      name: 'Dub Chord Stab',
      color: TRACK_COLORS[4],
      mode: 'chord',
      muted: false,
      solo: false,
      steps: [
        makeStep('Cm7', { active: false }),
        makeStep('Cm7', { probability: 0.85 }),
        makeStep('Fm7', { active: false }),
        makeStep('Cm9', { active: false }),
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

  const technoBreakdown = cloneTracks(technoMain);
  technoBreakdown[0].muted = true;
  technoBreakdown[2].transforms.euclid = { enabled: true, sound: 'cp', pulses: 3, steps: 8, offset: 0 };

  const technoPeak = cloneTracks(technoMain);
  technoPeak[3].transforms.every = { enabled: true, cycles: 4, action: 'add12' };
  technoPeak[4].steps[3].active = true;

  const technoProject: StudioProject = {
    id: 'proj_techno_909',
    name: 'Berlin 909 Hypnotic Techno',
    bpm: 134,
    scaleRoot: 'C',
    scaleType: 'minor',
    masterGain: 0.9,
    tracks: cloneTracks(technoMain),
    activeSceneId: 'sc_tech_1',
    customCodeOverride: null,
    scenes: [
      makeScene('sc_tech_1', '1 · Main Groove', TRACK_COLORS[0], 134, 'C', 'minor', technoMain),
      makeScene('sc_tech_2', '2 · Dub Breakdown', TRACK_COLORS[4], 134, 'C', 'minor', technoBreakdown),
      makeScene('sc_tech_3', '3 · Peak Rave', TRACK_COLORS[2], 134, 'C', 'minor', technoPeak),
    ],
  };

  // 2. UK Garage 2-Step
  const ukgMain: Track[] = [
    makeTrack({
      name: '2-Step Kick/Snare',
      color: TRACK_COLORS[1],
      mode: 'drum',
      muted: false,
      solo: false,
      steps: [
        makeStep('bd'),
        makeStep('~', { active: false }),
        makeStep('sd'),
        makeStep('~', { active: false }),
        makeStep('~', { active: false }),
        makeStep('bd', { probability: 0.85 }),
        makeStep('sd'),
        makeStep('bd', { active: false }),
      ],
      params: createDefaultParams({
        bank: 'RolandTR909',
        gain: 0.94,
        orbit: 1,
      }),
      transforms: createDefaultTransforms(),
    }),
    makeTrack({
      name: 'Shuffled Hats',
      color: TRACK_COLORS[0],
      mode: 'drum',
      muted: false,
      solo: false,
      steps: [
        makeStep('hh'),
        makeStep('hh', { subdiv: 2 }),
        makeStep('oh'),
        makeStep('hh'),
        makeStep('hh', { probability: 0.75 }),
        makeStep('rim', { variant: 1 }),
      ],
      params: createDefaultParams({
        bank: 'RolandTR707',
        gain: 0.66,
        hpf: 1800,
        orbit: 2,
      }),
      transforms: createDefaultTransforms({ earlyLate: 0.015 }),
    }),
    makeTrack({
      name: 'Sub Organ Bass',
      color: TRACK_COLORS[3],
      mode: 'scale',
      muted: false,
      solo: false,
      steps: [
        makeStep('0'),
        makeStep('~', { active: false }),
        makeStep('0'),
        makeStep('2'),
        makeStep('4'),
        makeStep('3', { altValues: ['3', '5'] }),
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
    makeTrack({
      name: 'Lush Garage Chords',
      color: TRACK_COLORS[4],
      mode: 'chord',
      muted: false,
      solo: false,
      steps: [
        makeStep('Fm9'),
        makeStep('Fm9', { active: false }),
        makeStep('Bbmaj7'),
        makeStep('Eb7'),
        makeStep('Abmaj7'),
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
    id: 'proj_ukg',
    name: 'UK Garage 2-Step',
    bpm: 132,
    scaleRoot: 'F',
    scaleType: 'dorian',
    masterGain: 0.9,
    tracks: cloneTracks(ukgMain),
    activeSceneId: 'sc_ukg_1',
    customCodeOverride: null,
    scenes: [
      makeScene('sc_ukg_1', '1 · 2-Step Bounce', TRACK_COLORS[1], 132, 'F', 'dorian', ukgMain),
    ],
  };

  // 3. Atmospheric Jungle / DnB
  const jungleMain: Track[] = [
    makeTrack({
      name: 'Amen Chopped',
      color: TRACK_COLORS[5],
      mode: 'drum',
      muted: false,
      solo: false,
      steps: [
        makeStep('amen', { variant: 0 }),
        makeStep('amen', { variant: 2 }),
        makeStep('amen', { variant: 4, subdiv: 2 }),
        makeStep('amen', { variant: 1 }),
        makeStep('amen', { variant: 6 }),
        makeStep('amen', { variant: 3, probability: 0.8 }),
        makeStep('amen', { variant: 5 }),
        makeStep('amen', { variant: 7, subdiv: 2 }),
      ],
      params: createDefaultParams({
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
    makeTrack({
      name: 'Reese Sub Bass',
      color: TRACK_COLORS[0],
      mode: 'scale',
      muted: false,
      solo: false,
      steps: [
        makeStep('0'),
        makeStep('0', { active: false }),
        makeStep('2'),
        makeStep('4'),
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
    makeTrack({
      name: 'Liquid Pad Chords',
      color: TRACK_COLORS[4],
      mode: 'chord',
      muted: false,
      solo: false,
      steps: [makeStep('Am9'), makeStep('Fmaj7'), makeStep('Dm9'), makeStep('Em7')],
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
    id: 'proj_jungle',
    name: 'Atmospheric Jungle / DnB',
    bpm: 172,
    scaleRoot: 'A',
    scaleType: 'minor',
    masterGain: 0.9,
    tracks: cloneTracks(jungleMain),
    activeSceneId: 'sc_jng_1',
    customCodeOverride: null,
    scenes: [
      makeScene('sc_jng_1', '1 · Liquid Break', TRACK_COLORS[5], 172, 'A', 'minor', jungleMain),
    ],
  };

  // 4. Dusty Lo-Fi Boom Bap
  const lofiMain: Track[] = [
    makeTrack({
      name: 'SP-12 Dusty Drums',
      color: TRACK_COLORS[1],
      mode: 'drum',
      muted: false,
      solo: false,
      steps: [
        makeStep('bd'),
        makeStep('hh'),
        makeStep('sd'),
        makeStep('hh', { probability: 0.75 }),
        makeStep('hh'),
        makeStep('bd'),
        makeStep('sd'),
        makeStep('hh', { subdiv: 2 }),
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
    makeTrack({
      name: 'Warm Piano Rhodes',
      color: TRACK_COLORS[6],
      mode: 'chord',
      muted: false,
      solo: false,
      steps: [makeStep('Dm9'), makeStep('G7'), makeStep('Cmaj7'), makeStep('Am7')],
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
    makeTrack({
      name: 'Walk-Up Bass',
      color: TRACK_COLORS[3],
      mode: 'scale',
      muted: false,
      solo: false,
      steps: [makeStep('1'), makeStep('4'), makeStep('0'), makeStep('5')],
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
    id: 'proj_lofi',
    name: 'Dusty Lo-Fi Boom Bap',
    bpm: 88,
    scaleRoot: 'C',
    scaleType: 'major',
    masterGain: 0.9,
    tracks: cloneTracks(lofiMain),
    activeSceneId: 'sc_lofi_1',
    customCodeOverride: null,
    scenes: [
      makeScene('sc_lofi_1', '1 · Tape Chill', TRACK_COLORS[6], 88, 'C', 'major', lofiMain),
    ],
  };

  // 5. Polyrhythmic IDM Lab (homage to her 3-vs-5 pattern!)
  const idmMain: Track[] = [
    makeTrack({
      name: '5-Step Glitch Perc',
      color: TRACK_COLORS[0],
      mode: 'drum',
      muted: false,
      solo: false,
      steps: [
        makeStep('bd'),
        makeStep('rim'),
        makeStep('hh', { subdiv: 3 }),
        makeStep('cp', { probability: 0.7 }),
        makeStep('lt'),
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
    makeTrack({
      name: '3-Step Pentatonic Harp',
      color: TRACK_COLORS[2],
      mode: 'scale',
      muted: false,
      solo: false,
      steps: [
        makeStep('0'),
        makeStep('0'),
        makeStep('3'),
        makeStep('0'),
        makeStep('0'),
        makeStep('4'),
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
    makeTrack({
      name: '7-Step Euclid Bass',
      color: TRACK_COLORS[3],
      mode: 'scale',
      muted: false,
      solo: false,
      steps: [makeStep('0'), makeStep('2'), makeStep('4'), makeStep('-1'), makeStep('3')],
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
    id: 'proj_idm',
    name: 'Polyrhythmic IDM Lab',
    bpm: 122,
    scaleRoot: 'D',
    scaleType: 'minor pentatonic',
    masterGain: 0.9,
    tracks: cloneTracks(idmMain),
    activeSceneId: 'sc_idm_1',
    customCodeOverride: null,
    scenes: [
      makeScene('sc_idm_1', '1 · 5 vs 6 Polyrhythm', TRACK_COLORS[2], 122, 'D', 'minor pentatonic', idmMain),
    ],
  };

  // 6. Clean Studio Init
  const cleanMain: Track[] = [
    makeTrack({
      name: 'Drums',
      color: TRACK_COLORS[0],
      mode: 'drum',
      muted: false,
      solo: false,
      steps: [makeStep('bd'), makeStep('hh'), makeStep('sd'), makeStep('hh')],
      params: createDefaultParams({ bank: 'RolandTR909', orbit: 1 }),
      transforms: createDefaultTransforms(),
    }),
    makeTrack({
      name: 'Synth Bass',
      color: TRACK_COLORS[1],
      mode: 'scale',
      muted: false,
      solo: false,
      steps: [makeStep('0'), makeStep('0'), makeStep('2'), makeStep('4')],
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
    id: 'proj_init',
    name: 'Clean Studio Init',
    bpm: 124,
    scaleRoot: 'C',
    scaleType: 'minor',
    masterGain: 0.9,
    tracks: cloneTracks(cleanMain),
    activeSceneId: 'sc_init_1',
    customCodeOverride: null,
    scenes: [
      makeScene('sc_init_1', '1 · Starter Kit', TRACK_COLORS[0], 124, 'C', 'minor', cleanMain),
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
