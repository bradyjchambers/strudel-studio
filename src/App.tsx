import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CodeInspectorDrawer } from './components/CodeInspectorDrawer';
import { DeviceChainRack } from './components/DeviceChainRack';
import { PerformModeView, type PerformHitSignal } from './components/PerformModeView';
import { PerformancePadStrip } from './components/PerformancePadStrip';
import { SettingsDialog } from './components/SettingsDialog';
import { SoundBrowser } from './components/SoundBrowser';
import { TopTransportBar } from './components/TopTransportBar';
import { SceneRack } from './components/SceneRack';
import { StyleLab } from './components/StyleLab';
import { HelpModal } from './components/ui/HelpModal';
import { createFactoryProjects } from './data/factoryProjects';
import { getDefaultPresetForRole } from './data/roleCatalog';
import {
  auditionFrame,
  resolvePerformChordNotes,
} from './engine/auditionHelper';
import { compileProject } from './engine/compiler';
import {
  LOOP_BAR_OPTIONS,
  getEffectiveStepsPerBar,
  getTargetCellCount,
  isLaneRole,
  makeEmptyCell,
  makeLane,
  resolveEffectiveKey,
} from './engine/frameHelpers';
import { metronome } from './engine/metronome';
import { expandChordSymbol, resolveScaleDegreeStrudelNote } from './engine/musicTheory';
import { computeFramePlayhead } from './engine/playhead';
import {
  advanceCountInState,
  applyRecordedNoteLength,
  applyRecordedNoteOn,
  appendTakeRecord,
  computeCyclePositionFromEvent,
  computeHeldStepLength,
  computePendingUntilCycle,
  createCountInState,
  createTakeRecord,
  getEarliestPendingUntilCycle,
  getFrameSpeedFactor,
  hasPendingCells,
  quantizeCycleToStep,
  type TakeRecord,
} from './engine/recordingEngine';
import { buildSoundIndex } from './engine/soundIndex';
import { getLiveSoundMapSnapshot, strudelRuntime } from './engine/strudelRuntime';
import {
  applyTrialCandidateToCell,
  applyTrialOverlay,
  buildTrialAuditionOptions,
  createTrialState,
  findNextEmptySlot,
  isEmptyRestCell,
  shouldThrottleTrialStep,
  stepTrialCandidate,
  type TrialDirection,
  type TrialState,
} from './engine/trialEngine';
import { useLayout } from './hooks/useLayout';
import { useProject } from './hooks/useProject';
import { useRuntime } from './hooks/useRuntime';
import { useShortcuts } from './hooks/useShortcuts';
import {
  getDefaultAutoLatencyMs,
  isWebMidiSupported,
  mapMidiNoteToNoteEvent,
  midiInputManager,
  type MidiConnectionState,
  type ParsedMidiMessage,
} from './input/midiInput';
import {
  DEFAULT_DRUM_PAD_SOUNDS,
  midiNoteToStrudelName,
  type NoteEvent,
  type PerformInputMapping,
  type SustainEvent,
} from './input/noteEvents';
import { DEFAULT_PREFS, PANEL_LIMITS, loadPrefs, updatePrefs, type RecordMode } from './storage/prefs';
import { DEFAULT_PALETTE, type StudioPalette } from './theme/palette';
import { applyThemeTokensToRoot } from './theme/tokens';
import type { Cell, Frame, Lane, PadInteractionMode, Role } from './types/studio';
import type { StudioDragPayload } from './utils/dragPayload';

export const App: React.FC = () => {
  const factoryProjects = useMemo(() => createFactoryProjects(), []);
  const [padMode, setPadMode] = useState<PadInteractionMode>('stamp');
  const [helpOpen, setHelpOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [performModeOpen, setPerformModeOpen] = useState(false);
  const performModeOpenRef = useRef(performModeOpen);
  performModeOpenRef.current = performModeOpen;
  const [metronomeEnabled, setMetronomeEnabled] = useState(false);
  const [performOctave, setPerformOctave] = useState(3);
  const [activePerformCodes, setActivePerformCodes] = useState<Set<string>>(() => new Set());
  const [lastPerformHit, setLastPerformHit] = useState<PerformHitSignal | null>(null);
  const hitNonceRef = useRef(0);
  const [armed, setArmed] = useState(false);
  const armedRef = useRef(false);
  armedRef.current = armed;
  const [countInActive, setCountInActive] = useState(false);
  const countInActiveRef = useRef(false);
  const countInGenerationRef = useRef(0);
  const [recordMode, setRecordMode] = useState<RecordMode>(() => loadPrefs().input.recordMode);
  const [countIn, setCountIn] = useState<boolean>(() => loadPrefs().input.countIn);
  const [latencyMs, setLatencyMs] = useState<number>(() => loadPrefs().input.latencyMs);
  const latencyMsRef = useRef(latencyMs);
  latencyMsRef.current = latencyMs;
  const [manualCalibration, setManualCalibration] = useState<boolean>(
    () => loadPrefs().input.latencyMs !== DEFAULT_PREFS.input.latencyMs,
  );
  const manualCalibrationRef = useRef(manualCalibration);
  manualCalibrationRef.current = manualCalibration;
  const [midiState, setMidiState] = useState<MidiConnectionState>(() => midiInputManager.getState());
  const [takes, setTakes] = useState<TakeRecord[]>([]);
  const [trialState, setTrialState] = useState<TrialState | null>(null);
  const trialStateRef = useRef<TrialState | null>(null);
  trialStateRef.current = trialState;
  const lastTrialStepAtRef = useRef<number | null>(null);
  const countInTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countInIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const takeTouchedCellsRef = useRef<Set<string>>(new Set());
  const takeNoteCountRef = useRef(0);
  const heldNotesRef = useRef<
    Map<string, { frameId: string; laneId?: string; stepIndex: number; noteOnCyclePos: number }>
  >(new Map());
  const sustainHeldRef = useRef(false);
  const sustainedNotesRef = useRef<
    Map<string, { frameId: string; laneId?: string; stepIndex: number; noteOnCyclePos: number }>
  >(new Map());
  const [styleLabOpen, setStyleLabOpen] = useState<boolean>(
    () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('lab'),
  );
  const [palette, setPalette] = useState<StudioPalette>(
    () => loadPrefs().themePalette ?? DEFAULT_PALETTE,
  );
  const [favorites, setFavorites] = useState<string[]>(() => loadPrefs().favorites);
  const [focusExplorerSearchNonce, setFocusExplorerSearchNonce] = useState(0);

  const handleToggleFavorite = useCallback((soundKey: string) => {
    setFavorites((prev) => {
      const next = prev.includes(soundKey)
        ? prev.filter((k) => k !== soundKey)
        : [...prev, soundKey];
      updatePrefs({ favorites: next });
      return next;
    });
  }, []);

  const handleChangePalette = useCallback((next: StudioPalette) => {
    setPalette(next);
    applyThemeTokensToRoot(next);
    updatePrefs({ themePalette: next });
  }, []);

  const handleResetPalette = useCallback(() => {
    setPalette(DEFAULT_PALETTE);
    applyThemeTokensToRoot(DEFAULT_PALETTE);
    updatePrefs({ themePalette: undefined });
  }, []);

  const handleOpenStyleLab = useCallback(() => {
    setHelpOpen(false);
    setStyleLabOpen(true);
  }, []);

  const handleBackToStudio = useCallback(() => {
    setStyleLabOpen(false);
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('lab')) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  const {
    panels,
    isCompactViewport,
    resizingPanel,
    toggleBrowser,
    toggleCode,
    toggleRack,
    toggleStepEditor,
    closeOverlayDrawers,
    startResizeBrowser,
    startResizeCode,
    startResizeRack,
  } = useLayout();

  const setEvalErrorRef = useRef<(err: string | null) => void>(() => {});
  const handleProjectError = useCallback((err: string | null) => {
    setEvalErrorRef.current(err);
  }, []);

  const {
    project,
    compiledCode,
    earliestPendingUntilCycle,
    selectedLaneId,
    selectedCellId,
    setSelectedFrameId,
    setSelectedLaneId,
    setSelectedCellId,
    selectedFrame,
    selectedLane,
    selectedCellIndex,
    selectedCell,
    undo,
    redo,
    canUndo,
    canRedo,
    beginTake,
    updateLiveProject,
    commitTake,
    maturePendingCells,
    clearPendingCells,
    setBpm,
    setProjectKey,
    setLoopBars,
    setGrid,
    setMasterGain,
    updateFrame,
    handleAddFrame,
    handleDuplicateFrame,
    handleDeleteFrame,
    addLane,
    deleteLane,
    updateLane,
    handleStampOrReplace,
    handleApplyExplorerSound,
    handleApplyProgression,
    handleAddFrameWithSound,
    handleApplyPreset,
    handleChangeFrameRole,
    handleUpdateSelectedFrame,
    handlePadPress,
    handleRemoveLastCell,
    handleUpdateSelectedCell,
    updateCell,
    handleDeleteSelectedCell,
    handleToggleCellActive,
    handleClearSelectedCell,
    handleToggleOverride,
    handleChangeCustomCode,
    handleLoadFactoryProject,
    handleTriggerSnapshot,
    handleCaptureSnapshot,
    handleExportProject,
    handleImportProject,
  } = useProject({
    factoryProjects,
    padMode,
    onError: handleProjectError,
  });

  const effectiveProject = useMemo(
    () => (trialState ? applyTrialOverlay(project, trialState) : project),
    [project, trialState],
  );
  const effectivePending = useMemo(
    () => (trialState ? hasPendingCells(effectiveProject) : false),
    [trialState, effectiveProject],
  );
  const effectiveCompiledCode = useMemo(
    () =>
      trialState
        ? effectivePending && strudelRuntime.isPlaying()
          ? compileProject(effectiveProject, { currentCycle: strudelRuntime.getCycleNow() })
          : compileProject(effectiveProject)
        : compiledCode,
    [trialState, effectivePending, effectiveProject, compiledCode],
  );
  const effectiveEarliestPending = useMemo(
    () => (trialState ? getEarliestPendingUntilCycle(effectiveProject) : earliestPendingUntilCycle),
    [trialState, effectiveProject, earliestPendingUntilCycle],
  );

  const liveProjectRef = useRef(project);
  liveProjectRef.current = project;
  const latestCompiledCodeRef = useRef(effectiveCompiledCode);
  latestCompiledCodeRef.current = effectiveCompiledCode;

  const cancelCountInTimers = useCallback(() => {
    countInGenerationRef.current += 1;
    if (countInTimerRef.current !== null) {
      clearTimeout(countInTimerRef.current);
      countInTimerRef.current = null;
    }
    if (countInIntervalRef.current !== null) {
      clearInterval(countInIntervalRef.current);
      countInIntervalRef.current = null;
    }
    countInActiveRef.current = false;
    setCountInActive(false);
  }, []);

  useEffect(() => () => cancelCountInTimers(), [cancelCountInTimers]);

  const clearHeldAndSustainedNotes = useCallback(() => {
    heldNotesRef.current.clear();
    sustainedNotesRef.current.clear();
    sustainHeldRef.current = false;
  }, []);

  const disarmAndCommitTake = useCallback(() => {
    cancelCountInTimers();
    clearHeldAndSustainedNotes();
    if (!armedRef.current) return;
    armedRef.current = false;
    setArmed(false);
    commitTake();
    const noteCount = takeNoteCountRef.current;
    takeNoteCountRef.current = 0;
    takeTouchedCellsRef.current.clear();
    if (noteCount > 0 && selectedFrame) {
      const rec = createTakeRecord(selectedFrame.id, noteCount);
      setTakes((prev) => appendTakeRecord(prev, rec, 5));
    }
  }, [cancelCountInTimers, clearHeldAndSustainedNotes, commitTake, selectedFrame]);

  const handleRuntimeStop = useCallback(() => {
    disarmAndCommitTake();
    clearPendingCells();
  }, [disarmAndCommitTake, clearPendingCells]);

  const {
    runtimeStatus,
    cycleNow,
    evalError,
    setEvalError,
    handleTogglePlay,
    handleHush,
    handleEvalCustomNow,
  } = useRuntime(effectiveCompiledCode, project.customCodeOverride, project.masterGain, {
    earliestPendingUntilCycle: effectiveEarliestPending,
    onMaturePendingCells: maturePendingCells,
    onStop: handleRuntimeStop,
  });

  useEffect(() => {
    setEvalErrorRef.current = setEvalError;
  }, [setEvalError]);

  // Preload Strudel dough-samples manifests on mount so Explorer hydrates live samples immediately
  useEffect(() => {
    void strudelRuntime.preloadSampleManifests();
  }, []);

  // Sync WebAudio metronome with transport playback & BPM
  useEffect(() => {
    metronome.sync(strudelRuntime, {
      playing: runtimeStatus.playing,
      enabled: metronomeEnabled,
      bpm: project.bpm,
    });
  }, [runtimeStatus.playing, metronomeEnabled, project.bpm]);

  useEffect(() => () => metronome.dispose(), []);

  // Subscribe to Web MIDI device state & auto-reconnect if previously authorized
  useEffect(() => {
    const unsubscribe = midiInputManager.subscribeState(setMidiState);
    if (isWebMidiSupported() && loadPrefs().input.midiDeviceId && navigator.permissions?.query) {
      void navigator.permissions
        .query({ name: 'midi' as PermissionName })
        .then((perm) => {
          if (perm.state === 'granted') {
            void midiInputManager.connect();
          }
        })
        .catch(() => {});
    }
    return unsubscribe;
  }, []);

  // Clear held-note/key visual state on window blur or Perform Mode exit
  useEffect(() => {
    if (!performModeOpen) {
      clearHeldAndSustainedNotes();
      setActivePerformCodes((prev) => (prev.size === 0 ? prev : new Set()));
      setLastPerformHit(null);
      return;
    }
    const onBlur = () => {
      clearHeldAndSustainedNotes();
      setActivePerformCodes((prev) => (prev.size === 0 ? prev : new Set()));
    };
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, [performModeOpen, clearHeldAndSustainedNotes]);

  // Keep Perform octave synced when switching frames
  useEffect(() => {
    if (!selectedFrame) return;
    setPerformOctave(
      Math.max(1, Math.min(6, selectedFrame.octave ?? selectedFrame.params.noteOctave ?? 3)),
    );
  }, [selectedFrame?.id]);

  const soundIndex = useMemo(
    () =>
      buildSoundIndex({
        rawSoundMap: getLiveSoundMapSnapshot(),
        sampleStatus: runtimeStatus.sampleStatus,
      }),
    [runtimeStatus.sampleStatus, runtimeStatus.soundMapVersion],
  );

  // Clear Trial cleanly if its target cell disappears or becomes non-empty in project
  useEffect(() => {
    if (!trialState) return;
    const frame = project.frames.find((f) => f.id === trialState.frameId);
    if (!frame || frame.role === 'custom') {
      setTrialState(null);
      lastTrialStepAtRef.current = null;
      return;
    }
    let cell: Cell | undefined;
    if (isLaneRole(frame.role)) {
      const lane = trialState.laneId
        ? frame.lanes?.find((l) => l.id === trialState.laneId)
        : frame.lanes?.find((l) => l.cells.some((c) => c.id === trialState.cellId));
      cell = lane?.cells.find((c) => c.id === trialState.cellId);
    } else {
      cell = frame.cells?.find((c) => c.id === trialState.cellId);
    }
    if (!cell || !isEmptyRestCell(cell)) {
      setTrialState(null);
      lastTrialStepAtRef.current = null;
    }
  }, [project, trialState]);

  const auditionTrial = useCallback((frame: Frame, nextTrial: TrialState) => {
    void auditionFrame(frame, buildTrialAuditionOptions(frame, nextTrial));
  }, []);

  const handleCancelTrial = useCallback(() => {
    setTrialState(null);
    lastTrialStepAtRef.current = null;
  }, []);

  const handleCommitTrial = useCallback(() => {
    const current = trialStateRef.current;
    if (!current) return;
    updateCell(current.frameId, current.cellId, current.laneId, (cell) =>
      applyTrialCandidateToCell(cell, current),
    );
    setTrialState(null);
    lastTrialStepAtRef.current = null;
  }, [updateCell]);

  const handleStepTrial = useCallback(
    (direction: TrialDirection) => {
      const current = trialStateRef.current;
      if (!current) return;
      const now = performance.now();
      if (shouldThrottleTrialStep(lastTrialStepAtRef.current, now)) {
        return;
      }
      const frame = liveProjectRef.current.frames.find((f) => f.id === current.frameId);
      if (!frame) {
        handleCancelTrial();
        return;
      }
      lastTrialStepAtRef.current = now;
      const next = stepTrialCandidate(current, direction, {
        frame,
        projectKey: liveProjectRef.current.key,
        soundIndex,
      });
      setTrialState(next);
      auditionTrial(frame, next);
    },
    [soundIndex, auditionTrial, handleCancelTrial],
  );

  const handleToggleTrial = useCallback(() => {
    if (trialStateRef.current) {
      handleCancelTrial();
      return;
    }
    if (!selectedFrame) return;
    const hasSolo = liveProjectRef.current.frames.some((f) => f.solo);
    const ph = computeFramePlayhead(
      selectedFrame,
      strudelRuntime.getCycleNow(),
      liveProjectRef.current.loopBars,
      runtimeStatus.playing,
      hasSolo,
    );
    const slot = findNextEmptySlot(selectedFrame, {
      playheadStep: ph.stepIndex,
      laneId: selectedLane?.id ?? null,
      fallbackOtherLanes: true,
    });
    if (!slot) return;

    const next = createTrialState(
      {
        frame: selectedFrame,
        projectKey: liveProjectRef.current.key,
        soundIndex,
      },
      { cellId: slot.cellId, laneId: slot.laneId },
    );
    if (!next) return;

    setSelectedCellId(slot.cellId);
    if (slot.laneId) {
      setSelectedLaneId(slot.laneId);
    }
    lastTrialStepAtRef.current = performance.now();
    setTrialState(next);
    auditionTrial(selectedFrame, next);
  }, [
    handleCancelTrial,
    selectedFrame,
    selectedLane?.id,
    runtimeStatus.playing,
    soundIndex,
    setSelectedCellId,
    setSelectedLaneId,
    auditionTrial,
  ]);

  const handleTriggerSnapshotByIndex = useCallback(
    (index: number) => {
      const snap = project.snapshots[index];
      if (snap) handleTriggerSnapshot(snap.id);
    },
    [project.snapshots, handleTriggerSnapshot],
  );

  const handleShortcutTogglePlay = useCallback(() => {
    void handleTogglePlay();
  }, [handleTogglePlay]);

  const handleFocusExplorerSearch = useCallback(() => {
    if (!panels.browserOpen) {
      toggleBrowser();
    }
    setFocusExplorerSearchNonce((n) => n + 1);
  }, [panels.browserOpen, toggleBrowser]);

  const handleEnterPerform = useCallback(() => {
    if (project.frames.length === 0) return;
    handleCancelTrial();
    const targetFrame = selectedFrame ?? project.frames[0];
    if (!selectedFrame || selectedFrame.id !== targetFrame.id) {
      setSelectedFrameId(targetFrame.id);
      setSelectedLaneId(targetFrame.lanes?.[0]?.id ?? null);
      setSelectedCellId(null);
    }
    setPerformOctave(
      Math.max(1, Math.min(6, targetFrame.octave ?? targetFrame.params.noteOctave ?? 3)),
    );
    setPerformModeOpen(true);
  }, [project.frames, selectedFrame, setSelectedFrameId, setSelectedLaneId, setSelectedCellId, handleCancelTrial]);

  const handleExitPerform = useCallback(() => {
    handleCancelTrial();
    disarmAndCommitTake();
    setActivePerformCodes(new Set());
    setLastPerformHit(null);
    setPerformModeOpen(false);
  }, [disarmAndCommitTake, handleCancelTrial]);

  const handleTogglePerformMode = useCallback(() => {
    if (performModeOpen) handleExitPerform();
    else handleEnterPerform();
  }, [performModeOpen, handleExitPerform, handleEnterPerform]);

  const handleCloseModal = useCallback(() => {
    setHelpOpen(false);
    setSettingsOpen(false);
  }, []);

  const handleLoopBarsDelta = useCallback(
    (delta: -1 | 1) => {
      const curIdx = LOOP_BAR_OPTIONS.indexOf(project.loopBars);
      const safeIdx = curIdx >= 0 ? curIdx : 0;
      const nextIdx = Math.max(0, Math.min(LOOP_BAR_OPTIONS.length - 1, safeIdx + delta));
      setLoopBars(LOOP_BAR_OPTIONS[nextIdx]);
    },
    [project.loopBars, setLoopBars],
  );

  const resolvePerformDrumPad = useCallback(
    (frame: Frame, padIndex: number): { sound: string | null; lane?: Lane } => {
      const lanes = frame.lanes ?? [];
      if (padIndex >= 0 && padIndex < lanes.length) {
        return { sound: lanes[padIndex].sound, lane: lanes[padIndex] };
      }
      if (padIndex >= 12) {
        return { sound: null };
      }
      const used = new Set(lanes.map((l) => l.sound.toLowerCase()));
      const remaining = DEFAULT_DRUM_PAD_SOUNDS.filter((s) => !used.has(s.toLowerCase()));
      const remIdx = padIndex - lanes.length;
      return { sound: remIdx >= 0 && remIdx < remaining.length ? remaining[remIdx] : null };
    },
    [],
  );

  const emitPerformHit = useCallback(
    (kind: PerformHitSignal['kind'], index: number, code?: string) => {
      hitNonceRef.current += 1;
      setLastPerformHit({ nonce: hitNonceRef.current, kind, index, code });
    },
    [],
  );

  const handleChangeRecordMode = useCallback((mode: RecordMode) => {
    setRecordMode(mode);
    updatePrefs({ input: { recordMode: mode } });
  }, []);

  const handleToggleCountIn = useCallback(() => {
    setCountIn((prev) => {
      const next = !prev;
      updatePrefs({ input: { countIn: next } });
      return next;
    });
  }, []);

  const handleChangeLatencyMs = useCallback((nextMs: number) => {
    const clamped = Math.max(-200, Math.min(400, Math.round(nextMs)));
    setLatencyMs(clamped);
    setManualCalibration(true);
    updatePrefs({ input: { latencyMs: clamped } });
  }, []);

  const handleResetLatencyMs = useCallback(() => {
    const defaultMs = getDefaultAutoLatencyMs(strudelRuntime.getAudioContextSafe());
    setLatencyMs(defaultMs);
    setManualCalibration(false);
    updatePrefs({ input: { latencyMs: defaultMs } });
  }, []);

  const handleConnectMidi = useCallback(() => {
    void midiInputManager.connect();
  }, []);

  const handleSelectMidiDevice = useCallback((deviceId: string | null) => {
    midiInputManager.selectDevice(deviceId);
  }, []);

  const handleToggleArm = useCallback(() => {
    if (countInActiveRef.current) {
      cancelCountInTimers();
      return;
    }
    if (armedRef.current) {
      disarmAndCommitTake();
      return;
    }

    takeTouchedCellsRef.current.clear();
    takeNoteCountRef.current = 0;
    clearHeldAndSustainedNotes();

    const activateArm = () => {
      beginTake();
      armedRef.current = true;
      setArmed(true);
    };

    if (!countIn) {
      activateArm();
      if (!strudelRuntime.isPlaying()) {
        void strudelRuntime.playCode(latestCompiledCodeRef.current).then((res) => {
          setEvalError(res.ok ? null : res.error || 'Evaluation error');
        });
      }
      return;
    }

    countInActiveRef.current = true;
    setCountInActive(true);
    const myGen = ++countInGenerationRef.current;

    if (!strudelRuntime.isPlaying()) {
      void strudelRuntime.ensureInitialized().then(() => {
        if (myGen !== countInGenerationRef.current || !performModeOpenRef.current) {
          return;
        }
        const ctx = strudelRuntime.getAudioContextSafe();
        const beatSec = 60 / Math.max(40, Math.min(220, liveProjectRef.current.bpm));
        const baseTime = ctx ? ctx.currentTime + 0.02 : 0;
        for (let b = 0; b < 4; b += 1) {
          strudelRuntime.playClick(b === 0, baseTime + b * beatSec);
        }
        countInTimerRef.current = setTimeout(() => {
          countInTimerRef.current = null;
          if (myGen !== countInGenerationRef.current || !performModeOpenRef.current) {
            return;
          }
          countInActiveRef.current = false;
          setCountInActive(false);
          activateArm();
          void strudelRuntime.playCode(latestCompiledCodeRef.current).then((res) => {
            setEvalError(res.ok ? null : res.error || 'Evaluation error');
          });
        }, Math.round(4 * beatSec * 1000));
      });
      return;
    }

    let ciState = createCountInState(strudelRuntime.getCycleNow());
    countInIntervalRef.current = setInterval(() => {
      if (myGen !== countInGenerationRef.current || !performModeOpenRef.current) {
        cancelCountInTimers();
        return;
      }
      const res = advanceCountInState(ciState, strudelRuntime.getCycleNow());
      ciState = res.state;
      for (const click of res.clicks) {
        strudelRuntime.playClick(click.accent);
      }
      if (res.completed) {
        cancelCountInTimers();
        activateArm();
      }
    }, 25);
  }, [
    countIn,
    cancelCountInTimers,
    clearHeldAndSustainedNotes,
    disarmAndCommitTake,
    beginTake,
    setEvalError,
  ]);

  const handleGlobalUndo = useCallback(() => {
    handleCancelTrial();
    if (countInActiveRef.current) {
      cancelCountInTimers();
    }
    if (armedRef.current) {
      clearHeldAndSustainedNotes();
      armedRef.current = false;
      setArmed(false);
      commitTake();
      takeNoteCountRef.current = 0;
      takeTouchedCellsRef.current.clear();
    }
    undo();
  }, [cancelCountInTimers, clearHeldAndSustainedNotes, commitTake, undo, handleCancelTrial]);

  const handleGlobalRedo = useCallback(() => {
    handleCancelTrial();
    if (countInActiveRef.current) {
      cancelCountInTimers();
    }
    if (armedRef.current) {
      disarmAndCommitTake();
    }
    redo();
  }, [cancelCountInTimers, disarmAndCommitTake, redo, handleCancelTrial]);

  const handleUndoTake = useCallback(() => {
    if (countInActiveRef.current) {
      cancelCountInTimers();
      return;
    }
    if (armedRef.current) {
      const hadNotes = takeNoteCountRef.current > 0;
      cancelCountInTimers();
      clearHeldAndSustainedNotes();
      armedRef.current = false;
      setArmed(false);
      commitTake();
      takeNoteCountRef.current = 0;
      takeTouchedCellsRef.current.clear();
      if (hadNotes) {
        undo();
        return;
      }
    }
    if (takes.length === 0) return;
    undo();
    setTakes((prev) => prev.slice(1));
  }, [cancelCountInTimers, clearHeldAndSustainedNotes, commitTake, takes.length, undo]);

  const finalizeHeldNoteEntry = useCallback(
    (
      held: { frameId: string; laneId?: string; stepIndex: number; noteOnCyclePos: number },
      eventTimeMs: number,
    ) => {
      if (!armedRef.current || !strudelRuntime.isPlaying()) return;
      const timing = strudelRuntime.getTimingContext();
      if (!timing) return;

      const resolvedEventTimeMs =
        Number.isFinite(eventTimeMs) && eventTimeMs > 0 ? eventTimeMs : performance.now();
      const noteOffCyclePos = computeCyclePositionFromEvent(resolvedEventTimeMs, timing, {
        latencyMs: latencyMsRef.current,
        manualCalibration: manualCalibrationRef.current,
      });
      updateLiveProject((latest) => {
        const targetFrame = latest.frames.find((f) => f.id === held.frameId);
        if (!targetFrame) return latest;
        const stepsPerBar = getEffectiveStepsPerBar(targetFrame, latest.grid);
        const stepLength = computeHeldStepLength(
          held.noteOnCyclePos,
          noteOffCyclePos,
          latest.loopBars,
          stepsPerBar,
        );
        if (stepLength <= 1) return latest;
        return applyRecordedNoteLength(latest, {
          frameId: held.frameId,
          laneId: held.laneId,
          stepIndex: held.stepIndex,
          stepLength,
        });
      });
    },
    [updateLiveProject],
  );

  const releaseHeldNote = useCallback(
    (holdKey: string, eventTimeMs = performance.now()) => {
      const held = heldNotesRef.current.get(holdKey);
      if (!held) return;
      heldNotesRef.current.delete(holdKey);

      if (sustainHeldRef.current) {
        sustainedNotesRef.current.set(holdKey, held);
        return;
      }

      finalizeHeldNoteEntry(held, eventTimeMs);
    },
    [finalizeHeldNoteEntry],
  );

  const handlePerformSustainEvent = useCallback(
    (event: SustainEvent) => {
      sustainHeldRef.current = event.held;
      if (!event.held && sustainedNotesRef.current.size > 0) {
        const entries = Array.from(sustainedNotesRef.current.values());
        sustainedNotesRef.current.clear();
        for (const held of entries) {
          finalizeHeldNoteEntry(held, event.timestamp);
        }
      }
    },
    [finalizeHeldNoteEntry],
  );

  const recordPerformHit = useCallback(
    (
      hit: {
        notes: string[];
        velocity: number;
        laneId?: string;
        laneSound?: string;
        laneBank?: string;
      },
      holdKey?: string,
      eventTimeMs?: number,
    ) => {
      if (!armedRef.current || !strudelRuntime.isPlaying() || !selectedFrame) return;
      const timing = strudelRuntime.getTimingContext();
      if (!timing) return;

      const resolvedEventTimeMs =
        typeof eventTimeMs === 'number' && Number.isFinite(eventTimeMs) && eventTimeMs > 0
          ? eventTimeMs
          : performance.now();
      const curSnap = liveProjectRef.current;
      const cyclePos = computeCyclePositionFromEvent(resolvedEventTimeMs, timing, {
        latencyMs: latencyMsRef.current,
        manualCalibration: manualCalibrationRef.current,
      });
      const stepsPerBar = getEffectiveStepsPerBar(selectedFrame, curSnap.grid);
      const q = quantizeCycleToStep(cyclePos, curSnap.loopBars, stepsPerBar);
      const pendingUntilCycle = computePendingUntilCycle(
        q.roundedAbsStep,
        q.totalSteps,
        curSnap.loopBars,
        timing.schedulerCps,
        getFrameSpeedFactor(selectedFrame),
      );

      const hitTarget = {
        frameId: selectedFrame.id,
        stepIndex: q.stepIndex,
        notes: hit.notes,
        velocity: hit.velocity,
        pendingUntilCycle,
        laneId: hit.laneId,
        laneSound: hit.laneSound,
        laneBank: hit.laneBank,
      };

      const touchedSnapshot = new Set(takeTouchedCellsRef.current);
      const previewRes = applyRecordedNoteOn(
        curSnap,
        hitTarget,
        recordMode,
        takeTouchedCellsRef.current,
      );

      if (previewRes.wrote) {
        takeNoteCountRef.current += 1;
        if (holdKey && !isLaneRole(selectedFrame.role)) {
          const prevSustained = sustainedNotesRef.current.get(holdKey);
          if (prevSustained) {
            sustainedNotesRef.current.delete(holdKey);
            finalizeHeldNoteEntry(prevSustained, resolvedEventTimeMs);
          }
          heldNotesRef.current.set(holdKey, {
            frameId: selectedFrame.id,
            laneId: previewRes.resolvedLaneId,
            stepIndex: q.stepIndex,
            noteOnCyclePos: cyclePos,
          });
        }
        updateLiveProject((latest) => {
          const res = applyRecordedNoteOn(
            latest,
            hitTarget,
            recordMode,
            new Set(touchedSnapshot),
          );
          return res.wrote ? res.project : latest;
        });
      }
    },
    [selectedFrame, recordMode, updateLiveProject, finalizeHeldNoteEntry],
  );

  const handlePerformInstrumentKey = useCallback(
    (mapping: PerformInputMapping, code: string) => {
      if (!selectedFrame) return;

      setActivePerformCodes((prev) => {
        if (prev.has(code)) return prev;
        const next = new Set(prev);
        next.add(code);
        return next;
      });

      if (mapping.kind === 'pad') {
        if (selectedFrame.role === 'sampler') {
          emitPerformHit('pad', mapping.padIndex, code);
          void auditionFrame(selectedFrame, {
            sliceIndex: mapping.padIndex,
            sliceCount: 16,
            velocity: mapping.velocity,
          });
          const snd = selectedFrame.source.sound || selectedFrame.params.sound || 'break';
          recordPerformHit(
            {
              notes: [mapping.padIndex > 0 ? `${snd}:${mapping.padIndex}` : snd],
              velocity: mapping.velocity,
            },
            code,
          );
          return;
        }
        const slot = resolvePerformDrumPad(selectedFrame, mapping.padIndex);
        if (!slot.sound) return;
        emitPerformHit('pad', mapping.padIndex, code);
        void auditionFrame(selectedFrame, {
          sound: slot.sound,
          lane: slot.lane,
          velocity: mapping.velocity,
        });
        recordPerformHit({
          notes: [slot.sound],
          velocity: mapping.velocity,
          laneId: slot.lane?.id,
          laneSound: slot.sound,
        });
        return;
      }

      if (mapping.kind === 'note') {
        const noteName = midiNoteToStrudelName(mapping.note);
        emitPerformHit('note', mapping.note, code);
        void auditionFrame(selectedFrame, {
          note: noteName,
          velocity: mapping.velocity,
        });
        recordPerformHit({ notes: [noteName], velocity: mapping.velocity }, code);
        return;
      }

      if (mapping.kind === 'degree') {
        const effKey = resolveEffectiveKey(selectedFrame.key, project.key) ?? project.key;
        const note = resolveScaleDegreeStrudelNote(
          mapping.degree,
          effKey.root,
          effKey.scale,
          performOctave,
        );
        emitPerformHit('degree', mapping.degree, code);
        void auditionFrame(selectedFrame, {
          note,
          velocity: mapping.velocity,
        });
        const recToken =
          selectedFrame.pitchInput === 'degrees' ? String(mapping.degree) : note;
        recordPerformHit({ notes: [recToken], velocity: mapping.velocity }, code);
        return;
      }

      if (mapping.kind === 'chord') {
        const effKey =
          selectedFrame.key.mode === 'free'
            ? { root: project.key.root, scale: 'major' }
            : (resolveEffectiveKey(selectedFrame.key, project.key) ?? project.key);
        const notes = resolvePerformChordNotes(
          mapping.chordIndex,
          effKey,
          performOctave,
          mapping.add7th,
          mapping.inversion,
        );
        emitPerformHit('chord', mapping.chordIndex, code);
        void auditionFrame(selectedFrame, {
          notes,
          velocity: mapping.velocity,
        });
        recordPerformHit({ notes, velocity: mapping.velocity }, code);
      }
    },
    [
      selectedFrame,
      project.key,
      performOctave,
      resolvePerformDrumPad,
      emitPerformHit,
      recordPerformHit,
    ],
  );

  const handlePerformInstrumentKeyUp = useCallback(
    (code: string) => {
      setActivePerformCodes((prev) => {
        if (!prev.has(code)) return prev;
        const next = new Set(prev);
        next.delete(code);
        return next;
      });
      releaseHeldNote(code, performance.now());
    },
    [releaseHeldNote],
  );

  const handlePerformMidiNoteEvent = useCallback(
    (event: NoteEvent) => {
      if (!selectedFrame) return;

      if (event.padIndex !== undefined) {
        const padIdx = event.padIndex;
        const visualKey = `pad:${padIdx}`;
        const holdKey = `midi:${visualKey}`;

        if (event.kind === 'off') {
          setActivePerformCodes((prev) => {
            if (!prev.has(visualKey)) return prev;
            const next = new Set(prev);
            next.delete(visualKey);
            return next;
          });
          releaseHeldNote(holdKey, event.timestamp);
          return;
        }

        setActivePerformCodes((prev) => {
          if (prev.has(visualKey)) return prev;
          const next = new Set(prev);
          next.add(visualKey);
          return next;
        });

        if (selectedFrame.role === 'sampler') {
          emitPerformHit('pad', padIdx);
          void auditionFrame(selectedFrame, {
            sliceIndex: padIdx,
            sliceCount: 16,
            velocity: event.velocity,
          });
          const snd = selectedFrame.source.sound || selectedFrame.params.sound || 'break';
          recordPerformHit(
            {
              notes: [padIdx > 0 ? `${snd}:${padIdx}` : snd],
              velocity: event.velocity,
            },
            holdKey,
            event.timestamp,
          );
          return;
        }

        const slot = resolvePerformDrumPad(selectedFrame, padIdx);
        if (!slot.sound) return;
        emitPerformHit('pad', padIdx);
        void auditionFrame(selectedFrame, {
          sound: slot.sound,
          lane: slot.lane,
          velocity: event.velocity,
        });
        recordPerformHit(
          {
            notes: [slot.sound],
            velocity: event.velocity,
            laneId: slot.lane?.id,
            laneSound: slot.sound,
          },
          undefined,
          event.timestamp,
        );
        return;
      }

      if (event.note !== undefined) {
        const midi = event.note;
        const visualKey = `note:${midi}`;
        const holdKey = `midi:${visualKey}`;

        if (event.kind === 'off') {
          setActivePerformCodes((prev) => {
            if (!prev.has(visualKey)) return prev;
            const next = new Set(prev);
            next.delete(visualKey);
            return next;
          });
          releaseHeldNote(holdKey, event.timestamp);
          return;
        }

        setActivePerformCodes((prev) => {
          if (prev.has(visualKey)) return prev;
          const next = new Set(prev);
          next.add(visualKey);
          return next;
        });

        const noteName = midiNoteToStrudelName(midi);
        emitPerformHit('note', midi);
        void auditionFrame(selectedFrame, {
          note: noteName,
          velocity: event.velocity,
        });
        recordPerformHit({ notes: [noteName], velocity: event.velocity }, holdKey, event.timestamp);
      }
    },
    [selectedFrame, emitPerformHit, recordPerformHit, releaseHeldNote, resolvePerformDrumPad],
  );

  const selectedFrameRef = useRef(selectedFrame);
  selectedFrameRef.current = selectedFrame;
  const modalOpenRef = useRef(false);
  modalOpenRef.current = helpOpen || styleLabOpen || settingsOpen;
  const handlePerformMidiNoteEventRef = useRef(handlePerformMidiNoteEvent);
  handlePerformMidiNoteEventRef.current = handlePerformMidiNoteEvent;
  const handlePerformSustainEventRef = useRef(handlePerformSustainEvent);
  handlePerformSustainEventRef.current = handlePerformSustainEvent;

  useEffect(() => {
    return midiInputManager.subscribeMessages((msg: ParsedMidiMessage) => {
      if (!performModeOpenRef.current || modalOpenRef.current) return;
      if (msg.kind === 'sustain') {
        handlePerformSustainEventRef.current(msg);
        return;
      }
      const frame = selectedFrameRef.current;
      if (!frame) return;
      const noteEvt = mapMidiNoteToNoteEvent(msg, frame.role);
      if (noteEvt) {
        handlePerformMidiNoteEventRef.current(noteEvt);
      }
    });
  }, []);

  const handlePerformOctaveShift = useCallback((delta: -1 | 1) => {
    setPerformOctave((prev) => Math.max(1, Math.min(6, prev + delta)));
  }, []);

  const handleAssignPadSound = useCallback(
    (padIndex: number, payload: Extract<StudioDragPayload, { kind: 'explorer-sound' }>) => {
      if (!selectedFrame) return;

      if (payload.sourceType === 'kit') {
        const nextBank = payload.bank || payload.sound;
        updateFrame(selectedFrame.id, (f) => ({
          ...f,
          source: { ...f.source, bank: nextBank },
          params: { ...f.params, bank: nextBank },
        }));
        return;
      }

      if (!isLaneRole(selectedFrame.role)) return;

      updateFrame(selectedFrame.id, (f) => {
        const existingLanes = f.lanes ?? [];
        if (padIndex >= 0 && padIndex < existingLanes.length) {
          const target = existingLanes[padIndex];
          const prevSound = target.sound.toLowerCase();
          const updatedLanes = existingLanes.map((lane, idx) =>
            idx !== padIndex
              ? lane
              : {
                  ...lane,
                  sound: payload.sound,
                  ...(payload.bank !== undefined ? { bank: payload.bank } : {}),
                  cells: lane.cells.map((cell) =>
                    cell.active && cell.notes.length > 0
                      ? {
                          ...cell,
                          notes: cell.notes.map((tok) =>
                            tok.toLowerCase() === prevSound ? payload.sound : tok,
                          ),
                        }
                      : cell,
                  ),
                },
          );
          return { ...f, lanes: updatedLanes };
        }

        const targetCount =
          existingLanes[0]?.cells.length ??
          getTargetCellCount(f, project.loopBars, project.grid);
        const createdLane = makeLane(
          payload.sound,
          Array.from({ length: targetCount }, () => makeEmptyCell()),
          payload.bank !== undefined ? { bank: payload.bank } : undefined,
        );
        return { ...f, lanes: [...existingLanes, createdLane] };
      });

      void auditionFrame(selectedFrame, {
        sound: payload.sound,
        ...(payload.bank !== undefined ? { bank: payload.bank } : {}),
      });
    },
    [selectedFrame, updateFrame, project.loopBars, project.grid],
  );

  useShortcuts({
    helpOpen: helpOpen || styleLabOpen || settingsOpen,
    modalOpen: helpOpen || styleLabOpen || settingsOpen,
    performModeOpen,
    trialActive: Boolean(trialState),
    performRole: selectedFrame?.role ?? 'drums',
    performPitchInput: selectedFrame?.pitchInput ?? 'none',
    performOctave,
    hasSelectedCell: Boolean(selectedFrame && selectedCell),
    snapshotCount: project.snapshots.length,
    onHush: handleHush,
    onUndo: handleGlobalUndo,
    onRedo: handleGlobalRedo,
    onTogglePlay: handleShortcutTogglePlay,
    onClearSelectedCell: () => {
      handleCancelTrial();
      handleClearSelectedCell();
    },
    onTriggerSnapshot: handleTriggerSnapshotByIndex,
    onFocusExplorerSearch: handleFocusExplorerSearch,
    onCloseModal: handleCloseModal,
    onEnterPerform: handleEnterPerform,
    onExitPerform: handleExitPerform,
    onToggleArm: () => {
      handleCancelTrial();
      handleToggleArm();
    },
    onUndoTake: handleUndoTake,
    onToggleTrial: handleToggleTrial,
    onCommitTrial: handleCommitTrial,
    onCancelTrial: handleCancelTrial,
    onTrialNav: handleStepTrial,
    onLoopBarsDec: () => handleLoopBarsDelta(-1),
    onLoopBarsInc: () => handleLoopBarsDelta(1),
    onPerformInstrumentKey: handlePerformInstrumentKey,
    onPerformInstrumentKeyUp: handlePerformInstrumentKeyUp,
    onPerformOctaveShift: handlePerformOctaveShift,
  });

  const handleSelectFrame = useCallback(
    (id: string) => {
      handleCancelTrial();
      setSelectedFrameId(id);
      const nextFrame = project.frames.find((f) => f.id === id);
      setSelectedLaneId(nextFrame?.lanes?.[0]?.id ?? null);
      setSelectedCellId(null);
    },
    [project.frames, setSelectedFrameId, setSelectedLaneId, setSelectedCellId, handleCancelTrial],
  );

  const handleSelectCell = useCallback(
    (cellId: string | null, laneId?: string | null) => {
      const cur = trialStateRef.current;
      if (
        cur &&
        (cur.cellId !== cellId ||
          (laneId !== undefined && cur.laneId !== (laneId ?? undefined)))
      ) {
        handleCancelTrial();
      }
      setSelectedCellId(cellId);
      if (laneId !== undefined) {
        setSelectedLaneId(laneId);
      }
    },
    [setSelectedCellId, setSelectedLaneId, handleCancelTrial],
  );

  const handleSelectFrameCell = useCallback(
    (frameId: string, cellId: string | null, laneId?: string | null) => {
      const frame = liveProjectRef.current.frames.find((f) => f.id === frameId);
      setSelectedFrameId(frameId);
      setSelectedCellId(cellId);
      if (laneId !== undefined) {
        setSelectedLaneId(laneId);
      } else if (frame && isLaneRole(frame.role)) {
        setSelectedLaneId(frame.lanes?.[0]?.id ?? null);
      } else {
        setSelectedLaneId(null);
      }

      if (!frame || !cellId || frame.role === 'custom') {
        handleCancelTrial();
        return;
      }

      let targetCell: Cell | undefined;
      let resolvedLaneId: string | undefined;
      if (isLaneRole(frame.role)) {
        const targetLane = laneId
          ? frame.lanes?.find((l) => l.id === laneId)
          : frame.lanes?.find((l) => l.cells.some((c) => c.id === cellId));
        resolvedLaneId = targetLane?.id;
        targetCell = targetLane?.cells.find((c) => c.id === cellId);
      } else {
        targetCell = frame.cells?.find((c) => c.id === cellId);
      }

      if (!targetCell || !isEmptyRestCell(targetCell)) {
        handleCancelTrial();
        return;
      }

      const cur = trialStateRef.current;
      if (
        cur &&
        cur.frameId === frameId &&
        cur.cellId === cellId &&
        cur.laneId === resolvedLaneId
      ) {
        return;
      }

      const next = createTrialState(
        {
          frame,
          projectKey: liveProjectRef.current.key,
          soundIndex,
        },
        { cellId, laneId: resolvedLaneId },
      );
      if (!next) {
        handleCancelTrial();
        return;
      }
      lastTrialStepAtRef.current = performance.now();
      setTrialState(next);
      auditionTrial(frame, next);
    },
    [
      setSelectedFrameId,
      setSelectedCellId,
      setSelectedLaneId,
      handleCancelTrial,
      soundIndex,
      auditionTrial,
    ],
  );

  const shouldUseFallbackForRole = useCallback(
    (role: Role): boolean => {
      const defaultPreset = getDefaultPresetForRole(role);
      return Boolean(
        defaultPreset?.requiresSample &&
          (runtimeStatus.sampleStatus === 'offline-synths-only' ||
            !strudelRuntime.isSoundAvailable(defaultPreset.sound, defaultPreset.bank)),
      );
    },
    [runtimeStatus.sampleStatus],
  );

  const handleChangeFrameRoleWithFallback = useCallback(
    (frameId: string, role: Role, mode: 'apply-defaults' | 'keep-sound') => {
      const useFallback = mode === 'apply-defaults' && shouldUseFallbackForRole(role);
      handleChangeFrameRole(frameId, role, mode, useFallback);
    },
    [handleChangeFrameRole, shouldUseFallbackForRole],
  );

  const auditionCreatedFrame = useCallback(
    (created: ReturnType<typeof handleAddFrame>) => {
      if (runtimeStatus.playing || created.role === 'custom') return;

      if (isLaneRole(created.role)) {
        void strudelRuntime.audition(
          {
            s: created.source.sound,
            ...(created.source.bank ? { bank: created.source.bank } : {}),
            gain: created.params.gain,
          },
          0.35,
        );
        return;
      }

      if (created.role === 'sampler' || created.role === 'texture') {
        void strudelRuntime.audition(
          {
            s: created.source.sound,
            lpf: Math.min(18000, created.params.lpf),
            gain: created.params.gain,
          },
          0.5,
        );
        return;
      }

      if (created.role === 'chords' || created.role === 'pad') {
        const firstToken = created.cells?.[0]?.notes[0];
        const expanded = firstToken
          ? expandChordSymbol(firstToken, created.octave).replace(/^\[|\]$/g, '')
          : '';
        const chordNotes = expanded
          .split(',')
          .map((n) => n.trim())
          .filter(Boolean);
        const notesToPlay =
          chordNotes.length > 0
            ? chordNotes
            : [
                `${project.key.root.toLowerCase()}${created.octave}`,
                resolveScaleDegreeStrudelNote(4, project.key.root, project.key.scale, created.octave),
              ];
        notesToPlay.forEach((note) => {
          void strudelRuntime.audition(
            {
              note,
              s: created.source.sound,
              lpf: Math.min(18000, created.params.lpf),
              attack: Math.min(0.25, created.params.attack),
              release: 0.4,
              gain: 0.28,
            },
            0.55,
          );
        });
        return;
      }

      const note = `${project.key.root.toLowerCase()}${created.octave}`;
      void strudelRuntime.audition(
        {
          note,
          s: created.source.sound,
          lpf: Math.min(18000, created.params.lpf),
          lpq: created.params.lpq,
          fm: created.params.fm,
          fmh: created.params.fmh,
          gain: Math.min(0.75, created.params.gain),
        },
        0.45,
      );
    },
    [runtimeStatus.playing, project.key.root, project.key.scale],
  );

  const handleAddFrameWithAudition = useCallback(
    (role: Role) => {
      const created = handleAddFrame(role, shouldUseFallbackForRole(role));
      auditionCreatedFrame(created);
    },
    [handleAddFrame, shouldUseFallbackForRole, auditionCreatedFrame],
  );

  const handleAddFrameWithExplorerSound = useCallback(
    (payload: Parameters<typeof handleAddFrameWithSound>[0]) => {
      const created = handleAddFrameWithSound(payload, shouldUseFallbackForRole(payload.bestRole));
      auditionCreatedFrame(created);
    },
    [handleAddFrameWithSound, shouldUseFallbackForRole, auditionCreatedFrame],
  );

  if (styleLabOpen) {
    return (
      <StyleLab
        palette={palette}
        onChangePalette={handleChangePalette}
        onResetPalette={handleResetPalette}
        onBackToStudio={handleBackToStudio}
      />
    );
  }

  return (
    <div className="studio-shell">
      <TopTransportBar
        project={project}
        factoryProjects={factoryProjects}
        runtimeStatus={runtimeStatus}
        cycleNow={cycleNow}
        browserOpen={panels.browserOpen}
        codeOpen={panels.codeOpen}
        performModeOpen={performModeOpen}
        metronomeEnabled={metronomeEnabled}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleGlobalUndo}
        onRedo={handleGlobalRedo}
        onTogglePlay={() => void handleTogglePlay()}
        onHush={handleHush}
        onBpmChange={setBpm}
        onProjectKeyChange={setProjectKey}
        onLoopBarsChange={setLoopBars}
        onGridChange={setGrid}
        onMasterGainChange={setMasterGain}
        onLoadProject={handleLoadFactoryProject}
        onTriggerSnapshot={handleTriggerSnapshot}
        onCaptureSnapshot={handleCaptureSnapshot}
        onExportProject={handleExportProject}
        onImportProject={handleImportProject}
        onToggleBrowser={toggleBrowser}
        onToggleCode={toggleCode}
        onTogglePerformMode={handleTogglePerformMode}
        onToggleMetronome={() => setMetronomeEnabled((v) => !v)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenHelp={() => setHelpOpen(true)}
      />

      <div
        className={`workspace-main ${isCompactViewport ? 'is-compact' : ''} ${resizingPanel ? 'is-resizing' : ''} ${performModeOpen ? 'is-perform-open' : ''}`}
      >
        {!performModeOpen && isCompactViewport && (panels.browserOpen || panels.codeOpen) && (
          <div className="drawer-backdrop" onClick={closeOverlayDrawers} aria-hidden="true" />
        )}

        <div className="perform-collapse-pane" aria-hidden={performModeOpen}>
          <SoundBrowser
            open={panels.browserOpen}
            width={panels.browserWidth}
            isOverlay={isCompactViewport}
            selectedFrame={selectedFrame}
            projectKey={project.key}
            soundIndex={soundIndex}
            loadedPackCount={runtimeStatus.loadedPackCount}
            totalPackCount={runtimeStatus.totalPackCount}
            favorites={favorites}
            focusSearchNonce={focusExplorerSearchNonce}
            onToggleOpen={toggleBrowser}
            onToggleFavorite={handleToggleFavorite}
            onApplyExplorerSound={handleApplyExplorerSound}
            onApplyProgression={handleApplyProgression}
            onStampToken={(token, variant) => {
              handleCancelTrial();
              handleStampOrReplace(token, variant);
            }}
          />
        </div>

        {!performModeOpen && !isCompactViewport && panels.browserOpen && (
          <div
            className={`resize-handle-x ${resizingPanel === 'browser' ? 'is-dragging' : ''}`}
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Explorer"
            onPointerDown={startResizeBrowser}
          />
        )}

        <div className="center-stage" aria-hidden={performModeOpen}>
          <SceneRack
            frames={project.frames}
            selectedFrameId={selectedFrame?.id || ''}
            selectedLaneId={selectedLaneId}
            selectedCellId={selectedCellId}
            cycleNow={cycleNow}
            isPlaying={runtimeStatus.playing}
            sampleStatus={runtimeStatus.sampleStatus}
            soundIndex={soundIndex}
            projectKey={project.key}
            loopBars={project.loopBars}
            grid={project.grid}
            trialState={trialState}
            onSelectFrame={handleSelectFrame}
            onSelectCell={handleSelectCell}
            onSelectFrameCell={handleSelectFrameCell}
            onStepTrial={handleStepTrial}
            onCommitTrial={handleCommitTrial}
            onCancelTrial={handleCancelTrial}
            onToggleCellActive={handleToggleCellActive}
            onUpdateFrame={updateFrame}
            onAddFrame={handleAddFrameWithAudition}
            onAddFrameWithSound={handleAddFrameWithExplorerSound}
            onApplyPreset={handleApplyPreset}
            onChangeFrameRole={handleChangeFrameRoleWithFallback}
            onDuplicateFrame={handleDuplicateFrame}
            onDeleteFrame={handleDeleteFrame}
            onAddLane={addLane}
            onDeleteLane={deleteLane}
            onUpdateLane={updateLane}
          />

          <PerformancePadStrip
            frame={selectedFrame}
            selectedLane={selectedLane}
            selectedCell={selectedCell}
            selectedCellIndex={selectedCellIndex}
            padMode={padMode}
            open={panels.stepEditorOpen}
            projectKey={project.key}
            onChangePadMode={setPadMode}
            onToggleOpen={toggleStepEditor}
            onPadPress={(val) => {
              handleCancelTrial();
              handlePadPress(val);
            }}
            onRemoveLastCell={handleRemoveLastCell}
            onUpdateSelectedCell={handleUpdateSelectedCell}
            onDeleteSelectedCell={handleDeleteSelectedCell}
          />

          <DeviceChainRack
            frame={selectedFrame}
            open={panels.rackOpen}
            height={panels.rackHeight ?? PANEL_LIMITS.rack.default}
            projectKey={project.key}
            grid={project.grid}
            loopBars={project.loopBars}
            onToggleOpen={toggleRack}
            onStartResize={startResizeRack}
            isResizing={resizingPanel === 'rack'}
            onUpdateFrame={handleUpdateSelectedFrame}
            onChangeFrameRole={handleChangeFrameRoleWithFallback}
          />
        </div>

        {!performModeOpen && !isCompactViewport && panels.codeOpen && (
          <div
            className={`resize-handle-x ${resizingPanel === 'code' ? 'is-dragging' : ''}`}
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Code Panel"
            onPointerDown={startResizeCode}
          />
        )}

        <div className="perform-collapse-pane" aria-hidden={performModeOpen}>
          <CodeInspectorDrawer
            open={panels.codeOpen}
            width={panels.codeWidth}
            isOverlay={isCompactViewport}
            compiledCode={effectiveCompiledCode}
            customCodeOverride={project.customCodeOverride}
            evalError={evalError || runtimeStatus.lastError}
            onToggleOpen={toggleCode}
            onToggleOverride={handleToggleOverride}
            onChangeCustomCode={handleChangeCustomCode}
            onEvalCustomNow={handleEvalCustomNow}
          />
        </div>

        {performModeOpen && selectedFrame && (
          <PerformModeView
            project={project}
            frame={selectedFrame}
            selectedLane={selectedLane}
            selectedCellId={selectedCellId}
            cycleNow={cycleNow}
            isPlaying={runtimeStatus.playing}
            octave={performOctave}
            activeCodes={activePerformCodes}
            lastHit={lastPerformHit}
            armed={armed}
            countInActive={countInActive}
            recordMode={recordMode}
            countIn={countIn}
            trialActive={Boolean(trialState)}
            trialCellId={trialState?.cellId ?? null}
            trialState={trialState}
            takes={takes}
            midiDeviceName={midiState.status === 'connected' ? midiState.activeDeviceName : null}
            onExit={handleExitPerform}
            onOctaveChange={setPerformOctave}
            onSelectLane={(laneId) => {
              if (trialStateRef.current && trialStateRef.current.laneId !== laneId) {
                handleCancelTrial();
              }
              setSelectedLaneId(laneId);
            }}
            onSelectCell={handleSelectCell}
            onUpdateFrame={updateFrame}
            onAssignPadSound={handleAssignPadSound}
            onToggleArm={() => {
              handleCancelTrial();
              handleToggleArm();
            }}
            onChangeRecordMode={handleChangeRecordMode}
            onToggleCountIn={handleToggleCountIn}
            onUndoTake={handleUndoTake}
            onToggleTrial={handleToggleTrial}
            onStepTrial={handleStepTrial}
            onCommitTrial={handleCommitTrial}
            onCancelTrial={handleCancelTrial}
            onTriggerPad={(padIndex, velocity, lane, sound) => {
              if (selectedFrame.role === 'sampler') {
                void auditionFrame(selectedFrame, { sliceIndex: padIndex, sliceCount: 16, velocity });
                const snd = selectedFrame.source.sound || selectedFrame.params.sound || 'break';
                recordPerformHit({
                  notes: [padIndex > 0 ? `${snd}:${padIndex}` : snd],
                  velocity,
                });
                return;
              }
              const slot = sound ? { sound, lane } : resolvePerformDrumPad(selectedFrame, padIndex);
              if (!slot.sound) return;
              void auditionFrame(selectedFrame, { sound: slot.sound, lane: slot.lane, velocity });
              recordPerformHit({
                notes: [slot.sound],
                velocity,
                laneId: slot.lane?.id,
                laneSound: slot.sound,
              });
            }}
            onTriggerNote={(midi, velocity) => {
              const note = midiNoteToStrudelName(midi);
              void auditionFrame(selectedFrame, { note, velocity });
              recordPerformHit({ notes: [note], velocity });
            }}
            onTriggerDegree={(degree, velocity) => {
              const effKey = resolveEffectiveKey(selectedFrame.key, project.key) ?? project.key;
              const note = resolveScaleDegreeStrudelNote(
                degree,
                effKey.root,
                effKey.scale,
                performOctave,
              );
              void auditionFrame(selectedFrame, { note, velocity });
              const recToken =
                selectedFrame.pitchInput === 'degrees' ? String(degree) : note;
              recordPerformHit({ notes: [recToken], velocity });
            }}
            onTriggerChord={(chordIndex, add7th, inversion, velocity) => {
              const effKey =
                selectedFrame.key.mode === 'free'
                  ? { root: project.key.root, scale: 'major' }
                  : (resolveEffectiveKey(selectedFrame.key, project.key) ?? project.key);
              const notes = resolvePerformChordNotes(
                chordIndex,
                effKey,
                performOctave,
                add7th,
                inversion,
              );
              void auditionFrame(selectedFrame, { notes, velocity });
              recordPerformHit({ notes, velocity });
            }}
            onTriggerTexture={(velocity, cutoffOverride) => {
              const effKey = resolveEffectiveKey(selectedFrame.key, project.key) ?? project.key;
              const note =
                selectedFrame.pitchInput === 'notes'
                  ? `${effKey.root.toLowerCase()}${performOctave}`
                  : undefined;
              void auditionFrame(
                {
                  ...selectedFrame,
                  params:
                    cutoffOverride !== undefined
                      ? { ...selectedFrame.params, lpf: cutoffOverride }
                      : selectedFrame.params,
                },
                { note, velocity },
              );
              recordPerformHit({
                notes: [note ?? (selectedFrame.source.sound || selectedFrame.params.sound || 'sine')],
                velocity,
              });
            }}
          />
        )}
      </div>

      <HelpModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        onOpenStyleLab={handleOpenStyleLab}
      />

      <SettingsDialog
        open={settingsOpen}
        latencyMs={latencyMs}
        recordMode={recordMode}
        countIn={countIn}
        midiState={midiState}
        onClose={() => setSettingsOpen(false)}
        onChangeLatencyMs={handleChangeLatencyMs}
        onResetLatencyMs={handleResetLatencyMs}
        onChangeRecordMode={handleChangeRecordMode}
        onToggleCountIn={handleToggleCountIn}
        onConnectMidi={handleConnectMidi}
        onSelectMidiDevice={handleSelectMidiDevice}
      />
    </div>
  );
};

export default App;
