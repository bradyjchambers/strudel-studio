import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CodeInspectorDrawer } from './components/CodeInspectorDrawer';
import { DeviceChainRack } from './components/DeviceChainRack';
import { PerformancePadStrip } from './components/PerformancePadStrip';
import { SoundBrowser } from './components/SoundBrowser';
import { TopTransportBar } from './components/TopTransportBar';
import { SceneRack } from './components/SceneRack';
import { StyleLab } from './components/StyleLab';
import { HelpModal } from './components/ui/HelpModal';
import { createFactoryProjects } from './data/factoryProjects';
import { getDefaultPresetForRole } from './data/roleCatalog';
import { isLaneRole } from './engine/frameHelpers';
import { expandChordSymbol, resolveScaleDegreeStrudelNote } from './engine/musicTheory';
import { buildSoundIndex } from './engine/soundIndex';
import { getLiveSoundMapSnapshot, strudelRuntime } from './engine/strudelRuntime';
import { useLayout } from './hooks/useLayout';
import { useProject } from './hooks/useProject';
import { useRuntime } from './hooks/useRuntime';
import { useShortcuts } from './hooks/useShortcuts';
import { PANEL_LIMITS, loadPrefs, updatePrefs } from './storage/prefs';
import { DEFAULT_PALETTE, type StudioPalette } from './theme/palette';
import { applyThemeTokensToRoot } from './theme/tokens';
import type { PadInteractionMode, Role } from './types/studio';

export const App: React.FC = () => {
  const factoryProjects = useMemo(() => createFactoryProjects(), []);
  const [padMode, setPadMode] = useState<PadInteractionMode>('stamp');
  const [helpOpen, setHelpOpen] = useState(false);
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

  useShortcuts({
    helpOpen: helpOpen || styleLabOpen,
    hasSelectedCell: Boolean(selectedFrame && selectedCell),
    snapshotCount: project.snapshots.length,
    onHush: handleHush,
    onUndo: undo,
    onRedo: redo,
    onTogglePlay: handleShortcutTogglePlay,
    onClearSelectedCell: handleClearSelectedCell,
    onTriggerSnapshot: handleTriggerSnapshotByIndex,
    onFocusExplorerSearch: handleFocusExplorerSearch,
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
        onOpenHelp={() => setHelpOpen(true)}
      />

      <div
        className={`workspace-main ${isCompactViewport ? 'is-compact' : ''} ${resizingPanel ? 'is-resizing' : ''}`}
      >
        {isCompactViewport && (panels.browserOpen || panels.codeOpen) && (
          <div className="drawer-backdrop" onClick={closeOverlayDrawers} aria-hidden="true" />
        )}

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

        {!isCompactViewport && panels.browserOpen && (
          <div
            className={`resize-handle-x ${resizingPanel === 'browser' ? 'is-dragging' : ''}`}
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Explorer"
            onPointerDown={startResizeBrowser}
          />
        )}

        <div className="center-stage">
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

        {!isCompactViewport && panels.codeOpen && (
          <div
            className={`resize-handle-x ${resizingPanel === 'code' ? 'is-dragging' : ''}`}
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Code Panel"
            onPointerDown={startResizeCode}
          />
        )}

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

      <HelpModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        onOpenStyleLab={handleOpenStyleLab}
      />
    </div>
  );
};

export default App;
