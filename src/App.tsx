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
import { useLayout } from './hooks/useLayout';
import { useProject } from './hooks/useProject';
import { useRuntime } from './hooks/useRuntime';
import { useShortcuts } from './hooks/useShortcuts';
import { PANEL_LIMITS, loadPrefs, updatePrefs } from './storage/prefs';
import { DEFAULT_PALETTE, type StudioPalette } from './theme/palette';
import { applyThemeTokensToRoot } from './theme/tokens';
import type { PadInteractionMode } from './types/studio';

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
    handleApplyBank,
    handleApplySynth,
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
          onToggleOpen={toggleBrowser}
          onApplyBank={handleApplyBank}
          onApplySynth={handleApplySynth}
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
            projectKey={project.key}
            loopBars={project.loopBars}
            grid={project.grid}
            onSelectFrame={handleSelectFrame}
            onSelectCell={handleSelectCell}
            onToggleCellActive={handleToggleCellActive}
            onUpdateFrame={updateFrame}
            onAddFrame={handleAddFrame}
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
            onToggleOpen={toggleRack}
            onStartResize={startResizeRack}
            isResizing={resizingPanel === 'rack'}
            onUpdateFrame={handleUpdateSelectedFrame}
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
