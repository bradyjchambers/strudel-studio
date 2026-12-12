import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DIRT_SAMPLES, DRUM_BANKS, DRUM_HITS, createDefaultParams, createDefaultTransforms } from '../../data/soundCatalog';
import { CURATED_SOUND_TAGS } from '../../data/soundTags';
import type { Frame, Role } from '../../types/studio';
import {
  buildSoundIndex,
  filterAndGroupSounds,
  getBestFitRoleForSound,
  getSoundTierForRole,
  isFrameSourceOffRole,
} from '../soundIndex';

function makeTestFrame(overrides: Partial<Frame> & { role: Role }): Frame {
  return {
    id: 'fr_test',
    name: 'Test Frame',
    color: 'var(--role-drums)',
    muted: false,
    solo: false,
    source: { sound: 'bd', bank: '' },
    params: createDefaultParams({ sound: 'bd', bank: '' }),
    transforms: createDefaultTransforms(),
    pitchInput: 'none',
    key: { mode: 'free' },
    octave: 3,
    rawMini: '',
    useRawMini: false,
    customCode: '',
    ...overrides,
  };
}

/** Realistic Spike S4 lowercased soundMap fixture (subset + representative entries). */
function makeRealisticSoundMap(): Record<string, unknown> {
  return {
    // Built-in synths/noises registered in soundMap
    sine: { data: { type: 'synth' } },
    triangle: { data: { type: 'synth' } },
    sawtooth: { data: { type: 'synth' } },
    square: { data: { type: 'synth' } },
    supersaw: { data: { type: 'synth' } },
    pulse: { data: { type: 'synth' } },
    goabd: { data: { type: 'synth' } },
    sbd: { data: { type: 'synth' } },
    bytebeat: { data: { type: 'synth' } },
    zzfx: { data: { type: 'synth' } },
    z_sine: { data: { type: 'synth' } },
    z_sawtooth: { data: { type: 'synth' } },
    z_triangle: { data: { type: 'synth' } },
    z_square: { data: { type: 'synth' } },
    z_tan: { data: { type: 'synth' } },
    z_noise: { data: { type: 'synth' } },
    white: { data: { type: 'synth' } },
    pink: { data: { type: 'synth' } },
    brown: { data: { type: 'synth' } },
    crackle: { data: { type: 'synth' } },

    // tidal-drum-machines (lowercased <bank>_<hit>)
    rolandtr909_bd: { data: { type: 'sample', samples: ['bd1.wav', 'bd2.wav'] } },
    rolandtr909_sd: { data: { type: 'sample', samples: ['sd1.wav'] } },
    rolandtr909_cp: { data: { type: 'sample', samples: ['cp1.wav'] } },
    rolandtr909_hh: { data: { type: 'sample', samples: ['hh1.wav'] } },
    rolandtr909_oh: { data: { type: 'sample', samples: ['oh1.wav'] } },
    rolandtr909_rd: { data: { type: 'sample', samples: ['rd1.wav'] } },
    rolandtr909_cr: { data: { type: 'sample', samples: ['cr1.wav'] } },
    rolandtr909_rim: { data: { type: 'sample', samples: ['rim1.wav'] } },
    rolandtr808_bd: { data: { type: 'sample', samples: ['bd808.wav'] } },
    rolandtr808_cb: { data: { type: 'sample', samples: ['cb808.wav'] } },
    rolandtr808_lt: { data: { type: 'sample', samples: ['lt808.wav'] } },
    rolandtr707_sd: { data: { type: 'sample', samples: ['sd707.wav'] } },
    oberheimdmx_bd: { data: { type: 'sample', samples: ['dmx_bd.wav'] } },
    rolandcompurhythm78_perc: { data: { type: 'sample', samples: ['cr78_perc.wav'] } },
    ajkpercusyn_mt: { data: { type: 'sample', samples: ['mt.wav'] } },
    linndrum_shaker: { data: { type: 'sample', samples: ['shaker.wav'] } },

    // EmuSP12 unprefixed hits
    bd: { data: { type: 'sample', samples: new Array(14).fill('bd.wav') } },
    sd: { data: { type: 'sample', samples: new Array(21).fill('sd.wav') } },
    misc: { data: { type: 'sample', samples: new Array(7).fill('misc.wav') } },

    // Live Dirt-Samples + piano
    piano: { data: { type: 'sample', samples: new Array(29).fill('p.wav') } },
    casio: { data: { type: 'sample', samples: ['c1.wav', 'c2.wav', 'c3.wav'] } },
    east: { data: { type: 'sample', samples: ['e1.wav'] } },
    jazz: { data: { type: 'sample', samples: ['j1.wav'] } },
    metal: { data: { type: 'sample', samples: ['m1.wav'] } },
    space: { data: { type: 'sample', samples: ['s1.wav'] } },
    wind: { data: { type: 'sample', samples: ['w1.wav'] } },
    crow: { data: { type: 'sample', samples: ['cr1.wav'] } },
    insect: { data: { type: 'sample', samples: ['i1.wav'] } },
    numbers: { data: { type: 'sample', samples: ['n1.wav'] } },
  };
}

describe('soundIndex — §6.6 auto-tagging rules', () => {
  it('tags synth oscillators as best for melodic/harmonic roles and compatible elsewhere', () => {
    const index = buildSoundIndex({
      rawSoundMap: makeRealisticSoundMap(),
      sampleStatus: 'ready',
      curatedTags: {},
    });

    const synthIds = [
      'sine',
      'triangle',
      'sawtooth',
      'square',
      'supersaw',
      'pulse',
      'z_sine',
      'z_sawtooth',
      'z_triangle',
      'z_square',
      'z_tan',
      'sbd',
      'bytebeat',
      'zzfx',
    ];

    for (const id of synthIds) {
      const item = index.byKey.get(`synth:${id}`);
      expect(item, `expected synth:${id}`).toBeDefined();
      expect(item!.section).toBe('synths');
      for (const bestRole of ['bass', 'lead', 'chords', 'pad', 'arp'] as const) {
        expect(getSoundTierForRole(item!, bestRole)).toBe('best');
      }
      for (const compatRole of ['drums', 'percussion', 'sampler', 'texture'] as const) {
        expect(getSoundTierForRole(item!, compatRole)).toBe('compatible');
      }
    }
  });

  it('tags noise generators as best for texture and compatible for drums/percussion', () => {
    const index = buildSoundIndex({
      rawSoundMap: makeRealisticSoundMap(),
      sampleStatus: 'ready',
      curatedTags: {},
    });

    for (const id of ['white', 'pink', 'brown', 'crackle', 'z_noise']) {
      const item = index.byKey.get(`noise:${id}`);
      expect(item, `expected noise:${id}`).toBeDefined();
      expect(item!.section).toBe('noise');
      expect(getSoundTierForRole(item!, 'texture')).toBe('best');
      expect(getSoundTierForRole(item!, 'drums')).toBe('compatible');
      expect(getSoundTierForRole(item!, 'percussion')).toBe('compatible');
      expect(getSoundTierForRole(item!, 'bass')).toBe('other');
      expect(getSoundTierForRole(item!, 'lead')).toBe('other');
    }
  });

  it('tags drum machine kits and hits accurately, including 808/707/DMX/Compurhythm/Percusyn percussion kits', () => {
    const index = buildSoundIndex({
      rawSoundMap: makeRealisticSoundMap(),
      sampleStatus: 'ready',
      curatedTags: {},
    });

    const tr909 = index.byKey.get('kit:rolandtr909')!;
    expect(tr909.section).toBe('kits');
    expect(tr909.id).toBe('RolandTR909');
    expect(tr909.bestRoles).toEqual(['drums']);
    expect(getSoundTierForRole(tr909, 'drums')).toBe('best');
    expect(getSoundTierForRole(tr909, 'percussion')).toBe('compatible');

    for (const percKitKey of [
      'kit:rolandtr808',
      'kit:rolandtr707',
      'kit:oberheimdmx',
      'kit:rolandcompurhythm78',
      'kit:ajkpercusyn',
    ]) {
      const kit = index.byKey.get(percKitKey)!;
      expect(kit, `expected ${percKitKey}`).toBeDefined();
      expect(getSoundTierForRole(kit, 'drums')).toBe('best');
      expect(getSoundTierForRole(kit, 'percussion')).toBe('best');
    }

    for (const hitId of ['bd', 'sd', 'cp', 'hh', 'oh', 'rd', 'cr']) {
      const hit = index.byKey.get(`hit:${hitId}`)!;
      expect(getSoundTierForRole(hit, 'drums')).toBe('best');
      expect(getSoundTierForRole(hit, 'percussion')).not.toBe('best');
    }

    for (const percHitId of ['lt', 'mt', 'cb', 'rim', 'perc', 'shaker', 'misc']) {
      const hit = index.byKey.get(`hit:${percHitId}`)!;
      expect(getSoundTierForRole(hit, 'drums')).toBe('best');
      expect(getSoundTierForRole(hit, 'percussion')).toBe('best');
    }
  });

  it('applies name keyword rules for samples and avoids false bell match on cowbell', () => {
    const index = buildSoundIndex({
      sampleStatus: 'ready',
      curatedTags: {},
      rawSoundMap: {
        moog: { data: { type: 'sample', samples: ['m1.wav'] } },
        warmpad: { data: { type: 'sample', samples: ['w1.wav'] } },
        piano: { data: { type: 'sample', samples: ['p1.wav'] } },
        pluckbell: { data: { type: 'sample', samples: ['pb1.wav'] } },
        amen: { data: { type: 'sample', samples: ['a1.wav'] } },
        kickloop: { data: { type: 'sample', samples: ['k1.wav'] } },
        cowbell: { data: { type: 'sample', samples: ['c1.wav'] } },
        space: { data: { type: 'sample', samples: ['s1.wav'] } },
        zxq999: { data: { type: 'sample', samples: ['u1.wav'] } },
      },
    });

    expect(index.byKey.get('sample:moog')!.bestRoles).toContain('bass');
    expect(index.byKey.get('sample:warmpad')!.bestRoles).toContain('pad');
    expect(index.byKey.get('sample:piano')!.bestRoles).toContain('chords');
    expect(index.byKey.get('sample:pluckbell')!.bestRoles).toEqual(
      expect.arrayContaining(['lead', 'arp']),
    );
    expect(index.byKey.get('sample:amen')!.bestRoles).toContain('sampler');
    expect(index.byKey.get('sample:kickloop')!.bestRoles).toEqual(
      expect.arrayContaining(['sampler', 'drums']),
    );

    const cowbell = index.byKey.get('sample:cowbell')!;
    expect(cowbell.bestRoles).toContain('percussion');
    expect(cowbell.bestRoles).not.toContain('lead');
    expect(cowbell.bestRoles).not.toContain('arp');

    expect(index.byKey.get('sample:space')!.bestRoles).toContain('texture');

    // Unknown sound -> uncategorized (`Other`)
    const unknown = index.byKey.get('sample:zxq999')!;
    expect(unknown.bestRoles).toEqual([]);
    expect(unknown.compatibleRoles).toEqual([]);
    expect(getSoundTierForRole(unknown, 'bass')).toBe('other');
    expect(getSoundTierForRole(unknown, 'drums')).toBe('other');
  });

  it('gives curated overrides precedence over auto-tagging rules', () => {
    const index = buildSoundIndex({
      sampleStatus: 'ready',
      rawSoundMap: makeRealisticSoundMap(),
      curatedTags: {
        ...CURATED_SOUND_TAGS,
        piano: {
          label: 'Custom Grand',
          bestRoles: ['pad'],
          compatibleRoles: ['chords'],
          tags: ['custom-tag'],
        },
      },
    });

    const piano = index.byKey.get('sample:piano')!;
    expect(piano.label).toBe('Custom Grand');
    expect(piano.bestRoles).toEqual(['pad']);
    expect(piano.compatibleRoles).toEqual(['chords']);
    expect(piano.tags).toContain('custom-tag');
    expect(getSoundTierForRole(piano, 'pad')).toBe('best');
    expect(getSoundTierForRole(piano, 'chords')).toBe('compatible');
    expect(getSoundTierForRole(piano, 'drums')).toBe('other');

    // Real CURATED_SOUND_TAGS overrides work too (e.g. kit:korgm1 adds 'chords' to bestRoles)
    const liveIndex = buildSoundIndex({
      sampleStatus: 'ready',
      rawSoundMap: { korgm1_bd: { data: { type: 'sample', samples: ['bd.wav'] } } },
      curatedTags: CURATED_SOUND_TAGS,
    });
    const m1 = liveIndex.byKey.get('kit:korgm1')!;
    expect(getSoundTierForRole(m1, 'chords')).toBe('best');
    expect(getSoundTierForRole(m1, 'drums')).toBe('best');
  });
});

describe('soundIndex — G11 validation & state transitions', () => {
  it('excludes dead catalog samples when sampleStatus === "ready" and rawSoundMap has keys', () => {
    const index = buildSoundIndex({
      sampleStatus: 'ready',
      rawSoundMap: makeRealisticSoundMap(),
    });

    // Live entries present
    expect(index.byKey.has('sample:piano')).toBe(true);
    expect(index.byKey.has('sample:casio')).toBe(true);
    expect(index.byKey.has('kit:rolandtr909')).toBe(true);
    expect(index.byKey.has('hit:bd')).toBe(true);

    // Dead Dirt-Samples from soundCatalog.ts are absent (G11)
    for (const deadId of ['amen', 'breaks125', 'moog', 'bass', 'pluck', 'stab', 'vox', 'glitch']) {
      expect(index.byKey.has(`sample:${deadId}`), `dead sample ${deadId} should be excluded`).toBe(
        false,
      );
    }

    // EmuSP12 unprefixed hits merge into `hits` without creating duplicate `sample:bd`
    expect(index.byKey.has('sample:bd')).toBe(false);
    expect(index.byKey.get('hit:bd')?.variantCount).toBeGreaterThanOrEqual(14);
  });

  it('seeds built-ins + DRUM_BANKS + DRUM_HITS + DIRT_SAMPLES when idle or loading', () => {
    for (const status of ['idle', 'loading'] as const) {
      const index = buildSoundIndex({ sampleStatus: status, rawSoundMap: {} });
      expect(index.byKey.has('synth:supersaw')).toBe(true);
      expect(index.byKey.has('noise:white')).toBe(true);
      for (const bank of DRUM_BANKS) {
        if (!bank.id) continue;
        expect(index.byKey.has(`kit:${bank.id.toLowerCase()}`)).toBe(true);
      }
      for (const hit of DRUM_HITS) {
        expect(index.byKey.has(`hit:${hit.id.toLowerCase()}`)).toBe(true);
      }
      for (const sample of DIRT_SAMPLES) {
        expect(index.byKey.has(`sample:${sample.id.toLowerCase()}`)).toBe(true);
      }
      // Empty Dirt Default bank (`id: ''`) is never indexed as a kit
      expect(index.byKey.has('kit:')).toBe(false);
    }
  });

  it('includes only available built-ins by default when offline-synths-only (and marks unavailable if requested)', () => {
    const defaultOffline = buildSoundIndex({
      sampleStatus: 'offline-synths-only',
      rawSoundMap: {},
    });
    expect(defaultOffline.items.length).toBeGreaterThan(0);
    expect(defaultOffline.items.every((item) => item.isBuiltIn && item.available)).toBe(true);
    expect(defaultOffline.byKey.has('kit:rolandtr909')).toBe(false);

    const markedOffline = buildSoundIndex({
      sampleStatus: 'offline-synths-only',
      rawSoundMap: {},
      includeUnavailable: true,
    });
    expect(markedOffline.byKey.get('kit:rolandtr909')?.available).toBe(false);
    expect(markedOffline.byKey.get('synth:sine')?.available).toBe(true);
  });
});

describe('soundIndex — role helpers, off-role detection, and filtering', () => {
  it('recomputes tiers live by role and resolves best-fit role for Add Frame drops', () => {
    const index = buildSoundIndex({
      sampleStatus: 'ready',
      rawSoundMap: makeRealisticSoundMap(),
      curatedTags: CURATED_SOUND_TAGS,
    });

    const piano = index.byKey.get('sample:piano')!;
    expect(getSoundTierForRole(piano, 'chords')).toBe('best');
    expect(getSoundTierForRole(piano, 'arp')).toBe('compatible');
    expect(getSoundTierForRole(piano, 'drums')).toBe('other');
    expect(getBestFitRoleForSound(piano)).toBe('chords');

    const unknownIdx = buildSoundIndex({
      sampleStatus: 'ready',
      rawSoundMap: { weirdsound: { data: { type: 'sample', samples: ['w.wav'] } } },
      curatedTags: {},
    });
    expect(getBestFitRoleForSound(unknownIdx.byKey.get('sample:weirdsound')!)).toBe('sampler');
  });

  it('detects off-role frame sources cleanly while ignoring custom role and missing sources', () => {
    const index = buildSoundIndex({
      sampleStatus: 'ready',
      rawSoundMap: makeRealisticSoundMap(),
      curatedTags: CURATED_SOUND_TAGS,
    });

    // Lane role checks bank first when set
    const drumsWith909 = makeTestFrame({
      role: 'drums',
      source: { sound: 'bd', bank: 'RolandTR909' },
    });
    expect(isFrameSourceOffRole(drumsWith909, index)).toBe(false);

    // Lane role without bank falls back to source.sound
    const drumsWithPiano = makeTestFrame({
      role: 'drums',
      source: { sound: 'piano', bank: '' },
      params: createDefaultParams({ sound: 'piano', bank: '' }),
    });
    expect(isFrameSourceOffRole(drumsWithPiano, index)).toBe(true);

    // Non-lane role checks source.sound
    const bassWithWhiteNoise = makeTestFrame({
      role: 'bass',
      source: { sound: 'white' },
      params: createDefaultParams({ sound: 'white', bank: '' }),
    });
    expect(isFrameSourceOffRole(bassWithWhiteNoise, index)).toBe(true);

    const bassWithSine = makeTestFrame({
      role: 'bass',
      source: { sound: 'sine' },
      params: createDefaultParams({ sound: 'sine', bank: '' }),
    });
    expect(isFrameSourceOffRole(bassWithSine, index)).toBe(false);

    // Custom role is never off-role
    const customFrame = makeTestFrame({
      role: 'custom',
      source: { sound: 'white' },
    });
    expect(isFrameSourceOffRole(customFrame, index)).toBe(false);

    // Unknown/unindexed source returns false
    const missingSource = makeTestFrame({
      role: 'bass',
      source: { sound: 'nonexistent_sound' },
    });
    expect(isFrameSourceOffRole(missingSource, index)).toBe(false);
  });

  it('filters by query, sections, favorites, and switches between tiered and alphabetical sorting', () => {
    const index = buildSoundIndex({
      sampleStatus: 'ready',
      rawSoundMap: makeRealisticSoundMap(),
      curatedTags: CURATED_SOUND_TAGS,
    });

    // Tiered sorting for bass: best first, then compatible, then other
    const bassView = filterAndGroupSounds(index, { role: 'bass' });
    const tiers = bassView.items.map((item) => getSoundTierForRole(item, 'bass'));
    const firstCompatIdx = tiers.indexOf('compatible');
    const firstOtherIdx = tiers.indexOf('other');
    expect(tiers[0]).toBe('best');
    if (firstCompatIdx !== -1 && firstOtherIdx !== -1) {
      expect(firstCompatIdx).toBeLessThan(firstOtherIdx);
    }
    expect(bassView.byTier.map((g) => g.tier)).toEqual(['best', 'compatible', 'other']);

    // Show all -> strictly alphabetical flat
    const flatView = filterAndGroupSounds(index, { role: 'bass', showAll: true });
    const labels = flatView.items.map((i) => i.label);
    const sortedLabels = [...labels].sort((a, b) => a.localeCompare(b));
    expect(labels).toEqual(sortedLabels);

    // Query + favorites + section filter
    const search909 = filterAndGroupSounds(index, {
      role: 'drums',
      query: '909',
      favoriteKeys: new Set(['kit:rolandtr909']),
    });
    expect(search909.items.map((i) => i.key)).toEqual(['kit:rolandtr909']);
    expect(search909.favorites.map((i) => i.key)).toEqual(['kit:rolandtr909']);

    const kitsOnly = filterAndGroupSounds(index, {
      role: 'drums',
      sections: ['kits'],
    });
    expect(kitsOnly.items.every((i) => i.section === 'kits')).toBe(true);
    expect(kitsOnly.bySection.map((s) => s.section)).toEqual(['kits']);
  });
});

describe('strudelRuntime — pack progress, preloadSampleManifests, and getLiveSoundMapSnapshot (G14)', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it('tracks incremental pack progress, shares preloading with prebake, and returns safe snapshots', async () => {
    const liveMap: Record<string, unknown> = {};
    const deferreds: Array<{ resolve: () => void; reject: (err: unknown) => void }> = [];

    const samplesMock = vi.fn(() => {
      return new Promise<void>((resolve, reject) => {
        deferreds.push({ resolve, reject });
      });
    });

    const initStrudelMock = vi.fn(async (opts?: { prebake?: () => Promise<void> | void }) => {
      if (opts?.prebake) await opts.prebake();
      return {
        scheduler: { now: () => 0, getTime: () => 0, cps: 0.5 },
        evaluate: vi.fn(),
        stop: vi.fn(),
        setPattern: vi.fn(),
      };
    });

    vi.doMock('@strudel/web', () => ({
      evaluate: vi.fn(),
      getAudioContext: vi.fn(),
      getSuperdoughAudioController: vi.fn(() => null),
      hush: vi.fn(),
      initAudio: vi.fn(async () => {}),
      initStrudel: initStrudelMock,
      samples: samplesMock,
      setSuperdoughAudioController: vi.fn(),
      soundMap: { get: () => liveMap },
      superdough: vi.fn(),
    }));

    // Stub minimal AudioContext/document globals for ensureInitialized test
    (globalThis as unknown as { AudioContext: unknown }).AudioContext = class {
      state = 'running';
      destination = { channelCount: 2, maxChannelCount: 2 };
      resume = vi.fn(async () => {});
    };

    const runtimeMod = await import('../strudelRuntime');
    const { strudelRuntime, getLiveSoundMapSnapshot } = runtimeMod;

    expect(getLiveSoundMapSnapshot()).toEqual({});
    expect(strudelRuntime.getStatus().totalPackCount).toBe(4);
    expect(strudelRuntime.getStatus().loadedPackCount).toBe(0);

    const seenStatuses: Array<{
      sampleStatus: string;
      loadedPackCount: number;
      soundMapVersion: number;
    }> = [];
    const unsub = strudelRuntime.subscribe((s) => {
      seenStatuses.push({
        sampleStatus: s.sampleStatus,
        loadedPackCount: s.loadedPackCount,
        soundMapVersion: s.soundMapVersion,
      });
    });

    // Preload without AudioContext
    const p1 = strudelRuntime.preloadSampleManifests();
    const p2 = strudelRuntime.preloadSampleManifests();
    expect(p1).toBe(p2);
    expect(samplesMock).toHaveBeenCalledTimes(4);
    expect(strudelRuntime.getStatus().sampleStatus).toBe('loading');

    // Settle packs 1..4 incrementally
    liveMap.rolandtr909_bd = { data: { type: 'sample', samples: ['bd.wav'] } };
    deferreds[0].resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(strudelRuntime.getStatus().loadedPackCount).toBe(1);
    expect(strudelRuntime.getStatus().soundMapVersion).toBe(1);
    expect(getLiveSoundMapSnapshot()).toHaveProperty('rolandtr909_bd');

    liveMap.piano = { data: { type: 'sample', samples: ['p.wav'] } };
    deferreds[1].resolve();
    deferreds[2].resolve();
    deferreds[3].resolve();
    await p1;

    const readyStatus = strudelRuntime.getStatus();
    expect(readyStatus.sampleStatus).toBe('ready');
    expect(readyStatus.loadedPackCount).toBe(4);
    expect(readyStatus.soundMapVersion).toBe(4);
    expect(seenStatuses.some((s) => s.loadedPackCount === 1)).toBe(true);
    expect(seenStatuses.some((s) => s.loadedPackCount === 4 && s.sampleStatus === 'ready')).toBe(
      true,
    );

    // Calling ensureInitialized afterwards reuses preloaded manifests (no extra samples() calls)
    await strudelRuntime.ensureInitialized();
    expect(samplesMock).toHaveBeenCalledTimes(4);
    expect(strudelRuntime.getStatus().sampleStatus).toBe('ready');

    unsub();
  });

  it('transitions to offline-synths-only if all 4 manifests fail and guards soundMap errors', async () => {
    vi.doMock('@strudel/web', () => ({
      evaluate: vi.fn(),
      getAudioContext: vi.fn(),
      getSuperdoughAudioController: vi.fn(() => null),
      hush: vi.fn(),
      initAudio: vi.fn(async () => {}),
      initStrudel: vi.fn(),
      samples: vi.fn(async () => {
        throw new Error('network error');
      }),
      setSuperdoughAudioController: vi.fn(),
      soundMap: {
        get: () => {
          throw new Error('not ready');
        },
      },
      superdough: vi.fn(),
    }));

    const { strudelRuntime, getLiveSoundMapSnapshot } = await import('../strudelRuntime');

    expect(getLiveSoundMapSnapshot()).toEqual({});
    await strudelRuntime.preloadSampleManifests();
    const status = strudelRuntime.getStatus();
    expect(status.sampleStatus).toBe('offline-synths-only');
    expect(status.loadedPackCount).toBe(0);
  });
});
