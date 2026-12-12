import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioWaveform,
  ChevronDown,
  ChevronRight,
  Disc3,
  Drum,
  FileAudio,
  GripVertical,
  Heart,
  ListMusic,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Search,
  Wind,
  X,
} from 'lucide-react';
import { ROLE_CATALOG } from '../data/roleCatalog';
import { COMMON_CHORDS } from '../data/soundCatalog';
import { isLaneRole, resolveEffectiveKey } from '../engine/frameHelpers';
import { expandChordSymbol, getDiatonicChords } from '../engine/musicTheory';
import {
  filterAndGroupSounds,
  getBestFitRoleForSound,
  getSoundTierForRole,
  type IndexedSound,
  type SoundIndex,
  type SoundSection,
  type SoundTier,
} from '../engine/soundIndex';
import { strudelRuntime } from '../engine/strudelRuntime';
import type { Frame, ProjectKey, Role } from '../types/studio';
import { setStudioDragData } from '../utils/dragPayload';
import { RoleIcon } from './ui/RoleIcon';
import { VirtualList } from './ui/VirtualList';

export interface SoundBrowserProps {
  open: boolean;
  width?: number;
  isOverlay?: boolean;
  selectedFrame: Frame | undefined;
  projectKey: ProjectKey;
  soundIndex: SoundIndex;
  loadedPackCount: number;
  totalPackCount: number;
  favorites: string[];
  focusSearchNonce?: number;
  onToggleOpen: () => void;
  onToggleFavorite: (soundKey: string) => void;
  onApplyExplorerSound: (item: IndexedSound) => void;
  onApplyProgression: (chords: string[]) => void;
  onStampToken: (token: string, variant?: number, targetRole?: Role) => void;
}

interface ChordProgressionEntry {
  id: string;
  roman: string;
  chords: string[];
  label: string;
}

type ExplorerRow =
  | {
      kind: 'section-header';
      key: string;
      sectionKey: string;
      title: string;
      subtitle?: string;
      count: number;
      collapsed: boolean;
    }
  | {
      kind: 'tier-subheader';
      key: string;
      tier: SoundTier;
      label: string;
      count: number;
    }
  | {
      kind: 'sound';
      key: string;
      item: IndexedSound;
      tier: SoundTier;
      sectionKey: string;
    }
  | {
      kind: 'progression';
      key: string;
      progression: ChordProgressionEntry;
    }
  | {
      kind: 'chord';
      key: string;
      symbol: string;
      roman?: string;
      expanded: string;
    };

const BROWSE_ROLES = ROLE_CATALOG.filter((m) => m.id !== 'custom');
const HARMONY_ROLES: ReadonlySet<Role> = new Set(['chords', 'pad', 'arp']);

const SECTION_SOURCE_TYPE: Record<
  SoundSection,
  'kit' | 'hit' | 'synth' | 'sample' | 'noise'
> = {
  kits: 'kit',
  hits: 'hit',
  synths: 'synth',
  samples: 'sample',
  noise: 'noise',
};

const TIER_HEADER_LABEL: Record<SoundTier, string> = {
  best: '★ Best fit',
  compatible: '○ Compatible',
  other: 'Other',
};

const TIER_RANK: Record<SoundTier, number> = {
  best: 0,
  compatible: 1,
  other: 2,
};

const PROGRESSION_TEMPLATES: ReadonlyArray<{ id: string; roman: string; degrees: number[] }> = [
  { id: 'prog-1564', roman: 'I – V – vi – IV', degrees: [0, 4, 5, 3] },
  { id: 'prog-1637', roman: 'i – VI – III – VII', degrees: [0, 5, 2, 6] },
  { id: 'prog-251', roman: 'ii – V – I', degrees: [1, 4, 0] },
  { id: 'prog-1451', roman: 'i – iv – v – i', degrees: [0, 3, 4, 0] },
  { id: 'prog-1454', roman: 'I – IV – V – IV', degrees: [0, 3, 4, 3] },
];

function SectionIcon({ section }: { section: SoundSection }) {
  switch (section) {
    case 'kits':
      return <Disc3 size={13} className="explorer-source-icon" aria-hidden="true" />;
    case 'hits':
      return <Drum size={13} className="explorer-source-icon" aria-hidden="true" />;
    case 'synths':
      return <AudioWaveform size={13} className="explorer-source-icon" aria-hidden="true" />;
    case 'samples':
      return <FileAudio size={13} className="explorer-source-icon" aria-hidden="true" />;
    case 'noise':
      return <Wind size={13} className="explorer-source-icon" aria-hidden="true" />;
  }
}

function isItemCurrentlyApplied(item: IndexedSound, frame: Frame | undefined): boolean {
  if (!frame || frame.role === 'custom') return false;
  if (item.section === 'kits') {
    const activeBank = (frame.source.bank ?? frame.params.bank ?? '').toLowerCase();
    return Boolean(activeBank) && activeBank === (item.bank ?? item.id).toLowerCase();
  }
  if (item.section === 'hits' && isLaneRole(frame.role)) {
    return Boolean(frame.lanes?.some((l) => l.sound.toLowerCase() === item.normalizedId));
  }
  const activeSound = (frame.source.sound || frame.params.sound || '').toLowerCase();
  return activeSound === item.normalizedId;
}

export const SoundBrowser: React.FC<SoundBrowserProps> = React.memo(({
  open,
  width,
  isOverlay = false,
  selectedFrame,
  projectKey,
  soundIndex,
  loadedPackCount,
  totalPackCount,
  favorites,
  focusSearchNonce = 0,
  onToggleOpen,
  onToggleFavorite,
  onApplyExplorerSound,
  onApplyProgression,
  onStampToken,
}) => {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [browseRole, setBrowseRole] = useState<Role>(() =>
    selectedFrame && selectedFrame.role !== 'custom' ? selectedFrame.role : 'drums',
  );
  const [showAll, setShowAll] = useState(false);
  const [variant, setVariant] = useState(0);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>(() => ({
    progressions: !(selectedFrame && HARMONY_ROLES.has(selectedFrame.role)),
  }));

  const searchInputRef = useRef<HTMLInputElement>(null);
  const prevFrameKeyRef = useRef<string | undefined>(undefined);
  const lastFocusNonceRef = useRef(0);
  const progTimersRef = useRef<number[]>([]);

  // 120 ms debounced search
  useEffect(() => {
    if (!searchInput) {
      setDebouncedQuery('');
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Auto-sync browseRole and Progressions default collapse when selected frame or its role changes
  useEffect(() => {
    const id = selectedFrame?.id;
    const role = selectedFrame?.role;
    if (!id || !role) return;
    const key = `${id}:${role}`;
    if (key === prevFrameKeyRef.current) return;
    prevFrameKeyRef.current = key;
    setBrowseRole(role === 'custom' ? 'drums' : role);
    setCollapsedSections((prev) => ({
      ...prev,
      progressions: !HARMONY_ROLES.has(role),
    }));
  }, [selectedFrame?.id, selectedFrame?.role]);

  // Focus search input when `/` shortcut fires
  useEffect(() => {
    if (!open || !focusSearchNonce || focusSearchNonce === lastFocusNonceRef.current) return;
    lastFocusNonceRef.current = focusSearchNonce;
    const raf = requestAnimationFrame(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    });
    return () => cancelAnimationFrame(raf);
  }, [open, focusSearchNonce]);

  // Clear pending progression audition timers on unmount
  useEffect(() => {
    return () => {
      progTimersRef.current.forEach((id) => window.clearTimeout(id));
      progTimersRef.current = [];
    };
  }, []);

  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);

  const effectiveKey = useMemo(
    () =>
      selectedFrame
        ? resolveEffectiveKey(selectedFrame.key, projectKey) ?? projectKey
        : projectKey,
    [selectedFrame, projectKey],
  );

  const diatonicChords = useMemo(
    () => getDiatonicChords(effectiveKey.root, effectiveKey.scale),
    [effectiveKey.root, effectiveKey.scale],
  );

  const progressions = useMemo<ChordProgressionEntry[]>(() => {
    const len = diatonicChords.length || 1;
    return PROGRESSION_TEMPLATES.map((tpl) => {
      const chords = tpl.degrees.map((deg) => diatonicChords[deg % len]?.symbol ?? 'Cm7');
      return {
        id: tpl.id,
        roman: tpl.roman,
        chords,
        label: chords.join(' – '),
      };
    });
  }, [diatonicChords]);

  const chordItems = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ symbol: string; roman?: string; expanded: string }> = [];
    const oct = selectedFrame?.octave ?? 3;
    for (const d of diatonicChords) {
      if (!seen.has(d.symbol)) {
        seen.add(d.symbol);
        list.push({
          symbol: d.symbol,
          roman: d.roman,
          expanded: expandChordSymbol(d.symbol, oct),
        });
      }
    }
    for (const c of COMMON_CHORDS) {
      if (!seen.has(c)) {
        seen.add(c);
        list.push({
          symbol: c,
          expanded: expandChordSymbol(c, oct),
        });
      }
    }
    return list;
  }, [diatonicChords, selectedFrame?.octave]);

  const filtered = useMemo(
    () =>
      filterAndGroupSounds(soundIndex, {
        role: browseRole,
        query: debouncedQuery,
        showAll,
        favoriteKeys: favoriteSet,
      }),
    [soundIndex, browseRole, debouncedQuery, showAll, favoriteSet],
  );

  const toggleSection = useCallback((sectionKey: string) => {
    setCollapsedSections((prev) => ({
      ...prev,
      [sectionKey]: !prev[sectionKey],
    }));
  }, []);

  const auditionItem = useCallback(
    (item: IndexedSound) => {
      const frameGain = selectedFrame?.params.gain ?? 0.8;
      const frameLpf = Math.min(18000, selectedFrame?.params.lpf ?? 18000);
      const oct = selectedFrame?.octave ?? selectedFrame?.params.noteOctave ?? 3;
      const rootNote = (effectiveKey.root || 'c').toLowerCase();

      if (item.section === 'kits') {
        void strudelRuntime.audition(
          {
            s: 'bd',
            bank: item.bank || item.id,
            n: variant,
            gain: Math.min(1, frameGain),
          },
          0.5,
        );
        return;
      }

      if (item.section === 'hits') {
        const bank = selectedFrame?.source.bank ?? selectedFrame?.params.bank ?? 'RolandTR909';
        void strudelRuntime.audition(
          {
            s: item.id,
            ...(bank ? { bank } : {}),
            n: variant,
            gain: Math.min(1, frameGain),
          },
          0.5,
        );
        return;
      }

      if (item.section === 'synths') {
        void strudelRuntime.audition(
          {
            note: `${rootNote}${oct}`,
            s: item.id,
            lpf: Math.min(18000, selectedFrame?.params.lpf ?? 2400),
            gain: Math.min(0.75, frameGain),
          },
          0.5,
        );
        return;
      }

      if (item.section === 'noise') {
        void strudelRuntime.audition(
          {
            s: item.id,
            lpf: Math.min(18000, selectedFrame?.params.lpf ?? 4500),
            gain: Math.min(0.65, frameGain),
          },
          0.5,
        );
        return;
      }

      // samples
      void strudelRuntime.audition(
        {
          s: item.id,
          n: variant,
          lpf: frameLpf,
          gain: Math.min(1, frameGain),
        },
        0.5,
      );
    },
    [effectiveKey.root, selectedFrame, variant],
  );

  const auditionChord = useCallback(
    (symbol: string) => {
      const oct = selectedFrame?.octave ?? 3;
      const expanded = expandChordSymbol(symbol, oct).replace(/^\[|\]$/g, '');
      const notes = expanded
        .split(',')
        .map((n) => n.trim())
        .filter(Boolean);
      const voice = selectedFrame?.source.sound || selectedFrame?.params.sound || 'supersaw';
      notes.forEach((n) => {
        void strudelRuntime.audition(
          { note: n, s: voice, lpf: Math.min(18000, selectedFrame?.params.lpf ?? 2200), gain: 0.25 },
          0.5,
        );
      });
    },
    [selectedFrame],
  );

  const auditionProgression = useCallback(
    (chords: string[]) => {
      progTimersRef.current.forEach((id) => window.clearTimeout(id));
      progTimersRef.current = [];

      chords.forEach((symbol, idx) => {
        const tid = window.setTimeout(() => {
          auditionChord(symbol);
        }, idx * 420);
        progTimersRef.current.push(tid);
      });
    },
    [auditionChord],
  );

  const virtualRows = useMemo<ExplorerRow[]>(() => {
    if (showAll) {
      return filtered.items.map((item) => ({
        kind: 'sound',
        key: `all:${item.key}`,
        item,
        tier: getSoundTierForRole(item, browseRole),
        sectionKey: 'all',
      }));
    }

    const rows: ExplorerRow[] = [];
    const q = debouncedQuery.trim().toLowerCase();

    // 1. ♥ Favorites pinned at top when present
    if (filtered.favorites.length > 0) {
      const favCollapsed = Boolean(collapsedSections.favorites);
      rows.push({
        kind: 'section-header',
        key: 'sec:favorites',
        sectionKey: 'favorites',
        title: '♥ Favorites',
        count: filtered.favorites.length,
        collapsed: favCollapsed,
      });
      if (!favCollapsed) {
        for (const item of filtered.favorites) {
          rows.push({
            kind: 'sound',
            key: `fav:${item.key}`,
            item,
            tier: getSoundTierForRole(item, browseRole),
            sectionKey: 'favorites',
          });
        }
      }
    }

    const matchingProgressions = progressions.filter(
      (p) =>
        !q ||
        p.roman.toLowerCase().includes(q) ||
        p.label.toLowerCase().includes(q) ||
        'progression'.includes(q) ||
        'chords'.includes(q),
    );
    const matchingChords = chordItems.filter(
      (c) =>
        !q ||
        c.symbol.toLowerCase().includes(q) ||
        (c.roman && c.roman.toLowerCase().includes(q)) ||
        'chord'.includes(q),
    );

    const pushProgressionsSection = () => {
      const totalProg = matchingProgressions.length + matchingChords.length;
      if (totalProg === 0) return;
      const progCollapsed = Boolean(collapsedSections.progressions);
      rows.push({
        kind: 'section-header',
        key: 'sec:progressions',
        sectionKey: 'progressions',
        title: 'Progressions',
        subtitle: `${effectiveKey.root} ${effectiveKey.scale}`,
        count: totalProg,
        collapsed: progCollapsed,
      });
      if (!progCollapsed) {
        for (const progression of matchingProgressions) {
          rows.push({
            kind: 'progression',
            key: `prog:${progression.id}`,
            progression,
          });
        }
        for (const chord of matchingChords) {
          rows.push({
            kind: 'chord',
            key: `chord:${chord.symbol}`,
            symbol: chord.symbol,
            roman: chord.roman,
            expanded: chord.expanded,
          });
        }
      }
    };

    const isHarmonyFrame = Boolean(selectedFrame && HARMONY_ROLES.has(selectedFrame.role));
    if (isHarmonyFrame) {
      pushProgressionsSection();
    }

    // 2. Collapsible sound sections sorted by best tier present
    const sortedSections = [...filtered.bySection].sort((a, b) => {
      const bestA = a.items.reduce(
        (min, item) => Math.min(min, TIER_RANK[getSoundTierForRole(item, browseRole)]),
        2,
      );
      const bestB = b.items.reduce(
        (min, item) => Math.min(min, TIER_RANK[getSoundTierForRole(item, browseRole)]),
        2,
      );
      return bestA - bestB;
    });

    for (const group of sortedSections) {
      const secCollapsed = Boolean(collapsedSections[group.section]);
      const sectionTitle = group.section === 'noise' ? 'Noise / FX' : group.label;
      rows.push({
        kind: 'section-header',
        key: `sec:${group.section}`,
        sectionKey: group.section,
        title: sectionTitle,
        count: group.items.length,
        collapsed: secCollapsed,
      });

      if (secCollapsed) continue;

      const byTier: Record<SoundTier, IndexedSound[]> = {
        best: [],
        compatible: [],
        other: [],
      };
      for (const item of group.items) {
        byTier[getSoundTierForRole(item, browseRole)].push(item);
      }

      for (const tier of ['best', 'compatible', 'other'] as const) {
        const tierItems = byTier[tier];
        if (tierItems.length === 0) continue;
        rows.push({
          kind: 'tier-subheader',
          key: `tier:${group.section}:${tier}`,
          tier,
          label: TIER_HEADER_LABEL[tier],
          count: tierItems.length,
        });
        for (const item of tierItems) {
          rows.push({
            kind: 'sound',
            key: `${group.section}:${item.key}`,
            item,
            tier,
            sectionKey: group.section,
          });
        }
      }
    }

    if (!isHarmonyFrame) {
      pushProgressionsSection();
    }

    return rows;
  }, [
    showAll,
    filtered,
    browseRole,
    debouncedQuery,
    collapsedSections,
    progressions,
    chordItems,
    effectiveKey.root,
    effectiveKey.scale,
    selectedFrame,
  ]);

  const estimateRowSize = useCallback((row: ExplorerRow): number => {
    switch (row.kind) {
      case 'section-header':
        return 34;
      case 'tier-subheader':
        return 24;
      case 'sound':
        return 54;
      case 'progression':
        return 54;
      case 'chord':
        return 44;
    }
  }, []);

  const getRowKey = useCallback((row: ExplorerRow) => row.key, []);

  const renderRow = useCallback(
    (row: ExplorerRow) => {
      if (row.kind === 'section-header') {
        return (
          <button
            type="button"
            className="explorer-section-header"
            aria-expanded={!row.collapsed}
            onClick={() => toggleSection(row.sectionKey)}
          >
            <span className="explorer-section-left">
              {row.collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
              <span className="explorer-section-title">{row.title}</span>
              {row.subtitle && <span className="explorer-section-sub">{row.subtitle}</span>}
            </span>
            <span className="explorer-section-count">{row.count}</span>
          </button>
        );
      }

      if (row.kind === 'tier-subheader') {
        return (
          <div className={`explorer-tier-header is-${row.tier}`}>
            <span>{row.label}</span>
            <span className="explorer-tier-count">{row.count}</span>
          </div>
        );
      }

      if (row.kind === 'progression') {
        const { progression } = row;
        return (
          <div
            className="browser-item explorer-row explorer-progression-row"
            onClick={() => auditionProgression(progression.chords)}
            title="Click to preview progression, or click Use to fill Chords/Pad/Arp frame"
          >
            <ListMusic size={13} className="explorer-source-icon" aria-hidden="true" />
            <div className="browser-item-main">
              <div className="browser-item-top">
                <strong>{progression.label}</strong>
                <span className="tag-badge">{progression.roman}</span>
              </div>
              <small>Diatonic progression ({effectiveKey.root} {effectiveKey.scale})</small>
            </div>
            <div
              className="browser-item-actions"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="mini-icon-btn explorer-play-btn"
                onClick={() => auditionProgression(progression.chords)}
                title="Preview progression"
                aria-label={`Preview ${progression.roman}`}
              >
                <Play size={11} />
              </button>
              <button
                type="button"
                className="mini-btn accent"
                onClick={() => onApplyProgression(progression.chords)}
                title="Fill Chords/Pad/Arp frame or stamp into selected step"
              >
                Use
              </button>
            </div>
          </div>
        );
      }

      if (row.kind === 'chord') {
        return (
          <div
            className="browser-item draggable-item explorer-row explorer-chord-row"
            draggable
            onDragStart={(e) =>
              setStudioDragData(e, {
                kind: 'token',
                value: row.symbol,
                role: 'chords',
              })
            }
            onClick={() => auditionChord(row.symbol)}
            onDoubleClick={() => onStampToken(row.symbol, 0, 'chords')}
            title={`Drag ${row.symbol} onto a step, click to preview, or click Use`}
          >
            <GripVertical size={12} className="drag-grip" />
            <div className="browser-item-main">
              <div className="browser-item-top">
                <strong>{row.symbol}</strong>
                {row.roman && <span className="tag-badge">{row.roman}</span>}
                <code className="code-chip">{row.expanded}</code>
              </div>
            </div>
            <div
              className="browser-item-actions"
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="mini-icon-btn explorer-play-btn"
                onClick={() => auditionChord(row.symbol)}
                title={`Preview ${row.symbol}`}
                aria-label={`Preview ${row.symbol}`}
              >
                <Play size={11} />
              </button>
              <button
                type="button"
                className="mini-btn accent"
                onClick={() => onStampToken(row.symbol, 0, 'chords')}
                title="Stamp chord into selected step"
              >
                Use
              </button>
            </div>
          </div>
        );
      }

      // row.kind === 'sound'
      const { item, tier } = row;
      const isFav = favoriteSet.has(item.key) || favoriteSet.has(item.normalizedId);
      const isCurrent = isItemCurrentlyApplied(item, selectedFrame);
      const bestRole = getBestFitRoleForSound(item);
      const subParts = [item.description || item.id, item.era].filter(Boolean);

      return (
        <div
          className={`browser-item draggable-item explorer-row ${
            tier === 'other' ? 'is-tier-other' : ''
          } ${isCurrent ? 'selected' : ''}`}
          draggable
          onDragStart={(e) =>
            setStudioDragData(
              e,
              {
                kind: 'explorer-sound',
                soundKey: item.key,
                sourceType: SECTION_SOURCE_TYPE[item.section],
                sound: item.section === 'kits' ? 'bd' : item.id,
                ...(item.section === 'kits' ? { bank: item.bank || item.id } : {}),
                bestRole,
              },
              item.bank || item.id,
            )
          }
          onClick={() => auditionItem(item)}
          onDoubleClick={() => onApplyExplorerSound(item)}
          title={`Click to audition · Double-click or Use to apply · Drag onto Frame, Lane, or + Add Frame`}
        >
          <GripVertical size={12} className="drag-grip" />
          <SectionIcon section={item.section} />

          <div className="browser-item-main">
            <div className="browser-item-top">
              <strong>{item.label}</strong>
              <span className="explorer-row-badges">
                {tier === 'best' && (
                  <span className="tier-badge is-best" title="Best fit for role">
                    ★
                  </span>
                )}
                {tier === 'compatible' && (
                  <span className="tier-badge is-compatible" title="Compatible with role">
                    ○
                  </span>
                )}
                {item.variantCount !== undefined && item.variantCount > 1 && (
                  <span
                    className="variant-count-badge"
                    title={`${item.variantCount} sample variants`}
                  >
                    ×{item.variantCount}
                  </span>
                )}
              </span>
            </div>
            <small>{subParts.join(' · ')}</small>
          </div>

          <div
            className="browser-item-actions"
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className={`mini-icon-btn explorer-fav-btn ${isFav ? 'is-favorite' : ''}`}
              aria-pressed={isFav}
              aria-label={isFav ? `Remove ${item.label} from favorites` : `Favorite ${item.label}`}
              title={isFav ? 'Remove from Favorites' : 'Add to Favorites'}
              onClick={() => onToggleFavorite(item.key)}
            >
              <Heart size={12} fill={isFav ? 'currentColor' : 'none'} />
            </button>
            <button
              type="button"
              className="mini-icon-btn explorer-play-btn"
              onClick={() => auditionItem(item)}
              title={`Preview ${item.label}`}
              aria-label={`Preview ${item.label}`}
            >
              <Play size={11} />
            </button>
            <button
              type="button"
              className="mini-btn accent"
              onClick={() => onApplyExplorerSound(item)}
              title="Apply to selected frame"
            >
              Use
            </button>
          </div>
        </div>
      );
    },
    [
      auditionChord,
      auditionItem,
      auditionProgression,
      effectiveKey.root,
      effectiveKey.scale,
      favoriteSet,
      onApplyExplorerSound,
      onApplyProgression,
      onStampToken,
      onToggleFavorite,
      selectedFrame,
      toggleSection,
    ],
  );

  if (!open) {
    if (isOverlay) return null;
    return (
      <aside className="collapsed-rail left-rail" aria-label="Expand Explorer">
        <button
          type="button"
          className="rail-expand-btn"
          onClick={onToggleOpen}
          title="Expand Explorer"
        >
          <PanelLeftOpen size={14} />
          <span className="rail-vertical-label">EXPLORER</span>
        </button>
      </aside>
    );
  }

  return (
    <aside
      className={isOverlay ? 'sound-browser is-overlay' : 'sound-browser'}
      style={!isOverlay && width ? { width } : undefined}
      aria-label="Explorer"
    >
      <div className="browser-head">
        <span className="panel-title">EXPLORER</span>
        <div className="browser-head-right">
          <div className="variant-picker" title="Sample variation index (:0..:7)">
            <span>VAR</span>
            <select value={variant} onChange={(e) => setVariant(Number(e.target.value))}>
              {[0, 1, 2, 3, 4, 5, 6, 7].map((v) => (
                <option key={v} value={v}>:{v}</option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="mini-icon-btn"
            onClick={onToggleOpen}
            title="Collapse Explorer"
            aria-label="Collapse Explorer"
          >
            <PanelLeftClose size={13} />
          </button>
        </div>
      </div>

      <div className="browser-search">
        <Search size={13} />
        <input
          ref={searchInputRef}
          type="text"
          placeholder="Search 808, piano, supersaw… (/)"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          aria-label="Search Explorer sounds"
        />
        {searchInput && (
          <button
            type="button"
            className="explorer-search-clear"
            onClick={() => {
              setSearchInput('');
              setDebouncedQuery('');
              searchInputRef.current?.focus();
            }}
            aria-label="Clear search"
            title="Clear search"
          >
            <X size={12} />
          </button>
        )}
      </div>

      <div className="explorer-filter-bar">
        <div className="explorer-role-chips" role="group" aria-label="Browse by role">
          {BROWSE_ROLES.map((meta) => {
            const active = browseRole === meta.id;
            return (
              <button
                key={meta.id}
                type="button"
                className={`explorer-role-chip ${active ? 'active' : ''}`}
                aria-pressed={active}
                onClick={() => setBrowseRole(meta.id)}
                title={`Browse sounds ranked for ${meta.name}`}
              >
                <span style={{ color: meta.colorToken }} className="explorer-role-chip-icon">
                  <RoleIcon role={meta.id} size={11} />
                </span>
                <span>{meta.shortLabel}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className={`explorer-show-all-btn ${showAll ? 'active' : ''}`}
          aria-pressed={showAll}
          onClick={() => setShowAll((prev) => !prev)}
          title="Toggle flat alphabetical view across all sounds"
        >
          Show all
        </button>
      </div>

      {soundIndex.sampleStatus === 'loading' && (
        <div className="explorer-status-banner is-loading" role="status">
          <span>
            Loading sounds… ({loadedPackCount} of {totalPackCount} packs)
          </span>
        </div>
      )}

      {soundIndex.sampleStatus === 'offline-synths-only' && (
        <div className="explorer-status-banner is-offline" role="status">
          <span>Offline — synths only</span>
        </div>
      )}

      {soundIndex.sampleStatus === 'loading' && (
        <div className="explorer-skeleton-group" aria-hidden="true">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="explorer-skeleton-row">
              <div className="explorer-skeleton-bar is-title" />
              <div className="explorer-skeleton-bar is-sub" />
            </div>
          ))}
        </div>
      )}

      {virtualRows.length === 0 ? (
        <div className="explorer-empty-state">
          No sounds match &ldquo;{debouncedQuery}&rdquo;.
        </div>
      ) : (
        <VirtualList
          items={virtualRows}
          estimateSize={estimateRowSize}
          getItemKey={getRowKey}
          renderItem={renderRow}
          overscan={8}
          className="browser-list explorer-virtual-list"
          ariaLabel="Explorer sound list"
        />
      )}
    </aside>
  );
});
