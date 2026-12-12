import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { CodeInspectorDrawer } from './components/CodeInspectorDrawer';
import { DeviceChainRack } from './components/DeviceChainRack';
import { PerformModeView, type PerformHitSignal } from './components/PerformModeView';
import { PerformancePadStrip } from './components/PerformancePadStrip';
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
import {
  LOOP_BAR_OPTIONS,
  getTargetCellCount,
  isLaneRole,
  makeEmptyCell,
  makeLane,
  resolveEffectiveKey,
} from './engine/frameHelpers';
import { metronome } from './engine/metronome';
import { expandChordSymbol, resolveScaleDegreeStrudelNote } from './engine/musicTheory';
import { buildSoundIndex } from './engine/soundIndex';
import { getLiveSoundMapSnapshot, strudelRuntime } from './engine/strudelRuntime';
import { useLayout } from './hooks/useLayout';
import { useProject } from './hooks/useProject';
import { useRuntime } from './hooks/useRuntime';
import { useShortcuts } from './hooks/useShortcuts';
import {
  DEFAULT_DRUM_PAD_SOUNDS,
  midiNoteToStrudelName,
  type PerformInputMapping,
} from './input/noteEvents';
import { PANEL_LIMITS, loadPrefs, updatePrefs } from './storage/prefs';
import { DEFAULT_PALETTE, type StudioPalette } from './theme/palette';
import { applyThemeTokensToRoot } from './theme/tokens';
import type { Frame, Lane, PadInteractionMode, Role } from './types/studio';
import type { StudioDragPayload } from './utils/dragPayload';

export const App: React.FC = () => {
  const factoryProjects = useMemo(() => createFactoryProjects(), []);
  const [padMode, setPadMode] = useState<PadInteractionMode>('stamp');
  const [helpOpen, setHelpOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [performModeOpen, setPerformModeOpen] = useState(false);
  const [metronomeEnabled, setMetronomeEnabled] = useState(false);
  const [performOctave, setPerformOctave] = useState(3);
  const [activePerformCodes, setActivePerformCodes] = useState<Set<string>>(() => new Set());
  const [lastPerformHit, setLastPerformHit] = useState<PerformHitSignal | null>(null);
  const hitNonceRef = useRef(0);
  const settingsDialogRef = useRef<HTMLDialogElement>(null);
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

  const {
    runtimeStatus,
    cycleNow,
    evalError,
    setEvalError,
    handleTogglePlay,
    handleHush,
    handleEvalCustomNow,
  } = useRuntime(compiledCode, project.customCodeOverride, project.masterGain);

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

  // Settings stub dialog open/close sync
  useEffect(() => {
    const el = settingsDialogRef.current;
    if (!el) return;
    if (settingsOpen && !el.open) el.showModal();
    else if (!settingsOpen && el.open) el.close();
  }, [settingsOpen]);

  // Clear held-note/key visual state on window blur or Perform Mode exit
  useEffect(() => {
    if (!performModeOpen) {
      setActivePerformCodes((prev) => (prev.size === 0 ? prev : new Set()));
      setLastPerformHit(null);
      return;
    }
    const onBlur = () => {
      setActivePerformCodes((prev) => (prev.size === 0 ? prev : new Set()));
    };
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, [performModeOpen]);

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
  }, [project.frames, selectedFrame, setSelectedFrameId, setSelectedLaneId, setSelectedCellId]);

  const handleExitPerform = useCallback(() => {
    setActivePerformCodes(new Set());
    setLastPerformHit(null);
    setPerformModeOpen(false);
  }, []);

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
        return;
      }

      if (mapping.kind === 'note') {
        emitPerformHit('note', mapping.note, code);
        void auditionFrame(selectedFrame, {
          note: midiNoteToStrudelName(mapping.note),
          velocity: mapping.velocity,
        });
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
      }
    },
    [selectedFrame, project.key, performOctave, resolvePerformDrumPad, emitPerformHit],
  );

  const handlePerformInstrumentKeyUp = useCallback((code: string) => {
    setActivePerformCodes((prev) => {
      if (!prev.has(code)) return prev;
      const next = new Set(prev);
      next.delete(code);
      return next;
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
    performRole: selectedFrame?.role ?? 'drums',
    performPitchInput: selectedFrame?.pitchInput ?? 'none',
    performOctave,
    hasSelectedCell: Boolean(selectedFrame && selectedCell),
    snapshotCount: project.snapshots.length,
    onHush: handleHush,
    onUndo: undo,
    onRedo: redo,
    onTogglePlay: handleShortcutTogglePlay,
    onClearSelectedCell: handleClearSelectedCell,
    onTriggerSnapshot: handleTriggerSnapshotByIndex,
    onFocusExplorerSearch: handleFocusExplorerSearch,
    onCloseModal: handleCloseModal,
    onEnterPerform: handleEnterPerform,
    onExitPerform: handleExitPerform,
    onLoopBarsDec: () => handleLoopBarsDelta(-1),
    onLoopBarsInc: () => handleLoopBarsDelta(1),
    onPerformInstrumentKey: handlePerformInstrumentKey,
    onPerformInstrumentKeyUp: handlePerformInstrumentKeyUp,
    onPerformOctaveShift: handlePerformOctaveShift,
  });

  const handleSelectFrame = useCallback(
    (id: string) => {
      setSelectedFrameId(id);
      const nextFrame = project.frames.find((f) => f.id === id);
      setSelectedLaneId(nextFrame?.lanes?.[0]?.id ?? null);
      setSelectedCellId(null);
    },
    [project.frames, setSelectedFrameId, setSelectedLaneId, setSelectedCellId],
  );

  const handleSelectCell = useCallback(
    (cellId: string | null, laneId?: string | null) => {
      setSelectedCellId(cellId);
      if (laneId !== undefined) {
        setSelectedLaneId(laneId);
      }
    },
    [setSelectedCellId, setSelectedLaneId],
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
        onUndo={undo}
        onRedo={redo}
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
            onStampToken={handleStampOrReplace}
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
            onSelectFrame={handleSelectFrame}
            onSelectCell={handleSelectCell}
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
            onPadPress={handlePadPress}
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
            compiledCode={compiledCode}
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
            onExit={handleExitPerform}
            onOctaveChange={setPerformOctave}
            onSelectLane={(laneId) => setSelectedLaneId(laneId)}
            onSelectCell={handleSelectCell}
            onUpdateFrame={updateFrame}
            onAssignPadSound={handleAssignPadSound}
          />
        )}
      </div>

      <HelpModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        onOpenStyleLab={handleOpenStyleLab}
      />

      <dialog
        ref={settingsDialogRef}
        className="studio-dialog"
        aria-label="Input and Latency Settings"
        onCancel={(e) => {
          e.preventDefault();
          setSettingsOpen(false);
        }}
      >
        <div className="dialog-card">
          <div className="dialog-head">
            <h2>Input &amp; Latency Settings</h2>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setSettingsOpen(false)}
              aria-label="Close settings"
            >
              <X size={16} />
            </button>
          </div>
          <div className="dialog-content">
            <p className="muted-hint">
              MIDI input, device hot-plug, and Latency Calibration (8-beat tap offset) will be wired here in Phase P5e.
            </p>
          </div>
        </div>
      </dialog>
    </div>
  );
};

export default App;
