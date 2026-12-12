import { describe, expect, it, vi } from 'vitest';

vi.mock('@strudel/web', () => ({
  evaluate: vi.fn(),
  getAudioContext: vi.fn(),
  getSuperdoughAudioController: vi.fn(),
  hush: vi.fn(),
  initAudio: vi.fn(),
  initStrudel: vi.fn(),
  samples: vi.fn(),
  setSuperdoughAudioController: vi.fn(),
  soundMap: { get: () => ({}) },
  superdough: vi.fn(),
}));
import { compileFrame, compileFrameMiniNotation } from '../../engine/compiler';
import { ALL_ROLES, ROLE_IDS, isLaneRole } from '../../engine/frameHelpers';
import {
  buildDiatonicChordSymbol,
  getDiatonicChordNotes,
} from '../../engine/musicTheory';
import {
  BUILT_IN_SYNTH_SOUNDS,
  isBuiltInSynthSound,
  strudelRuntime,
} from '../../engine/strudelRuntime';
import { projectReducer } from '../../state/projectReducer';
import { mapV2RoleToV3 } from '../../storage/projectSchema';
import type { StudioProject } from '../../types/studio';
import { createFactoryProjects } from '../factoryProjects';
import {
  ROLE_CATALOG,
  ROLE_MACROS,
  ROLE_PRESETS,
  applyPresetToFrame,
  buildStarterFrame,
  changeFrameRole,
  getDefaultPresetForRole,
  getMacrosForRole,
  getPresetById,
  getPresetsForRole,
  getRoleMeta,
} from '../roleCatalog';
import { DIRT_SAMPLES, DRUM_BANKS, DRUM_HITS } from '../soundCatalog';

function makeBaseProject(overrides?: Partial<StudioProject>): StudioProject {
  const base = createFactoryProjects()[0];
  return {
    ...base,
    key: { root: 'C', scale: 'minor' },
    loopBars: 1,
    grid: '1/16',
    ...overrides,
  };
}

describe('musicTheory diatonic helpers', () => {
  it('builds diatonic triad chord symbols for minor and major scales', () => {
    expect(buildDiatonicChordSymbol(0, 'C', 'minor')).toBe('Cm');
    expect(buildDiatonicChordSymbol(1, 'C', 'minor')).toBe('Ddim');
    expect(buildDiatonicChordSymbol(2, 'C', 'minor')).toBe('Eb');
    expect(buildDiatonicChordSymbol(3, 'C', 'minor')).toBe('Fm');

    expect(buildDiatonicChordSymbol(0, 'C', 'major')).toBe('C');
    expect(buildDiatonicChordSymbol(3, 'C', 'major')).toBe('F');
    expect(buildDiatonicChordSymbol(4, 'C', 'major')).toBe('G');
  });

  it('returns 4 Strudel note strings (triad + octave root) from getDiatonicChordNotes', () => {
    expect(getDiatonicChordNotes(0, 'C', 'minor', 3)).toEqual(['c3', 'eb3', 'g3', 'c4']);
    expect(getDiatonicChordNotes(0, 'F', 'major', 3)).toEqual(['f3', 'a3', 'c4', 'f4']);
  });
});

describe('ROLE_CATALOG metadata', () => {
  it('defines all 10 roles in order with var(--role-*) tokens and no hex literals', () => {
    expect(ROLE_CATALOG).toHaveLength(10);
    expect(ROLE_CATALOG.map((r) => r.id)).toEqual([
      'drums',
      'percussion',
      'bass',
      'lead',
      'chords',
      'pad',
      'arp',
      'sampler',
      'texture',
      'custom',
    ]);

    for (const role of ALL_ROLES) {
      const meta = getRoleMeta(role);
      expect(meta.id).toBe(role);
      expect(meta.name.length).toBeGreaterThan(0);
      expect(meta.shortLabel.length).toBeGreaterThan(0);
      expect(meta.oneLiner.length).toBeGreaterThan(0);
      expect(meta.colorToken).toBe(`var(--role-${role})`);
      expect(meta.colorToken).not.toMatch(/#[0-9a-f]/i);
    }
  });
});

describe('ROLE_PRESETS', () => {
  const builtInSet = new Set<string>(BUILT_IN_SYNTH_SOUNDS);
  const bankSet = new Set<string>(DRUM_BANKS.map((b) => b.id).filter(Boolean));
  const dirtSet = new Set<string>(DIRT_SAMPLES.map((s) => s.id));
  const drumHitSet = new Set<string>(DRUM_HITS.map((h) => h.id));

  it('ships 31 presets with at least 3 presets for each of the 9 non-custom roles', () => {
    expect(ROLE_PRESETS).toHaveLength(31);
    for (const role of ROLE_IDS) {
      const presets = getPresetsForRole(role);
      expect(presets.length).toBeGreaterThanOrEqual(3);
      expect(getDefaultPresetForRole(role)).toEqual(presets[0]);
    }
    expect(getPresetsForRole('custom')).toHaveLength(0);
    expect(getDefaultPresetForRole('custom')).toBeUndefined();
  });

  it('references valid sounds/banks and provides built-in synth fallbacks for sample presets', () => {
    const ids = new Set<string>();
    for (const preset of ROLE_PRESETS) {
      expect(ids.has(preset.id)).toBe(false);
      ids.add(preset.id);
      expect(getPresetById(preset.id)).toBe(preset);

      const soundValid =
        builtInSet.has(preset.sound) ||
        dirtSet.has(preset.sound) ||
        drumHitSet.has(preset.sound);
      expect(soundValid).toBe(true);

      if (preset.bank) {
        expect(bankSet.has(preset.bank)).toBe(true);
      }

      if (preset.requiresSample) {
        expect(preset.fallbackSound).toBeTruthy();
        expect(isBuiltInSynthSound(preset.fallbackSound!)).toBe(true);
      }
    }
  });
});

describe('buildStarterFrame (§6.2)', () => {
  it('builds audible starter frames matching §6.2 for every role in < 100ms', () => {
    const project = makeBaseProject();
    const start = performance.now();

    for (let i = 0; i < ALL_ROLES.length; i++) {
      const role = ALL_ROLES[i];
      const frame = buildStarterFrame(role, i, 1, '1/16', project.key);
      const compiled = compileFrame(frame, project);
      expect(compiled).not.toBeNull();
      expect(compiled!.trim().length).toBeGreaterThan(0);
    }

    const elapsedMs = performance.now() - start;
    expect(elapsedMs).toBeLessThan(100);
  });

  it('matches exact §6.2 starter shapes for drums, percussion, melodic, sampler, texture, and custom', () => {
    const drums = buildStarterFrame('drums', 0, 1, '1/16', { root: 'C', scale: 'minor' });
    expect(drums.lanes?.map((l) => l.sound)).toEqual(['bd', 'cp', 'hh', 'oh']);
    expect(drums.lanes![0].cells.map((c, i) => (c.active ? i : -1)).filter((i) => i >= 0)).toEqual([0, 4, 8, 12]);
    expect(drums.lanes![1].cells.map((c, i) => (c.active ? i : -1)).filter((i) => i >= 0)).toEqual([4, 12]);
    expect(drums.lanes![2].cells.map((c, i) => (c.active ? i : -1)).filter((i) => i >= 0)).toEqual([2, 6, 10, 14]);
    expect(drums.lanes![3].cells.every((c) => !c.active)).toBe(true);

    const perc = buildStarterFrame('percussion', 0, 1, '1/16', { root: 'C', scale: 'minor' });
    expect(perc.lanes?.map((l) => l.sound)).toEqual(['rim', 'cb', 'ht', 'lt']);
    expect(perc.lanes![0].cells.filter((c) => c.active)).toHaveLength(3);

    const bass = buildStarterFrame('bass', 0, 1, '1/16', { root: 'Eb', scale: 'minor' });
    expect(bass.octave).toBe(1);
    expect(bass.pitchInput).toBe('notes');
    expect(bass.key.mode).toBe('follow');
    expect(bass.cells!.map((c, i) => (c.active ? i : -1)).filter((i) => i >= 0)).toEqual([0, 3, 6, 10]);
    expect(bass.cells![0].notes).toEqual(['eb1']);

    const lead = buildStarterFrame('lead', 0, 1, '1/16', { root: 'C', scale: 'minor' });
    expect(lead.octave).toBe(4);
    expect(lead.pitchInput).toBe('degrees');
    expect(lead.cells![0].notes).toEqual(['0']);
    expect(lead.cells![4].notes).toEqual(['2']);
    expect(lead.cells![8].notes).toEqual(['4']);
    expect(lead.cells![12].notes).toEqual(['7']);

    const chords = buildStarterFrame('chords', 0, 1, '1/16', { root: 'C', scale: 'minor' });
    expect(chords.octave).toBe(3);
    expect(chords.cells![0].notes).toEqual(['Cm']);
    expect(chords.cells![8].notes).toEqual(['Fm']);

    const pad = buildStarterFrame('pad', 0, 1, '1/16', { root: 'C', scale: 'major' });
    expect(pad.cells![0].notes).toEqual(['C']);
    expect(pad.cells![0].length).toBe(16);

    const arp = buildStarterFrame('arp', 0, 1, '1/16', { root: 'C', scale: 'minor' });
    expect(arp.pitchInput).toBe('chords');
    expect(arp.cells![0].notes).toEqual(['Cm']);
    expect(arp.cells![0].length).toBe(16);
    expect(arp.arp).toEqual({
      enabled: true,
      mode: 'up',
      rate: 1,
      octaves: 1,
      gate: 1,
    });

    const sampler = buildStarterFrame('sampler', 0, 1, '1/16', { root: 'C', scale: 'minor' });
    expect(sampler.sampler).toEqual({
      mode: 'slice',
      sliceCount: 8,
      loopAt: null,
      fit: false,
    });
    expect(compileFrameMiniNotation(sampler)).toBe(
      '0@2 1@2 2@2 3@2 4@2 5@2 6@2 7@2',
    );

    const texture = buildStarterFrame('texture', 0, 1, '1/16', { root: 'C', scale: 'minor' });
    expect(texture.cells![0].notes).toEqual(['pink']);
    expect(texture.cells![0].length).toBe(16);
    expect(texture.params.mods.lpf?.enabled).toBe(true);
    expect(texture.texture).toEqual({ filterMode: 'lpf', movementCycles: 4 });

    const custom = buildStarterFrame('custom', 0, 1, '1/16', { root: 'C', scale: 'minor' });
    expect(custom.cells).toEqual([]);
    expect(custom.customCode).toContain('RolandTR808');
  });
});

describe('applyPresetToFrame & changeFrameRole', () => {
  it('applies presets without altering melodic/drum patterns and swaps tokens on sampler/texture', () => {
    const bass = buildStarterFrame('bass', 0);
    const originalCells = bass.cells;
    const acid = applyPresetToFrame(bass, 'bass-acid-303');
    expect(acid.presetId).toBe('bass-acid-303');
    expect(acid.source.sound).toBe('sawtooth');
    expect(acid.params.lpq).toBe(12);
    expect(acid.params.lpenv).toBe(4);
    expect(acid.cells).toBe(originalCells);

    // Sample fallback mode
    const moogFallback = applyPresetToFrame(bass, 'bass-moog-sample', { useFallback: true });
    expect(moogFallback.source.sound).toBe('sawtooth');
    expect(moogFallback.params.sound).toBe('sawtooth');

    // Sampler preset swap preserves slice-index cells & lengths
    const sampler = buildStarterFrame('sampler', 1);
    const break125 = applyPresetToFrame(sampler, 'sampler-break-125');
    expect(break125.source.sound).toBe('breaks125');
    expect(break125.cells![0].notes).toEqual(['0']);
    expect(break125.cells![0].length).toBe(2);
    expect(break125.cells![2].notes).toEqual(['1']);
    expect(compileFrameMiniNotation(break125)).toBe('0@2 1@2 2@2 3@2 4@2 5@2 6@2 7@2');

    // Texture swap
    const texture = buildStarterFrame('texture', 2);
    const riser = applyPresetToFrame(texture, 'texture-riser');
    expect(riser.cells![0].notes).toEqual(['white']);
    expect(riser.cells![0].length).toBe(16);
    expect(riser.texture).toEqual({ filterMode: 'hpf', movementCycles: 4 });
  });

  it('transitions roles safely via changeFrameRole for both apply-defaults and keep-sound', () => {
    // Lane -> non-lane (apply-defaults seeds starter cells)
    const drums = buildStarterFrame('drums', 0);
    const toBassDefaults = changeFrameRole(drums, 'bass', 'apply-defaults', 1, '1/16', {
      root: 'D',
      scale: 'minor',
    });
    expect(toBassDefaults.role).toBe('bass');
    expect(toBassDefaults.lanes).toBeUndefined();
    expect(toBassDefaults.cells).toHaveLength(16);
    expect(toBassDefaults.cells![0].notes).toEqual(['d1']);
    expect(toBassDefaults.presetId).toBe('bass-sub-sine');

    // Compatible non-lane -> non-lane (chords -> pad preserves cells)
    const chords = buildStarterFrame('chords', 0);
    const chordsToPad = changeFrameRole(chords, 'pad', 'apply-defaults', 1, '1/16', {
      root: 'C',
      scale: 'minor',
    });
    expect(chordsToPad.role).toBe('pad');
    expect(chordsToPad.cells).toBe(chords.cells);
    expect(chordsToPad.presetId).toBe('pad-warm');

    // keep-sound preserves source/params and clears presetId, safely converting cells -> lanes
    const bass = buildStarterFrame('bass', 0);
    const acid = applyPresetToFrame(bass, 'bass-acid-303');
    const keepToPerc = changeFrameRole(acid, 'percussion', 'keep-sound', 1, '1/16', {
      root: 'C',
      scale: 'minor',
    });
    expect(keepToPerc.role).toBe('percussion');
    expect(keepToPerc.presetId).toBeUndefined();
    expect(keepToPerc.source.sound).toBe('sawtooth');
    expect(keepToPerc.params.lpq).toBe(12);
    expect(isLaneRole(keepToPerc.role)).toBe(true);
    expect(keepToPerc.lanes).toHaveLength(1);
    expect(keepToPerc.lanes![0].cells.filter((c) => c.active)).toHaveLength(4);
  });

  it('preserves valid pitchInput/key and compiled output across bass->lead, drums->lead, and empty lanes->non-lane', () => {
    const project = makeBaseProject();

    // bass (notes) -> lead (keep-sound): preserves cells, pitchInput: 'notes', key, and compiles as note("c1 ...")
    const bass = buildStarterFrame('bass', 0, 1, '1/16', project.key);
    const bassToLeadKeep = changeFrameRole(bass, 'lead', 'keep-sound', 1, '1/16', project.key);
    expect(bassToLeadKeep.role).toBe('lead');
    expect(bassToLeadKeep.pitchInput).toBe('notes');
    expect(bassToLeadKeep.key).toEqual(bass.key);
    expect(bassToLeadKeep.cells).toBe(bass.cells);
    const compiledBassKeep = compileFrame(bassToLeadKeep, project);
    expect(compiledBassKeep).not.toBeNull();
    expect(compiledBassKeep).toContain('note("c1');

    // bass (notes) -> lead (apply-defaults): replaces incompatible cells with lead degree starter & compiles as n("0 ...").scale(...)
    const bassToLeadDefaults = changeFrameRole(bass, 'lead', 'apply-defaults', 1, '1/16', project.key);
    expect(bassToLeadDefaults.role).toBe('lead');
    expect(bassToLeadDefaults.pitchInput).toBe('degrees');
    expect(bassToLeadDefaults.key).toEqual({ mode: 'follow' });
    expect(bassToLeadDefaults.cells![0].notes).toEqual(['0']);
    const compiledBassDefaults = compileFrame(bassToLeadDefaults, project);
    expect(compiledBassDefaults).not.toBeNull();
    expect(compiledBassDefaults).toContain('n("0 ~ ~ ~ 2');
    expect(compiledBassDefaults).toContain('.scale("C4:minor")');

    // drums -> lead (keep-sound): converts active lane to cells with pitchInput: 'none', key: free, and compiles as s("bd ...")
    const drums = buildStarterFrame('drums', 0, 1, '1/16', project.key);
    const drumsToLeadKeep = changeFrameRole(drums, 'lead', 'keep-sound', 1, '1/16', project.key);
    expect(drumsToLeadKeep.role).toBe('lead');
    expect(drumsToLeadKeep.lanes).toBeUndefined();
    expect(drumsToLeadKeep.pitchInput).toBe('none');
    expect(drumsToLeadKeep.key).toEqual({ mode: 'free' });
    expect(drumsToLeadKeep.cells).toHaveLength(16);
    const compiledDrumsKeep = compileFrame(drumsToLeadKeep, project);
    expect(compiledDrumsKeep).not.toBeNull();
    expect(compiledDrumsKeep).toContain('s("bd');
    expect(compiledDrumsKeep).not.toContain('note("bd');

    // Empty lanes (or lanes with no active hits) -> non-lane (keep-sound): falls back to starter cells (never [])
    const emptyLanesDrums = {
      ...drums,
      lanes: [{ id: 'ln_empty', sound: 'bd', cells: [] }],
    };
    const emptyLanesToLead = changeFrameRole(
      emptyLanesDrums,
      'lead',
      'keep-sound',
      1,
      '1/16',
      project.key,
    );
    expect(emptyLanesToLead.cells).toHaveLength(16);
    expect(emptyLanesToLead.pitchInput).toBe('degrees');
    expect(compileFrame(emptyLanesToLead, project)).toContain('n("0 ~ ~ ~ 2');

    const inactiveLanesDrums = {
      ...drums,
      lanes: drums.lanes!.map((l) => ({
        ...l,
        cells: l.cells.map((c) => ({ ...c, active: false, notes: [] })),
      })),
    };
    const inactiveToLead = changeFrameRole(
      inactiveLanesDrums,
      'lead',
      'keep-sound',
      1,
      '1/16',
      project.key,
    );
    expect(inactiveToLead.cells).toHaveLength(16);
    expect(inactiveToLead.pitchInput).toBe('degrees');
    expect(compileFrame(inactiveToLead, project)).toContain('n("0 ~ ~ ~ 2');
  });

  it('wires APPLY_PRESET and CHANGE_FRAME_ROLE through projectReducer', () => {
    const base = makeBaseProject();
    const target = base.frames[0];
    const presetApplied = projectReducer(base, {
      type: 'APPLY_PRESET',
      frameId: target.id,
      presetId: 'drums-808-deep',
    });
    expect(presetApplied.frames[0].source.bank).toBe('RolandTR808');
    expect(presetApplied.frames[0].presetId).toBe('drums-808-deep');

    const roleChanged = projectReducer(presetApplied, {
      type: 'CHANGE_FRAME_ROLE',
      frameId: target.id,
      role: 'percussion',
      mode: 'apply-defaults',
    });
    expect(roleChanged.frames[0].role).toBe('percussion');
    expect(roleChanged.frames[0].presetId).toBe('perc-808');
  });

  it('compiles audible synth fallbacks offline for drums, percussion, and sampler across buildStarterFrame, applyPresetToFrame, and changeFrameRole', () => {
    const project = makeBaseProject();

    // 1. buildStarterFrame with useFallback: true
    const drumsStarter = buildStarterFrame('drums', 0, 1, '1/16', project.key, { useFallback: true });
    expect(drumsStarter.source.sound).toBe('sine');
    expect(drumsStarter.source.bank).toBeUndefined();
    expect(drumsStarter.params.bank).toBe('');
    expect(drumsStarter.lanes?.every((l) => l.sound === 'sine' && l.bank === '')).toBe(true);
    const compiledDrumsStarter = compileFrame(drumsStarter, project)!;
    expect(compiledDrumsStarter).toContain('s("sine ~ ~ ~ sine ~ ~ ~ sine ~ ~ ~ sine ~ ~ ~")');
    expect(compiledDrumsStarter).not.toContain('.bank(');
    expect(compiledDrumsStarter).not.toContain('bd');

    const percStarter = buildStarterFrame('percussion', 1, 1, '1/16', project.key, { useFallback: true });
    expect(percStarter.source.sound).toBe('triangle');
    expect(percStarter.source.bank).toBeUndefined();
    expect(percStarter.lanes?.every((l) => l.sound === 'triangle' && l.bank === '')).toBe(true);
    const compiledPercStarter = compileFrame(percStarter, project)!;
    expect(compiledPercStarter).toContain('s("triangle');
    expect(compiledPercStarter).not.toContain('.bank(');
    expect(compiledPercStarter).not.toContain('rim');

    const samplerStarter = buildStarterFrame('sampler', 2, 1, '1/16', project.key, { useFallback: true });
    expect(samplerStarter.source.sound).toBe('sawtooth');
    expect(samplerStarter.source.bank).toBeUndefined();
    const compiledSamplerStarter = compileFrame(samplerStarter, project)!;
    expect(compiledSamplerStarter).toContain('s("sawtooth")');
    expect(compiledSamplerStarter).toContain('.slice(8, "0@2 1@2 2@2 3@2 4@2 5@2 6@2 7@2")');
    expect(compiledSamplerStarter).not.toContain('amen');

    // 2. applyPresetToFrame with useFallback: true preserves lane step positions/flags/lengths/probabilities/ratchets
    const drumsWithMods = buildStarterFrame('drums', 0, 1, '1/16', project.key);
    drumsWithMods.lanes![0].cells[0] = {
      ...drumsWithMods.lanes![0].cells[0],
      length: 2,
      probability: 0.75,
      subdiv: 3,
    };
    const fallbackPresetDrums = applyPresetToFrame(drumsWithMods, 'drums-boom-bap', { useFallback: true });
    expect(fallbackPresetDrums.source.sound).toBe('triangle');
    expect(fallbackPresetDrums.source.bank).toBeUndefined();
    expect(fallbackPresetDrums.params.bank).toBe('');
    expect(fallbackPresetDrums.lanes![0].sound).toBe('triangle');
    expect(fallbackPresetDrums.lanes![0].bank).toBe('');
    expect(fallbackPresetDrums.lanes![0].cells[0]).toMatchObject({
      notes: ['triangle'],
      active: true,
      length: 2,
      probability: 0.75,
      subdiv: 3,
    });
    expect(fallbackPresetDrums.lanes![0].cells[1].active).toBe(false);
    const compiledFallbackDrums = compileFrame(fallbackPresetDrums, project)!;
    expect(compiledFallbackDrums).toContain('triangle@2*3?0.75');
    expect(compiledFallbackDrums).not.toContain('.bank(');

    const percNormal = buildStarterFrame('percussion', 1, 1, '1/16', project.key);
    const fallbackPercPreset = applyPresetToFrame(percNormal, 'perc-metallic', { useFallback: true });
    expect(fallbackPercPreset.source.sound).toBe('square');
    expect(fallbackPercPreset.lanes![0].sound).toBe('square');
    expect(compileFrame(fallbackPercPreset, project)).toContain('s("square');

    const samplerNormal = buildStarterFrame('sampler', 2, 1, '1/16', project.key);
    const fallbackSamplerPreset = applyPresetToFrame(samplerNormal, 'sampler-tabla-slices', { useFallback: true });
    expect(fallbackSamplerPreset.source.sound).toBe('triangle');
    expect(compileFrame(fallbackSamplerPreset, project)).toContain('s("triangle")');
    expect(compileFrame(fallbackSamplerPreset, project)).toContain('.slice(8, "0@2 1@2 2@2 3@2 4@2 5@2 6@2 7@2")');

    // 3. changeFrameRole with useFallback: true
    const bass = buildStarterFrame('bass', 0, 1, '1/16', project.key);
    const toDrums = changeFrameRole(bass, 'drums', 'apply-defaults', 1, '1/16', project.key, {
      useFallback: true,
    });
    expect(toDrums.source.sound).toBe('sine');
    expect(toDrums.source.bank).toBeUndefined();
    expect(compileFrame(toDrums, project)).toContain('s("sine');

    const toPerc = changeFrameRole(toDrums, 'percussion', 'apply-defaults', 1, '1/16', project.key, {
      useFallback: true,
    });
    expect(toPerc.source.sound).toBe('triangle');
    expect(compileFrame(toPerc, project)).toContain('s("triangle');

    const toSampler = changeFrameRole(bass, 'sampler', 'apply-defaults', 1, '1/16', project.key, {
      useFallback: true,
    });
    expect(toSampler.source.sound).toBe('sawtooth');
    expect(compileFrame(toSampler, project)).toContain('s("sawtooth")');
    expect(compileFrame(toSampler, project)).toContain('.slice(8, "0@2 1@2 2@2 3@2 4@2 5@2 6@2 7@2")');
  });
});

describe('ROLE_MACROS (§6.5)', () => {
  it('defines 6 macros for every non-custom role and round-trips getValue/setValue cleanly', () => {
    expect(getMacrosForRole('custom')).toEqual([]);

    for (const role of ROLE_IDS) {
      const macros = getMacrosForRole(role);
      expect(macros).toHaveLength(6);
      expect(ROLE_MACROS[role]).toHaveLength(6);

      let frame = buildStarterFrame(role, 0);
      for (const macro of macros) {
        const testVal = macro.id === 'crush'
          ? 8
          : macro.id === 'movement'
            ? 0.5
            : Number(((macro.min + macro.max) / 2).toFixed(2));
        const updated = macro.setValue(frame, testVal);
        const readBack = macro.getValue(updated);
        expect(Math.abs(readBack - testVal)).toBeLessThanOrEqual(macro.step + 0.02);
        frame = updated;
      }
    }

    // Arp Rate macro drives frame.arp.rate
    const arp = buildStarterFrame('arp', 0);
    const arpRateMacro = getMacrosForRole('arp')[0];
    expect(arpRateMacro.strudelMethod).toBe('.arp()');
    const fastArp = arpRateMacro.setValue(arp, 2);
    expect(fastArp.arp?.rate).toBe(2);
    expect(arpRateMacro.getValue(fastArp)).toBe(2);

    // Sampler Chop macro drives frame.sampler.sliceCount
    const sampler = buildStarterFrame('sampler', 0);
    const chopMacro = getMacrosForRole('sampler')[1];
    expect(chopMacro.strudelMethod).toBe('.slice()/.chop()');
    expect(chopMacro.format(16)).toBe('16 sl');
    const chopped16 = chopMacro.setValue(sampler, 16);
    expect(chopped16.sampler?.sliceCount).toBe(16);
    expect(chopMacro.getValue(chopped16)).toBe(16);

    // Sampler Crush OFF (16 -> null)
    const crushMacro = getMacrosForRole('sampler').find((m) => m.id === 'crush')!;
    const crushed = crushMacro.setValue(sampler, 6);
    expect(crushed.params.crush).toBe(6);
    const uncrushed = crushMacro.setValue(crushed, 16);
    expect(uncrushed.params.crush).toBeNull();
    expect(crushMacro.getValue(uncrushed)).toBe(16);

    // Texture Movement LFO depth 0 disables & >0 enables sine sweep clamped to 80..12000
    const texture = buildStarterFrame('texture', 0);
    const movementMacro = getMacrosForRole('texture').find((m) => m.id === 'movement')!;
    const disabled = movementMacro.setValue(texture, 0);
    expect(disabled.params.mods.lpf).toBeUndefined();
    expect(movementMacro.getValue(disabled)).toBe(0);

    const enabled = movementMacro.setValue(disabled, 0.6);
    expect(enabled.params.mods.lpf?.enabled).toBe(true);
    expect(enabled.params.mods.lpf?.wave).toBe('sine');
    expect(enabled.params.mods.lpf?.cycles).toBe(4);
    expect(enabled.params.mods.lpf!.min).toBeGreaterThanOrEqual(80);
    expect(enabled.params.mods.lpf!.max).toBeLessThanOrEqual(12000);
    expect(movementMacro.getValue(enabled)).toBeCloseTo(0.6, 1);

    // Texture Movement respects HPF filterMode (e.g. texture-riser) & preserves movementCycles
    const riser = applyPresetToFrame(
      { ...texture, texture: { filterMode: 'hpf', movementCycles: 8 } },
      'texture-riser',
    );
    const riserSlow = { ...riser, texture: { filterMode: 'hpf' as const, movementCycles: 8 } };
    const riserCleared = movementMacro.setValue(riserSlow, 0);
    expect(riserCleared.params.mods.hpf).toBeUndefined();
    const riserModulated = movementMacro.setValue(riserCleared, 0.5);
    expect(riserModulated.params.mods.hpf?.enabled).toBe(true);
    expect(riserModulated.params.mods.hpf?.wave).toBe('saw');
    expect(riserModulated.params.mods.hpf?.cycles).toBe(8);
    expect(movementMacro.getValue(riserModulated)).toBeCloseTo(0.5, 1);
  });
});

describe('strudelRuntime sound availability', () => {
  it('identifies built-in synth sounds and treats them as available', () => {
    expect(isBuiltInSynthSound('sine')).toBe(true);
    expect(isBuiltInSynthSound('supersaw')).toBe(true);
    expect(isBuiltInSynthSound('pink')).toBe(true);
    expect(isBuiltInSynthSound('amen')).toBe(false);
    expect(strudelRuntime.isSoundAvailable('sawtooth')).toBe(true);
    expect(strudelRuntime.isSoundAvailable('bd', 'RolandTR909')).toBe(true);
  });
});

describe('v2 -> v3 migration role mapping (§6.3)', () => {
  it('maps drum, scale, note, chord, custom and infers percussion/sampler/texture/pad/arp/bass', () => {
    expect(mapV2RoleToV3('drum', 'Drums', 'bd').role).toBe('drums');
    expect(mapV2RoleToV3('drum', 'Percussion', 'rim').role).toBe('percussion');
    expect(mapV2RoleToV3('drum', 'Amen Break', 'amen').role).toBe('sampler');
    expect(mapV2RoleToV3('scale', 'Lead', 'sawtooth')).toEqual({
      role: 'lead',
      pitchInput: 'degrees',
      key: { mode: 'follow' },
    });
    expect(mapV2RoleToV3('note', 'Keys', 'piano')).toEqual({
      role: 'lead',
      pitchInput: 'notes',
      key: { mode: 'free' },
    });
    expect(mapV2RoleToV3('chord', 'Stab', 'supersaw')).toEqual({
      role: 'chords',
      pitchInput: 'chords',
      key: { mode: 'follow' },
    });
    expect(mapV2RoleToV3('chord', 'Lush Pad', 'supersaw').role).toBe('pad');
    expect(mapV2RoleToV3('chord', 'Fast Arp', 'triangle').role).toBe('arp');
    expect(mapV2RoleToV3('note', 'Wind Atmos', 'pink').role).toBe('texture');
    expect(mapV2RoleToV3('scale', 'Sub Bass', 'moog').role).toBe('bass');
    expect(mapV2RoleToV3('custom', 'Raw', 'white').role).toBe('custom');
  });
});
