import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CodeInspectorDrawer } from './components/CodeInspectorDrawer';
import { DeviceChainRack } from './components/DeviceChainRack';
import { PerformancePadStrip } from './components/PerformancePadStrip';
import { SoundBrowser } from './components/SoundBrowser';
import { TopTransportBar } from './components/TopTransportBar';
import { TrackRack } from './components/TrackRack';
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
    selectedStepId,
    setSelectedTrackId,
    setSelectedStepId,
    selectedTrack,
    selectedStepIndex,
    selectedStep,
    undo,
    redo,
    setBpm,
    setScale,
    setMasterGain,
    updateTrack,
    handleAddTrack,
    handleDuplicateTrack,
    handleDeleteTrack,
    handleStampOrReplace,
    handleApplyBank,
    handleApplySynth,
    handleUpdateSelectedTrack,
    handlePadPress,
    handleRemoveLastStep,
    handleUpdateSelectedStep,
    handleDeleteSelectedStep,
    handleToggleStepActive,
    handleClearSelectedStep,
    handleToggleOverride,
    handleChangeCustomCode,
    handleLoadFactoryProject,
    handleTriggerScene,
    handleCaptureScene,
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
  } = useRuntime(compiledCode, project.customCodeOverride);

  useEffect(() => {
    setEvalErrorRef.current = setEvalError;
  }, [setEvalError]);

  const handleTriggerSceneByIndex = useCallback(
    (index: number) => {
      const sc = project.scenes[index];
      if (sc) handleTriggerScene(sc.id);
    },
    [project.scenes, handleTriggerScene]
  );

  const handleShortcutTogglePlay = useCallback(() => {
    void handleTogglePlay();
  }, [handleTogglePlay]);

  useShortcuts({
    helpOpen,
    hasSelectedStep: Boolean(selectedTrack && selectedStep),
    sceneCount: project.scenes.length,
    onHush: handleHush,
    onUndo: undo,
    onRedo: redo,
    onTogglePlay: handleShortcutTogglePlay,
    onClearSelectedStep: handleClearSelectedStep,
    onTriggerScene: handleTriggerSceneByIndex,
  });

  const handleSelectTrack = useCallback(
    (id: string) => {
      setSelectedTrackId(id);
      setSelectedStepId(null);
    },
    [setSelectedStepId, setSelectedTrackId]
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
        onScaleChange={setScale}
        onMasterGainChange={setMasterGain}
        onLoadProject={handleLoadFactoryProject}
        onTriggerScene={handleTriggerScene}
        onCaptureScene={handleCaptureScene}
        onExportProject={handleExportProject}
        onImportProject={handleImportProject}
        onToggleBrowser={handleToggleBrowser}
        onToggleCode={handleToggleCode}
        onOpenHelp={() => setHelpOpen(true)}
      />

      <div className="workspace-main">
        <SoundBrowser
          open={panels.browserOpen}
          selectedTrack={selectedTrack}
          onToggleOpen={handleToggleBrowser}
          onApplyBank={handleApplyBank}
          onApplySynth={handleApplySynth}
          onStampToken={handleStampOrReplace}
        />

        <div className="center-stage">
          <TrackRack
            tracks={project.tracks}
            selectedTrackId={selectedTrack?.id || ''}
            selectedStepId={selectedStepId}
            cycleNow={cycleNow}
            isPlaying={runtimeStatus.playing}
            scaleRoot={project.scaleRoot}
            scaleType={project.scaleType}
            onSelectTrack={handleSelectTrack}
            onSelectStep={setSelectedStepId}
            onToggleStepActive={handleToggleStepActive}
            onUpdateTrack={updateTrack}
            onAddTrack={handleAddTrack}
            onDuplicateTrack={handleDuplicateTrack}
            onDeleteTrack={handleDeleteTrack}
          />

          <PerformancePadStrip
            track={selectedTrack}
            selectedStep={selectedStep}
            selectedStepIndex={selectedStepIndex}
            padMode={padMode}
            rackOpen={panels.rackOpen}
            scaleRoot={project.scaleRoot}
            scaleType={project.scaleType}
            onChangePadMode={setPadMode}
            onToggleRack={handleToggleRack}
            onPadPress={handlePadPress}
            onRemoveLastStep={handleRemoveLastStep}
            onUpdateSelectedStep={handleUpdateSelectedStep}
            onDeleteSelectedStep={handleDeleteSelectedStep}
          />

          {panels.rackOpen && (
            <DeviceChainRack
              track={selectedTrack}
              onUpdateTrack={handleUpdateSelectedTrack}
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
