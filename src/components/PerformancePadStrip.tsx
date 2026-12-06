import React from 'react';
import { ChevronDown, ChevronUp, Delete, Eraser, Trash2 } from 'lucide-react';
import { DRUM_HITS } from '../data/soundCatalog';
import {
  expandChordSymbol,
  getDiatonicChords,
  resolveScaleDegreeLabel,
  resolveScaleDegreeStrudelNote,
} from '../engine/musicTheory';
import { strudelRuntime } from '../engine/strudelRuntime';
import type { Frame, PadInteractionMode, StepItem } from '../types/studio';
import { setStudioDragData } from '../utils/dragPayload';

interface PerformancePadStripProps {
  frame: Frame | undefined;
  selectedStep: StepItem | undefined;
  selectedStepIndex: number;
  padMode: PadInteractionMode;
  rackOpen: boolean;
  scaleRoot: string;
  scaleType: string;
  onChangePadMode: (m: PadInteractionMode) => void;
  onToggleRack: () => void;
  onPadPress: (value: string) => void;
  onRemoveLastStep: () => void;
  onUpdateSelectedStep: (updater: (s: StepItem) => StepItem) => void;
  onDeleteSelectedStep: () => void;
}

const CHROMATIC_NOTES = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'];

export const PerformancePadStrip: React.FC<PerformancePadStripProps> = React.memo(({
  frame,
  selectedStep,
  selectedStepIndex,
  padMode,
  rackOpen,
  scaleRoot,
  scaleType,
  onChangePadMode,
  onToggleRack,
  onPadPress,
  onRemoveLastStep,
  onUpdateSelectedStep,
  onDeleteSelectedStep,
}) => {
  if (!frame) return null;

  const auditionPad = (val: string) => {
    if (val === '~') return;
    if (frame.role === 'drum') {
      void strudelRuntime.audition(
        {
          s: val,
          ...(frame.params.bank ? { bank: frame.params.bank } : {}),
          gain: frame.params.gain,
        },
        0.32
      );
      return;
    }

    if (frame.role === 'scale') {
      const deg = Number(val);
      if (Number.isFinite(deg)) {
        const note = resolveScaleDegreeStrudelNote(deg, scaleRoot, scaleType, frame.params.noteOctave);
        void strudelRuntime.audition(
          {
            note,
            s: frame.params.sound || 'sawtooth',
            lpf: Math.min(18000, frame.params.lpf),
            gain: Math.min(0.85, frame.params.gain),
          },
          0.35
        );
      }
      return;
    }

    if (frame.role === 'chord') {
      const expanded = expandChordSymbol(val, frame.params.noteOctave).replace(/^\[|\]$/g, '');
      expanded
        .split(',')
        .map((n) => n.trim())
        .filter(Boolean)
        .forEach((n) => {
          void strudelRuntime.audition(
            { note: n, s: frame.params.sound || 'supersaw', lpf: 2400, gain: 0.25 },
            0.55
          );
        });
      return;
    }

    // note role
    void strudelRuntime.audition(
      { note: val, s: frame.params.sound || 'sawtooth', lpf: 2400, gain: 0.65 },
      0.35
    );
  };

  const handlePadClick = (val: string) => {
    auditionPad(val);
    if (padMode !== 'audition') {
      onPadPress(val);
    }
  };

  const diatonicChords = getDiatonicChords(scaleRoot, scaleType);
  const isSelectedEmpty = Boolean(selectedStep && (!selectedStep.active && selectedStep.value === '~'));

  return (
    <section className="pad-strip" aria-label="Performance Pads and Step Inspector">
      {/* Left: Context-Aware Quick Stamp & Drag Pads */}
      <div className="pad-strip-left">
        <div className="pad-mode-switch">
          <span className="panel-title">PADS</span>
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
            onClick={onRemoveLastStep}
            title="Remove last step on frame"
          >
            <Delete size={12} />
          </button>

          <span className="pad-hint-inline">
            {isSelectedEmpty
              ? `Step #${selectedStepIndex + 1} armed — click or drag any pad to fill`
              : 'Drag any pad onto a step, or click to stamp'}
          </span>

          <button
            type="button"
            className={`mini-btn rack-collapse-btn ${rackOpen ? 'active' : ''}`}
            onClick={onToggleRack}
            title={rackOpen ? 'Collapse bottom FX Device Rack' : 'Expand bottom FX Device Rack'}
          >
            <span>FX Rack</span>
            {rackOpen ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
          </button>
        </div>

        <div className="pad-bank">
          {frame.role === 'drum' &&
            DRUM_HITS.map((hit) => (
              <button
                key={hit.id}
                type="button"
                draggable
                onDragStart={(e) =>
                  setStudioDragData(e, { kind: 'token', value: hit.id, role: 'drum' })
                }
                className="perf-pad draggable-pad"
                style={{ '--pad-accent': hit.color || 'var(--accent-cyan)' } as React.CSSProperties}
                onClick={() => handlePadClick(hit.id)}
                title={`Click to ${padMode} or drag ${hit.label} (${hit.id}) onto any step!`}
              >
                <span className="perf-pad-main">{hit.shortLabel}</span>
                <span className="perf-pad-sub">{hit.label}</span>
              </button>
            ))}

          {frame.role === 'scale' &&
            [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((deg) => (
              <button
                key={deg}
                type="button"
                draggable
                onDragStart={(e) =>
                  setStudioDragData(e, { kind: 'token', value: String(deg), role: 'scale' })
                }
                className={`perf-pad draggable-pad ${deg === 0 || deg === 7 ? 'root-pad' : ''}`}
                style={{ '--pad-accent': frame.color } as React.CSSProperties}
                onClick={() => handlePadClick(String(deg))}
                title="Click or drag onto any step slot"
              >
                <span className="perf-pad-main">{deg >= 0 ? `+${deg}` : deg}</span>
                <span className="perf-pad-sub">
                  {resolveScaleDegreeLabel(deg, scaleRoot, scaleType, frame.params.noteOctave)}
                </span>
              </button>
            ))}

          {frame.role === 'note' &&
            CHROMATIC_NOTES.map((note) => {
              const token = `${note}${frame.params.noteOctave}`;
              const isSharp = note.includes('b');
              return (
                <button
                  key={token}
                  type="button"
                  draggable
                  onDragStart={(e) =>
                    setStudioDragData(e, { kind: 'token', value: token, role: 'note' })
                  }
                  className={`perf-pad draggable-pad ${isSharp ? 'black-key' : ''}`}
                  style={{ '--pad-accent': frame.color } as React.CSSProperties}
                  onClick={() => handlePadClick(token)}
                  title="Click or drag onto any step slot"
                >
                  <span className="perf-pad-main">{note.toUpperCase()}</span>
                  <span className="perf-pad-sub">{frame.params.noteOctave}</span>
                </button>
              );
            })}

          {frame.role === 'chord' &&
            diatonicChords.map((ch) => (
              <button
                key={ch.symbol}
                type="button"
                draggable
                onDragStart={(e) =>
                  setStudioDragData(e, { kind: 'token', value: ch.symbol, role: 'chord' })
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
            <span className="muted-hint">Raw Code frame active — edit code directly inside the frame box above.</span>
          )}
        </div>
      </div>

      {/* Right: Selected Step Inspector (Variant, Ratchet, Probability, Alternation) */}
      <div className="step-inspector">
        <div className="inspector-head">
          <span className="panel-title">
            {selectedStep ? `STEP #${selectedStepIndex + 1} INSPECTOR` : 'STEP INSPECTOR'}
          </span>
          {selectedStep ? (
            <div className="inspector-head-actions">
              <button
                type="button"
                className={`mini-pill ${selectedStep.active ? 'active' : ''}`}
                onClick={() =>
                  onUpdateSelectedStep((s) => ({
                    ...s,
                    value: s.value === '~' ? (frame.role === 'drum' ? 'bd' : '0') : s.value,
                    active: !s.active,
                  }))
                }
                title="Toggle this step Active vs Muted (~)"
              >
                {selectedStep.active ? 'ON' : 'MUTED'}
              </button>
              <button
                type="button"
                className="mini-icon-btn"
                onClick={() =>
                  onUpdateSelectedStep((s) => ({
                    ...s,
                    value: '~',
                    active: false,
                    variant: undefined,
                    subdiv: undefined,
                    probability: undefined,
                    altValues: undefined,
                  }))
                }
                title="Clear step back to empty rest slot (~)"
              >
                <Eraser size={12} />
              </button>
              <button
                type="button"
                className="mini-icon-btn danger"
                onClick={onDeleteSelectedStep}
                title="Remove step slot from frame"
              >
                <Trash2 size={12} />
              </button>
            </div>
          ) : null}
        </div>

        {selectedStep ? (
          <div className="inspector-controls">
            <label className="insp-field">
              <span>Sound / Note</span>
              <input
                type="text"
                value={selectedStep.value}
                onChange={(e) => {
                  const value = e.target.value;
                  onUpdateSelectedStep((s) => ({
                    ...s,
                    value,
                    active: value.trim() !== '' && value.trim() !== '~',
                  }));
                }}
              />
            </label>

            {frame.role === 'drum' && (
              <label className="insp-field" title="Sample variation :n">
                <span>Var :{selectedStep.variant ?? 0}</span>
                <input
                  type="number"
                  min={0}
                  max={15}
                  value={selectedStep.variant ?? 0}
                  onChange={(e) => {
                    const variant = Math.max(0, Math.min(15, Number(e.target.value) || 0));
                    onUpdateSelectedStep((s) => ({ ...s, variant }));
                  }}
                />
              </label>
            )}

            <label className="insp-field" title="Ratchet / subdivision (*1..*8)">
              <span>Ratchet *{selectedStep.subdiv ?? 1}</span>
              <select
                value={selectedStep.subdiv ?? 1}
                onChange={(e) => {
                  const subdiv = Number(e.target.value);
                  onUpdateSelectedStep((s) => ({ ...s, subdiv }));
                }}
              >
                {[1, 2, 3, 4, 6, 8].map((n) => (
                  <option key={n} value={n}>*{n}</option>
                ))}
              </select>
            </label>

            <label className="insp-field" title="Trigger probability (?0.1..1.0)">
              <span>Prob {Math.round((selectedStep.probability ?? 1) * 100)}%</span>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={selectedStep.probability ?? 1}
                onChange={(e) => {
                  const probability = Number(e.target.value);
                  onUpdateSelectedStep((s) => ({ ...s, probability }));
                }}
              />
            </label>

            <label className="insp-field wide" title="Cycle alternation <a b c> (comma-separated)">
              <span>Cycle Alt &lt;a,b&gt;</span>
              <input
                type="text"
                placeholder="e.g. bd,rim"
                value={(selectedStep.altValues || []).join(',')}
                onChange={(e) => {
                  const list = e.target.value
                    .split(',')
                    .map((x) => x.trim())
                    .filter(Boolean);
                  onUpdateSelectedStep((s) => ({
                    ...s,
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
