import {
  DIRT_SAMPLES,
  DRUM_BANKS,
  DRUM_HITS,
  SYNTH_VOICES,
  type SoundEntry,
} from '../data/soundCatalog';
import { CURATED_SOUND_TAGS, type CuratedTagEntry } from '../data/soundTags';
import type { Frame, Role, RoleId } from '../types/studio';
import { ALL_ROLES, ROLE_IDS, isLaneRole } from './frameHelpers';
import type { SampleLoadStatus } from './strudelRuntime';

export type SoundSection = 'kits' | 'hits' | 'synths' | 'samples' | 'noise';
export type SoundTier = 'best' | 'compatible' | 'other';
export type CuratedTagMap = Record<string, CuratedTagEntry>;

export interface IndexedSound {
  /** Unique index key, e.g. 'kit:rolandtr909', 'hit:bd', 'synth:supersaw', 'noise:white', 'sample:piano'. */
  key: string;
  /** Token passed to `.s(...)` or `.bank(...)`. */
  id: string;
  /** Lowercased normalized lookup ID. */
  normalizedId: string;
  /** Drum bank name for kit entries. */
  bank?: string;
  /** Human-readable display label. */
  label: string;
  /** Short description / sonic character. */
  description?: string;
  /** Explorer section bucket. */
  section: SoundSection;
  /** Number of sample variants when known. */
  variantCount?: number;
  /** Best-fit roles (★). */
  bestRoles: Role[];
  /** Compatible roles (○). */
  compatibleRoles: Role[];
  /** Searchable keywords/tags. */
  tags: string[];
  /** True if playable in the current runtime state. */
  available: boolean;
  /** True if built-in WebAudio synth or noise generator. */
  isBuiltIn: boolean;
  /** Optional era string for drum kits. */
  era?: string;
  /** Available hit names for a drum kit when built from live soundMap. */
  hits?: string[];
}

export interface SoundIndex {
  items: IndexedSound[];
  byKey: Map<string, IndexedSound>;
  byId: Map<string, IndexedSound>;
  sampleStatus: SampleLoadStatus;
  totalCount: number;
}

export interface BuildSoundIndexOptions {
  rawSoundMap?: Record<string, unknown>;
  sampleStatus?: SampleLoadStatus;
  curatedTags?: CuratedTagMap;
  includeUnavailable?: boolean;
}

export interface FilterSoundsOptions {
  role: Role;
  query?: string;
  showAll?: boolean;
  sections?: SoundSection[];
  favoriteKeys?: Set<string> | string[];
}

export interface SoundSectionGroup {
  section: SoundSection;
  label: string;
  items: IndexedSound[];
}

export interface TieredSoundGroup {
  tier: SoundTier;
  label: string;
  items: IndexedSound[];
}

export interface FilteredSoundsResult {
  items: IndexedSound[];
  favorites: IndexedSound[];
  byTier: TieredSoundGroup[];
  bySection: SoundSectionGroup[];
  totalCount: number;
}

const ALL_ROLE_SET = new Set<string>(ALL_ROLES);

const SECTION_ORDER: readonly SoundSection[] = ['kits', 'hits', 'synths', 'samples', 'noise'];

const SECTION_LABELS: Record<SoundSection, string> = {
  kits: 'Drum Kits',
  hits: 'Drum Hits',
  synths: 'Synths',
  samples: 'Samples',
  noise: 'Noise & FX',
};

const TIER_LABELS: Record<SoundTier, string> = {
  best: 'Best for role',
  compatible: 'Compatible',
  other: 'Other',
};

const TIER_RANK: Record<SoundTier, number> = {
  best: 0,
  compatible: 1,
  other: 2,
};

const SYNTH_BEST_ROLES: readonly RoleId[] = ['bass', 'lead', 'chords', 'pad', 'arp'];
const SYNTH_COMPATIBLE_ROLES: readonly RoleId[] = ROLE_IDS.filter(
  (r) => !SYNTH_BEST_ROLES.includes(r),
);

const NOISE_IDS = new Set<string>(['white', 'pink', 'brown', 'crackle', 'z_noise']);
const SYNTH_OSCILLATOR_IDS = new Set<string>([
  'sine',
  'triangle',
  'sawtooth',
  'square',
  'supersaw',
  'pulse',
  'goabd',
  'z_sine',
  'z_sawtooth',
  'z_triangle',
  'z_square',
  'z_tan',
  'sbd',
  'bytebeat',
  'zzfx',
]);
const ALL_BUILT_IN_SET = new Set<string>([
  ...SYNTH_OSCILLATOR_IDS,
  ...NOISE_IDS,
]);

const DRUMS_ONLY_HITS = new Set<string>(['bd', 'sd', 'cp', 'hh', 'oh', 'rd', 'cr']);
const PERC_AND_DRUMS_HITS = new Set<string>([
  'lt',
  'mt',
  'ht',
  'cb',
  'rim',
  'perc',
  'shaker',
  'tabla',
  'hand',
  'conga',
  'bongo',
  'clave',
  'tamb',
  'cabasa',
  'maraca',
  'agogo',
  'east',
  'misc',
]);

/** EmuSP12 / catalog unprefixed hit names that belong in `hits` rather than `samples`. */
const UNPREFIXED_DRUM_HIT_SET = new Set<string>([
  ...DRUM_HITS.map((h) => h.id.toLowerCase()),
  'perc',
  'misc',
]);

const PERC_KIT_PATTERN = /(808|707|dmx|cr78|compurhythm|percusyn)/i;

const KEYWORD_RULES: ReadonlyArray<{ pattern: RegExp; roles: readonly RoleId[] }> = [
  { pattern: /bass|sub|moog|jvbass/i, roles: ['bass'] },
  { pattern: /pad|string|choir|warm/i, roles: ['pad'] },
  { pattern: /stab|piano|organ|rhodes|keys|rave/i, roles: ['chords'] },
  { pattern: /pluck|lead|arp|casio|(?:^|[^a-z])bell/i, roles: ['lead', 'arp'] },
  { pattern: /break|amen|loop|vox|vocal/i, roles: ['sampler'] },
  { pattern: /kick|snare|hat|clap/i, roles: ['drums'] },
  {
    pattern: /perc|tabla|shaker|tom|rim|cowbell|hand|metal|jazz|east|crow|insect/i,
    roles: ['percussion'],
  },
  { pattern: /fx|noise|wind|space|glitch|riser|sweep|crackle|numbers/i, roles: ['texture'] },
];

const BANK_BY_LOWER = new Map(
  DRUM_BANKS.filter((b) => Boolean(b.id)).map((b) => [b.id.toLowerCase(), b]),
);
const HIT_BY_LOWER = new Map<string, SoundEntry>(
  DRUM_HITS.map((h) => [h.id.toLowerCase(), h]),
);
const SAMPLE_BY_LOWER = new Map<string, SoundEntry>(
  DIRT_SAMPLES.map((s) => [s.id.toLowerCase(), s]),
);
const SYNTH_BY_LOWER = new Map<string, SoundEntry>(
  SYNTH_VOICES.map((s) => [s.id.toLowerCase(), s]),
);

function formatFallbackLabel(id: string): string {
  return id
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function dedupeRoles(roles: readonly string[]): Role[] {
  const seen = new Set<Role>();
  const out: Role[] = [];
  for (const r of roles) {
    if (ALL_ROLE_SET.has(r) && !seen.has(r as Role)) {
      seen.add(r as Role);
      out.push(r as Role);
    }
  }
  return out;
}

interface RawEntryInfo {
  type: 'synth' | 'sample' | 'wavetable' | 'input' | 'unknown';
  variantCount: number | undefined;
}

function extractEntryInfo(value: unknown): RawEntryInfo {
  if (Array.isArray(value)) {
    return { type: 'sample', variantCount: value.length };
  }
  if (!value || typeof value !== 'object') {
    return { type: 'unknown', variantCount: undefined };
  }
  const obj = value as { data?: unknown; samples?: unknown };
  const data =
    obj.data && typeof obj.data === 'object'
      ? (obj.data as { type?: unknown; samples?: unknown })
      : undefined;

  const rawType = data?.type;
  const type: RawEntryInfo['type'] =
    rawType === 'synth' || rawType === 'sample' || rawType === 'wavetable' || rawType === 'input'
      ? rawType
      : 'unknown';

  const rawSamples = data?.samples ?? obj.samples;
  let variantCount: number | undefined;
  if (Array.isArray(rawSamples)) {
    variantCount = rawSamples.length;
  } else if (rawSamples && typeof rawSamples === 'object') {
    const vals = Object.values(rawSamples);
    let count = 0;
    for (const v of vals) {
      count += Array.isArray(v) ? v.length : 1;
    }
    variantCount = count > 0 ? count : vals.length;
  }

  return { type, variantCount };
}

function computeKeywordRoles(name: string): Role[] {
  const matched: RoleId[] = [];
  for (const rule of KEYWORD_RULES) {
    if (rule.pattern.test(name)) {
      matched.push(...rule.roles);
    }
  }
  return dedupeRoles(matched);
}

function computeAutoTags(
  section: SoundSection,
  normalizedId: string,
): { bestRoles: Role[]; compatibleRoles: Role[]; autoTags: string[] } {
  if (section === 'noise' || NOISE_IDS.has(normalizedId)) {
    return {
      bestRoles: ['texture'],
      compatibleRoles: ['drums', 'percussion'],
      autoTags: ['noise', 'fx'],
    };
  }

  if (section === 'synths' || SYNTH_OSCILLATOR_IDS.has(normalizedId)) {
    return {
      bestRoles: [...SYNTH_BEST_ROLES],
      compatibleRoles: [...SYNTH_COMPATIBLE_ROLES],
      autoTags: ['synth', 'oscillator'],
    };
  }

  if (section === 'kits') {
    const bestRoles: Role[] = PERC_KIT_PATTERN.test(normalizedId)
      ? ['drums', 'percussion']
      : ['drums'];
    const compatibleRoles: Role[] = bestRoles.includes('percussion')
      ? ['sampler']
      : ['percussion', 'sampler'];
    return { bestRoles, compatibleRoles, autoTags: ['kit', 'drum-machine'] };
  }

  if (section === 'hits') {
    if (PERC_AND_DRUMS_HITS.has(normalizedId)) {
      return {
        bestRoles: ['drums', 'percussion'],
        compatibleRoles: [],
        autoTags: ['hit', 'percussion'],
      };
    }
    if (DRUMS_ONLY_HITS.has(normalizedId)) {
      return {
        bestRoles: ['drums'],
        compatibleRoles: ['percussion'],
        autoTags: ['hit', 'drum'],
      };
    }
    const kw = computeKeywordRoles(normalizedId);
    if (kw.length > 0) {
      return { bestRoles: kw, compatibleRoles: [], autoTags: ['hit'] };
    }
    return { bestRoles: ['drums'], compatibleRoles: ['percussion'], autoTags: ['hit'] };
  }

  // section === 'samples'
  const bestRoles = computeKeywordRoles(normalizedId);
  return { bestRoles, compatibleRoles: [], autoTags: ['sample'] };
}

function resolveCuratedOverride(
  section: SoundSection,
  normalizedId: string,
  curatedTags: CuratedTagMap,
): CuratedTagEntry | undefined {
  if (section === 'kits') {
    return curatedTags[`kit:${normalizedId}`];
  }
  if (section === 'hits') {
    return curatedTags[`hit:${normalizedId}`] ?? curatedTags[normalizedId];
  }
  return curatedTags[normalizedId];
}

function buildIndexedItem(params: {
  key: string;
  id: string;
  normalizedId: string;
  section: SoundSection;
  label: string;
  description?: string;
  bank?: string;
  variantCount?: number;
  available: boolean;
  isBuiltIn: boolean;
  era?: string;
  hits?: string[];
  extraTags?: string[];
  curatedTags: CuratedTagMap;
}): IndexedSound {
  const auto = computeAutoTags(params.section, params.normalizedId);
  const curated = resolveCuratedOverride(params.section, params.normalizedId, params.curatedTags);

  const bestRoles = curated ? dedupeRoles(curated.bestRoles) : auto.bestRoles;
  const rawCompatible = curated
    ? dedupeRoles(curated.compatibleRoles ?? [])
    : auto.compatibleRoles;
  const bestSet = new Set<Role>(bestRoles);
  const compatibleRoles = rawCompatible.filter((r) => !bestSet.has(r));

  const tagSet = new Set<string>([
    ...auto.autoTags,
    ...(params.extraTags ?? []),
    ...(curated?.tags ?? []),
    params.normalizedId,
  ]);

  return {
    key: params.key,
    id: params.id,
    normalizedId: params.normalizedId,
    bank: params.bank,
    label: curated?.label ?? params.label,
    description: curated?.description ?? params.description,
    section: params.section,
    variantCount: params.variantCount,
    bestRoles,
    compatibleRoles,
    tags: Array.from(tagSet),
    available: params.available,
    isBuiltIn: params.isBuiltIn,
    era: params.era,
    hits: params.hits,
  };
}

/**
 * Pure builder for the Explorer & Sound Index (§6.6, G11, G14).
 * - When `sampleStatus === 'ready'` and `rawSoundMap` is non-empty, only external
 *   entries verified in `rawSoundMap` are included (never dead catalog entries).
 * - When `'idle'` or `'loading'`, seeds with built-in synths/noises + catalog
 *   banks/hits/samples merged with any `rawSoundMap` packs already settled.
 * - When `'offline-synths-only'`, includes built-in synths/noises (and excludes
 *   unavailable external entries unless `includeUnavailable` is true).
 */
export function buildSoundIndex(options: BuildSoundIndexOptions = {}): SoundIndex {
  const {
    rawSoundMap = {},
    sampleStatus = 'idle',
    curatedTags = CURATED_SOUND_TAGS,
    includeUnavailable = false,
  } = options;

  const rawEntries = Object.entries(rawSoundMap);
  const hasLiveMap = rawEntries.length > 0;

  const itemsByKey = new Map<string, IndexedSound>();
  const kitsAccum = new Map<
    string,
    { id: string; hits: Set<string>; variantCount: number }
  >();
  const hitsAccum = new Map<string, { variantCount: number }>();

  // 1. Seed built-in WebAudio synths & noises (always available)
  for (const rawId of ALL_BUILT_IN_SET) {
    const normalizedId = rawId.toLowerCase();
    const isNoise = NOISE_IDS.has(normalizedId);
    const section: SoundSection = isNoise ? 'noise' : 'synths';
    const key = `${isNoise ? 'noise' : 'synth'}:${normalizedId}`;
    const catalog = SYNTH_BY_LOWER.get(normalizedId);

    itemsByKey.set(
      key,
      buildIndexedItem({
        key,
        id: normalizedId,
        normalizedId,
        section,
        label: catalog?.label ?? formatFallbackLabel(normalizedId),
        description: catalog?.description,
        available: true,
        isBuiltIn: true,
        curatedTags,
      }),
    );
  }

  // 2. Process live `rawSoundMap` entries
  for (const [rawKey, rawValue] of rawEntries) {
    const lowerKey = rawKey.trim().toLowerCase();
    if (!lowerKey) continue;

    const info = extractEntryInfo(rawValue);

    // Skip wavetable / audio-input entries (Spike S4: omitted in P4)
    if (info.type === 'wavetable' || info.type === 'input') {
      continue;
    }

    // Built-in or runtime-registered synth/noise (must check before `<Bank>_<hit>`)
    if (ALL_BUILT_IN_SET.has(lowerKey) || info.type === 'synth') {
      const isNoise = NOISE_IDS.has(lowerKey);
      const section: SoundSection = isNoise ? 'noise' : 'synths';
      const key = `${isNoise ? 'noise' : 'synth'}:${lowerKey}`;
      if (!itemsByKey.has(key)) {
        const catalog = SYNTH_BY_LOWER.get(lowerKey);
        itemsByKey.set(
          key,
          buildIndexedItem({
            key,
            id: lowerKey,
            normalizedId: lowerKey,
            section,
            label: catalog?.label ?? formatFallbackLabel(lowerKey),
            description: catalog?.description,
            available: true,
            isBuiltIn: true,
            curatedTags,
          }),
        );
      }
      continue;
    }

    // Drum-machine entry `<Bank>_<hit>`
    const underscoreIdx = lowerKey.lastIndexOf('_');
    if (underscoreIdx > 0 && underscoreIdx < lowerKey.length - 1) {
      const bankLower = lowerKey.slice(0, underscoreIdx);
      const hitLower = lowerKey.slice(underscoreIdx + 1);
      const bankMeta = BANK_BY_LOWER.get(bankLower);
      const canonicalBank = bankMeta?.id ?? bankLower;

      let kit = kitsAccum.get(bankLower);
      if (!kit) {
        kit = { id: canonicalBank, hits: new Set<string>(), variantCount: 0 };
        kitsAccum.set(bankLower, kit);
      }
      kit.hits.add(hitLower);
      kit.variantCount += info.variantCount ?? 1;

      const hit = hitsAccum.get(hitLower) ?? { variantCount: 0 };
      hit.variantCount += info.variantCount ?? 1;
      hitsAccum.set(hitLower, hit);
      continue;
    }

    // Unprefixed known drum hit (e.g. EmuSP12 `bd`, `sd`, ...)
    if (UNPREFIXED_DRUM_HIT_SET.has(lowerKey)) {
      const hit = hitsAccum.get(lowerKey) ?? { variantCount: 0 };
      hit.variantCount += info.variantCount ?? 1;
      hitsAccum.set(lowerKey, hit);
      continue;
    }

    // Unprefixed external sample folder (e.g. `piano`, `casio`, `space`, `wind`, ...)
    const sampleKey = `sample:${lowerKey}`;
    const catalog = SAMPLE_BY_LOWER.get(lowerKey);
    itemsByKey.set(
      sampleKey,
      buildIndexedItem({
        key: sampleKey,
        id: lowerKey,
        normalizedId: lowerKey,
        section: 'samples',
        label: catalog?.label ?? formatFallbackLabel(lowerKey),
        description: catalog?.description,
        variantCount: info.variantCount,
        available: true,
        isBuiltIn: false,
        curatedTags,
      }),
    );
  }

  for (const [bankLower, kit] of kitsAccum.entries()) {
    const bankMeta = BANK_BY_LOWER.get(bankLower);
    const key = `kit:${bankLower}`;
    const hits = Array.from(kit.hits).sort();
    itemsByKey.set(
      key,
      buildIndexedItem({
        key,
        id: kit.id,
        normalizedId: bankLower,
        bank: kit.id,
        section: 'kits',
        label: bankMeta?.label ?? formatFallbackLabel(bankLower),
        description: bankMeta?.character,
        era: bankMeta?.era,
        hits,
        variantCount: hits.length,
        available: true,
        isBuiltIn: false,
        extraTags: bankMeta?.era ? [bankMeta.era] : undefined,
        curatedTags,
      }),
    );
  }

  for (const [hitLower, hitInfo] of hitsAccum.entries()) {
    const hitMeta = HIT_BY_LOWER.get(hitLower);
    const key = `hit:${hitLower}`;
    itemsByKey.set(
      key,
      buildIndexedItem({
        key,
        id: hitLower,
        normalizedId: hitLower,
        section: 'hits',
        label: hitMeta?.label ?? formatFallbackLabel(hitLower),
        description: hitMeta?.description,
        variantCount: hitInfo.variantCount > 0 ? hitInfo.variantCount : undefined,
        available: true,
        isBuiltIn: false,
        curatedTags,
      }),
    );
  }

  // 3. Seed catalog fallback entries when loading/idle (or if ready with empty map, or offline with includeUnavailable)
  const shouldSeedCatalog =
    sampleStatus === 'idle' ||
    sampleStatus === 'loading' ||
    (sampleStatus === 'ready' && !hasLiveMap) ||
    (sampleStatus === 'offline-synths-only' && includeUnavailable);

  if (shouldSeedCatalog) {
    const catalogAvailable = sampleStatus !== 'offline-synths-only';

    for (const bank of DRUM_BANKS) {
      if (!bank.id) continue;
      const bankLower = bank.id.toLowerCase();
      const key = `kit:${bankLower}`;
      if (!itemsByKey.has(key)) {
        itemsByKey.set(
          key,
          buildIndexedItem({
            key,
            id: bank.id,
            normalizedId: bankLower,
            bank: bank.id,
            section: 'kits',
            label: bank.label,
            description: bank.character,
            era: bank.era,
            available: catalogAvailable,
            isBuiltIn: false,
            extraTags: bank.era ? [bank.era] : undefined,
            curatedTags,
          }),
        );
      }
    }

    for (const hit of DRUM_HITS) {
      const hitLower = hit.id.toLowerCase();
      const key = `hit:${hitLower}`;
      if (!itemsByKey.has(key)) {
        itemsByKey.set(
          key,
          buildIndexedItem({
            key,
            id: hit.id,
            normalizedId: hitLower,
            section: 'hits',
            label: hit.label,
            description: hit.description,
            available: catalogAvailable,
            isBuiltIn: false,
            curatedTags,
          }),
        );
      }
    }

    for (const sample of DIRT_SAMPLES) {
      const sampleLower = sample.id.toLowerCase();
      const key = `sample:${sampleLower}`;
      if (!itemsByKey.has(key)) {
        itemsByKey.set(
          key,
          buildIndexedItem({
            key,
            id: sample.id,
            normalizedId: sampleLower,
            section: 'samples',
            label: sample.label,
            description: sample.description,
            available: catalogAvailable,
            isBuiltIn: false,
            curatedTags,
          }),
        );
      }
    }
  }

  // 4. Sort deterministically by section order then label/id
  const sectionIdx = new Map<SoundSection, number>(SECTION_ORDER.map((s, i) => [s, i]));
  const items = Array.from(itemsByKey.values()).sort((a, b) => {
    const secDiff = (sectionIdx.get(a.section) ?? 99) - (sectionIdx.get(b.section) ?? 99);
    if (secDiff !== 0) return secDiff;
    return a.label.localeCompare(b.label) || a.id.localeCompare(b.id);
  });

  const byKey = new Map<string, IndexedSound>();
  const byId = new Map<string, IndexedSound>();
  for (const item of items) {
    byKey.set(item.key, item);
    if (!byId.has(item.normalizedId)) {
      byId.set(item.normalizedId, item);
    } else if (item.section !== 'hits' && byId.get(item.normalizedId)?.section === 'hits') {
      // Prefer non-hit entry if an unprefixed sample shares a name with a drum hit (e.g. `east`)
      byId.set(item.normalizedId, item);
    }
  }

  return {
    items,
    byKey,
    byId,
    sampleStatus,
    totalCount: items.length,
  };
}

/** Returns `'best' | 'compatible' | 'other'` for a sound item against the given frame role (§6.6). */
export function getSoundTierForRole(item: IndexedSound, role: Role): SoundTier {
  if (item.bestRoles.includes(role)) return 'best';
  if (item.compatibleRoles.includes(role)) return 'compatible';
  return 'other';
}

/** Returns the primary best-fit role for a sound when dropping onto `+ Add Frame`. */
export function getBestFitRoleForSound(item: IndexedSound): Role {
  if (item.bestRoles.length > 0) return item.bestRoles[0];
  if (item.compatibleRoles.length > 0) return item.compatibleRoles[0];
  switch (item.section) {
    case 'kits':
    case 'hits':
      return 'drums';
    case 'synths':
      return 'lead';
    case 'noise':
      return 'texture';
    case 'samples':
      return 'sampler';
  }
}

/**
 * Returns true if the frame's primary source (`bank` for lane roles when set,
 * otherwise `source.sound`) has tier `'other'` for `frame.role`.
 * Always returns `false` for `'custom'` role or when the source cannot be resolved.
 */
export function isFrameSourceOffRole(frame: Frame, index: SoundIndex): boolean {
  if (frame.role === 'custom') return false;

  if (isLaneRole(frame.role)) {
    const bank = (frame.source?.bank ?? frame.params?.bank ?? '').trim().toLowerCase();
    if (bank) {
      const kitItem = index.byKey.get(`kit:${bank}`) ?? index.byId.get(bank);
      return kitItem ? getSoundTierForRole(kitItem, frame.role) === 'other' : false;
    }
    const sound = (frame.source?.sound || frame.params?.sound || '').trim().toLowerCase();
    if (!sound) return false;
    const hitItem = index.byKey.get(`hit:${sound}`) ?? index.byId.get(sound);
    return hitItem ? getSoundTierForRole(hitItem, frame.role) === 'other' : false;
  }

  const sound = (frame.source?.sound || frame.params?.sound || '').trim().toLowerCase();
  if (!sound) return false;
  const item =
    index.byId.get(sound) ??
    index.byKey.get(`sample:${sound}`) ??
    index.byKey.get(`synth:${sound}`) ??
    index.byKey.get(`noise:${sound}`) ??
    index.byKey.get(`hit:${sound}`);
  return item ? getSoundTierForRole(item, frame.role) === 'other' : false;
}

function compareAlpha(a: IndexedSound, b: IndexedSound): number {
  return a.label.localeCompare(b.label) || a.id.localeCompare(b.id);
}

function matchesQuery(item: IndexedSound, q: string): boolean {
  if (!q) return true;
  if (item.label.toLowerCase().includes(q)) return true;
  if (item.id.toLowerCase().includes(q)) return true;
  if (item.normalizedId.includes(q)) return true;
  if (item.description && item.description.toLowerCase().includes(q)) return true;
  if (item.era && item.era.toLowerCase().includes(q)) return true;
  if (item.tags.some((t) => t.toLowerCase().includes(q))) return true;
  return false;
}

/**
 * Filters, ranks, and groups indexed sounds for the Explorer UI (§7.3).
 * When `showAll` is false (default), items are sorted ★ (`best`) → ○ (`compatible`) → `other`.
 * When `showAll` is true, items are sorted alphabetically flat.
 */
export function filterAndGroupSounds(
  index: SoundIndex,
  options: FilterSoundsOptions,
): FilteredSoundsResult {
  const { role, query = '', showAll = false, sections, favoriteKeys } = options;
  const q = query.trim().toLowerCase();
  const sectionFilter = sections && sections.length > 0 ? new Set(sections) : null;
  const favSet = favoriteKeys
    ? favoriteKeys instanceof Set
      ? favoriteKeys
      : new Set(favoriteKeys)
    : null;

  const filtered = index.items.filter((item) => {
    if (sectionFilter && !sectionFilter.has(item.section)) return false;
    return matchesQuery(item, q);
  });

  const compareByRoleTier = (a: IndexedSound, b: IndexedSound): number => {
    const tierDiff =
      TIER_RANK[getSoundTierForRole(a, role)] - TIER_RANK[getSoundTierForRole(b, role)];
    if (tierDiff !== 0) return tierDiff;
    return compareAlpha(a, b);
  };

  const items = [...filtered].sort(showAll ? compareAlpha : compareByRoleTier);

  const favorites = favSet
    ? items.filter((item) => favSet.has(item.key) || favSet.has(item.normalizedId))
    : [];

  const tierBuckets: Record<SoundTier, IndexedSound[]> = {
    best: [],
    compatible: [],
    other: [],
  };
  for (const item of filtered) {
    tierBuckets[getSoundTierForRole(item, role)].push(item);
  }
  const byTier: TieredSoundGroup[] = (['best', 'compatible', 'other'] as const)
    .map((tier) => ({
      tier,
      label: TIER_LABELS[tier],
      items: [...tierBuckets[tier]].sort(compareAlpha),
    }))
    .filter((group) => group.items.length > 0);

  const sectionBuckets = new Map<SoundSection, IndexedSound[]>();
  for (const item of filtered) {
    const list = sectionBuckets.get(item.section);
    if (list) list.push(item);
    else sectionBuckets.set(item.section, [item]);
  }
  const bySection: SoundSectionGroup[] = SECTION_ORDER.map((section) => {
    const list = sectionBuckets.get(section) ?? [];
    return {
      section,
      label: SECTION_LABELS[section],
      items: [...list].sort(showAll ? compareAlpha : compareByRoleTier),
    };
  }).filter((group) => group.items.length > 0);

  return {
    items,
    favorites,
    byTier,
    bySection,
    totalCount: items.length,
  };
}
