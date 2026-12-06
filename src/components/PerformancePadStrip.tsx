import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Delete, Eraser, Trash2 } from 'lucide-react';
import { DIRT_SAMPLES, DRUM_HITS } from '../data/soundCatalog';
import { isLaneRole, resolveEffectiveKey } from '../engine/frameHelpers';
import {
  expandChordSymbol,
  getDiatonicChords,
  resolveScaleDegreeLabel,
  resolveScaleDegreeStrudelNote,
} from '../engine/musicTheory';
import { strudelRuntime } from '../engine/strudelRuntime';
import type {
  Cell,
  Frame,
  Lane,
  PadInteractionMode,
  ProjectKey,
} from '../types/studio';
import { setStudioDragData } from '../utils/dragPayload';

interface PerformancePadStripProps {
  frame: Frame | undefined;
  selectedLane: Lane | undefined;
  selectedCell: Cell | undefined;
  selectedCellIndex: number;
  padMode: PadInteractionMode;
  open: boolean;
  projectKey: ProjectKey;
  onChangePadMode: (m: PadInteractionMode) => void;
  onToggleOpen: () => void;
  onPadPress: (value: string) => void;
  onRemoveLastCell: () => void;
  onUpdateSelectedCell: (updater: (c: Cell) => Cell) => void;
  onDeleteSelectedCell: () => void;
}

const CHROMATIC_NOTES = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'];

export const PerformancePadStrip: React.FC<PerformancePadStripProps> = React.memo(({
  frame,
  selectedLane,
  selectedCell,
  selectedCellIndex,
  padMode,
  open,
  projectKey,
  onChangePadMode,
  onToggleOpen,
  onPadPress,
  onRemoveLastCell,
  onUpdateSelectedCell,
  onDeleteSelectedCell,
}) => {
  const selectedNotesKey = selectedCell ? selectedCell.notes.join(',') : '';
  const [notesDraft, setNotesDraft] = useState(selectedNotesKey);

  useEffect(() => {
    setNotesDraft(selectedNotesKey);
  }, [selectedCell?.id, selectedNotesKey]);

  if (!open) {
    return (
      <section className="step-editor-collapsed" aria-label="Step Editor (Collapsed)">
        <span className="panel-title">STEP EDITOR</span>
        <button
          type="button"
          className="mini-btn"
          onClick={onToggleOpen}
          title="Expand Step Editor"
          aria-label="Expand Step Editor"
        >
          <ChevronUp size={13} />
        </button>
      </section>
    );
  }

  if (!frame) return null;

  const laneMode = isLaneRole(frame.role);
  const resolvedKey = resolveEffectiveKey(frame.key, projectKey);
  const effectiveKey = resolvedKey ?? projectKey;
  const isFreeKey = frame.key.mode === 'free';
  const octave = frame.octave ?? frame.params.noteOctave;

  const auditionPad = (val: string) => {
    if (val === '~') return;
    const soundId = frame.source.sound || frame.params.sound;
    const bankId =
      laneMode && selectedLane?.bank !== undefined
        ? selectedLane.bank
        : (frame.source.bank ?? frame.params.bank);

    if (laneMode || frame.pitchInput === 'none') {
      void strudelRuntime.audition(
        {
          s: val,
          ...(bankId ? { bank: bankId } : {}),
          gain: frame.params.gain,
        },
        0.32,
      );
      return;
    }

    if (frame.pitchInput === 'degrees') {
      const deg = Number(val);
      if (Number.isFinite(deg)) {
        const note = resolveScaleDegreeStrudelNote(deg, effectiveKey.root, effectiveKey.scale, octave);
        void strudelRuntime.audition(
          {
            note,
            s: soundId || 'sawtooth',
            lpf: Math.min(18000, frame.params.lpf),
            gain: Math.min(0.85, frame.params.gain),
          },
          0.35,
        );
      }
      return;
    }

    if (frame.pitchInput === 'chords') {
      const expanded = expandChordSymbol(val, octave).replace(/^\[|\]$/g, '');
      expanded
        .split(',')
        .map((n) => n.trim())
        .filter(Boolean)
        .forEach((n) => {
          void strudelRuntime.audition(
            { note: n, s: soundId || 'supersaw', lpf: 2400, gain: 0.25 },
            0.55,
          );
        });
      return;
    }

    // notes mode
    void strudelRuntime.audition(
      { note: val, s: soundId || 'sawtooth', lpf: 2400, gain: 0.65 },
      0.35,
    );
  };

  const handlePadClick = (val: string) => {
    auditionPad(val);
    if (padMode !== 'audition') {
      onPadPress(val);
    }
  };

  const diatonicChords = getDiatonicChords(effectiveKey.root, effectiveKey.scale);
  const isSelectedEmpty = Boolean(
    selectedCell && !selectedCell.active && selectedCell.notes.length === 0,
  );

  return (
    <section className="pad-strip" aria-label="Performance Pads and Step Inspector">
      {/* Left: Context-Aware Quick Stamp & Drag Pads */}
      <div className="pad-strip-left">
        <div className="pad-mode-switch">
          <span className="panel-title">STEP EDITOR</span>
          <div className="segmented">
            {(['stamp', 'replace', 'audition'] as PadInteractionMode[]).map((m) => (
              <button
                key={m}
                type="button"
                className={`seg-btn ${padMode === m ? 'active' : ''}`}
                onClick={() => onChangePadMode(m)}
                title={
                  m === 'stamp'
                    ? 'Stamp: Fill empty rest slots first, or append to end of frame'
                    : m === 'replace'
                      ? 'Replace: Overwrite currently selected step and advance'
                      : 'Audition: Preview sound only without editing pattern'
                }
              >
                {m.toUpperCase()}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="mini-btn draggable-pad"
            draggable
            onDragStart={(e) => setStudioDragData(e, { kind: 'token', value: '~' })}
            onClick={() => handlePadClick('~')}
            title="Click or drag onto a step to insert a Rest (~)"
          >
            ~ Rest
          </button>

          <button
            type="button"
            className="mini-btn danger"
            onClick={onRemoveLastCell}
            title="Remove last step on frame"
          >
            <Delete size={12} />
          </button>

          <span className="pad-hint-inline">
            {isSelectedEmpty
              ? `Step #${selectedCellIndex + 1} armed — click or drag any pad to fill`
              : isFreeKey && (frame.pitchInput === 'degrees' || frame.pitchInput === 'chords')
                ? `Free key (previewing ${effectiveKey.root} ${effectiveKey.scale}) — drag or click to stamp`
                : 'Drag any pad onto a step, or click to stamp'}
          </span>

          <button
            type="button"
            className="mini-btn rack-collapse-btn"
            onClick={onToggleOpen}
            title="Collapse Step Editor"
            aria-label="Collapse Step Editor"
          >
            <ChevronDown size={13} />
          </button>
        </div>

        <div className="pad-bank">
          {laneMode &&
            DRUM_HITS.map((hit) => (
              <button
                key={hit.id}
                type="button"
                draggable
                onDragStart={(e) =>
                  setStudioDragData(e, { kind: 'token', value: hit.id, role: frame.role })
                }
                className="perf-pad draggable-pad"
                style={{ '--pad-accent': hit.color || 'var(--accent-secondary)' } as React.CSSProperties}
                onClick={() => handlePadClick(hit.id)}
                title={`Click to ${padMode} or drag ${hit.label} (${hit.id}) onto any step!`}
              >
                <span className="perf-pad-main">{hit.shortLabel}</span>
                <span className="perf-pad-sub">{hit.label}</span>
              </button>
            ))}

          {!laneMode &&
            frame.role !== 'custom' &&
            frame.pitchInput === 'none' &&
            DIRT_SAMPLES.slice(0, 14).map((smp) => (
              <button
                key={smp.id}
                type="button"
                draggable
                onDragStart={(e) =>
                  setStudioDragData(e, { kind: 'token', value: smp.id, role: frame.role })
                }
                className="perf-pad draggable-pad"
                style={{ '--pad-accent': frame.color } as React.CSSProperties}
                onClick={() => handlePadClick(smp.id)}
                title={`Click to ${padMode} or drag ${smp.label} (${smp.id}) onto any step!`}
              >
                <span className="perf-pad-main">{smp.shortLabel}</span>
                <span className="perf-pad-sub">{smp.label}</span>
              </button>
            ))}

          {frame.role !== 'custom' &&
            frame.pitchInput === 'degrees' &&
            [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((deg) => (
              <button
                key={deg}
                type="button"
                draggable
                onDragStart={(e) =>
                  setStudioDragData(e, { kind: 'token', value: String(deg), role: frame.role })
                }
                className={`perf-pad draggable-pad ${deg === 0 || deg === 7 ? 'root-pad' : ''}`}
                style={{ '--pad-accent': frame.color } as React.CSSProperties}
                onClick={() => handlePadClick(String(deg))}
                title="Click or drag onto any step slot"
              >
                <span className="perf-pad-main">{deg >= 0 ? `+${deg}` : deg}</span>
                <span className="perf-pad-sub">
                  {resolveScaleDegreeLabel(deg, effectiveKey.root, effectiveKey.scale, octave)}
                </span>
              </button>
            ))}

          {frame.role !== 'custom' &&
            frame.pitchInput === 'notes' &&
            CHROMATIC_NOTES.map((note) => {
              const token = `${note}${octave}`;
              const isSharp = note.includes('b');
              return (
                <button
                  key={token}
                  type="button"
                  draggable
                  onDragStart={(e) =>
                    setStudioDragData(e, { kind: 'token', value: token, role: frame.role })
                  }
                  className={`perf-pad draggable-pad ${isSharp ? 'black-key' : ''}`}
                  style={{ '--pad-accent': frame.color } as React.CSSProperties}
                  onClick={() => handlePadClick(token)}
                  title="Click or drag onto any step slot"
                >
                  <span className="perf-pad-main">{note.toUpperCase()}</span>
                  <span className="perf-pad-sub">{octave}</span>
                </button>
              );
            })}

          {frame.role !== 'custom' &&
            frame.pitchInput === 'chords' &&
            diatonicChords.map((ch) => (
              <button
                key={ch.symbol}
                type="button"
                draggable
                onDragStart={(e) =>
                  setStudioDragData(e, { kind: 'token', value: ch.symbol, role: frame.role })
                }
                className="perf-pad chord-pad draggable-pad"
                style={{ '--pad-accent': frame.color } as React.CSSProperties}
                onClick={() => handlePadClick(ch.symbol)}
                title={`${ch.notes} — Click or drag onto any step slot`}
              >
                <span className="perf-pad-main">{ch.symbol}</span>
                <span className="perf-pad-sub">{ch.roman}</span>
              </button>
            ))}

          {frame.role === 'custom' && (
            <span className="muted-hint">
              Raw Code frame active — edit code directly inside the frame box above.
            </span>
          )}
        </div>
      </div>

      {/* Right: Selected Cell Inspector (Notes/Hits, Length, Variant, Ratchet, Probability, Alternation) */}
      <div className="step-inspector">
        <div className="inspector-head">
          <span className="panel-title">
            {selectedCell ? `STEP #${selectedCellIndex + 1} INSPECTOR` : 'STEP INSPECTOR'}
          </span>
          {selectedCell ? (
            <div className="inspector-head-actions">
              <button
                type="button"
                className={`mini-pill ${selectedCell.active ? 'active' : ''}`}
                onClick={() =>
                  onUpdateSelectedCell((c) => {
                    const fallbackNote = laneMode
                      ? [selectedLane?.sound || 'bd']
                      : frame.pitchInput === 'chords'
                        ? ['Cm7']
                        : frame.pitchInput === 'degrees'
                          ? ['0']
                          : frame.pitchInput === 'notes'
                            ? [`c${octave}`]
                            : [frame.source.sound || 'bd'];
                    return {
                      ...c,
                      notes: c.notes.length === 0 ? fallbackNote : c.notes,
                      active: !c.active,
                    };
                  })
                }
                title="Toggle this step Active vs Muted (~)"
              >
                {selectedCell.active ? 'ON' : 'MUTED'}
              </button>
              <button
                type="button"
                className="mini-icon-btn"
                onClick={() =>
                  onUpdateSelectedCell((c) => ({
                    id: c.id,
                    notes: [],
                    length: 1,
                    active: false,
                  }))
                }
                title="Clear step back to empty rest slot (~)"
              >
                <Eraser size={12} />
              </button>
              <button
                type="button"
                className="mini-icon-btn danger"
                onClick={onDeleteSelectedCell}
                title="Remove step slot from frame"
              >
                <Trash2 size={12} />
              </button>
            </div>
          ) : null}
        </div>

        {selectedCell ? (
          <div className="inspector-controls">
            <label className="insp-field" title="Comma-separated notes or drum hits (e.g. c3,e3,g3)">
              <span>Notes / Hits</span>
              <input
                type="text"
                placeholder="e.g. c3,e3,g3"
                value={notesDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setNotesDraft(raw);
                  const list = raw
                    .split(',')
                    .map((n) => n.trim())
                    .filter((n) => n.length > 0 && n !== '~');
                  onUpdateSelectedCell((c) => ({
                    ...c,
                    notes: list,
                    active: list.length > 0,
                  }));
                }}
              />
            </label>

            <label className="insp-field" title="Held note length in grid steps (1..16)">
              <span>Len ({selectedCell.length})</span>
              <input
                type="number"
                min={1}
                max={16}
                value={selectedCell.length}
                onChange={(e) => {
                  const raw = Number(e.target.value);
                  const length = Number.isFinite(raw) ? Math.max(1, Math.min(16, Math.round(raw))) : 1;
                  onUpdateSelectedCell((c) => ({ ...c, length }));
                }}
              />
            </label>

            {laneMode && (
              <label className="insp-field" title="Sample variation :n">
                <span>Var :{selectedCell.variant ?? 0}</span>
                <input
                  type="number"
                  min={0}
                  max={15}
                  value={selectedCell.variant ?? 0}
                  onChange={(e) => {
                    const variant = Math.max(0, Math.min(15, Number(e.target.value) || 0));
                    onUpdateSelectedCell((c) => ({ ...c, variant }));
                  }}
                />
              </label>
            )}

            <label className="insp-field" title="Ratchet / subdivision (*1..*8)">
              <span>Ratchet *{selectedCell.subdiv ?? 1}</span>
              <select
                value={selectedCell.subdiv ?? 1}
                onChange={(e) => {
                  const subdiv = Number(e.target.value);
                  onUpdateSelectedCell((c) => ({ ...c, subdiv }));
                }}
              >
                {[1, 2, 3, 4, 6, 8].map((n) => (
                  <option key={n} value={n}>*{n}</option>
                ))}
              </select>
            </label>

            <label className="insp-field" title="Trigger probability (?0.1..1.0)">
              <span>Prob {Math.round((selectedCell.probability ?? 1) * 100)}%</span>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={selectedCell.probability ?? 1}
                onChange={(e) => {
                  const probability = Number(e.target.value);
                  onUpdateSelectedCell((c) => ({ ...c, probability }));
                }}
              />
            </label>

            <label className="insp-field wide" title="Cycle alternation <a b c> (comma-separated)">
              <span>Cycle Alt &lt;a,b&gt;</span>
              <input
                type="text"
                placeholder="e.g. bd,rim"
                value={(selectedCell.altValues || []).join(',')}
                onChange={(e) => {
                  const list = e.target.value
                    .split(',')
                    .map((x) => x.trim())
                    .filter(Boolean);
                  onUpdateSelectedCell((c) => ({
                    ...c,
                    altValues: list.length > 1 ? list : undefined,
                  }));
                }}
              />
            </label>
          </div>
        ) : (
          <div className="muted-hint">
            Drag any sound/pad onto a step slot, click a step to inspect/edit, or click a step's top LED (or right-click) to mute.
          </div>
        )}
      </div>
    </section>
  );
});
