import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HelpCircle, Layers, Sliders, X } from 'lucide-react';
import { getMacrosForRole, getRoleMeta } from '../data/roleCatalog';
import {
  AUDITION_LIMITATION_NOTE,
  auditionFrame,
  getPerformChordPadMeta,
  resolvePerformChordNotes,
} from '../engine/auditionHelper';
import {
  getEffectiveStepsPerBar,
  isLaneRole,
  resolveEffectiveKey,
  roleColorToken,
} from '../engine/frameHelpers';
import {
  SCALE_INTERVALS,
  resolveScaleDegreeLabel,
  resolveScaleDegreeStrudelNote,
} from '../engine/musicTheory';
import { computeFramePlayhead } from '../engine/playhead';
import type { TrialDirection, TrialState } from '../engine/trialEngine';
import {
  CHORD_KEY_MAP,
  COMPUTER_KEYBOARD_VELOCITY,
  DEGREE_KEY_MAP,
  DEFAULT_DRUM_PAD_SOUNDS,
  PAD_KEY_MAP,
  PIANO_KEY_MAP,
  midiNoteToStrudelName,
} from '../input/noteEvents';
import type { RecordMode } from '../storage/prefs';
import type {
  Frame,
  Lane,
  ModConfig,
  ModTarget,
  ProjectKey,
  StudioProject,
} from '../types/studio';
import {
  getStudioDragData,
  hasStudioDragData,
  type StudioDragPayload,
} from '../utils/dragPayload';
import { TrialInlineBar } from './TrialInlineBar';
import { RoleIcon } from './ui/RoleIcon';
import { RotaryKnob } from './ui/RotaryKnob';

export type { RecordMode };

export interface PerformTakeSummary {
  id: string;
  timestamp: string;
  noteCount: number;
}

export interface PerformHitSignal {
  nonce: number;
  kind: 'pad' | 'note' | 'degree' | 'chord';
  index: number;
  code?: string;
}

export interface PerformModeViewProps {
  project: StudioProject;
  frame: Frame;
  selectedLane: Lane | undefined;
  selectedCellId: string | null;
  cycleNow: number;
  isPlaying: boolean;
  octave: number;
  activeCodes: ReadonlySet<string>;
  lastHit: PerformHitSignal | null;
  armed?: boolean;
  countInActive?: boolean;
  recordMode?: RecordMode;
  countIn?: boolean;
  trialActive?: boolean;
  trialCellId?: string | null;
  trialState?: TrialState | null;
  takes?: PerformTakeSummary[];
  inputBadgeLabel?: string;
  midiDeviceName?: string | null;
  onExit: () => void;
  onOctaveChange: (octave: number) => void;
  onSelectLane: (laneId: string) => void;
  onSelectCell: (cellId: string | null, laneId?: string | null) => void;
  onUpdateFrame: (frameId: string, updater: (f: Frame) => Frame) => void;
  onAssignPadSound: (
    padIndex: number,
    payload: Extract<StudioDragPayload, { kind: 'explorer-sound' }>,
  ) => void;
  onTriggerPad?: (padIndex: number, velocity: number, lane?: Lane, sound?: string) => void;
  onTriggerNote?: (midi: number, velocity: number) => void;
  onTriggerDegree?: (degree: number, velocity: number) => void;
  onTriggerChord?: (
    chordIndex: number,
    add7th: boolean,
    inversion: number,
    velocity: number,
  ) => void;
  onTriggerTexture?: (velocity: number, cutoffOverride?: number) => void;
  onToggleArm?: () => void;
  onChangeRecordMode?: (mode: RecordMode) => void;
  onToggleCountIn?: () => void;
  onUndoTake?: () => void;
  onToggleTrial?: () => void;
  onStepTrial?: (direction: TrialDirection) => void;
  onCommitTrial?: () => void;
  onCancelTrial?: () => void;
}

const PAD_KEY_LABELS: readonly string[] = [
  'Z', 'X', 'C', 'V',
  'A', 'S', 'D', 'F',
  'Q', 'W', 'E', 'R',
  '1', '2', '3', '4',
];

const PAD_ROWS: readonly (readonly number[])[] = [
  [12, 13, 14, 15],
  [8, 9, 10, 11],
  [4, 5, 6, 7],
  [0, 1, 2, 3],
];

const PAD_INDEX_TO_CODE: Readonly<Record<number, string>> = Object.fromEntries(
  Object.entries(PAD_KEY_MAP).map(([code, idx]) => [idx, code]),
);

const PIANO_WHITE_KEYS: readonly { semitone: number; code: string; keyLabel: string; noteLabel: string }[] = [
  { semitone: 0, code: 'KeyA', keyLabel: 'A', noteLabel: 'C' },
  { semitone: 2, code: 'KeyS', keyLabel: 'S', noteLabel: 'D' },
  { semitone: 4, code: 'KeyD', keyLabel: 'D', noteLabel: 'E' },
  { semitone: 5, code: 'KeyF', keyLabel: 'F', noteLabel: 'F' },
  { semitone: 7, code: 'KeyG', keyLabel: 'G', noteLabel: 'G' },
  { semitone: 9, code: 'KeyH', keyLabel: 'H', noteLabel: 'A' },
  { semitone: 11, code: 'KeyJ', keyLabel: 'J', noteLabel: 'B' },
  { semitone: 12, code: 'KeyK', keyLabel: 'K', noteLabel: 'C' },
  { semitone: 14, code: 'KeyL', keyLabel: 'L', noteLabel: 'D' },
  { semitone: 16, code: 'Semicolon', keyLabel: ';', noteLabel: 'E' },
];

const PIANO_BLACK_KEYS: readonly {
  semitone: number;
  code: string;
  keyLabel: string;
  noteLabel: string;
  leftPct: number;
}[] = [
  { semitone: 1, code: 'KeyW', keyLabel: 'W', noteLabel: 'C#', leftPct: 10 },
  { semitone: 3, code: 'KeyE', keyLabel: 'E', noteLabel: 'D#', leftPct: 20 },
  { semitone: 6, code: 'KeyT', keyLabel: 'T', noteLabel: 'F#', leftPct: 40 },
  { semitone: 8, code: 'KeyY', keyLabel: 'Y', noteLabel: 'G#', leftPct: 50 },
  { semitone: 10, code: 'KeyU', keyLabel: 'U', noteLabel: 'A#', leftPct: 60 },
  { semitone: 13, code: 'KeyO', keyLabel: 'O', noteLabel: 'C#', leftPct: 80 },
  { semitone: 15, code: 'KeyP', keyLabel: 'P', noteLabel: 'D#', leftPct: 90 },
];

const DEGREE_TOP_ROW: readonly { degree: number; code: string; keyLabel: string }[] = [
  { degree: 7, code: 'KeyQ', keyLabel: 'Q' },
  { degree: 8, code: 'KeyW', keyLabel: 'W' },
  { degree: 9, code: 'KeyE', keyLabel: 'E' },
  { degree: 10, code: 'KeyR', keyLabel: 'R' },
  { degree: 11, code: 'KeyT', keyLabel: 'T' },
  { degree: 12, code: 'KeyY', keyLabel: 'Y' },
  { degree: 13, code: 'KeyU', keyLabel: 'U' },
  { degree: 14, code: 'KeyI', keyLabel: 'I' },
];

const DEGREE_BOTTOM_ROW: readonly { degree: number; code: string; keyLabel: string }[] = [
  { degree: 0, code: 'KeyA', keyLabel: 'A' },
  { degree: 1, code: 'KeyS', keyLabel: 'S' },
  { degree: 2, code: 'KeyD', keyLabel: 'D' },
  { degree: 3, code: 'KeyF', keyLabel: 'F' },
  { degree: 4, code: 'KeyG', keyLabel: 'G' },
  { degree: 5, code: 'KeyH', keyLabel: 'H' },
  { degree: 6, code: 'KeyJ', keyLabel: 'J' },
  { degree: 7, code: 'KeyK', keyLabel: 'K' },
];

const CHORD_PAD_CODES: readonly { chordIndex: number; code: string; keyLabel: string }[] = [
  { chordIndex: 0, code: 'KeyA', keyLabel: 'A' },
  { chordIndex: 1, code: 'KeyS', keyLabel: 'S' },
  { chordIndex: 2, code: 'KeyD', keyLabel: 'D' },
  { chordIndex: 3, code: 'KeyF', keyLabel: 'F' },
  { chordIndex: 4, code: 'KeyG', keyLabel: 'G' },
  { chordIndex: 5, code: 'KeyH', keyLabel: 'H' },
  { chordIndex: 6, code: 'KeyJ', keyLabel: 'J' },
];

const ROOT_PC_MAP: Record<string, number> = {
  c: 0, 'c#': 1, db: 1, d: 2, 'd#': 3, eb: 3, e: 4, f: 5,
  'f#': 6, gb: 6, g: 7, 'g#': 8, ab: 8, a: 9, 'a#': 10, bb: 10, b: 11,
};

const HIT_GLOW_MS = 300;

interface DrumPadSlot {
  padIndex: number;
  sound: string | null;
  lane?: Lane;
  keyLabel: string;
  code: string;
}

export const PerformModeView: React.FC<PerformModeViewProps> = ({
  project,
  frame,
  selectedLane,
  selectedCellId,
  cycleNow,
  isPlaying,
  octave,
  activeCodes,
  lastHit,
  armed: armedProp,
  countInActive = false,
  recordMode: recordModeProp,
  countIn: countInProp,
  trialActive: trialActiveProp,
  trialCellId = null,
  trialState = null,
  takes = [],
  inputBadgeLabel = 'Keyboard',
  midiDeviceName = null,
  onExit,
  onOctaveChange,
  onSelectLane,
  onSelectCell,
  onUpdateFrame,
  onAssignPadSound,
  onTriggerPad,
  onTriggerNote,
  onTriggerDegree,
  onTriggerChord,
  onTriggerTexture,
  onToggleArm,
  onChangeRecordMode,
  onToggleCountIn,
  onUndoTake,
  onToggleTrial,
  onStepTrial,
  onCommitTrial,
  onCancelTrial,
}) => {
  const [sceneMixOpen, setSceneMixOpen] = useState(false);
  const [showAuditionNote, setShowAuditionNote] = useState(false);
  const [dropOverPad, setDropOverPad] = useState<number | null>(null);
  const [heldPointerIds, setHeldPointerIds] = useState<Set<string>>(() => new Set());
  const [glowingIds, setGlowingIds] = useState<Set<string>>(() => new Set());
  const [localArmed, setLocalArmed] = useState(false);
  const [localRecordMode, setLocalRecordMode] = useState<RecordMode>('fillRests');
  const [localCountIn, setLocalCountIn] = useState(false);
  const [localTrial, setLocalTrial] = useState(false);
  const [chordAdd7thToggle, setChordAdd7thToggle] = useState(false);
  const [chordInvToggle, setChordInvToggle] = useState(false);
  const [shiftDown, setShiftDown] = useState(false);
  const [altDown, setAltDown] = useState(false);

  const glowTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const armed = armedProp ?? localArmed;
  const recordMode = recordModeProp ?? localRecordMode;
  const countIn = countInProp ?? localCountIn;
  const trialActive = trialActiveProp ?? localTrial;

  const triggerGlow = useCallback((hitKey: string) => {
    const existing = glowTimersRef.current.get(hitKey);
    if (existing) clearTimeout(existing);

    setGlowingIds((prev) => {
      const next = new Set(prev);
      next.add(hitKey);
      return next;
    });

    const timer = setTimeout(() => {
      glowTimersRef.current.delete(hitKey);
      setGlowingIds((prev) => {
        if (!prev.has(hitKey)) return prev;
        const next = new Set(prev);
        next.delete(hitKey);
        return next;
      });
    }, HIT_GLOW_MS);
    glowTimersRef.current.set(hitKey, timer);
  }, []);

  const clearAllHeldAndGlow = useCallback(() => {
    glowTimersRef.current.forEach((timer) => clearTimeout(timer));
    glowTimersRef.current.clear();
    setGlowingIds(new Set());
    setHeldPointerIds(new Set());
    setShiftDown(false);
    setAltDown(false);
  }, []);

  // Clear held visual state on window blur or unmount
  useEffect(() => {
    const onBlur = () => clearAllHeldAndGlow();
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
      clearAllHeldAndGlow();
    };
  }, [clearAllHeldAndGlow]);

  // Track Shift / Alt modifier indicators for Chord pads
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftDown(true);
      if (e.key === 'Alt') setAltDown(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftDown(false);
      if (e.key === 'Alt') setAltDown(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Mirror keyboard/MIDI hits into the 300 ms hit glow
  useEffect(() => {
    if (!lastHit) return;
    triggerGlow(`${lastHit.kind}:${lastHit.index}`);
  }, [lastHit, triggerGlow]);

  const roleColor = roleColorToken(frame.role);
  const roleMeta = getRoleMeta(frame.role);
  const macros = getMacrosForRole(frame.role);
  const laneRole = isLaneRole(frame.role);
  const resolvedKey = resolveEffectiveKey(frame.key, project.key);
  const effectiveKey: ProjectKey = resolvedKey ?? project.key;
  const chordKey: ProjectKey =
    frame.key.mode === 'free' ? { root: project.key.root, scale: 'major' } : effectiveKey;

  const effectiveKeyLabel = useMemo(() => {
    if (frame.key.mode === 'free') return 'Free';
    const modeTag = frame.key.mode === 'custom' ? 'Custom' : 'Follow';
    return `${effectiveKey.root} ${effectiveKey.scale} (${modeTag})`;
  }, [frame.key.mode, effectiveKey.root, effectiveKey.scale]);

  const activeLane = useMemo(() => {
    if (!laneRole) return undefined;
    return selectedLane ?? frame.lanes?.[0];
  }, [laneRole, selectedLane, frame.lanes]);

  const loopCells = useMemo(() => {
    if (laneRole) return activeLane?.cells ?? [];
    if (frame.role === 'custom') return [];
    return frame.cells ?? [];
  }, [laneRole, activeLane, frame.role, frame.cells]);

  const stepsPerBar = getEffectiveStepsPerBar(frame, project.grid);
  const hasSolo = project.frames.some((f) => f.solo);
  const playhead = computeFramePlayhead(frame, cycleNow, project.loopBars, isPlaying, hasSolo);

  // Build 4x4 drum pad mapping: lanes in order first, then DEFAULT_DRUM_PAD_SOUNDS up to 12
  const drumPads: DrumPadSlot[] = useMemo(() => {
    const lanes = frame.lanes ?? [];
    const usedSounds = new Set<string>();
    const laneSlots: Array<{ sound: string; lane?: Lane } | null> = Array.from(
      { length: 16 },
      () => null,
    );

    for (let i = 0; i < Math.min(16, lanes.length); i += 1) {
      const ln = lanes[i];
      laneSlots[i] = { sound: ln.sound, lane: ln };
      usedSounds.add(ln.sound.toLowerCase());
    }

    const remainingDefaults = DEFAULT_DRUM_PAD_SOUNDS.filter(
      (s) => !usedSounds.has(s.toLowerCase()),
    );
    let defCursor = 0;
    for (let i = lanes.length; i < 12; i += 1) {
      if (defCursor < remainingDefaults.length) {
        laneSlots[i] = { sound: remainingDefaults[defCursor] };
        defCursor += 1;
      }
    }

    return laneSlots.map((slot, padIndex) => ({
      padIndex,
      sound: slot?.sound ?? null,
      lane: slot?.lane,
      keyLabel: PAD_KEY_LABELS[padIndex] ?? '',
      code: PAD_INDEX_TO_CODE[padIndex] ?? '',
    }));
  }, [frame.lanes]);

  // In-key pitch classes for piano keyboard tinting
  const inKeyPitchClasses = useMemo(() => {
    if (frame.key.mode === 'free') return null;
    const intervals = SCALE_INTERVALS[effectiveKey.scale.toLowerCase()] || SCALE_INTERVALS.minor;
    const rootPc = ROOT_PC_MAP[effectiveKey.root.toLowerCase()] ?? 0;
    return new Set(intervals.map((semi) => (rootPc + semi) % 12));
  }, [frame.key.mode, effectiveKey.root, effectiveKey.scale]);

  const addPointerHold = (key: string) => {
    setHeldPointerIds((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  const releasePointerHold = (key: string) => {
    setHeldPointerIds((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  };

  const handlePadDown = (pad: DrumPadSlot) => {
    if (!pad.sound) return;
    const hitKey = `pad:${pad.padIndex}`;
    addPointerHold(hitKey);
    triggerGlow(hitKey);
    if (onTriggerPad) {
      onTriggerPad(pad.padIndex, COMPUTER_KEYBOARD_VELOCITY, pad.lane, pad.sound);
    } else {
      void auditionFrame(frame, {
        sound: pad.sound,
        lane: pad.lane,
        velocity: COMPUTER_KEYBOARD_VELOCITY,
      });
    }
  };

  const handleSliceDown = (padIndex: number) => {
    const hitKey = `pad:${padIndex}`;
    addPointerHold(hitKey);
    triggerGlow(hitKey);
    if (onTriggerPad) {
      onTriggerPad(padIndex, COMPUTER_KEYBOARD_VELOCITY);
    } else {
      void auditionFrame(frame, {
        sliceIndex: padIndex,
        sliceCount: 16,
        velocity: COMPUTER_KEYBOARD_VELOCITY,
      });
    }
  };

  const handlePianoDown = (semitone: number) => {
    const midi = Math.max(0, Math.min(127, (octave + 1) * 12 + semitone));
    const hitKey = `note:${midi}`;
    addPointerHold(hitKey);
    triggerGlow(hitKey);
    if (onTriggerNote) {
      onTriggerNote(midi, COMPUTER_KEYBOARD_VELOCITY);
    } else {
      void auditionFrame(frame, {
        note: midiNoteToStrudelName(midi),
        velocity: COMPUTER_KEYBOARD_VELOCITY,
      });
    }
  };

  const handleDegreeDown = (degree: number) => {
    const hitKey = `degree:${degree}`;
    addPointerHold(hitKey);
    triggerGlow(hitKey);
    if (onTriggerDegree) {
      onTriggerDegree(degree, COMPUTER_KEYBOARD_VELOCITY);
    } else {
      const note = resolveScaleDegreeStrudelNote(
        degree,
        effectiveKey.root,
        effectiveKey.scale,
        octave,
      );
      void auditionFrame(frame, { note, velocity: COMPUTER_KEYBOARD_VELOCITY });
    }
  };

  const effectiveAdd7th = shiftDown || chordAdd7thToggle;
  const effectiveInversion = altDown || chordInvToggle ? 1 : 0;

  const handleChordDown = (chordIndex: number, e: React.PointerEvent) => {
    const add7th = e.shiftKey || effectiveAdd7th;
    const inv = e.altKey || effectiveInversion > 0 ? 1 : 0;
    const hitKey = `chord:${chordIndex}`;
    addPointerHold(hitKey);
    triggerGlow(hitKey);
    if (onTriggerChord) {
      onTriggerChord(chordIndex, add7th, inv, COMPUTER_KEYBOARD_VELOCITY);
    } else {
      const notes = resolvePerformChordNotes(chordIndex, chordKey, octave, add7th, inv);
      void auditionFrame(frame, { notes, velocity: COMPUTER_KEYBOARD_VELOCITY });
    }
  };

  const handleTextureDown = (hitKey: string, velocity: number, cutoffOverride?: number) => {
    addPointerHold(hitKey);
    triggerGlow(hitKey);
    if (onTriggerTexture) {
      onTriggerTexture(velocity, cutoffOverride);
    } else {
      const note =
        frame.pitchInput === 'notes'
          ? `${effectiveKey.root.toLowerCase()}${octave}`
          : undefined;
      void auditionFrame(
        {
          ...frame,
          params:
            cutoffOverride !== undefined
              ? { ...frame.params, lpf: cutoffOverride }
              : frame.params,
        },
        { note, velocity },
      );
    }
  };

  const setMod = (target: ModTarget, cfg: ModConfig | undefined) => {
    onUpdateFrame(frame.id, (f) => {
      const nextMods = { ...f.params.mods };
      if (!cfg) delete nextMods[target];
      else nextMods[target] = cfg;
      return {
        ...f,
        params: { ...f.params, mods: nextMods },
      };
    });
  };

  const renderSurface = () => {
    if (frame.role === 'drums' || frame.role === 'percussion') {
      return (
        <div className="perform-pad-grid" role="group" aria-label="4x4 Drum Pads">
          {PAD_ROWS.map((row) => (
            <div key={row.join('-')} className="perform-pad-row">
              {row.map((padIndex) => {
                const pad = drumPads[padIndex];
                const hitKey = `pad:${padIndex}`;
                const isHeld =
                  heldPointerIds.has(hitKey) ||
                  activeCodes.has(hitKey) ||
                  (pad.code ? activeCodes.has(pad.code) : false);
                const isGlowing = glowingIds.has(hitKey);
                const isDropOver = dropOverPad === padIndex;

                return (
                  <button
                    key={padIndex}
                    type="button"
                    className={`perform-pad ${pad.sound ? '' : 'is-empty'} ${isHeld ? 'is-held' : ''} ${isGlowing ? 'is-hit' : ''} ${isDropOver ? 'is-drop-over' : ''}`}
                    aria-label={`Pad ${padIndex + 1} (${pad.keyLabel}): ${pad.sound ?? 'Empty'}`}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      handlePadDown(pad);
                    }}
                    onPointerUp={() => releasePointerHold(hitKey)}
                    onPointerLeave={() => releasePointerHold(hitKey)}
                    onPointerCancel={() => releasePointerHold(hitKey)}
                    onDragOver={(e) => {
                      if (hasStudioDragData(e)) {
                        e.preventDefault();
                        setDropOverPad(padIndex);
                      }
                    }}
                    onDragLeave={() => {
                      if (dropOverPad === padIndex) setDropOverPad(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDropOverPad(null);
                      const payload = getStudioDragData(e);
                      if (payload?.kind === 'explorer-sound') {
                        onAssignPadSound(padIndex, payload);
                      }
                    }}
                  >
                    <span className="perform-pad-keycap">{pad.keyLabel}</span>
                    <span className="perform-pad-label">{pad.sound ?? 'Empty'}</span>
                    {pad.lane && (
                      <span className="perform-pad-sub">
                        {pad.lane.bank ? pad.lane.bank : 'Lane'}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      );
    }

    if (frame.role === 'sampler') {
      const sampleName = frame.source.sound || frame.params.sound || 'amen';
      return (
        <div className="perform-pad-grid" role="group" aria-label="4x4 Sampler Slice Pads">
          {PAD_ROWS.map((row) => (
            <div key={row.join('-')} className="perform-pad-row">
              {row.map((padIndex) => {
                const hitKey = `pad:${padIndex}`;
                const code = PAD_INDEX_TO_CODE[padIndex];
                const isHeld =
                  heldPointerIds.has(hitKey) ||
                  activeCodes.has(hitKey) ||
                  (code ? activeCodes.has(code) : false);
                const isGlowing = glowingIds.has(hitKey);
                return (
                  <button
                    key={padIndex}
                    type="button"
                    className={`perform-pad ${isHeld ? 'is-held' : ''} ${isGlowing ? 'is-hit' : ''}`}
                    aria-label={`Slice ${padIndex + 1} (${PAD_KEY_LABELS[padIndex]})`}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      handleSliceDown(padIndex);
                    }}
                    onPointerUp={() => releasePointerHold(hitKey)}
                    onPointerLeave={() => releasePointerHold(hitKey)}
                    onPointerCancel={() => releasePointerHold(hitKey)}
                  >
                    <span className="perform-pad-keycap">{PAD_KEY_LABELS[padIndex]}</span>
                    <span className="perform-pad-label">Slice {padIndex + 1}</span>
                    <span className="perform-pad-sub">{sampleName}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      );
    }

    if (frame.role === 'chords' || frame.role === 'pad' || frame.role === 'arp' || frame.pitchInput === 'chords') {
      return (
        <div className="perform-pitched-surface">
          <div className="perform-surface-toolbar">
            <div className="perform-octave-controls">
              <button
                type="button"
                className="mini-btn"
                onClick={() => onOctaveChange(Math.max(1, octave - 1))}
                aria-label="Octave Down (Z)"
              >
                Z · Oct −
              </button>
              <span className="perform-octave-badge">Octave {octave}</span>
              <button
                type="button"
                className="mini-btn"
                onClick={() => onOctaveChange(Math.min(6, octave + 1))}
                aria-label="Octave Up (X)"
              >
                X · Oct +
              </button>
            </div>
            <div className="perform-chord-modifiers">
              <button
                type="button"
                className={`mini-pill ${effectiveAdd7th ? 'active' : ''}`}
                onClick={() => setChordAdd7thToggle((v) => !v)}
                aria-pressed={effectiveAdd7th}
                title="Hold Shift (or toggle) to add 7th"
              >
                Shift: +7th
              </button>
              <button
                type="button"
                className={`mini-pill ${effectiveInversion > 0 ? 'active' : ''}`}
                onClick={() => setChordInvToggle((v) => !v)}
                aria-pressed={effectiveInversion > 0}
                title="Hold Alt (or toggle) for inversion up"
              >
                Alt: Inv ↑
              </button>
            </div>
          </div>

          <div className="perform-chord-grid" role="group" aria-label="Diatonic Chord Pads">
            {CHORD_PAD_CODES.map(({ chordIndex, code, keyLabel }) => {
              const meta = getPerformChordPadMeta(chordIndex, chordKey, effectiveAdd7th);
              const notes = resolvePerformChordNotes(
                chordIndex,
                chordKey,
                octave,
                effectiveAdd7th,
                effectiveInversion,
              );
              const hitKey = `chord:${chordIndex}`;
              const isHeld =
                heldPointerIds.has(hitKey) ||
                activeCodes.has(hitKey) ||
                activeCodes.has(code);
              const isGlowing = glowingIds.has(hitKey);
              const _mapped = CHORD_KEY_MAP[code];
              void _mapped;

              return (
                <button
                  key={code}
                  type="button"
                  className={`perform-chord-pad ${isHeld ? 'is-held' : ''} ${isGlowing ? 'is-hit' : ''}`}
                  aria-label={`Chord ${meta.roman} ${meta.symbol} (${keyLabel})`}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    handleChordDown(chordIndex, e);
                  }}
                  onPointerUp={() => releasePointerHold(hitKey)}
                  onPointerLeave={() => releasePointerHold(hitKey)}
                  onPointerCancel={() => releasePointerHold(hitKey)}
                >
                  <span className="perform-pad-keycap">{keyLabel}</span>
                  <span className="perform-chord-roman">{meta.roman}</span>
                  <span className="perform-chord-symbol">{meta.symbol}</span>
                  <span className="perform-pad-sub">{notes.join(' ')}</span>
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    if (frame.pitchInput === 'degrees') {
      return (
        <div className="perform-pitched-surface">
          <div className="perform-surface-toolbar">
            <div className="perform-octave-controls">
              <button
                type="button"
                className="mini-btn"
                onClick={() => onOctaveChange(Math.max(1, octave - 1))}
                aria-label="Octave Down (Z)"
              >
                Z · Oct −
              </button>
              <span className="perform-octave-badge">Octave {octave}</span>
              <button
                type="button"
                className="mini-btn"
                onClick={() => onOctaveChange(Math.min(6, octave + 1))}
                aria-label="Octave Up (X)"
              >
                X · Oct +
              </button>
            </div>
            <span className="muted-hint">
              Scale: {effectiveKey.root} {effectiveKey.scale}
            </span>
          </div>

          <div className="perform-degree-grid" role="group" aria-label="Scale Degree Pads">
            <div className="perform-degree-row">
              {DEGREE_TOP_ROW.map(({ degree, code, keyLabel }) => {
                const hitKey = `degree:${degree}`;
                const isHeld =
                  heldPointerIds.has(hitKey) ||
                  activeCodes.has(hitKey) ||
                  activeCodes.has(code);
                const isGlowing = glowingIds.has(hitKey);
                const noteLabel = resolveScaleDegreeLabel(
                  degree,
                  effectiveKey.root,
                  effectiveKey.scale,
                  octave,
                );
                const _degCheck = DEGREE_KEY_MAP[code];
                void _degCheck;

                return (
                  <button
                    key={code}
                    type="button"
                    className={`perform-degree-pad ${isHeld ? 'is-held' : ''} ${isGlowing ? 'is-hit' : ''}`}
                    aria-label={`Degree ${degree + 1} ${noteLabel} (${keyLabel})`}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      handleDegreeDown(degree);
                    }}
                    onPointerUp={() => releasePointerHold(hitKey)}
                    onPointerLeave={() => releasePointerHold(hitKey)}
                    onPointerCancel={() => releasePointerHold(hitKey)}
                  >
                    <span className="perform-pad-keycap">{keyLabel}</span>
                    <span className="perform-pad-label">{degree + 1}</span>
                    <span className="perform-pad-sub">{noteLabel}</span>
                  </button>
                );
              })}
            </div>
            <div className="perform-degree-row">
              {DEGREE_BOTTOM_ROW.map(({ degree, code, keyLabel }) => {
                const hitKey = `degree:${degree}`;
                const isHeld =
                  heldPointerIds.has(hitKey) ||
                  activeCodes.has(hitKey) ||
                  activeCodes.has(code);
                const isGlowing = glowingIds.has(hitKey);
                const noteLabel = resolveScaleDegreeLabel(
                  degree,
                  effectiveKey.root,
                  effectiveKey.scale,
                  octave,
                );

                return (
                  <button
                    key={code}
                    type="button"
                    className={`perform-degree-pad ${isHeld ? 'is-held' : ''} ${isGlowing ? 'is-hit' : ''}`}
                    aria-label={`Degree ${degree + 1} ${noteLabel} (${keyLabel})`}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      handleDegreeDown(degree);
                    }}
                    onPointerUp={() => releasePointerHold(hitKey)}
                    onPointerLeave={() => releasePointerHold(hitKey)}
                    onPointerCancel={() => releasePointerHold(hitKey)}
                  >
                    <span className="perform-pad-keycap">{keyLabel}</span>
                    <span className="perform-pad-label">{degree + 1}</span>
                    <span className="perform-pad-sub">{noteLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    if (frame.pitchInput === 'notes') {
      return (
        <div className="perform-pitched-surface">
          <div className="perform-surface-toolbar">
            <div className="perform-octave-controls">
              <button
                type="button"
                className="mini-btn"
                onClick={() => onOctaveChange(Math.max(1, octave - 1))}
                aria-label="Octave Down (Z)"
              >
                Z · Oct −
              </button>
              <span className="perform-octave-badge">Octave {octave}</span>
              <button
                type="button"
                className="mini-btn"
                onClick={() => onOctaveChange(Math.min(6, octave + 1))}
                aria-label="Octave Up (X)"
              >
                X · Oct +
              </button>
            </div>
            <span className="muted-hint">
              {frame.key.mode === 'free'
                ? 'Free chromatic keyboard'
                : `In-key keys tinted (${effectiveKey.root} ${effectiveKey.scale})`}
            </span>
          </div>

          <div className="perform-piano" role="group" aria-label="Two-Octave Piano Keyboard">
            <div className="perform-piano-whites">
              {PIANO_WHITE_KEYS.map(({ semitone, code, keyLabel, noteLabel }) => {
                const midi = Math.max(0, Math.min(127, (octave + 1) * 12 + semitone));
                const hitKey = `note:${midi}`;
                const keyOct = Math.floor(midi / 12) - 1;
                const isInKey = inKeyPitchClasses ? inKeyPitchClasses.has(midi % 12) : false;
                const isHeld =
                  heldPointerIds.has(hitKey) ||
                  activeCodes.has(hitKey) ||
                  activeCodes.has(code);
                const isGlowing = glowingIds.has(hitKey);
                const _pianoCheck = PIANO_KEY_MAP[code];
                void _pianoCheck;

                return (
                  <button
                    key={code}
                    type="button"
                    className={`perform-piano-key is-white ${isInKey ? 'is-in-key' : ''} ${isHeld ? 'is-held' : ''} ${isGlowing ? 'is-hit' : ''}`}
                    aria-label={`${noteLabel}${keyOct} (${keyLabel})`}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      handlePianoDown(semitone);
                    }}
                    onPointerUp={() => releasePointerHold(hitKey)}
                    onPointerLeave={() => releasePointerHold(hitKey)}
                    onPointerCancel={() => releasePointerHold(hitKey)}
                  >
                    <span className="perform-piano-note">
                      {noteLabel}
                      {keyOct}
                    </span>
                    <span className="perform-piano-keycap">{keyLabel}</span>
                  </button>
                );
              })}
            </div>

            <div className="perform-piano-blacks">
              {PIANO_BLACK_KEYS.map(({ semitone, code, keyLabel, noteLabel, leftPct }) => {
                const midi = Math.max(0, Math.min(127, (octave + 1) * 12 + semitone));
                const hitKey = `note:${midi}`;
                const keyOct = Math.floor(midi / 12) - 1;
                const isInKey = inKeyPitchClasses ? inKeyPitchClasses.has(midi % 12) : false;
                const isHeld =
                  heldPointerIds.has(hitKey) ||
                  activeCodes.has(hitKey) ||
                  activeCodes.has(code);
                const isGlowing = glowingIds.has(hitKey);

                return (
                  <button
                    key={code}
                    type="button"
                    style={{ left: `${leftPct}%` }}
                    className={`perform-piano-key is-black ${isInKey ? 'is-in-key' : ''} ${isHeld ? 'is-held' : ''} ${isGlowing ? 'is-hit' : ''}`}
                    aria-label={`${noteLabel}${keyOct} (${keyLabel})`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      if (e.button !== 0) return;
                      handlePianoDown(semitone);
                    }}
                    onPointerUp={() => releasePointerHold(hitKey)}
                    onPointerLeave={() => releasePointerHold(hitKey)}
                    onPointerCancel={() => releasePointerHold(hitKey)}
                  >
                    <span className="perform-piano-keycap">{keyLabel}</span>
                    <span className="perform-piano-note">{noteLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    // Texture / Custom trigger pads
    const texturePads = [
      { id: 'tex:soft', label: 'Soft Bed', sub: `${frame.source.sound || frame.params.sound} · 55%`, vel: 0.55, lpf: Math.min(frame.params.lpf, 1400) },
      { id: 'tex:main', label: `Trigger ${frame.name}`, sub: `${frame.source.sound || frame.params.sound} · 100%`, vel: 1.0, lpf: undefined },
      { id: 'tex:bright', label: 'Bright Sweep', sub: `${frame.source.sound || frame.params.sound} · open`, vel: 0.9, lpf: 12000 },
    ];

    return (
      <div className="perform-texture-surface" role="group" aria-label="Texture Trigger Pads">
        {texturePads.map((tp) => {
          const isHeld = heldPointerIds.has(tp.id);
          const isGlowing = glowingIds.has(tp.id);
          return (
            <button
              key={tp.id}
              type="button"
              className={`perform-texture-pad ${isHeld ? 'is-held' : ''} ${isGlowing ? 'is-hit' : ''}`}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                handleTextureDown(tp.id, tp.vel, tp.lpf);
              }}
              onPointerUp={() => releasePointerHold(tp.id)}
              onPointerLeave={() => releasePointerHold(tp.id)}
              onPointerCancel={() => releasePointerHold(tp.id)}
            >
              <span className="perform-pad-label">{tp.label}</span>
              <span className="perform-pad-sub">{tp.sub}</span>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <section
      className={`perform-mode-shell ${armed ? 'is-armed' : ''}`}
      style={{ '--frame-color': roleColor } as React.CSSProperties}
      aria-label={`Perform Mode — ${frame.name}`}
    >
      {/* Perform Header */}
      <div className="perform-header">
        <div className="perform-header-left">
          <span className="perform-badge">
            <RoleIcon role={frame.role} size={13} />
            <span>PERFORM</span>
          </span>
          <h2 className="perform-title">
            {frame.name} · {roleMeta.name} · Key: {effectiveKeyLabel}
          </h2>
        </div>

        <div className="perform-header-actions">
          <div className="perform-help-wrap">
            <button
              type="button"
              className={`mini-btn perform-help-btn ${showAuditionNote ? 'active' : ''}`}
              title={AUDITION_LIMITATION_NOTE}
              aria-label={`Audition info: ${AUDITION_LIMITATION_NOTE}`}
              aria-expanded={showAuditionNote}
              onClick={() => setShowAuditionNote((v) => !v)}
            >
              <HelpCircle size={13} />
              <span>Audition note</span>
            </button>
            {showAuditionNote && (
              <div className="perform-audition-tip" role="status">
                {AUDITION_LIMITATION_NOTE}
              </div>
            )}
          </div>

          <button
            type="button"
            className={`mini-btn ${sceneMixOpen ? 'active' : ''}`}
            aria-expanded={sceneMixOpen}
            onClick={() => setSceneMixOpen((v) => !v)}
            title="Toggle Scene Mix Mute/Solo drawer"
          >
            <Sliders size={13} />
            <span>Scene Mix</span>
          </button>

          <button
            type="button"
            className="mini-btn perform-exit-btn"
            onClick={onExit}
            title="Exit Perform Mode (Esc)"
          >
            <X size={13} />
            <span>Exit (Esc)</span>
          </button>
        </div>
      </div>

      {/* Main Content + Optional Scene Mix Drawer */}
      <div className="perform-workspace">
        <div className="perform-main-col">
          {/* Loop Strip */}
          <div className="perform-loop-strip" aria-label="Loop Strip">
            <div className="perform-loop-head">
              <span className="panel-title">LOOP STRIP · {project.loopBars}B · {project.grid}</span>
              {laneRole && frame.lanes && frame.lanes.length > 0 && (
                <div className="perform-lane-tabs" role="tablist" aria-label="Drum Lanes">
                  {frame.lanes.map((ln) => (
                    <button
                      key={ln.id}
                      type="button"
                      role="tab"
                      aria-selected={activeLane?.id === ln.id}
                      className={`mini-pill ${activeLane?.id === ln.id ? 'active' : ''}`}
                      onClick={() => onSelectLane(ln.id)}
                    >
                      {ln.sound}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {frame.role === 'custom' ? (
              <div className="perform-loop-custom-note muted-hint">
                Custom raw Strudel frame — edit code in Scene; live loop stays active.
              </div>
            ) : (
              <>
                <div className="perform-loop-cells">
                  {loopCells.map((cell, idx) => {
                    const isActive = cell.active && cell.notes.length > 0;
                    const isPlayhead = isPlaying && playhead.stepIndex === idx;
                    const isPending =
                      cell.pendingUntilCycle !== undefined && cycleNow < cell.pendingUntilCycle;
                    const isTrial = Boolean(
                      (trialState &&
                        trialState.frameId === frame.id &&
                        trialState.cellId === cell.id &&
                        (!laneRole || trialState.laneId === activeLane?.id)) ||
                        (!trialState && trialCellId === cell.id),
                    );
                    const isSelected = selectedCellId === cell.id;
                    const isBarStart = idx > 0 && idx % stepsPerBar === 0;
                    const token =
                      isTrial && trialState
                        ? trialState.candidate.label
                        : isActive
                          ? cell.notes.join('+')
                          : '·';

                    return (
                      <button
                        key={cell.id}
                        type="button"
                        className={`perform-loop-cell ${isActive ? 'is-active' : ''} ${isPlayhead ? 'is-playhead' : ''} ${isPending ? 'is-pending' : ''} ${isTrial ? 'is-trial' : ''} ${isSelected ? 'is-selected' : ''} ${isBarStart ? 'is-bar-start' : ''}`}
                        onClick={() => onSelectCell(cell.id, activeLane?.id ?? null)}
                        title={`Step ${idx + 1}${isTrial ? ' (Trial)' : isPending ? ' (pending next cycle)' : ''}`}
                      >
                        <span className="perform-loop-idx">
                          {isTrial ? 'TRIAL' : idx + 1}
                        </span>
                        <span className="perform-loop-tok">{token}</span>
                      </button>
                    );
                  })}
                </div>
                {trialActive &&
                  trialState &&
                  trialState.frameId === frame.id &&
                  onStepTrial &&
                  onCommitTrial &&
                  onCancelTrial && (
                    <TrialInlineBar
                      trial={trialState}
                      onStep={onStepTrial}
                      onCommit={onCommitTrial}
                      onCancel={onCancelTrial}
                    />
                  )}
              </>
            )}
          </div>

          {/* Instrument Input Surface */}
          <div className="perform-input-surface">{renderSurface()}</div>

          {/* 6 Role Macros Strip */}
          {macros.length > 0 && (
            <div className="perform-macro-strip" aria-label="Role Macros">
              <span className="sd-macro-label">MACROS</span>
              <div className="sd-macro-knobs">
                {macros.map((macro) => (
                  <div key={macro.id} className="macro-knob">
                    <RotaryKnob
                      label={macro.label}
                      strudelMethod={macro.strudelMethod}
                      value={macro.getValue(frame)}
                      min={macro.min}
                      max={macro.max}
                      step={macro.step}
                      defaultValue={macro.defaultValue}
                      logarithmic={macro.logarithmic}
                      bipolar={macro.bipolar}
                      accentColor={roleColor}
                      format={macro.format}
                      modConfig={macro.modTarget ? frame.params.mods[macro.modTarget] : undefined}
                      onModChange={
                        macro.modTarget
                          ? (cfg) => setMod(macro.modTarget!, cfg)
                          : undefined
                      }
                      onChange={(v) => onUpdateFrame(frame.id, (f) => macro.setValue(f, v))}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Record Bar (controls wired cleanly for P5c/P5d) */}
          <div className="perform-record-bar" aria-label="Perform Record Controls">
            <div className="perform-record-controls">
              <button
                type="button"
                className={`perform-arm-btn ${armed || countInActive ? 'is-armed' : ''}`}
                onClick={() => {
                  if (onToggleArm) onToggleArm();
                  else setLocalArmed((v) => !v);
                }}
                aria-pressed={armed}
                title="Arm / Disarm live loop recording (Enter)"
              >
                <span className="perform-arm-dot" aria-hidden="true" />
                <span>{armed ? 'REC ARMED' : countInActive ? 'COUNT-IN...' : 'Arm'}</span>
              </button>

              <label className="perform-rec-field">
                <span>Mode</span>
                <select
                  className="mini-select"
                  value={recordMode}
                  onChange={(e) => {
                    const next = e.target.value as RecordMode;
                    if (onChangeRecordMode) onChangeRecordMode(next);
                    else setLocalRecordMode(next);
                  }}
                  aria-label="Recording Mode"
                >
                  <option value="fillRests">Fill Rests</option>
                  <option value="overdub">Overdub</option>
                  <option value="replace">Replace</option>
                </select>
              </label>

              <label className="perform-rec-check">
                <input
                  type="checkbox"
                  checked={countIn}
                  onChange={() => {
                    if (onToggleCountIn) onToggleCountIn();
                    else setLocalCountIn((v) => !v);
                  }}
                />
                <span>Count-in</span>
              </label>

              <button
                type="button"
                className="mini-btn"
                disabled={takes.length === 0 || !onUndoTake}
                onClick={onUndoTake}
                title="Undo last recorded take (Backspace)"
              >
                Undo take
              </button>

              <button
                type="button"
                className={`mini-btn ${trialActive ? 'accent' : ''}`}
                aria-pressed={trialActive}
                onClick={() => {
                  if (onToggleTrial) onToggleTrial();
                  else setLocalTrial((v) => !v);
                }}
                title="Toggle Trial candidate audition on empty step (Tab)"
              >
                Trial
              </button>
            </div>

            <div className="perform-record-meta">
              <div className="perform-takes-list" aria-label="Recent Takes">
                <span className="lcd-label">TAKES</span>
                {takes.length === 0 ? (
                  <span className="muted-hint">None yet</span>
                ) : (
                  takes.slice(0, 5).map((tk, idx) => (
                    <span key={tk.id} className="perform-take-chip" title={tk.timestamp}>
                      #{takes.length - idx} · {tk.noteCount}n
                    </span>
                  ))
                )}
              </div>

              <span className="perform-input-badge" title="Active Perform Input Source">
                <span aria-hidden="true">{midiDeviceName ? '🎹' : '⌨'}</span>
                <span>{midiDeviceName || inputBadgeLabel}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Compact Right-Edge Scene Mix Drawer */}
        {sceneMixOpen && (
          <aside className="perform-scene-mix" aria-label="Scene Mix">
            <div className="perform-scene-mix-head">
              <span className="panel-title">
                <Layers size={12} /> SCENE MIX
              </span>
              <button
                type="button"
                className="mini-icon-btn"
                onClick={() => setSceneMixOpen(false)}
                aria-label="Close Scene Mix"
              >
                <X size={12} />
              </button>
            </div>
            <div className="perform-scene-mix-list">
              {project.frames.map((f) => {
                const fColor = roleColorToken(f.role);
                const fMeta = getRoleMeta(f.role);
                return (
                  <div
                    key={f.id}
                    className={`perform-mix-row ${f.id === frame.id ? 'is-current' : ''} ${f.muted ? 'is-muted' : ''}`}
                    style={{ '--frame-color': fColor } as React.CSSProperties}
                  >
                    <span className="perform-mix-bar" aria-hidden="true" />
                    <div className="perform-mix-info">
                      <span className="perform-mix-name">{f.name}</span>
                      <span className="perform-mix-role">{fMeta.shortLabel}</span>
                    </div>
                    <div className="perform-mix-btns">
                      <button
                        type="button"
                        className={`mini-pill ${f.muted ? 'active' : ''}`}
                        aria-pressed={f.muted}
                        title={`Mute ${f.name}`}
                        onClick={() =>
                          onUpdateFrame(f.id, (prev) => ({ ...prev, muted: !prev.muted }))
                        }
                      >
                        M
                      </button>
                      <button
                        type="button"
                        className={`mini-pill ${f.solo ? 'active' : ''}`}
                        aria-pressed={f.solo}
                        title={`Solo ${f.name}`}
                        onClick={() =>
                          onUpdateFrame(f.id, (prev) => ({ ...prev, solo: !prev.solo }))
                        }
                      >
                        S
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        )}
      </div>
    </section>
  );
};
