import React, { useMemo, useState } from 'react';
import { Copy, Shapes, Trash2, X } from 'lucide-react';
import { DIRT_SAMPLES, DRUM_BANKS, DRUM_HITS, SYNTH_VOICES } from '../data/soundCatalog';
import { compileTrackMiniNotation } from '../engine/compiler';
import {
  expandChordSymbol,
  generateEuclidean,
  resolveScaleDegreeLabel,
  resolveScaleDegreeStrudelNote,
} from '../engine/musicTheory';
import { strudelRuntime } from '../engine/strudelRuntime';
import type { StepItem, Track, TrackMode } from '../types/studio';
import {
  getStudioDragData,
  hasStudioDragData,
  setStudioDragData,
} from '../utils/dragPayload';
import { RotaryKnob } from './ui/RotaryKnob';

interface TrackRowProps {
  track: Track;
  isSelected: boolean;
  selectedStepId: string | null;
  activePlayheadStep: number;
  scaleRoot: string;
  scaleType: string;
  canDelete: boolean;
  onSelectTrack: () => void;
  onSelectStep: (stepId: string | null) => void;
  onToggleStepActive: (stepId: string) => void;
  onUpdateTrack: (updater: (t: Track) => Track) => void;
  onDuplicateTrack: () => void;
  onDeleteTrack: () => void;
}

const MODE_LABELS: Array<{ id: TrackMode; label: string }> = [
  { id: 'drum', label: 'DRUM' },
  { id: 'scale', label: 'SCALE' },
  { id: 'note', label: 'NOTE' },
  { id: 'chord', label: 'CHORD' },
  { id: 'custom', label: 'RAW' },
];

export const TrackRow: React.FC<TrackRowProps> = React.memo(({
  track,
  isSelected,
  selectedStepId,
  activePlayheadStep,
  scaleRoot,
  scaleType,
  canDelete,
  onSelectTrack,
  onSelectStep,
  onToggleStepActive,
  onUpdateTrack,
  onDuplicateTrack,
  onDeleteTrack,
}) => {
  const [dropOverStepId, setDropOverStepId] = useState<string | null>(null);
  const [dropOverRow, setDropOverRow] = useState(false);

  const miniPreview = compileTrackMiniNotation(track);
  const euclidOn = track.transforms.euclid.enabled;

  const drumLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    DRUM_HITS.forEach((d) => map.set(d.id, d.label));
    DIRT_SAMPLES.forEach((s) => map.set(s.id, s.shortLabel));
    return map;
  }, []);

  const auditionTokenOnTrack = (val: string, variant = 0) => {
    if (!val || val === '~') return;
    if (track.mode === 'drum') {
      void strudelRuntime.audition(
        {
          s: val,
          ...(track.params.bank ? { bank: track.params.bank } : {}),
          n: variant,
          gain: track.params.gain,
        },
        0.32
      );
      return;
    }
    if (track.mode === 'scale') {
      const deg = Number(val);
      if (Number.isFinite(deg)) {
        const note = resolveScaleDegreeStrudelNote(deg, scaleRoot, scaleType, track.params.noteOctave);
        void strudelRuntime.audition(
          { note, s: track.params.sound || 'sawtooth', lpf: Math.min(18000, track.params.lpf), gain: 0.7 },
          0.35
        );
      }
      return;
    }
    if (track.mode === 'chord') {
      const expanded = expandChordSymbol(val, track.params.noteOctave).replace(/^\[|\]$/g, '');
      expanded
        .split(',')
        .map((n) => n.trim())
        .filter(Boolean)
        .forEach((n) => {
          void strudelRuntime.audition(
            { note: n, s: track.params.sound || 'supersaw', lpf: 2400, gain: 0.25 },
            0.5
          );
        });
      return;
    }
    void strudelRuntime.audition(
      { note: val, s: track.params.sound || 'sawtooth', lpf: 2400, gain: 0.65 },
      0.35
    );
  };

  const formatStepDisplay = (step: StepItem): { main: string; sub?: string } => {
    if (step.value === '~') {
      return { main: '+', sub: 'empty' };
    }
    if (track.mode === 'scale') {
      const deg = Number(step.value);
      if (Number.isFinite(deg)) {
        return {
          main: step.value,
          sub: resolveScaleDegreeLabel(deg, scaleRoot, scaleType, track.params.noteOctave),
        };
      }
    }
    if (track.mode === 'drum') {
      return {
        main: step.value,
        sub: drumLabelMap.get(step.value),
      };
    }
    return { main: step.value };
  };

  const handleAddEmptySteps = (count: number) => {
    const firstNewId = `st_${Date.now()}_0_${Math.random().toString(36).slice(2, 5)}`;
    onUpdateTrack((t) => {
      const roomLeft = Math.max(0, 32 - t.steps.length);
      const toAdd = Math.min(count, roomLeft);
      if (toAdd <= 0) return t;
      const added: StepItem[] = Array.from({ length: toAdd }, (_, idx) => ({
        id: idx === 0 ? firstNewId : `st_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        value: '~',
        active: false,
      }));
      return { ...t, steps: [...t.steps, ...added] };
    });
    onSelectTrack();
    onSelectStep(firstNewId);
  };

  const handleRemoveLast = () => {
    onUpdateTrack((t) => {
      if (t.steps.length <= 1) return t;
      return { ...t, steps: t.steps.slice(0, -1) };
    });
  };

  const handleDoubleLength = () => {
    onUpdateTrack((t) => {
      if (t.steps.length === 0 || t.steps.length > 16) return t;
      const dupes = t.steps.map((s) => ({
        ...s,
        id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      }));
      return { ...t, steps: [...t.steps, ...dupes] };
    });
  };

  const handleBakeEuclid = () => {
    const { sound, pulses, steps, offset } = track.transforms.euclid;
    const bools = generateEuclidean(pulses, steps, offset);
    const baked: StepItem[] = bools.map((hit, idx) => ({
      id: `st_euc_${Date.now()}_${idx}`,
      value: hit ? sound || 'bd' : '~',
      active: hit,
    }));
    onUpdateTrack((t) => ({
      ...t,
      steps: baked,
      transforms: {
        ...t.transforms,
        euclid: { ...t.transforms.euclid, enabled: false },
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

    onSelectTrack();

    if (payload.kind === 'token') {
      const val = payload.value;
      const variant = payload.variant ?? 0;
      auditionTokenOnTrack(val, variant);
      onUpdateTrack((t) => ({
        ...t,
        transforms: {
          ...t.transforms,
          euclid: { ...t.transforms.euclid, enabled: false },
        },
        steps: t.steps.map((s) =>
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

    if (payload.kind === 'step' && payload.trackId === track.id && payload.stepId !== targetStepId) {
      const copyMode = e.altKey;
      onUpdateTrack((t) => {
        const srcIdx = t.steps.findIndex((s) => s.id === payload.stepId);
        const dstIdx = t.steps.findIndex((s) => s.id === targetStepId);
        if (srcIdx < 0 || dstIdx < 0) return t;
        const next = [...t.steps];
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
        return { ...t, steps: next };
      });
      onSelectStep(copyMode ? targetStepId : payload.stepId);
      return;
    }

    if (payload.kind === 'bank') {
      onUpdateTrack((t) => ({
        ...t,
        mode: 'drum',
        params: { ...t.params, bank: payload.bankId },
      }));
    } else if (payload.kind === 'synth') {
      onUpdateTrack((t) => ({
        ...t,
        mode: t.mode === 'drum' ? 'scale' : t.mode,
        params: { ...t.params, sound: payload.synthId },
      }));
    }
  };

  const handleDropOnRow = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    setDropOverRow(false);
    setDropOverStepId(null);

    const payload = getStudioDragData(e);
    if (!payload) return;

    onSelectTrack();

    if (payload.kind === 'bank') {
      onUpdateTrack((t) => ({
        ...t,
        mode: 'drum',
        params: { ...t.params, bank: payload.bankId },
      }));
      return;
    }

    if (payload.kind === 'synth') {
      onUpdateTrack((t) => ({
        ...t,
        mode: t.mode === 'drum' ? 'scale' : t.mode,
        params: { ...t.params, sound: payload.synthId },
      }));
      return;
    }

    if (payload.kind === 'token') {
      const val = payload.value;
      const variant = payload.variant ?? 0;
      auditionTokenOnTrack(val, variant);

      const newId = `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      let chosenStepId = newId;

      onUpdateTrack((t) => {
        const emptyIdx = t.steps.findIndex((s) => !s.active && s.value === '~');
        if (emptyIdx >= 0) {
          chosenStepId = t.steps[emptyIdx].id;
          const next = [...t.steps];
          next[emptyIdx] = {
            ...next[emptyIdx],
            value: val,
            active: val !== '~',
            variant: variant > 0 ? variant : undefined,
          };
          return { ...t, steps: next };
        }
        if (t.steps.length >= 32) return t;
        return {
          ...t,
          steps: [
            ...t.steps,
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
      className={`track-row ${isSelected ? 'selected' : ''} ${track.muted ? 'is-muted' : ''} ${
        dropOverRow ? 'drop-over-row' : ''
      }`}
      style={{ '--track-color': track.color } as React.CSSProperties}
      onClick={onSelectTrack}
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
      {/* Left Track Mixer Header */}
      <div className="track-header">
        <div className="track-color-bar" style={{ background: track.color }} />

        <div className="track-meta">
          <div className="track-title-row">
            <input
              type="text"
              className="track-name-input"
              value={track.name}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                const name = e.target.value;
                onUpdateTrack((t) => ({ ...t, name }));
              }}
              aria-label="Track name"
            />
            <span className="orbit-badge" title={`FX Bus Orbit ${track.params.orbit}`}>
              ORB {track.params.orbit}
            </span>
          </div>

          <div className="track-selects-row" onClick={(e) => e.stopPropagation()}>
            <select
              className="mini-select"
              value={track.mode}
              onChange={(e) => {
                const mode = e.target.value as TrackMode;
                onUpdateTrack((t) => ({
                  ...t,
                  mode,
                  params: {
                    ...t.params,
                    sound: mode === 'drum' ? 'bd' : t.params.sound === 'bd' ? 'sawtooth' : t.params.sound,
                  },
                }));
              }}
              aria-label="Track mode"
            >
              {MODE_LABELS.map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>

            {track.mode === 'drum' ? (
              <select
                className="mini-select"
                value={track.params.bank}
                onChange={(e) => {
                  const bank = e.target.value;
                  onUpdateTrack((t) => ({ ...t, params: { ...t.params, bank } }));
                }}
                aria-label="Drum machine bank"
              >
                {DRUM_BANKS.map((b) => (
                  <option key={b.id || 'default'} value={b.id}>{b.label}</option>
                ))}
              </select>
            ) : track.mode !== 'custom' ? (
              <select
                className="mini-select"
                value={track.params.sound}
                onChange={(e) => {
                  const sound = e.target.value;
                  onUpdateTrack((t) => ({ ...t, params: { ...t.params, sound } }));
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
              className={`ms-btn mute ${track.muted ? 'active' : ''}`}
              onClick={() => onUpdateTrack((t) => ({ ...t, muted: !t.muted }))}
              title="Mute Track"
            >
              M
            </button>
            <button
              type="button"
              className={`ms-btn solo ${track.solo ? 'active' : ''}`}
              onClick={() => onUpdateTrack((t) => ({ ...t, solo: !t.solo }))}
              title="Solo Track"
            >
              S
            </button>
          </div>

          <RotaryKnob
            label="VOL"
            size="sm"
            value={track.params.gain}
            min={0}
            max={1.3}
            step={0.02}
            defaultValue={0.75}
            accentColor={track.color}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(gain) => onUpdateTrack((t) => ({ ...t, params: { ...t.params, gain } }))}
          />
          <RotaryKnob
            label="PAN"
            size="sm"
            bipolar
            value={track.params.pan}
            min={0}
            max={1}
            step={0.02}
            defaultValue={0.5}
            accentColor={track.color}
            format={(v) => (Math.abs(v - 0.5) < 0.03 ? 'C' : v < 0.5 ? `L${Math.round((0.5 - v) * 200)}` : `R${Math.round((v - 0.5) * 200)}`)}
            onChange={(pan) => onUpdateTrack((t) => ({ ...t, params: { ...t.params, pan } }))}
          />
        </div>
      </div>

      {/* Right Pattern Body */}
      <div className="track-body">
        {track.mode === 'custom' ? (
          <div className="custom-track-editor" onClick={(e) => e.stopPropagation()}>
            <textarea
              value={track.customCode}
              placeholder='s("bd [sd,cp] hh*4").bank("RolandTR909").room(0.4)'
              onChange={(e) => {
                const customCode = e.target.value;
                onUpdateTrack((t) => ({ ...t, customCode }));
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
                      track.transforms.euclid.pulses,
                      track.transforms.euclid.steps,
                      track.transforms.euclid.offset
                    ).map((hit, idx) => (
                      <span
                        key={idx}
                        className={`euclid-dot ${hit ? 'hit' : ''} ${
                          activePlayheadStep >= 0 &&
                          Math.floor((activePlayheadStep / Math.max(1, track.steps.length)) * track.transforms.euclid.steps) === idx
                            ? 'now'
                            : ''
                        }`}
                      >
                        {hit ? track.transforms.euclid.sound : '·'}
                      </span>
                    ))}
                  </div>
                  <div className="euclid-controls">
                    <label>
                      Sound
                      <input
                        type="text"
                        value={track.transforms.euclid.sound}
                        onChange={(e) =>
                          onUpdateTrack((t) => ({
                            ...t,
                            transforms: {
                              ...t.transforms,
                              euclid: { ...t.transforms.euclid, sound: e.target.value },
                            },
                          }))
                        }
                      />
                    </label>
                    <label>
                      Pulses ({track.transforms.euclid.pulses})
                      <input
                        type="range"
                        min={0}
                        max={track.transforms.euclid.steps}
                        value={track.transforms.euclid.pulses}
                        onChange={(e) =>
                          onUpdateTrack((t) => ({
                            ...t,
                            transforms: {
                              ...t.transforms,
                              euclid: { ...t.transforms.euclid, pulses: Number(e.target.value) },
                            },
                          }))
                        }
                      />
                    </label>
                    <label>
                      Steps ({track.transforms.euclid.steps})
                      <input
                        type="range"
                        min={2}
                        max={24}
                        value={track.transforms.euclid.steps}
                        onChange={(e) =>
                          onUpdateTrack((t) => {
                            const steps = Number(e.target.value);
                            return {
                              ...t,
                              transforms: {
                                ...t.transforms,
                                euclid: {
                                  ...t.transforms.euclid,
                                  steps,
                                  pulses: Math.min(steps, t.transforms.euclid.pulses),
                                },
                              },
                            };
                          })
                        }
                      />
                    </label>
                    <label>
                      Rot ({track.transforms.euclid.offset})
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, track.transforms.euclid.steps - 1)}
                        value={track.transforms.euclid.offset}
                        onChange={(e) =>
                          onUpdateTrack((t) => ({
                            ...t,
                            transforms: {
                              ...t.transforms,
                              euclid: { ...t.transforms.euclid, offset: Number(e.target.value) },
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
                  {track.steps.map((step, idx) => {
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
                            { kind: 'step', trackId: track.id, stepId: step.id },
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
                          onSelectTrack();
                          onSelectStep(step.id);
                          onToggleStepActive(step.id);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTrack();
                          onSelectStep(step.id);
                          if (step.active && step.value !== '~') {
                            auditionTokenOnTrack(step.value, step.variant ?? 0);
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
                              onSelectTrack();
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

              {/* Step Length & Track Utility Strip */}
              <div className="track-step-tools" onClick={(e) => e.stopPropagation()}>
                <span className="step-count-pill" title="Steps per Strudel cycle">
                  {euclidOn ? `${track.transforms.euclid.pulses}/${track.transforms.euclid.steps}` : `${track.steps.length} ST`}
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
                    onUpdateTrack((t) => ({
                      ...t,
                      transforms: {
                        ...t.transforms,
                        euclid: { ...t.transforms.euclid, enabled: !t.transforms.euclid.enabled },
                      },
                    }))
                  }
                  title="Toggle Euclidean Rhythm Generator (k,n,r)"
                >
                  <Shapes size={13} />
                </button>
                <button type="button" className="mini-icon-btn" onClick={onDuplicateTrack} title="Duplicate Track">
                  <Copy size={13} />
                </button>
                {canDelete && (
                  <button type="button" className="mini-icon-btn danger" onClick={onDeleteTrack} title="Delete Track">
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>

            {/* Inline Mini-Notation Bar */}
            <div className="mini-notation-bar" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className={`mini-pill ${track.useRawMini ? 'active' : ''}`}
                onClick={() =>
                  onUpdateTrack((t) => ({
                    ...t,
                    useRawMini: !t.useRawMini,
                    rawMini: !t.useRawMini && !t.rawMini ? miniPreview : t.rawMini,
                  }))
                }
                title="Switch between visual Step Chips and raw Strudel Mini-Notation editing"
              >
                {track.useRawMini ? 'RAW MINI' : 'MINI'}
              </button>
              {track.useRawMini ? (
                <input
                  type="text"
                  className="mini-raw-input"
                  value={track.rawMini}
                  onChange={(e) => {
                    const rawMini = e.target.value;
                    onUpdateTrack((t) => ({ ...t, rawMini }));
                  }}
                />
              ) : (
                <code className="mini-preview-text">"{miniPreview}"</code>
              )}
              {track.useRawMini && (
                <button
                  type="button"
                  className="mini-icon-btn"
                  onClick={() => onUpdateTrack((t) => ({ ...t, useRawMini: false }))}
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
