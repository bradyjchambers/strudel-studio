import React, { useMemo, useState } from 'react';
import { Copy, Shapes, Trash2, X } from 'lucide-react';
import { DIRT_SAMPLES, DRUM_BANKS, DRUM_HITS, SYNTH_VOICES } from '../data/soundCatalog';
import { compileFrameMiniNotation } from '../engine/compiler';
import {
  expandChordSymbol,
  generateEuclidean,
  resolveScaleDegreeLabel,
  resolveScaleDegreeStrudelNote,
} from '../engine/musicTheory';
import { strudelRuntime } from '../engine/strudelRuntime';
import type { Frame, Role, StepItem } from '../types/studio';
import {
  getStudioDragData,
  hasStudioDragData,
  setStudioDragData,
} from '../utils/dragPayload';
import { RotaryKnob } from './ui/RotaryKnob';

interface FrameRowProps {
  frame: Frame;
  isSelected: boolean;
  selectedStepId: string | null;
  activePlayheadStep: number;
  scaleRoot: string;
  scaleType: string;
  canDelete: boolean;
  onSelectFrame: () => void;
  onSelectStep: (stepId: string | null) => void;
  onToggleStepActive: (stepId: string) => void;
  onUpdateFrame: (updater: (f: Frame) => Frame) => void;
  onDuplicateFrame: () => void;
  onDeleteFrame: () => void;
}

const ROLE_LABELS: Array<{ id: Role; label: string }> = [
  { id: 'drum', label: 'DRUM' },
  { id: 'scale', label: 'SCALE' },
  { id: 'note', label: 'NOTE' },
  { id: 'chord', label: 'CHORD' },
  { id: 'custom', label: 'RAW' },
];

export const FrameRow: React.FC<FrameRowProps> = React.memo(({
  frame,
  isSelected,
  selectedStepId,
  activePlayheadStep,
  scaleRoot,
  scaleType,
  canDelete,
  onSelectFrame,
  onSelectStep,
  onToggleStepActive,
  onUpdateFrame,
  onDuplicateFrame,
  onDeleteFrame,
}) => {
  const [dropOverStepId, setDropOverStepId] = useState<string | null>(null);
  const [dropOverRow, setDropOverRow] = useState(false);

  const miniPreview = compileFrameMiniNotation(frame);
  const euclidOn = frame.transforms.euclid.enabled;

  const drumLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    DRUM_HITS.forEach((d) => map.set(d.id, d.label));
    DIRT_SAMPLES.forEach((s) => map.set(s.id, s.shortLabel));
    return map;
  }, []);

  const auditionTokenOnFrame = (val: string, variant = 0) => {
    if (!val || val === '~') return;
    if (frame.role === 'drum') {
      void strudelRuntime.audition(
        {
          s: val,
          ...(frame.params.bank ? { bank: frame.params.bank } : {}),
          n: variant,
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
          { note, s: frame.params.sound || 'sawtooth', lpf: Math.min(18000, frame.params.lpf), gain: 0.7 },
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
            0.5
          );
        });
      return;
    }
    void strudelRuntime.audition(
      { note: val, s: frame.params.sound || 'sawtooth', lpf: 2400, gain: 0.65 },
      0.35
    );
  };

  const formatStepDisplay = (step: StepItem): { main: string; sub?: string } => {
    if (step.value === '~') {
      return { main: '+', sub: 'empty' };
    }
    if (frame.role === 'scale') {
      const deg = Number(step.value);
      if (Number.isFinite(deg)) {
        return {
          main: step.value,
          sub: resolveScaleDegreeLabel(deg, scaleRoot, scaleType, frame.params.noteOctave),
        };
      }
    }
    if (frame.role === 'drum') {
      return {
        main: step.value,
        sub: drumLabelMap.get(step.value),
      };
    }
    return { main: step.value };
  };

  const handleAddEmptySteps = (count: number) => {
    const firstNewId = `st_${Date.now()}_0_${Math.random().toString(36).slice(2, 5)}`;
    onUpdateFrame((f) => {
      const roomLeft = Math.max(0, 32 - f.steps.length);
      const toAdd = Math.min(count, roomLeft);
      if (toAdd <= 0) return f;
      const added: StepItem[] = Array.from({ length: toAdd }, (_, idx) => ({
        id: idx === 0 ? firstNewId : `st_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        value: '~',
        active: false,
      }));
      return { ...f, steps: [...f.steps, ...added] };
    });
    onSelectFrame();
    onSelectStep(firstNewId);
  };

  const handleRemoveLast = () => {
    onUpdateFrame((f) => {
      if (f.steps.length <= 1) return f;
      return { ...f, steps: f.steps.slice(0, -1) };
    });
  };

  const handleDoubleLength = () => {
    onUpdateFrame((f) => {
      if (f.steps.length === 0 || f.steps.length > 16) return f;
      const dupes = f.steps.map((s) => ({
        ...s,
        id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      }));
      return { ...f, steps: [...f.steps, ...dupes] };
    });
  };

  const handleBakeEuclid = () => {
    const { sound, pulses, steps, offset } = frame.transforms.euclid;
    const bools = generateEuclidean(pulses, steps, offset);
    const baked: StepItem[] = bools.map((hit, idx) => ({
      id: `st_euc_${Date.now()}_${idx}`,
      value: hit ? sound || 'bd' : '~',
      active: hit,
    }));
    onUpdateFrame((f) => ({
      ...f,
      steps: baked,
      transforms: {
        ...f.transforms,
        euclid: { ...f.transforms.euclid, enabled: false },
      },
    }));
  };

  const handleDropOnStep = (e: React.DragEvent<HTMLElement>, targetStepId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDropOverStepId(null);
    setDropOverRow(false);

    const payload = getStudioDragData(e);
    if (!payload) return;

    onSelectFrame();

    if (payload.kind === 'token') {
      const val = payload.value;
      const variant = payload.variant ?? 0;
      auditionTokenOnFrame(val, variant);
      onUpdateFrame((f) => ({
        ...f,
        transforms: {
          ...f.transforms,
          euclid: { ...f.transforms.euclid, enabled: false },
        },
        steps: f.steps.map((s) =>
          s.id === targetStepId
            ? {
                ...s,
                value: val,
                active: val !== '~',
                variant: variant > 0 ? variant : undefined,
              }
            : s
        ),
      }));
      onSelectStep(targetStepId);
      return;
    }

    if (payload.kind === 'step' && payload.frameId === frame.id && payload.stepId !== targetStepId) {
      const copyMode = e.altKey;
      onUpdateFrame((f) => {
        const srcIdx = f.steps.findIndex((s) => s.id === payload.stepId);
        const dstIdx = f.steps.findIndex((s) => s.id === targetStepId);
        if (srcIdx < 0 || dstIdx < 0) return f;
        const next = [...f.steps];
        const src = next[srcIdx];
        if (copyMode) {
          next[dstIdx] = {
            ...src,
            id: next[dstIdx].id,
          };
        } else {
          const dst = next[dstIdx];
          next[dstIdx] = src;
          next[srcIdx] = dst;
        }
        return { ...f, steps: next };
      });
      onSelectStep(copyMode ? targetStepId : payload.stepId);
      return;
    }

    if (payload.kind === 'bank') {
      onUpdateFrame((f) => ({
        ...f,
        role: 'drum',
        params: { ...f.params, bank: payload.bankId },
      }));
    } else if (payload.kind === 'synth') {
      onUpdateFrame((f) => ({
        ...f,
        role: f.role === 'drum' ? 'scale' : f.role,
        params: { ...f.params, sound: payload.synthId },
      }));
    }
  };

  const handleDropOnRow = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    setDropOverRow(false);
    setDropOverStepId(null);

    const payload = getStudioDragData(e);
    if (!payload) return;

    onSelectFrame();

    if (payload.kind === 'bank') {
      onUpdateFrame((f) => ({
        ...f,
        role: 'drum',
        params: { ...f.params, bank: payload.bankId },
      }));
      return;
    }

    if (payload.kind === 'synth') {
      onUpdateFrame((f) => ({
        ...f,
        role: f.role === 'drum' ? 'scale' : f.role,
        params: { ...f.params, sound: payload.synthId },
      }));
      return;
    }

    if (payload.kind === 'token') {
      const val = payload.value;
      const variant = payload.variant ?? 0;
      auditionTokenOnFrame(val, variant);

      const newId = `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      let chosenStepId = newId;

      onUpdateFrame((f) => {
        const emptyIdx = f.steps.findIndex((s) => !s.active && s.value === '~');
        if (emptyIdx >= 0) {
          chosenStepId = f.steps[emptyIdx].id;
          const next = [...f.steps];
          next[emptyIdx] = {
            ...next[emptyIdx],
            value: val,
            active: val !== '~',
            variant: variant > 0 ? variant : undefined,
          };
          return { ...f, steps: next };
        }
        if (f.steps.length >= 32) return f;
        return {
          ...f,
          steps: [
            ...f.steps,
            {
              id: newId,
              value: val,
              active: val !== '~',
              ...(variant > 0 ? { variant } : {}),
            },
          ],
        };
      });
      onSelectStep(chosenStepId);
    }
  };

  return (
    <div
      className={`track-row ${isSelected ? 'selected' : ''} ${frame.muted ? 'is-muted' : ''} ${
        dropOverRow ? 'drop-over-row' : ''
      }`}
      style={{ '--frame-color': frame.color } as React.CSSProperties}
      onClick={onSelectFrame}
      onDragOver={(e) => {
        if (hasStudioDragData(e)) {
          e.preventDefault();
          setDropOverRow(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setDropOverRow(false);
        }
      }}
      onDrop={handleDropOnRow}
    >
      {/* Left Frame Mixer Header */}
      <div className="track-header">
        <div className="track-color-bar" style={{ background: frame.color }} />

        <div className="track-meta">
          <div className="track-title-row">
            <input
              type="text"
              className="track-name-input"
              value={frame.name}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                const name = e.target.value;
                onUpdateFrame((f) => ({ ...f, name }));
              }}
              aria-label="Frame name"
            />
            <span className="orbit-badge" title={`FX Bus Orbit ${frame.params.orbit}`}>
              ORB {frame.params.orbit}
            </span>
          </div>

          <div className="track-selects-row" onClick={(e) => e.stopPropagation()}>
            <select
              className="mini-select"
              value={frame.role}
              onChange={(e) => {
                const role = e.target.value as Role;
                onUpdateFrame((f) => ({
                  ...f,
                  role,
                  params: {
                    ...f.params,
                    sound: role === 'drum' ? 'bd' : f.params.sound === 'bd' ? 'sawtooth' : f.params.sound,
                  },
                }));
              }}
              aria-label="Frame role"
            >
              {ROLE_LABELS.map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>

            {frame.role === 'drum' ? (
              <select
                className="mini-select"
                value={frame.params.bank}
                onChange={(e) => {
                  const bank = e.target.value;
                  onUpdateFrame((f) => ({ ...f, params: { ...f.params, bank } }));
                }}
                aria-label="Drum machine bank"
              >
                {DRUM_BANKS.map((b) => (
                  <option key={b.id || 'default'} value={b.id}>{b.label}</option>
                ))}
              </select>
            ) : frame.role !== 'custom' ? (
              <select
                className="mini-select"
                value={frame.params.sound}
                onChange={(e) => {
                  const sound = e.target.value;
                  onUpdateFrame((f) => ({ ...f, params: { ...f.params, sound } }));
                }}
                aria-label="Synth voice"
              >
                {SYNTH_VOICES.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            ) : null}
          </div>
        </div>

        <div className="track-mixer-controls" onClick={(e) => e.stopPropagation()}>
          <div className="ms-buttons">
            <button
              type="button"
              className={`ms-btn mute ${frame.muted ? 'active' : ''}`}
              onClick={() => onUpdateFrame((f) => ({ ...f, muted: !f.muted }))}
              title="Mute Frame"
            >
              M
            </button>
            <button
              type="button"
              className={`ms-btn solo ${frame.solo ? 'active' : ''}`}
              onClick={() => onUpdateFrame((f) => ({ ...f, solo: !f.solo }))}
              title="Solo Frame"
            >
              S
            </button>
          </div>

          <RotaryKnob
            label="VOL"
            size="sm"
            value={frame.params.gain}
            min={0}
            max={1.3}
            step={0.02}
            defaultValue={0.75}
            accentColor={frame.color}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(gain) => onUpdateFrame((f) => ({ ...f, params: { ...f.params, gain } }))}
          />
          <RotaryKnob
            label="PAN"
            size="sm"
            bipolar
            value={frame.params.pan}
            min={0}
            max={1}
            step={0.02}
            defaultValue={0.5}
            accentColor={frame.color}
            format={(v) => (Math.abs(v - 0.5) < 0.03 ? 'C' : v < 0.5 ? `L${Math.round((0.5 - v) * 200)}` : `R${Math.round((v - 0.5) * 200)}`)}
            onChange={(pan) => onUpdateFrame((f) => ({ ...f, params: { ...f.params, pan } }))}
          />
        </div>
      </div>

      {/* Right Pattern Body */}
      <div className="track-body">
        {frame.role === 'custom' ? (
          <div className="custom-track-editor" onClick={(e) => e.stopPropagation()}>
            <textarea
              value={frame.customCode}
              placeholder='s("bd [sd,cp] hh*4").bank("RolandTR909").room(0.4)'
              onChange={(e) => {
                const customCode = e.target.value;
                onUpdateFrame((f) => ({ ...f, customCode }));
              }}
            />
          </div>
        ) : (
          <>
            {/* Step Grid or Euclidean Visualizer */}
            <div className="steps-grid-wrap">
              {euclidOn ? (
                <div className="euclid-bar" onClick={(e) => e.stopPropagation()}>
                  <div className="euclid-dots">
                    {generateEuclidean(
                      frame.transforms.euclid.pulses,
                      frame.transforms.euclid.steps,
                      frame.transforms.euclid.offset
                    ).map((hit, idx) => (
                      <span
                        key={idx}
                        className={`euclid-dot ${hit ? 'hit' : ''} ${
                          activePlayheadStep >= 0 &&
                          Math.floor((activePlayheadStep / Math.max(1, frame.steps.length)) * frame.transforms.euclid.steps) === idx
                            ? 'now'
                            : ''
                        }`}
                      >
                        {hit ? frame.transforms.euclid.sound : '·'}
                      </span>
                    ))}
                  </div>
                  <div className="euclid-controls">
                    <label>
                      Sound
                      <input
                        type="text"
                        value={frame.transforms.euclid.sound}
                        onChange={(e) =>
                          onUpdateFrame((f) => ({
                            ...f,
                            transforms: {
                              ...f.transforms,
                              euclid: { ...f.transforms.euclid, sound: e.target.value },
                            },
                          }))
                        }
                      />
                    </label>
                    <label>
                      Pulses ({frame.transforms.euclid.pulses})
                      <input
                        type="range"
                        min={0}
                        max={frame.transforms.euclid.steps}
                        value={frame.transforms.euclid.pulses}
                        onChange={(e) =>
                          onUpdateFrame((f) => ({
                            ...f,
                            transforms: {
                              ...f.transforms,
                              euclid: { ...f.transforms.euclid, pulses: Number(e.target.value) },
                            },
                          }))
                        }
                      />
                    </label>
                    <label>
                      Steps ({frame.transforms.euclid.steps})
                      <input
                        type="range"
                        min={2}
                        max={24}
                        value={frame.transforms.euclid.steps}
                        onChange={(e) =>
                          onUpdateFrame((f) => {
                            const steps = Number(e.target.value);
                            return {
                              ...f,
                              transforms: {
                                ...f.transforms,
                                euclid: {
                                  ...f.transforms.euclid,
                                  steps,
                                  pulses: Math.min(steps, f.transforms.euclid.pulses),
                                },
                              },
                            };
                          })
                        }
                      />
                    </label>
                    <label>
                      Rot ({frame.transforms.euclid.offset})
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, frame.transforms.euclid.steps - 1)}
                        value={frame.transforms.euclid.offset}
                        onChange={(e) =>
                          onUpdateFrame((f) => ({
                            ...f,
                            transforms: {
                              ...f.transforms,
                              euclid: { ...f.transforms.euclid, offset: Number(e.target.value) },
                            },
                          }))
                        }
                      />
                    </label>
                    <button type="button" className="mini-btn accent" onClick={handleBakeEuclid}>
                      Bake to Steps
                    </button>
                  </div>
                </div>
              ) : (
                <div className="step-chips">
                  {frame.steps.map((step, idx) => {
                    const isPlayingNow = activePlayheadStep === idx;
                    const isStepSelected = selectedStepId === step.id;
                    const isEmptySlot = step.value === '~';
                    const isDropTarget = dropOverStepId === step.id;
                    const display = formatStepDisplay(step);

                    return (
                      <div
                        key={step.id}
                        draggable
                        onDragStart={(e) => {
                          e.stopPropagation();
                          setStudioDragData(
                            e,
                            { kind: 'step', frameId: frame.id, stepId: step.id },
                            step.value
                          );
                        }}
                        onDragOver={(e) => {
                          if (hasStudioDragData(e)) {
                            e.preventDefault();
                            e.stopPropagation();
                            setDropOverStepId(step.id);
                            setDropOverRow(false);
                          }
                        }}
                        onDragLeave={() => {
                          if (dropOverStepId === step.id) setDropOverStepId(null);
                        }}
                        onDrop={(e) => handleDropOnStep(e, step.id)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onSelectFrame();
                          onSelectStep(step.id);
                          onToggleStepActive(step.id);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectFrame();
                          onSelectStep(step.id);
                          if (step.active && step.value !== '~') {
                            auditionTokenOnFrame(step.value, step.variant ?? 0);
                          }
                        }}
                        className={`step-chip ${
                          isEmptySlot ? 'empty-slot' : step.active ? 'active' : 'muted-step'
                        } ${isPlayingNow ? 'playhead' : ''} ${
                          isStepSelected ? 'step-selected' : ''
                        } ${isDropTarget ? 'drop-target' : ''}`}
                        title={
                          isEmptySlot
                            ? `Step ${idx + 1} (Empty) — Drag any sound/pad here, or click a pad while selected`
                            : `Step ${idx + 1}: ${step.value} — Click to select/inspect · Click LED or Right-Click to mute · Drag to swap (Alt+Drag to copy)`
                        }
                      >
                        <div className="step-top-bar">
                          <span className="step-idx">{idx + 1}</span>
                          <button
                            type="button"
                            className={`step-led-btn ${step.active && !isEmptySlot ? 'on' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectFrame();
                              onSelectStep(step.id);
                              onToggleStepActive(step.id);
                            }}
                            title={step.active && !isEmptySlot ? 'Mute this step (~)' : 'Activate this step'}
                            aria-label={`Toggle step ${idx + 1} active`}
                          />
                        </div>

                        <span className="step-val">{display.main}</span>
                        {display.sub ? <span className="step-sub">{display.sub}</span> : null}

                        <span className="step-badges">
                          {step.variant ? <em className="badge-var">:{step.variant}</em> : null}
                          {step.subdiv && step.subdiv > 1 ? <em className="badge-rat">*{step.subdiv}</em> : null}
                          {step.probability && step.probability < 0.99 ? (
                            <em className="badge-prob">?{Math.round(step.probability * 100)}</em>
                          ) : null}
                          {step.altValues && step.altValues.length > 1 ? <em className="badge-alt">&lt;&gt;</em> : null}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Step Length & Frame Utility Strip */}
              <div className="track-step-tools" onClick={(e) => e.stopPropagation()}>
                <span className="step-count-pill" title="Steps per Strudel cycle">
                  {euclidOn ? `${frame.transforms.euclid.pulses}/${frame.transforms.euclid.steps}` : `${frame.steps.length} ST`}
                </span>
                <button type="button" className="mini-btn" onClick={handleRemoveLast} title="Remove last step">
                  −
                </button>
                <button
                  type="button"
                  className="mini-btn accent"
                  onClick={() => handleAddEmptySteps(1)}
                  title="Add 1 empty step slot (drag or click any sound to fill)"
                >
                  +1
                </button>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => handleAddEmptySteps(4)}
                  title="Add 4 empty step slots"
                >
                  +4
                </button>
                <button type="button" className="mini-btn" onClick={handleDoubleLength} title="Duplicate current steps (×2)">
                  ×2
                </button>
                <button
                  type="button"
                  className={`mini-icon-btn ${euclidOn ? 'active' : ''}`}
                  onClick={() =>
                    onUpdateFrame((f) => ({
                      ...f,
                      transforms: {
                        ...f.transforms,
                        euclid: { ...f.transforms.euclid, enabled: !f.transforms.euclid.enabled },
                      },
                    }))
                  }
                  title="Toggle Euclidean Rhythm Generator (k,n,r)"
                >
                  <Shapes size={13} />
                </button>
                <button type="button" className="mini-icon-btn" onClick={onDuplicateFrame} title="Duplicate Frame">
                  <Copy size={13} />
                </button>
                {canDelete && (
                  <button type="button" className="mini-icon-btn danger" onClick={onDeleteFrame} title="Delete Frame">
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>

            {/* Inline Mini-Notation Bar */}
            <div className="mini-notation-bar" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className={`mini-pill ${frame.useRawMini ? 'active' : ''}`}
                onClick={() =>
                  onUpdateFrame((f) => ({
                    ...f,
                    useRawMini: !f.useRawMini,
                    rawMini: !f.useRawMini && !f.rawMini ? miniPreview : f.rawMini,
                  }))
                }
                title="Switch between visual Step Chips and raw Strudel Mini-Notation editing"
              >
                {frame.useRawMini ? 'RAW MINI' : 'MINI'}
              </button>
              {frame.useRawMini ? (
                <input
                  type="text"
                  className="mini-raw-input"
                  value={frame.rawMini}
                  onChange={(e) => {
                    const rawMini = e.target.value;
                    onUpdateFrame((f) => ({ ...f, rawMini }));
                  }}
                />
              ) : (
                <code className="mini-preview-text">"{miniPreview}"</code>
              )}
              {frame.useRawMini && (
                <button
                  type="button"
                  className="mini-icon-btn"
                  onClick={() => onUpdateFrame((f) => ({ ...f, useRawMini: false }))}
                  title="Return to visual Step Chips"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
});
