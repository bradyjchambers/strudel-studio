import { sanitizePalette, type StudioPalette } from '../theme/palette';

export const PREFS_STORAGE_KEY = 'strudel_studio_prefs_v1';

export type RecordMode = 'fillRests' | 'overdub' | 'replace';

export const PANEL_LIMITS = Object.freeze({
  browser: Object.freeze({ min: 220, max: 420, default: 280 }),
  code: Object.freeze({ min: 280, max: 560, default: 360 }),
  rack: Object.freeze({ min: 160, max: 420, default: 260 }),
});

export interface PanelPrefs {
  browserOpen: boolean;
  codeOpen: boolean;
  rackOpen: boolean;
  stepEditorOpen: boolean;
  browserWidth?: number;
  codeWidth?: number;
  rackHeight?: number;
}

export interface InputPrefs {
  latencyMs: number;
  recordMode: RecordMode;
  countIn: boolean;
  midiDeviceId?: string;
}

export interface StudioPrefs {
  version: 1;
  panels: PanelPrefs;
  favorites: string[];
  input: InputPrefs;
  themePalette?: StudioPalette;
}

export type PrefsStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface StudioPrefsPatch {
  panels?: Partial<PanelPrefs>;
  favorites?: string[];
  input?: Partial<InputPrefs>;
  themePalette?: StudioPalette | null;
}

const MIN_LATENCY_MS = -200;
const MAX_LATENCY_MS = 400;
const VALID_RECORD_MODES: ReadonlySet<RecordMode> = new Set([
  'fillRests',
  'overdub',
  'replace',
]);

export const DEFAULT_PREFS: StudioPrefs = Object.freeze({
  version: 1,
  panels: Object.freeze({
    browserOpen: true,
    codeOpen: false,
    rackOpen: true,
    stepEditorOpen: true,
    browserWidth: PANEL_LIMITS.browser.default,
    codeWidth: PANEL_LIMITS.code.default,
    rackHeight: PANEL_LIMITS.rack.default,
  }),
  favorites: Object.freeze([] as string[]) as string[],
  input: Object.freeze({
    latencyMs: 150,
    recordMode: 'fillRests' as const,
    countIn: false,
  }),
});

function resolveStorage(storage?: PrefsStorage): PrefsStorage | undefined {
  if (storage !== undefined) return storage;
  try {
    return typeof window !== 'undefined' ? window.localStorage : undefined;
  } catch {
    return undefined;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampPanelDimension(
  value: unknown,
  limits: { readonly min: number; readonly max: number; readonly default: number }
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return limits.default;
  }
  const clamped = Math.min(limits.max, Math.max(limits.min, value));
  return clamped === 0 ? 0 : clamped;
}

function isRecordMode(value: unknown): value is RecordMode {
  return typeof value === 'string' && VALID_RECORD_MODES.has(value as RecordMode);
}

function cloneDefaultPrefs(): StudioPrefs {
  return {
    version: 1,
    panels: {
      browserOpen: DEFAULT_PREFS.panels.browserOpen,
      codeOpen: DEFAULT_PREFS.panels.codeOpen,
      rackOpen: DEFAULT_PREFS.panels.rackOpen,
      stepEditorOpen: DEFAULT_PREFS.panels.stepEditorOpen,
      browserWidth: DEFAULT_PREFS.panels.browserWidth,
      codeWidth: DEFAULT_PREFS.panels.codeWidth,
      rackHeight: DEFAULT_PREFS.panels.rackHeight,
    },
    favorites: [],
    input: {
      latencyMs: DEFAULT_PREFS.input.latencyMs,
      recordMode: DEFAULT_PREFS.input.recordMode,
      countIn: DEFAULT_PREFS.input.countIn,
    },
  };
}

function sanitizePanels(raw: unknown): PanelPrefs {
  const panels: PanelPrefs = {
    browserOpen: DEFAULT_PREFS.panels.browserOpen,
    codeOpen: DEFAULT_PREFS.panels.codeOpen,
    rackOpen: DEFAULT_PREFS.panels.rackOpen,
    stepEditorOpen: DEFAULT_PREFS.panels.stepEditorOpen,
    browserWidth: PANEL_LIMITS.browser.default,
    codeWidth: PANEL_LIMITS.code.default,
    rackHeight: PANEL_LIMITS.rack.default,
  };
  if (!isPlainObject(raw)) return panels;

  if (typeof raw.browserOpen === 'boolean') panels.browserOpen = raw.browserOpen;
  if (typeof raw.codeOpen === 'boolean') panels.codeOpen = raw.codeOpen;
  if (typeof raw.rackOpen === 'boolean') panels.rackOpen = raw.rackOpen;
  if (typeof raw.stepEditorOpen === 'boolean') panels.stepEditorOpen = raw.stepEditorOpen;
  panels.browserWidth = clampPanelDimension(raw.browserWidth, PANEL_LIMITS.browser);
  panels.codeWidth = clampPanelDimension(raw.codeWidth, PANEL_LIMITS.code);
  panels.rackHeight = clampPanelDimension(raw.rackHeight, PANEL_LIMITS.rack);

  return panels;
}

function sanitizeFavorites(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || item.trim().length === 0) continue;
    if (seen.has(item)) continue;
    seen.add(item);
    result.push(item);
  }
  return result;
}

function sanitizeInput(raw: unknown): InputPrefs {
  const input: InputPrefs = {
    latencyMs: DEFAULT_PREFS.input.latencyMs,
    recordMode: DEFAULT_PREFS.input.recordMode,
    countIn: DEFAULT_PREFS.input.countIn,
  };
  if (!isPlainObject(raw)) return input;

  if (typeof raw.latencyMs === 'number' && Number.isFinite(raw.latencyMs)) {
    const clamped = Math.min(MAX_LATENCY_MS, Math.max(MIN_LATENCY_MS, raw.latencyMs));
    input.latencyMs = clamped === 0 ? 0 : clamped;
  }
  if (isRecordMode(raw.recordMode)) {
    input.recordMode = raw.recordMode;
  }
  if (typeof raw.countIn === 'boolean') {
    input.countIn = raw.countIn;
  }
  if (typeof raw.midiDeviceId === 'string' && raw.midiDeviceId.length > 0) {
    input.midiDeviceId = raw.midiDeviceId;
  }

  return input;
}

function sanitizePrefs(raw: unknown): StudioPrefs {
  if (!isPlainObject(raw)) return cloneDefaultPrefs();
  const sanitized: StudioPrefs = {
    version: 1,
    panels: sanitizePanels(raw.panels),
    favorites: sanitizeFavorites(raw.favorites),
    input: sanitizeInput(raw.input),
  };
  if (isPlainObject(raw.themePalette)) {
    sanitized.themePalette = sanitizePalette(raw.themePalette);
  }
  return sanitized;
}

/**
 * Loads and sanitizes persisted studio preferences, falling back to a fresh
 * copy of DEFAULT_PREFS when storage is unavailable, empty, or corrupted.
 */
export function loadPrefs(storage?: PrefsStorage): StudioPrefs {
  const target = resolveStorage(storage);
  if (!target) return cloneDefaultPrefs();

  try {
    const raw = target.getItem(PREFS_STORAGE_KEY);
    if (!raw) return cloneDefaultPrefs();
    const parsed: unknown = JSON.parse(raw);
    return sanitizePrefs(parsed);
  } catch {
    return cloneDefaultPrefs();
  }
}

/**
 * Persists studio preferences to storage, ignoring quota or security errors.
 */
export function savePrefs(prefs: StudioPrefs, storage?: PrefsStorage): void {
  const target = resolveStorage(storage);
  if (!target) return;

  try {
    target.setItem(PREFS_STORAGE_KEY, JSON.stringify(sanitizePrefs(prefs)));
  } catch {
    // Ignore storage quota or security errors.
  }
}

/**
 * Loads current preferences, applies a partial patch, sanitizes, persists,
 * and returns the updated StudioPrefs.
 */
export function updatePrefs(patch: StudioPrefsPatch, storage?: PrefsStorage): StudioPrefs {
  const current = loadPrefs(storage);
  const nextThemePalette =
    'themePalette' in patch
      ? patch.themePalette === undefined || patch.themePalette === null
        ? undefined
        : patch.themePalette
      : current.themePalette;
  const next = sanitizePrefs({
    version: 1,
    panels: patch.panels ? { ...current.panels, ...patch.panels } : current.panels,
    favorites: patch.favorites !== undefined ? patch.favorites : current.favorites,
    input: patch.input ? { ...current.input, ...patch.input } : current.input,
    ...(nextThemePalette !== undefined ? { themePalette: nextThemePalette } : {}),
  });
  savePrefs(next, storage);
  return next;
}

/**
 * Clears persisted preferences from storage and returns a fresh copy of DEFAULT_PREFS.
 */
export function resetPrefs(storage?: PrefsStorage): StudioPrefs {
  const target = resolveStorage(storage);
  if (target) {
    try {
      target.removeItem(PREFS_STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
  return cloneDefaultPrefs();
}
