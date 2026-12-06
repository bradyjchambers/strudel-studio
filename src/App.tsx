import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CodeInspectorDrawer } from './components/CodeInspectorDrawer';
import { DeviceChainRack } from './components/DeviceChainRack';
import { PerformancePadStrip } from './components/PerformancePadStrip';
import { SoundBrowser } from './components/SoundBrowser';
import { TopTransportBar } from './components/TopTransportBar';
import { SceneRack } from './components/SceneRack';
import { HelpModal } from './components/ui/HelpModal';
import { createFactoryProjects } from './data/factoryProjects';
import { useProject } from './hooks/useProject';
import { useRuntime } from './hooks/useRuntime';
import { useShortcuts } from './hooks/useShortcuts';
import { loadPrefs, updatePrefs } from './storage/prefs';
import type { PadInteractionMode } from './types/studio';

export const App: React.FC = () => {
  const factoryProjects = useMemo(() => createFactoryProjects(), []);
  const [padMode, setPadMode] = useState<PadInteractionMode>('stamp');
  const [helpOpen, setHelpOpen] = useState(false);

  const [panels, setPanels] = useState(() => {
    const loaded = loadPrefs().panels;
    return {
      browserOpen: loaded.browserOpen,
      codeOpen: loaded.codeOpen,
      rackOpen: loaded.rackOpen,
    };
  });

  useEffect(() => {
    updatePrefs({ panels });
  }, [panels]);

  const handleToggleBrowser = useCallback(() => {
    setPanels((prev) => ({ ...prev, browserOpen: !prev.browserOpen }));
  }, []);

  const handleToggleCode = useCallback(() => {
    setPanels((prev) => ({ ...prev, codeOpen: !prev.codeOpen }));
  }, []);

  const handleToggleRack = useCallback(() => {
    setPanels((prev) => ({ ...prev, rackOpen: !prev.rackOpen }));
  }, []);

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
    helpOpen,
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

  return (
    <div className="studio-shell">
      <TopTransportBar
        project={project}
        factoryProjects={factoryProjects}
        runtimeStatus={runtimeStatus}
        cycleNow={cycleNow}
        browserOpen={panels.browserOpen}
        codeOpen={panels.codeOpen}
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
        onToggleBrowser={handleToggleBrowser}
        onToggleCode={handleToggleCode}
        onOpenHelp={() => setHelpOpen(true)}
      />

      <div className="workspace-main">
        <SoundBrowser
          open={panels.browserOpen}
          selectedFrame={selectedFrame}
          onToggleOpen={handleToggleBrowser}
          onApplyBank={handleApplyBank}
          onApplySynth={handleApplySynth}
          onStampToken={handleStampOrReplace}
        />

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
            rackOpen={panels.rackOpen}
            projectKey={project.key}
            onChangePadMode={setPadMode}
            onToggleRack={handleToggleRack}
            onPadPress={handlePadPress}
            onRemoveLastCell={handleRemoveLastCell}
            onUpdateSelectedCell={handleUpdateSelectedCell}
            onDeleteSelectedCell={handleDeleteSelectedCell}
          />

          {panels.rackOpen && (
            <DeviceChainRack
              frame={selectedFrame}
              onUpdateFrame={handleUpdateSelectedFrame}
            />
          )}
        </div>

        <CodeInspectorDrawer
          open={panels.codeOpen}
          compiledCode={compiledCode}
          customCodeOverride={project.customCodeOverride}
          evalError={evalError || runtimeStatus.lastError}
          onToggleOpen={handleToggleCode}
          onToggleOverride={handleToggleOverride}
          onChangeCustomCode={handleChangeCustomCode}
          onEvalCustomNow={handleEvalCustomNow}
        />
      </div>

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
};

export default App;
