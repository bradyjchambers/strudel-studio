import type { Role } from '../types/studio';

export interface CuratedTagEntry {
  label?: string;
  description?: string;
  bestRoles: Role[];
  compatibleRoles?: Role[];
  tags?: string[];
}

export const CURATED_SOUND_TAGS: Record<string, CuratedTagEntry> = {
  // --- Drum Kits (27 entries) ---
  'kit:rolandtr909': {
    label: 'Roland TR-909',
    description: 'Punchy analog/sample hybrid techno & house kit',
    bestRoles: ['drums'],
    compatibleRoles: ['percussion', 'sampler'],
    tags: ['kit', 'techno', 'house', 'classic']
  },
  'kit:rolandtr808': {
    label: 'Roland TR-808',
    description: 'Legendary deep sub kicks & crisp electronic percussion',
    bestRoles: ['drums', 'bass'],
    compatibleRoles: ['percussion', 'texture'],
    tags: ['kit', 'trap', 'hiphop', 'sub']
  },
  'kit:rolandtr707': {
    label: 'Roland TR-707',
    description: 'Tight 80s electro & synth-pop digital drum machine',
    bestRoles: ['drums'],
    compatibleRoles: ['percussion'],
    tags: ['kit', 'electro', 'pop', '80s']
  },
  'kit:rolandtr606': {
    label: 'Roland TR-606',
    description: 'Acid companion analog rhythm box',
    bestRoles: ['drums', 'percussion'],
    compatibleRoles: ['bass'],
    tags: ['kit', 'acid', 'analog']
  },
  'kit:linndrum': {
    label: 'LinnDrum',
    description: 'Warm 80s studio sample punch',
    bestRoles: ['drums'],
    compatibleRoles: ['percussion', 'sampler'],
    tags: ['kit', '80s', 'pop', 'studio']
  },
  'kit:akailinn': {
    label: 'Akai / Linn',
    description: 'Crispy hip-hop & boom-bap acoustic/electronic snaps',
    bestRoles: ['drums'],
    compatibleRoles: ['percussion'],
    tags: ['kit', 'hiphop', 'boombap']
  },
  'kit:emusp12': {
    label: 'E-mu SP-12',
    description: 'Gritty 12-bit golden-era samplery crunch',
    bestRoles: ['drums', 'sampler'],
    compatibleRoles: ['percussion', 'bass'],
    tags: ['kit', 'lofi', 'goldenera', 'hiphop']
  },
  'kit:bossdr110': {
    label: 'Boss DR-110',
    description: 'Raw lo-fi analog drumpad box',
    bestRoles: ['drums'],
    compatibleRoles: ['percussion'],
    tags: ['kit', 'lofi', 'analog']
  },
  'kit:oberheimdmx': {
    label: 'Oberheim DMX',
    description: 'Huge new-wave & electro punchy hits',
    bestRoles: ['drums'],
    compatibleRoles: ['percussion'],
    tags: ['kit', 'newwave', 'electro']
  },
  'kit:akaimpc60': {
    label: 'Akai MPC60',
    description: 'Classic 12-bit sampling workstation drum kit',
    bestRoles: ['drums', 'sampler'],
    compatibleRoles: ['percussion', 'bass'],
    tags: ['kit', 'mpc', 'hiphop']
  },
  'kit:mpc1000': {
    label: 'MPC 1000',
    description: 'Modern classic workstation punchy production kit',
    bestRoles: ['drums'],
    compatibleRoles: ['sampler', 'percussion'],
    tags: ['kit', 'modern', 'hiphop']
  },
  'kit:alesishr16': {
    label: 'Alesis HR-16',
    description: '16-bit classic digital drum machine sounds',
    bestRoles: ['drums'],
    compatibleRoles: ['percussion'],
    tags: ['kit', 'digital', '80s']
  },
  'kit:alesissr16': {
    label: 'Alesis SR-16',
    description: 'Ubiquitous songwriting & pop percussion kit',
    bestRoles: ['drums'],
    compatibleRoles: ['percussion'],
    tags: ['kit', 'pop', 'studio']
  },
  'kit:casiorz1': {
    label: 'Casio RZ-1',
    description: 'Sampling drum machine with gritty digital character',
    bestRoles: ['drums'],
    compatibleRoles: ['percussion', 'sampler'],
    tags: ['kit', 'lofi', 'digital']
  },
  'kit:casiosk1': {
    label: 'Casio SK-1',
    description: 'Lo-fi toy keyboard sampling drum hits',
    bestRoles: ['drums', 'percussion'],
    compatibleRoles: ['sampler'],
    tags: ['kit', 'toy', 'lofi']
  },
  'kit:emudrumulator': {
    label: 'E-mu Drumulator',
    description: 'Early 80s punchy sampled drum machine',
    bestRoles: ['drums'],
    compatibleRoles: ['percussion'],
    tags: ['kit', '80s', 'electro']
  },
  'kit:korgm1': {
    label: 'Korg M1',
    description: 'Iconic workstation house piano & drum workstation',
    bestRoles: ['drums', 'chords'],
    compatibleRoles: ['percussion', 'lead'],
    tags: ['kit', 'house', 'workstation']
  },
  'kit:korgkr55': {
    label: 'Korg KR-55',
    description: 'Vintage analog rhythm machine preset grooves',
    bestRoles: ['drums', 'percussion'],
    compatibleRoles: ['texture'],
    tags: ['kit', 'vintage', 'analog']
  },
  'kit:linn9000': {
    label: 'Linn 9000',
    description: 'High-end 80s drum computer & MIDI sequencer sound',
    bestRoles: ['drums'],
    compatibleRoles: ['percussion'],
    tags: ['kit', '80s', 'studio']
  },
  'kit:linnlm1': {
    label: 'Linn LM-1',
    description: 'The original digital drum machine used by Prince',
    bestRoles: ['drums'],
    compatibleRoles: ['percussion'],
    tags: ['kit', 'prince', '80s', 'classic']
  },
  'kit:rolandcompurhythm78': {
    label: 'Roland CR-78',
    description: 'Classic analog rhythm machine with warm wooden tones',
    bestRoles: ['drums', 'percussion'],
    compatibleRoles: ['texture'],
    tags: ['kit', 'analog', 'vintage']
  },
  'kit:rolandmc303': {
    label: 'Roland MC-303',
    description: 'Groovebox 90s dance & trance drum ROM',
    bestRoles: ['drums'],
    compatibleRoles: ['percussion', 'sampler'],
    tags: ['kit', 'groovebox', 'trance']
  },
  'kit:rolandr8': {
    label: 'Roland R-8',
    description: 'Human rhythm composer legendary acoustic punch',
    bestRoles: ['drums'],
    compatibleRoles: ['percussion', 'sampler'],
    tags: ['kit', 'acoustic', 'studio']
  },
  'kit:sequentialcircuitsdrumtracks': {
    label: 'SCI Drumtracks',
    description: 'Early MIDI drum machine with punchy analog filter',
    bestRoles: ['drums'],
    compatibleRoles: ['percussion'],
    tags: ['kit', 'midi', '80s']
  },
  'kit:simmonssds5': {
    label: 'Simmons SDS-5',
    description: 'Hexagonal analog electronic drum kit with laser attack',
    bestRoles: ['drums', 'percussion'],
    compatibleRoles: ['bass'],
    tags: ['kit', 'electronic', 'rock', 'retrofuturistic']
  },
  'kit:yamaharx5': {
    label: 'Yamaha RX5',
    description: 'Advanced 12-bit digital percussion workstation',
    bestRoles: ['drums', 'percussion'],
    compatibleRoles: ['sampler'],
    tags: ['kit', 'digital', '80s']
  },
  'kit:yamahary30': {
    label: 'Yamaha RY30',
    description: 'AWM synthesis rhythm machine with aggressive punch',
    bestRoles: ['drums'],
    compatibleRoles: ['percussion', 'bass'],
    tags: ['kit', 'awm', 'modern']
  },

  // --- Drum Hits (14 entries) ---
  'hit:bd': {
    label: 'Bass Drum',
    description: 'Core kick drum hit',
    bestRoles: ['drums'],
    compatibleRoles: ['bass'],
    tags: ['hit', 'kick', 'drum']
  },
  'hit:sd': {
    label: 'Snare Drum',
    description: 'Crisp acoustic or electronic snare hit',
    bestRoles: ['drums'],
    compatibleRoles: ['percussion'],
    tags: ['hit', 'snare', 'drum']
  },
  'hit:cp': {
    label: 'Clap',
    description: 'Handclap accent sound',
    bestRoles: ['drums', 'percussion'],
    compatibleRoles: ['sampler'],
    tags: ['hit', 'clap']
  },
  'hit:hh': {
    label: 'Closed Hi-Hat',
    description: 'Short crisp closed hi-hat',
    bestRoles: ['drums'],
    compatibleRoles: ['arp', 'percussion'],
    tags: ['hit', 'hihat']
  },
  'hit:oh': {
    label: 'Open Hi-Hat',
    description: 'Sustained open hi-hat wash',
    bestRoles: ['drums', 'percussion'],
    compatibleRoles: ['texture'],
    tags: ['hit', 'hihat']
  },
  'hit:rim': {
    label: 'Rimshot',
    description: 'Wooden rim click accent',
    bestRoles: ['drums', 'percussion'],
    compatibleRoles: ['arp'],
    tags: ['hit', 'rim']
  },
  'hit:lt': {
    label: 'Low Tom',
    description: 'Deep resonant low tom',
    bestRoles: ['drums', 'percussion'],
    compatibleRoles: ['bass'],
    tags: ['hit', 'tom']
  },
  'hit:mt': {
    label: 'Mid Tom',
    description: 'Punchy middle tom',
    bestRoles: ['drums', 'percussion'],
    compatibleRoles: ['percussion'],
    tags: ['hit', 'tom']
  },
  'hit:ht': {
    label: 'High Tom',
    description: 'Sharp high tom accent',
    bestRoles: ['drums', 'percussion'],
    compatibleRoles: ['percussion'],
    tags: ['hit', 'tom']
  },
  'hit:cb': {
    label: 'Cowbell',
    description: 'Metallic rhythmic cowbell strike',
    bestRoles: ['percussion', 'drums'],
    compatibleRoles: ['texture'],
    tags: ['hit', 'bell']
  },
  'hit:rd': {
    label: 'Ride Cymbal',
    description: 'Sustained metallic ride cymbal',
    bestRoles: ['drums', 'arp'],
    compatibleRoles: ['percussion', 'texture'],
    tags: ['hit', 'cymbal']
  },
  'hit:cr': {
    label: 'Crash Cymbal',
    description: 'Explosive crash accent',
    bestRoles: ['drums', 'percussion'],
    compatibleRoles: ['texture'],
    tags: ['hit', 'cymbal']
  },
  'hit:perc': {
    label: 'Percussion',
    description: 'Auxiliary organic or electronic percussion hit',
    bestRoles: ['percussion'],
    compatibleRoles: ['drums', 'texture'],
    tags: ['hit', 'aux']
  },
  'hit:misc': {
    label: 'Miscellaneous Hit',
    description: 'Special sound effect or unusual hit',
    bestRoles: ['percussion'],
    compatibleRoles: ['texture', 'sampler'],
    tags: ['hit', 'fx']
  },

  // --- Built-in Synths & Noises (20 entries) ---
  'supersaw': {
    label: 'Supersaw Synth',
    description: 'Wide stacked sawtooth wave for trance & EDM leads',
    bestRoles: ['lead', 'pad'],
    compatibleRoles: ['chords', 'arp'],
    tags: ['synth', 'edm', 'trance', 'lead']
  },
  'sawtooth': {
    label: 'Sawtooth Wave',
    description: 'Rich harmonic spectrum for aggressive bass & leads',
    bestRoles: ['bass', 'lead'],
    compatibleRoles: ['arp', 'chords'],
    tags: ['synth', 'analog', 'lead', 'bass']
  },
  'square': {
    label: 'Square Wave',
    description: 'Hollow woody chiptune wave',
    bestRoles: ['lead', 'bass'],
    compatibleRoles: ['arp', 'chords'],
    tags: ['synth', 'chiptune', 'retro']
  },
  'triangle': {
    label: 'Triangle Wave',
    description: 'Soft warm fundamental tone for sub pads and mellow leads',
    bestRoles: ['pad', 'bass'],
    compatibleRoles: ['lead', 'arp'],
    tags: ['synth', 'warm', 'sub']
  },
  'sine': {
    label: 'Sine Wave',
    description: 'Pure fundamental frequency for clean sub-bass',
    bestRoles: ['bass'],
    compatibleRoles: ['pad', 'lead'],
    tags: ['synth', 'pure', 'sub']
  },
  'pulse': {
    label: 'Pulse Wave',
    description: 'Adjustable duty-cycle rhythmic synth voice',
    bestRoles: ['lead', 'arp'],
    compatibleRoles: ['bass', 'chords'],
    tags: ['synth', 'rhythmic']
  },
  'goabd': {
    label: 'Goa Bass Synth',
    description: 'Resonant acidic Goa trance bass synthesizer',
    bestRoles: ['bass', 'arp'],
    compatibleRoles: ['lead'],
    tags: ['synth', 'trance', 'acid', 'bass']
  },
  'sbd': {
    label: 'Sub Bass Synth',
    description: 'Processed electronic sub-bass generator',
    bestRoles: ['bass'],
    compatibleRoles: ['drums'],
    tags: ['synth', 'sub', 'bass']
  },
  'bytebeat': {
    label: 'Bytebeat Generator',
    description: 'Algorithmic 8-bit computational sound sculpture',
    bestRoles: ['texture', 'lead'],
    compatibleRoles: ['arp', 'custom'],
    tags: ['synth', 'algorithmic', 'glitch']
  },
  'zzfx': {
    label: 'ZZFX Sound Engine',
    description: 'Retro game sound effects synthesizer',
    bestRoles: ['percussion', 'lead'],
    compatibleRoles: ['texture', 'percussion'],
    tags: ['synth', 'retro', 'game']
  },
  'white': {
    label: 'White Noise',
    description: 'Full-spectrum noise for risers, hats, and snares',
    bestRoles: ['texture'],
    compatibleRoles: ['drums', 'percussion'],
    tags: ['noise', 'fx', 'ambient']
  },
  'pink': {
    label: 'Pink Noise',
    description: 'Balanced 1/f noise for warm analog textures',
    bestRoles: ['texture', 'pad'],
    compatibleRoles: ['percussion'],
    tags: ['noise', 'warm', 'ambient']
  },
  'brown': {
    label: 'Brown Noise',
    description: 'Deep low-frequency rumble noise',
    bestRoles: ['texture', 'bass'],
    compatibleRoles: ['pad'],
    tags: ['noise', 'deep', 'rumble']
  },
  'crackle': {
    label: 'Vinyl Crackle',
    description: 'Warm nostalgic vinyl surface dust simulation',
    bestRoles: ['texture'],
    compatibleRoles: ['sampler', 'percussion'],
    tags: ['noise', 'lofi', 'vintage']
  },
  'z_sine': {
    label: 'Wavetable Sine',
    description: 'Morphing wavetable sine variation',
    bestRoles: ['bass', 'pad'],
    compatibleRoles: ['lead'],
    tags: ['wavetable', 'sine']
  },
  'z_sawtooth': {
    label: 'Wavetable Saw',
    description: 'Morphing wavetable sawtooth variation',
    bestRoles: ['lead', 'bass'],
    compatibleRoles: ['arp'],
    tags: ['wavetable', 'saw']
  },
  'z_triangle': {
    label: 'Wavetable Triangle',
    description: 'Morphing wavetable triangle variation',
    bestRoles: ['pad', 'lead'],
    compatibleRoles: ['arp'],
    tags: ['wavetable', 'triangle']
  },
  'z_square': {
    label: 'Wavetable Square',
    description: 'Morphing wavetable square pulse',
    bestRoles: ['lead', 'bass'],
    compatibleRoles: ['arp'],
    tags: ['wavetable', 'square']
  },
  'z_tan': {
    label: 'Wavetable Tan Wave',
    description: 'Complex clipped hyperbolic tangent wavetable',
    bestRoles: ['lead', 'bass'],
    compatibleRoles: ['texture'],
    tags: ['wavetable', 'distortion']
  },
  'z_noise': {
    label: 'Wavetable Noise',
    description: 'Structured wavetable noise generator',
    bestRoles: ['texture', 'percussion'],
    compatibleRoles: ['texture'],
    tags: ['wavetable', 'noise']
  },

  // --- Live & Classic Dirt Samples (~25 entries) ---
  'piano': {
    label: 'Acoustic Piano',
    description: 'Expressive sampled grand piano notes',
    bestRoles: ['chords', 'lead'],
    compatibleRoles: ['arp', 'pad'],
    tags: ['sample', 'acoustic', 'keys']
  },
  'casio': {
    label: 'Casio Toy Keys',
    description: 'Nostalgic lo-fi toy keyboard tones',
    bestRoles: ['lead', 'chords'],
    compatibleRoles: ['arp', 'sampler'],
    tags: ['sample', 'lofi', 'keys']
  },
  'east': {
    label: 'Eastern Percussion',
    description: 'World ethnic percussion & plucked strings',
    bestRoles: ['percussion'],
    compatibleRoles: ['texture', 'arp'],
    tags: ['sample', 'world', 'ethnic']
  },
  'jazz': {
    label: 'Jazz Kit & Brushes',
    description: 'Acoustic swing jazz drum hits',
    bestRoles: ['drums', 'percussion'],
    compatibleRoles: ['sampler'],
    tags: ['sample', 'jazz', 'acoustic']
  },
  'metal': {
    label: 'Metallic Percussion',
    description: 'Industrial and found-sound metal hits',
    bestRoles: ['percussion', 'texture'],
    compatibleRoles: ['drums'],
    tags: ['sample', 'industrial', 'metal']
  },
  'space': {
    label: 'Space Atmospheric FX',
    description: 'Ambient cosmic drones and sweeps',
    bestRoles: ['texture', 'pad'],
    compatibleRoles: ['texture'],
    tags: ['sample', 'ambient', 'space']
  },
  'wind': {
    label: 'Wind & Air',
    description: 'Natural atmospheric air and wind recordings',
    bestRoles: ['texture', 'pad'],
    compatibleRoles: ['texture'],
    tags: ['sample', 'ambient', 'nature']
  },
  'crow': {
    label: 'Crow & Animal FX',
    description: 'Organic field recordings of wildlife',
    bestRoles: ['texture', 'percussion'],
    compatibleRoles: ['texture'],
    tags: ['sample', 'nature', 'field']
  },
  'insect': {
    label: 'Insect Chirps',
    description: 'Rhythmic micro-percussive insect soundscapes',
    bestRoles: ['texture', 'percussion'],
    compatibleRoles: ['arp'],
    tags: ['sample', 'nature', 'micro']
  },
  'numbers': {
    label: 'Spoken Numbers',
    description: 'Vocal number recitation samples',
    bestRoles: ['sampler', 'texture'],
    compatibleRoles: ['sampler'],
    tags: ['sample', 'vocals', 'spoken']
  },
  'bass': {
    label: 'Sub Bass Hits',
    description: 'Classic warm electric & sub bass samples',
    bestRoles: ['bass'],
    compatibleRoles: ['sampler'],
    tags: ['sample', 'bass', 'classic']
  },
  'bass3': {
    label: 'Acid Bass 3',
    description: 'Resonant TB-303 style synth bass shots',
    bestRoles: ['bass', 'lead'],
    compatibleRoles: ['arp'],
    tags: ['sample', 'acid', 'bass']
  },
  'moog': {
    label: 'Moog Bass',
    description: 'Fat analog ladder-filtered basslines',
    bestRoles: ['bass'],
    compatibleRoles: ['lead'],
    tags: ['sample', 'moog', 'bass', 'analog']
  },
  'jvbass': {
    label: 'JV Synth Bass',
    description: 'Classic 90s ROMpler synth bass',
    bestRoles: ['bass'],
    compatibleRoles: ['lead'],
    tags: ['sample', 'rompler', 'bass']
  },
  'jungbass': {
    label: 'Jungle Wobble Bass',
    description: '90s drum and bass sub bass shots',
    bestRoles: ['bass'],
    compatibleRoles: ['texture'],
    tags: ['sample', 'jungle', 'bass', 'dnb']
  },
  'stab': {
    label: 'House Stab',
    description: '90s rave chord stabs',
    bestRoles: ['chords', 'lead'],
    compatibleRoles: ['sampler'],
    tags: ['sample', 'house', 'rave', 'stabs']
  },
  'rave': {
    label: 'Rave Stabs & Organs',
    description: 'Classic hardcore rave organ stabs',
    bestRoles: ['chords', 'lead'],
    compatibleRoles: ['sampler'],
    tags: ['sample', 'rave', 'hardcore']
  },
  'pluck': {
    label: 'Synth Pluck',
    description: 'Short percussive melodic synth notes',
    bestRoles: ['arp', 'lead'],
    compatibleRoles: ['chords'],
    tags: ['sample', 'pluck', 'melodic']
  },
  'arpy': {
    label: 'Arpy Chip Tones',
    description: 'Bright melodic arpeggiator samples',
    bestRoles: ['arp', 'lead'],
    compatibleRoles: ['texture'],
    tags: ['sample', 'chiptune', 'arp']
  },
  'amen': {
    label: 'Amen Break Slices',
    description: 'Legendary chopped jungle breakbeats',
    bestRoles: ['drums', 'sampler'],
    compatibleRoles: ['percussion'],
    tags: ['sample', 'breakbeat', 'jungle', 'amen']
  },
  'breaks125': {
    label: 'Break 125',
    description: 'Groovy 125 BPM acoustic drum loop',
    bestRoles: ['drums'],
    compatibleRoles: ['sampler'],
    tags: ['sample', 'loop', 'break']
  },
  'tabla': {
    label: 'Tabla Drums',
    description: 'Expressive Indian hand percussion hits',
    bestRoles: ['percussion'],
    compatibleRoles: ['drums', 'sampler'],
    tags: ['sample', 'percussion', 'world']
  },
  'hand': {
    label: 'Hand Percussion',
    description: 'Organic snaps, claps, and knocks',
    bestRoles: ['percussion'],
    compatibleRoles: ['drums'],
    tags: ['sample', 'organic', 'percussion']
  },
  'glitch': {
    label: 'Glitch Artifacts',
    description: 'Micro-edits and IDM digital clicks',
    bestRoles: ['texture', 'percussion'],
    compatibleRoles: ['texture'],
    tags: ['sample', 'glitch', 'idm']
  },
  'vox': {
    label: 'Vocal Chops',
    description: 'Short sampled vocal syllables',
    bestRoles: ['sampler', 'lead'],
    compatibleRoles: ['sampler', 'texture'],
    tags: ['sample', 'vocal', 'fx']
  }
};
