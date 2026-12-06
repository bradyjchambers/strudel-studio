import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GripVertical, PanelLeftClose, PanelLeftOpen, Plus, Search, Volume2 } from 'lucide-react';
import {
  COMMON_CHORDS,
  DIRT_SAMPLES,
  DRUM_BANKS,
  DRUM_HITS,
  SYNTH_VOICES,
} from '../data/soundCatalog';
import { isLaneRole } from '../engine/frameHelpers';
import { expandChordSymbol } from '../engine/musicTheory';
import { strudelRuntime } from '../engine/strudelRuntime';
import type { BrowserCategory, Frame, Role } from '../types/studio';
import { setStudioDragData } from '../utils/dragPayload';

interface SoundBrowserProps {
  open: boolean;
  width?: number;
  isOverlay?: boolean;
  selectedFrame: Frame | undefined;
  onToggleOpen: () => void;
  onApplyBank: (bankId: string) => void;
  onApplySynth: (synthId: string) => void;
  onStampToken: (token: string, variant?: number, targetRole?: Role) => void;
}

export const SoundBrowser: React.FC<SoundBrowserProps> = React.memo(({
  open,
  width,
  isOverlay = false,
  selectedFrame,
  onToggleOpen,
  onApplyBank,
  onApplySynth,
  onStampToken,
}) => {
  const [category, setCategory] = useState<BrowserCategory>('drums');
  const [query, setQuery] = useState('');
  const [variant, setVariant] = useState(0);
  const prevFrameKeyRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    const id = selectedFrame?.id;
    const role = selectedFrame?.role;
    if (!id || !role) return;
    const key = `${id}:${role}`;
    if (key === prevFrameKeyRef.current) return;
    prevFrameKeyRef.current = key;
    switch (role) {
      case 'drums':
      case 'percussion':
        setCategory('banks');
        break;
      case 'chords':
        setCategory('chords');
        break;
      case 'sampler':
      case 'texture':
        setCategory('samples');
        break;
      case 'bass':
      case 'lead':
      case 'pad':
      case 'arp':
        setCategory('synths');
        break;
      default:
        break;
    }
  }, [selectedFrame?.id, selectedFrame?.role]);

  const q = query.trim().toLowerCase();

  const filteredBanks = useMemo(
    () =>
      DRUM_BANKS.filter(
        (b) =>
          !q ||
          b.label.toLowerCase().includes(q) ||
          b.id.toLowerCase().includes(q) ||
          b.character.toLowerCase().includes(q)
      ),
    [q]
  );

  const filteredDrums = useMemo(
    () =>
      DRUM_HITS.filter(
        (d) =>
          !q ||
          d.label.toLowerCase().includes(q) ||
          d.id.toLowerCase().includes(q) ||
          d.description.toLowerCase().includes(q)
      ),
    [q]
  );

  const filteredSamples = useMemo(
    () =>
      DIRT_SAMPLES.filter(
        (s) =>
          !q ||
          s.label.toLowerCase().includes(q) ||
          s.id.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q)
      ),
    [q]
  );

  const filteredSynths = useMemo(
    () =>
      SYNTH_VOICES.filter(
        (s) =>
          !q ||
          s.label.toLowerCase().includes(q) ||
          s.id.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q)
      ),
    [q]
  );

  const filteredChords = useMemo(
    () => COMMON_CHORDS.filter((c) => !q || c.toLowerCase().includes(q)),
    [q]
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

  const auditionDrum = (soundId: string, bankOverride?: string) => {
    const bank =
      bankOverride ?? selectedFrame?.source.bank ?? selectedFrame?.params.bank ?? 'RolandTR909';
    void strudelRuntime.audition(
      {
        s: soundId,
        ...(bank ? { bank } : {}),
        n: variant,
        gain: 0.85,
      },
      0.32
    );
  };

  const auditionSample = (sampleId: string) => {
    void strudelRuntime.audition({ s: sampleId, n: variant, gain: 0.85 }, 0.45);
  };

  const auditionSynth = (synthId: string) => {
    void strudelRuntime.audition({ note: 'c3', s: synthId, lpf: 2400, gain: 0.65 }, 0.4);
  };

  const auditionChord = (symbol: string) => {
    const expanded = expandChordSymbol(symbol, 3).replace(/^\[|\]$/g, '');
    const notes = expanded.split(',').map((n) => n.trim()).filter(Boolean);
    const voice = selectedFrame?.source.sound || selectedFrame?.params.sound || 'supersaw';
    notes.forEach((n) => {
      void strudelRuntime.audition({ note: n, s: voice, lpf: 2200, gain: 0.25 }, 0.65);
    });
  };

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
          type="text"
          placeholder="Search 808, amen, supersaw..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="browser-tabs" role="tablist">
        {(
          [
            ['banks', 'Kits'],
            ['drums', 'Drums'],
            ['samples', 'Samples'],
            ['synths', 'Synths'],
            ['chords', 'Chords'],
          ] as Array<[BrowserCategory, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={category === id}
            className={`browser-tab ${category === id ? 'active' : ''}`}
            onClick={() => setCategory(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="browser-drag-hint">
        Drag any sound onto a step slot, or click <strong>+</strong> to insert
      </div>

      <div className="browser-list">
        {category === 'banks' &&
          filteredBanks.map((bank) => {
            const isCurrent = Boolean(
              selectedFrame &&
                isLaneRole(selectedFrame.role) &&
                (selectedFrame.source.bank ?? selectedFrame.params.bank) === bank.id,
            );
            return (
              <div
                key={bank.id || 'default'}
                className={`browser-item draggable-item ${isCurrent ? 'selected' : ''}`}
                draggable
                onDragStart={(e) =>
                  setStudioDragData(e, { kind: 'bank', bankId: bank.id }, bank.id || 'default')
                }
                title="Drag onto any Drum frame or click Use"
              >
                <GripVertical size={12} className="drag-grip" />
                <div
                  className="browser-item-main"
                  onClick={() => auditionDrum('bd', bank.id)}
                >
                  <div className="browser-item-top">
                    <strong>{bank.label}</strong>
                    <span className="tag-badge">{bank.era}</span>
                  </div>
                  <small>{bank.character}</small>
                </div>
                <div className="browser-item-actions">
                  <button
                    type="button"
                    className="mini-icon-btn"
                    onClick={() => auditionDrum('sd', bank.id)}
                    title="Audition Snare"
                  >
                    <Volume2 size={13} />
                  </button>
                  <button
                    type="button"
                    className="mini-btn accent"
                    onClick={() => onApplyBank(bank.id)}
                    title="Assign this .bank() to selected Drum frame"
                  >
                    Use
                  </button>
                </div>
              </div>
            );
          })}

        {category === 'drums' &&
          filteredDrums.map((hit) => (
            <div
              key={hit.id}
              className="browser-item draggable-item"
              draggable
              onDragStart={(e) =>
                setStudioDragData(e, {
                  kind: 'token',
                  value: hit.id,
                  variant,
                  role: 'drums',
                })
              }
              title={`Drag ${hit.label} (${hit.id}) onto any step slot!`}
            >
              <GripVertical size={12} className="drag-grip" />
              <div
                className="browser-item-main"
                onClick={() => auditionDrum(hit.id)}
              >
                <div className="browser-item-top">
                  <strong>{hit.label}</strong>
                  <code className="code-chip">{variant > 0 ? `${hit.id}:${variant}` : hit.id}</code>
                </div>
                <small>{hit.description}</small>
              </div>
              <div className="browser-item-actions">
                <button
                  type="button"
                  className="mini-icon-btn"
                  onClick={() => auditionDrum(hit.id)}
                  title="Audition"
                >
                  <Volume2 size={13} />
                </button>
                <button
                  type="button"
                  className="mini-icon-btn accent"
                  onClick={() => onStampToken(hit.id, variant, 'drums')}
                  title="Insert into selected/empty step or append"
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>
          ))}

        {category === 'samples' &&
          filteredSamples.map((smp) => (
            <div
              key={smp.id}
              className="browser-item draggable-item"
              draggable
              onDragStart={(e) =>
                setStudioDragData(e, {
                  kind: 'token',
                  value: smp.id,
                  variant,
                  role: 'drums',
                })
              }
              title={`Drag ${smp.label} (${smp.id}) onto any step slot!`}
            >
              <GripVertical size={12} className="drag-grip" />
              <div
                className="browser-item-main"
                onClick={() => auditionSample(smp.id)}
              >
                <div className="browser-item-top">
                  <strong>{smp.label}</strong>
                  <code className="code-chip">{variant > 0 ? `${smp.id}:${variant}` : smp.id}</code>
                </div>
                <small>{smp.description}</small>
              </div>
              <div className="browser-item-actions">
                <button
                  type="button"
                  className="mini-icon-btn"
                  onClick={() => auditionSample(smp.id)}
                  title="Audition"
                >
                  <Volume2 size={13} />
                </button>
                <button
                  type="button"
                  className="mini-icon-btn accent"
                  onClick={() => onStampToken(smp.id, variant, 'drums')}
                  title="Insert into selected/empty step or append"
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>
          ))}

        {category === 'synths' &&
          filteredSynths.map((syn) => {
            const isCurrent = Boolean(
              selectedFrame &&
                !isLaneRole(selectedFrame.role) &&
                selectedFrame.role !== 'custom' &&
                (selectedFrame.source.sound || selectedFrame.params.sound) === syn.id,
            );
            return (
              <div
                key={syn.id}
                className={`browser-item draggable-item ${isCurrent ? 'selected' : ''}`}
                draggable
                onDragStart={(e) =>
                  setStudioDragData(e, { kind: 'synth', synthId: syn.id }, syn.id)
                }
                title="Drag onto any frame to set its synth voice, or click Use"
              >
                <GripVertical size={12} className="drag-grip" />
                <div
                  className="browser-item-main"
                  onClick={() => auditionSynth(syn.id)}
                >
                  <div className="browser-item-top">
                    <strong>{syn.label}</strong>
                    <code className="code-chip">{syn.id}</code>
                  </div>
                  <small>{syn.description}</small>
                </div>
                <div className="browser-item-actions">
                  <button
                    type="button"
                    className="mini-icon-btn"
                    onClick={() => auditionSynth(syn.id)}
                    title="Audition"
                  >
                    <Volume2 size={13} />
                  </button>
                  <button
                    type="button"
                    className="mini-btn accent"
                    onClick={() => onApplySynth(syn.id)}
                    title="Set .s() synth on selected frame"
                  >
                    Use
                  </button>
                </div>
              </div>
            );
          })}

        {category === 'chords' &&
          filteredChords.map((chord) => (
            <div
              key={chord}
              className="browser-item draggable-item"
              draggable
              onDragStart={(e) =>
                setStudioDragData(e, {
                  kind: 'token',
                  value: chord,
                  role: 'chords',
                })
              }
              title={`Drag ${chord} onto any step slot!`}
            >
              <GripVertical size={12} className="drag-grip" />
              <div
                className="browser-item-main"
                onClick={() => auditionChord(chord)}
              >
                <div className="browser-item-top">
                  <strong>{chord}</strong>
                  <code className="code-chip">{expandChordSymbol(chord, 3)}</code>
                </div>
              </div>
              <div className="browser-item-actions">
                <button
                  type="button"
                  className="mini-icon-btn"
                  onClick={() => auditionChord(chord)}
                  title="Audition chord"
                >
                  <Volume2 size={13} />
                </button>
                <button
                  type="button"
                  className="mini-icon-btn accent"
                  onClick={() => onStampToken(chord, 0, 'chords')}
                  title="Insert chord onto frame"
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>
          ))}
      </div>
    </aside>
  );
});
