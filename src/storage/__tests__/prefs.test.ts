import { describe, expect, it } from 'vitest';
import { DEFAULT_PALETTE, type StudioPalette } from '../../theme/palette';
import {
  DEFAULT_PREFS,
  PANEL_LIMITS,
  PREFS_STORAGE_KEY,
  loadPrefs,
  resetPrefs,
  savePrefs,
  updatePrefs,
  type PrefsStorage,
  type StudioPrefs,
} from '../prefs';

function createMemoryStorage(initial: Record<string, string> = {}): PrefsStorage & {
  store: Map<string, string>;
} {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    store,
    getItem(key: string): string | null {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    setItem(key: string, value: string): void {
      store.set(key, value);
    },
    removeItem(key: string): void {
      store.delete(key);
    },
  };
}

describe('prefs storage', () => {
  it('exposes frozen DEFAULT_PREFS and PANEL_LIMITS and returns fresh clones when missing or in Node without DOM', () => {
    expect(PREFS_STORAGE_KEY).toBe('strudel_studio_prefs_v1');
    expect(PANEL_LIMITS).toEqual({
      browser: { min: 220, max: 420, default: 280 },
      code: { min: 280, max: 560, default: 360 },
      rack: { min: 160, max: 420, default: 260 },
    });
    expect(Object.isFrozen(PANEL_LIMITS)).toBe(true);
    expect(DEFAULT_PREFS).toEqual({
      version: 1,
      panels: {
        browserOpen: true,
        codeOpen: false,
        rackOpen: true,
        stepEditorOpen: true,
        browserWidth: 280,
        codeWidth: 360,
        rackHeight: 260,
      },
      favorites: [],
      input: {
        latencyMs: 150,
        recordMode: 'fillRests',
        countIn: false,
      },
    });
    expect(Object.isFrozen(DEFAULT_PREFS)).toBe(true);

    const first = loadPrefs();
    const second = loadPrefs(createMemoryStorage());
    expect(first).toEqual(DEFAULT_PREFS);
    expect(second).toEqual(DEFAULT_PREFS);
    expect(first).not.toBe(DEFAULT_PREFS);
    expect(first).not.toBe(second);

    first.panels.browserOpen = false;
    first.favorites.push('bd');
    first.input.latencyMs = 200;
    expect(loadPrefs()).toEqual(DEFAULT_PREFS);
  });

  it('round-trips valid preferences through savePrefs and loadPrefs', () => {
    const storage = createMemoryStorage();
    const prefs: StudioPrefs = {
      version: 1,
      panels: {
        browserOpen: false,
        codeOpen: true,
        rackOpen: false,
        stepEditorOpen: false,
        browserWidth: 280,
        codeWidth: 420,
        rackHeight: 240,
      },
      favorites: ['bd', 'piano', 'acid303'],
      input: {
        latencyMs: -40,
        recordMode: 'overdub',
        countIn: true,
        midiDeviceId: 'midi-1',
      },
    };

    savePrefs(prefs, storage);
    expect(storage.store.has(PREFS_STORAGE_KEY)).toBe(true);

    const loaded = loadPrefs(storage);
    expect(loaded).toEqual(prefs);
    expect(loaded).not.toBe(prefs);
  });

  it('applies partial updates while preserving sibling fields', () => {
    const storage = createMemoryStorage();
    savePrefs(
      {
        version: 1,
        panels: {
          browserOpen: true,
          codeOpen: false,
          rackOpen: true,
          stepEditorOpen: true,
          browserWidth: 300,
          codeWidth: 400,
        },
        favorites: ['bd', 'sd'],
        input: {
          latencyMs: 120,
          recordMode: 'replace',
          countIn: true,
          midiDeviceId: 'dev-1',
        },
      },
      storage
    );

    const afterPanelPatch = updatePrefs(
      {
        panels: {
          browserOpen: false,
          stepEditorOpen: false,
          rackHeight: 210,
        },
      },
      storage
    );
    expect(afterPanelPatch).toEqual({
      version: 1,
      panels: {
        browserOpen: false,
        codeOpen: false,
        rackOpen: true,
        stepEditorOpen: false,
        browserWidth: 300,
        codeWidth: 400,
        rackHeight: 210,
      },
      favorites: ['bd', 'sd'],
      input: {
        latencyMs: 120,
        recordMode: 'replace',
        countIn: true,
        midiDeviceId: 'dev-1',
      },
    });

    const afterInputAndFavoritesPatch = updatePrefs(
      {
        favorites: ['hh', 'hh', 'cp'],
        input: {
          latencyMs: 90,
          midiDeviceId: undefined,
        },
      },
      storage
    );
    expect(afterInputAndFavoritesPatch).toEqual({
      version: 1,
      panels: {
        browserOpen: false,
        codeOpen: false,
        rackOpen: true,
        stepEditorOpen: false,
        browserWidth: 300,
        codeWidth: 400,
        rackHeight: 210,
      },
      favorites: ['hh', 'cp'],
      input: {
        latencyMs: 90,
        recordMode: 'replace',
        countIn: true,
      },
    });
    expect('midiDeviceId' in afterInputAndFavoritesPatch.input).toBe(false);
    expect(loadPrefs(storage)).toEqual(afterInputAndFavoritesPatch);
  });

  it('falls back to fresh defaults on corrupt JSON or non-object root values', () => {
    for (const raw of ['{bad json', 'null', '[]', '42', '"hello"', 'true']) {
      const storage = createMemoryStorage({ [PREFS_STORAGE_KEY]: raw });
      const loaded = loadPrefs(storage);
      expect(loaded).toEqual(DEFAULT_PREFS);
      expect(loaded).not.toBe(DEFAULT_PREFS);
    }
  });

  it('sanitizes invalid field types, clamps panel dimensions and latencyMs, and deduplicates favorites', () => {
    const storage = createMemoryStorage({
      [PREFS_STORAGE_KEY]: JSON.stringify({
        version: 99,
        panels: {
          browserOpen: 'no',
          codeOpen: true,
          rackOpen: 0,
          stepEditorOpen: 'invalid',
          browserWidth: -100,
          codeWidth: 900,
          rackHeight: 185,
        },
        favorites: ['bd', '', '   ', 123, null, 'bd', 'piano', 'sd', 'piano'],
        input: {
          latencyMs: 999,
          recordMode: 'invalid-mode',
          countIn: 'yes',
          midiDeviceId: '',
        },
      }),
    });

    const loaded = loadPrefs(storage);
    expect(loaded).toEqual({
      version: 1,
      panels: {
        browserOpen: true,
        codeOpen: true,
        rackOpen: true,
        stepEditorOpen: true,
        browserWidth: PANEL_LIMITS.browser.min,
        codeWidth: PANEL_LIMITS.code.max,
        rackHeight: 185,
      },
      favorites: ['bd', 'piano', 'sd'],
      input: {
        latencyMs: 400,
        recordMode: 'fillRests',
        countIn: false,
      },
    });
    expect('midiDeviceId' in loaded.input).toBe(false);

    // Clamp upper browserWidth, lower codeWidth, lower/upper rackHeight, and boolean stepEditorOpen
    const storageClamps = createMemoryStorage({
      [PREFS_STORAGE_KEY]: JSON.stringify({
        panels: {
          stepEditorOpen: false,
          browserWidth: 999,
          codeWidth: 100,
          rackHeight: 50,
        },
        input: { latencyMs: -500, recordMode: 'overdub', countIn: true, midiDeviceId: 'usb-0' },
      }),
    });
    const clamped = loadPrefs(storageClamps);
    expect(clamped.panels).toEqual({
      browserOpen: true,
      codeOpen: false,
      rackOpen: true,
      stepEditorOpen: false,
      browserWidth: PANEL_LIMITS.browser.max,
      codeWidth: PANEL_LIMITS.code.min,
      rackHeight: PANEL_LIMITS.rack.min,
    });
    expect(clamped.input).toEqual({
      latencyMs: -200,
      recordMode: 'overdub',
      countIn: true,
      midiDeviceId: 'usb-0',
    });

    const storageHighRack = createMemoryStorage({
      [PREFS_STORAGE_KEY]: JSON.stringify({
        panels: { rackHeight: 1000 },
      }),
    });
    expect(loadPrefs(storageHighRack).panels.rackHeight).toBe(PANEL_LIMITS.rack.max);

    const storageInvalidNumber = createMemoryStorage({
      [PREFS_STORAGE_KEY]: JSON.stringify({
        panels: { browserWidth: 'wide', codeWidth: null, rackHeight: 'tall' },
        favorites: 'not-an-array',
        input: { latencyMs: null },
      }),
    });
    expect(loadPrefs(storageInvalidNumber)).toEqual(DEFAULT_PREFS);

    const negZero = updatePrefs({ input: { latencyMs: -0 } }, createMemoryStorage());
    expect(Object.is(negZero.input.latencyMs, 0)).toBe(true);
  });

  it('resets persisted preferences and returns a fresh default copy', () => {
    const storage = createMemoryStorage();
    updatePrefs({ panels: { browserOpen: false }, favorites: ['bd'] }, storage);
    expect(storage.store.has(PREFS_STORAGE_KEY)).toBe(true);

    const reset = resetPrefs(storage);
    expect(reset).toEqual(DEFAULT_PREFS);
    expect(reset).not.toBe(DEFAULT_PREFS);
    expect(storage.store.has(PREFS_STORAGE_KEY)).toBe(false);
    expect(loadPrefs(storage)).toEqual(DEFAULT_PREFS);
  });

  it('handles storage implementations that throw on read, write, or remove', () => {
    const throwingStorage: PrefsStorage = {
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('QuotaExceededError');
      },
      removeItem() {
        throw new Error('SecurityError');
      },
    };

    expect(loadPrefs(throwingStorage)).toEqual(DEFAULT_PREFS);
    expect(() => savePrefs(DEFAULT_PREFS, throwingStorage)).not.toThrow();
    expect(
      updatePrefs(
        {
          panels: { codeOpen: false },
          favorites: ['bd'],
          input: { latencyMs: 50 },
        },
        throwingStorage
      )
    ).toEqual({
      version: 1,
      panels: {
        browserOpen: true,
        codeOpen: false,
        rackOpen: true,
        stepEditorOpen: true,
        browserWidth: 280,
        codeWidth: 360,
        rackHeight: 260,
      },
      favorites: ['bd'],
      input: {
        latencyMs: 50,
        recordMode: 'fillRests',
        countIn: false,
      },
    });
    expect(resetPrefs(throwingStorage)).toEqual(DEFAULT_PREFS);
  });

  it('persists, sanitizes, updates, and clears optional themePalette', () => {
    const storage = createMemoryStorage();
    const customPalette: StudioPalette = {
      primary: '#F97316',
      secondary: '#fde047',
      tertiary: '#a7f3d0',
      quaternary: '#38bdf8',
      quinary: '#f8fafc',
    };

    const updated = updatePrefs({ themePalette: customPalette }, storage);
    expect(updated.themePalette).toEqual({
      primary: '#f97316',
      secondary: '#fde047',
      tertiary: '#a7f3d0',
      quaternary: '#38bdf8',
      quinary: '#f8fafc',
    });
    expect(loadPrefs(storage).themePalette).toEqual(updated.themePalette);

    // Preserves themePalette across unrelated updates
    const afterPanelPatch = updatePrefs({ panels: { codeOpen: true } }, storage);
    expect(afterPanelPatch.themePalette).toEqual(updated.themePalette);

    // Sanitizes corrupt/partial themePalette entries from storage
    const corruptStorage = createMemoryStorage({
      [PREFS_STORAGE_KEY]: JSON.stringify({
        themePalette: {
          primary: '#123',
          secondary: 'not-a-hex',
          tertiary: 42,
        },
      }),
    });
    expect(loadPrefs(corruptStorage).themePalette).toEqual({
      ...DEFAULT_PALETTE,
      primary: '#112233',
    });

    // Non-object themePalette is omitted cleanly
    const nonObjStorage = createMemoryStorage({
      [PREFS_STORAGE_KEY]: JSON.stringify({ themePalette: 'bad' }),
    });
    expect(loadPrefs(nonObjStorage).themePalette).toBeUndefined();

    // Clearing via null removes themePalette
    const cleared = updatePrefs({ themePalette: null }, storage);
    expect(cleared.themePalette).toBeUndefined();
    expect('themePalette' in cleared).toBe(false);
    expect(loadPrefs(storage).themePalette).toBeUndefined();
  });
});
