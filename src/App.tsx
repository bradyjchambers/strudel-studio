import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CodeInspectorDrawer } from './components/CodeInspectorDrawer';
import { DeviceChainRack } from './components/DeviceChainRack';
import { PerformancePadStrip } from './components/PerformancePadStrip';
import { SoundBrowser } from './components/SoundBrowser';
import { TopTransportBar } from './components/TopTransportBar';
import { TrackRack } from './components/TrackRack';
import { HelpModal } from './components/ui/HelpModal';
import { createFactoryProjects, makeStep } from './data/factoryProjects';
import { createDefaultParams, createDefaultTransforms, TRACK_COLORS } from './data/soundCatalog';
import { compileProject } from './engine/compiler';
import { strudelRuntime, type RuntimeStatus } from './engine/strudelRuntime';
import type { PadInteractionMode, StudioProject, Track, TrackMode } from './types/studio';

const STORAGE_KEY = 'strudel_studio_project_v2';

function loadInitialProject(factory: StudioProject[]): StudioProject {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StudioProject;
      if (parsed && Array.isArray(parsed.tracks) && parsed.tracks.length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore corrupt storage
  }
  return JSON.parse(JSON.stringify(factory[0])) as StudioProject;
}

export const App: React.FC = () => {
  const factoryProjects = useMemo(() => createFactoryProjects(), []);
  const [project, setProject] = useState<StudioProject>(() => loadInitialProject(factoryProjects));
  const [selectedTrackId, setSelectedTrackId] = useState<string>(() => project.tracks[0]?.id || '');
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [padMode, setPadMode] = useState<PadInteractionMode>('stamp');
  const [browserOpen, setBrowserOpen] = useState(true);
  const [codeOpen, setCodeOpen] = useState(true);
  const [rackOpen, setRackOpen] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [runtimeStatus, setRuntimeStatus] = useState<RuntimeStatus>(() => strudelRuntime.getStatus());
  const [cycleNow, setCycleNow] = useState(0);
  const [evalError, setEvalError] = useState<string | null>(null);

  const compiledCode = useMemo(() => compileProject(project), [project]);

  // Persist project edits to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
    } catch {
      // ignore quota errors
    }
  }, [project]);

  // Subscribe to Strudel runtime status
  useEffect(() => {
    return strudelRuntime.subscribe(setRuntimeStatus);
  }, []);

  // Live throttled re-evaluation whenever pattern/knobs change during playback
  useEffect(() => {
    if (!runtimeStatus.playing) return;
    if (project.customCodeOverride !== null) return;
    strudelRuntime.updatePatternLive(compiledCode, (res) => {
      setEvalError(res.ok ? null : res.error || 'Evaluation error');
    });
  }, [compiledCode, runtimeStatus.playing, project.customCodeOverride]);

  // Quantized Playhead clock sync (~16 Hz buckets instead of 60-144 Hz full-tree renders)
  const lastBucketRef = useRef(-1);
  useEffect(() => {
    if (!runtimeStatus.playing) {
      lastBucketRef.current = -1;
      setCycleNow(0);
      return;
    }
    let raf = 0;
    const tick = () => {
      const now = strudelRuntime.getCycleNow();
      const bucket = Math.floor(Math.max(0, now) * 32);
      if (bucket !== lastBucketRef.current) {
        lastBucketRef.current = bucket;
        setCycleNow(now);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [runtimeStatus.playing]);

  const selectedTrack = useMemo(
    () => project.tracks.find((t) => t.id === selectedTrackId) || project.tracks[0],
    [project.tracks, selectedTrackId]
  );

  const selectedStepIndex = useMemo(
    () => (selectedTrack ? selectedTrack.steps.findIndex((s) => s.id === selectedStepId) : -1),
    [selectedTrack, selectedStepId]
  );

  const selectedStep = useMemo(
    () => (selectedStepIndex >= 0 && selectedTrack ? selectedTrack.steps[selectedStepIndex] : undefined),
    [selectedTrack, selectedStepIndex]
  );

  const handleTogglePlay = useCallback(async () => {
    if (runtimeStatus.playing) {
      strudelRuntime.stop();
      return;
    }
    const res = await strudelRuntime.playCode(compiledCode);
    setEvalError(res.ok ? null : res.error || 'Evaluation error');
  }, [runtimeStatus.playing, compiledCode]);

  const handleHush = useCallback(() => {
    strudelRuntime.stop();
  }, []);

  const handleTriggerScene = useCallback(
    (sceneId: string) => {
      setProject((prev) => {
        const sc = prev.scenes.find((s) => s.id === sceneId);
        if (!sc) return prev;
        const clonedTracks = JSON.parse(JSON.stringify(sc.tracks)) as Track[];
        return {
          ...prev,
          bpm: sc.bpm,
          scaleRoot: sc.scaleRoot,
          scaleType: sc.scaleType,
          tracks: clonedTracks,
          activeSceneId: sc.id,
          customCodeOverride: null,
        };
      });
    },
    []
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (!helpOpen) {
          e.preventDefault();
          handleHush();
        }
        return;
      }

      if (isEditingText) return;

      if (e.code === 'Space') {
        e.preventDefault();
        void handleTogglePlay();
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedTrack && selectedStep) {
        e.preventDefault();
        setProject((prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id === selectedTrack.id
              ? {
                  ...t,
                  steps: t.steps.map((s) =>
                    s.id === selectedStep.id
                      ? {
                          ...s,
                          value: '~',
                          active: false,
                          variant: undefined,
                          subdiv: undefined,
                          probability: undefined,
                          altValues: undefined,
                        }
                      : s
                  ),
                }
              : t
          ),
        }));
        return;
      }

      if (/^[1-6]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const idx = Number(e.key) - 1;
        const sc = project.scenes[idx];
        if (sc) {
          e.preventDefault();
          handleTriggerScene(sc.id);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleHush, handleTogglePlay, handleTriggerScene, helpOpen, project.scenes, selectedStep, selectedTrack]);

  const updateTrack = useCallback((trackId: string, updater: (t: Track) => Track) => {
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => (t.id === trackId ? updater(t) : t)),
    }));
  }, []);

  const handleAddTrack = (mode: TrackMode) => {
    const color = TRACK_COLORS[project.tracks.length % TRACK_COLORS.length];
    const orbit = Math.min(6, project.tracks.length + 1);
    const id = `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const defaultsByMode: Record<TrackMode, { name: string; steps: ReturnType<typeof makeStep>[]; sound: string }> = {
      drum:   { name: 'Perc Loop',  steps: [makeStep('bd'), makeStep('hh'), makeStep('sd'), makeStep('hh')], sound: 'bd' },
      scale:  { name: 'Scale Lead', steps: [makeStep('0'), makeStep('2'), makeStep('4'), makeStep('7')], sound: 'sawtooth' },
      note:   { name: 'Note Synth', steps: [makeStep('c3'), makeStep('eb3'), makeStep('g3'), makeStep('bb3')], sound: 'triangle' },
      chord:  { name: 'Chord Pad',  steps: [makeStep('Cm9'), makeStep('Fm7')], sound: 'supersaw' },
      custom: { name: 'Raw Strudel', steps: [], sound: 'sawtooth' },
    };

    const spec = defaultsByMode[mode];
    const newTrack: Track = {
      id,
      name: spec.name,
      color,
      mode,
      muted: false,
      solo: false,
      steps: spec.steps,
      rawMini: '',
      useRawMini: false,
      customCode: mode === 'custom' ? 's("bd cp bd*2 hh").bank("RolandTR808").room(0.3)' : '',
      params: createDefaultParams({
        sound: spec.sound,
        bank: mode === 'drum' ? 'RolandTR909' : '',
        orbit,
        lpf: mode === 'scale' || mode === 'chord' ? 2400 : 20000,
      }),
      transforms: createDefaultTransforms(),
    };

    setProject((prev) => ({ ...prev, tracks: [...prev.tracks, newTrack] }));
    setSelectedTrackId(id);
    setSelectedStepId(null);
  };

  const handleDuplicateTrack = (trackId: string) => {
    const src = project.tracks.find((t) => t.id === trackId);
    if (!src) return;
    const copy: Track = JSON.parse(JSON.stringify(src)) as Track;
    copy.id = `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    copy.name = `${src.name} Copy`;
    copy.color = TRACK_COLORS[project.tracks.length % TRACK_COLORS.length];
    copy.steps = copy.steps.map((s) => ({
      ...s,
      id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    }));

    setProject((prev) => ({ ...prev, tracks: [...prev.tracks, copy] }));
    setSelectedTrackId(copy.id);
  };

  const handleDeleteTrack = (trackId: string) => {
    setProject((prev) => {
      if (prev.tracks.length <= 1) return prev;
      const next = prev.tracks.filter((t) => t.id !== trackId);
      if (selectedTrackId === trackId) {
        setSelectedTrackId(next[0]?.id || '');
        setSelectedStepId(null);
      }
      return { ...prev, tracks: next };
    });
  };

  const handleStampOrReplace = useCallback(
    (token: string, variant = 0, suggestedMode?: TrackMode) => {
      if (!selectedTrack) return;

      // 1. REPLACE mode: overwrite currently selected step and advance selection
      if (padMode === 'replace' && selectedStep) {
        const curIdx = selectedTrack.steps.findIndex((s) => s.id === selectedStep.id);
        const nextIdx = curIdx >= 0 ? (curIdx + 1) % selectedTrack.steps.length : -1;
        const nextStepId = nextIdx >= 0 ? selectedTrack.steps[nextIdx]?.id : selectedStep.id;

        updateTrack(selectedTrack.id, (t) => ({
          ...t,
          steps: t.steps.map((s) =>
            s.id === selectedStep.id
              ? {
                  ...s,
                  value: token,
                  active: token !== '~',
                  variant: variant > 0 ? variant : undefined,
                }
              : s
          ),
        }));
        if (nextStepId) setSelectedStepId(nextStepId);
        return;
      }

      // 2. STAMP mode with an armed/selected empty slot (~): fill it & advance to next empty slot
      if (selectedStep && selectedStep.value === '~') {
        const curIdx = selectedTrack.steps.findIndex((s) => s.id === selectedStep.id);
        const nextEmpty = selectedTrack.steps.find(
          (s, idx) => idx > curIdx && s.value === '~'
        );
        updateTrack(selectedTrack.id, (t) => ({
          ...t,
          steps: t.steps.map((s) =>
            s.id === selectedStep.id
              ? {
                  ...s,
                  value: token,
                  active: token !== '~',
                  variant: variant > 0 ? variant : undefined,
                }
              : s
          ),
        }));
        setSelectedStepId(nextEmpty ? nextEmpty.id : selectedStep.id);
        return;
      }

      // 3. STAMP mode when track already has empty (~) rest slots created via +1/+4: fill first empty slot
      const firstEmptyIdx =
        token !== '~' ? selectedTrack.steps.findIndex((s) => s.value === '~') : -1;
      if (firstEmptyIdx >= 0) {
        const targetId = selectedTrack.steps[firstEmptyIdx].id;
        const nextEmpty = selectedTrack.steps.find(
          (s, idx) => idx > firstEmptyIdx && s.value === '~'
        );
        updateTrack(selectedTrack.id, (t) => ({
          ...t,
          steps: t.steps.map((s, idx) =>
            idx === firstEmptyIdx
              ? {
                  ...s,
                  value: token,
                  active: true,
                  variant: variant > 0 ? variant : undefined,
                }
              : s
          ),
        }));
        setSelectedStepId(nextEmpty ? nextEmpty.id : targetId);
        return;
      }

      // 4. Otherwise append a new step at the end of the track
      const newStep = makeStep(token, {
        active: token !== '~',
        ...(variant > 0 ? { variant } : {}),
      });

      updateTrack(selectedTrack.id, (t) => ({
        ...t,
        mode: t.steps.length === 0 && suggestedMode ? suggestedMode : t.mode,
        steps: t.steps.length >= 32 ? t.steps : [...t.steps, newStep],
      }));
      setSelectedStepId(newStep.id);
    },
    [padMode, selectedStep, selectedTrack, updateTrack]
  );

  const handleToggleBrowser = useCallback(() => setBrowserOpen((v) => !v), []);
  const handleToggleCode = useCallback(() => setCodeOpen((v) => !v), []);
  const handleToggleRack = useCallback(() => setRackOpen((v) => !v), []);

  const handleApplyBank = useCallback(
    (bank: string) => {
      if (!selectedTrack) return;
      updateTrack(selectedTrack.id, (t) => ({
        ...t,
        mode: 'drum',
        params: { ...t.params, bank },
      }));
    },
    [selectedTrack, updateTrack]
  );

  const handleApplySynth = useCallback(
    (sound: string) => {
      if (!selectedTrack) return;
      updateTrack(selectedTrack.id, (t) => ({
        ...t,
        mode: t.mode === 'drum' ? 'scale' : t.mode,
        params: { ...t.params, sound },
      }));
    },
    [selectedTrack, updateTrack]
  );

  const handleUpdateSelectedTrack = useCallback(
    (updater: (t: Track) => Track) => {
      if (!selectedTrack) return;
      updateTrack(selectedTrack.id, updater);
    },
    [selectedTrack, updateTrack]
  );

  const handlePadPress = useCallback(
    (val: string) => handleStampOrReplace(val, 0),
    [handleStampOrReplace]
  );

  const handleRemoveLastStep = useCallback(() => {
    if (!selectedTrack) return;
    updateTrack(selectedTrack.id, (t) => ({
      ...t,
      steps: t.steps.length > 1 ? t.steps.slice(0, -1) : t.steps,
    }));
  }, [selectedTrack, updateTrack]);

  const handleUpdateSelectedStep = useCallback(
    (updater: (s: NonNullable<typeof selectedStep>) => NonNullable<typeof selectedStep>) => {
      if (!selectedTrack || !selectedStep) return;
      updateTrack(selectedTrack.id, (t) => ({
        ...t,
        steps: t.steps.map((s) => (s.id === selectedStep.id ? updater(s) : s)),
      }));
    },
    [selectedStep, selectedTrack, updateTrack]
  );

  const handleDeleteSelectedStep = useCallback(() => {
    if (!selectedTrack || !selectedStep) return;
    updateTrack(selectedTrack.id, (t) => ({
      ...t,
      steps: t.steps.length > 1 ? t.steps.filter((s) => s.id !== selectedStep.id) : t.steps,
    }));
    setSelectedStepId(null);
  }, [selectedStep, selectedTrack, updateTrack]);

  const handleToggleOverride = useCallback((enabled: boolean) => {
    setProject((prev) => ({
      ...prev,
      customCodeOverride: enabled ? compileProject({ ...prev, customCodeOverride: null }) : null,
    }));
    setEvalError(null);
  }, []);

  const handleChangeCustomCode = useCallback((code: string) => {
    setProject((prev) => ({ ...prev, customCodeOverride: code }));
  }, []);

  const handleEvalCustomNow = useCallback(() => {
    const code = project.customCodeOverride ?? compiledCode;
    void strudelRuntime.playCode(code).then((res) => {
      setEvalError(res.ok ? null : res.error || 'Evaluation error');
    });
  }, [compiledCode, project.customCodeOverride]);

  const handleLoadFactoryProject = (projId: string) => {
    const found = factoryProjects.find((fp) => fp.id === projId);
    if (!found) return;
    const clone = JSON.parse(JSON.stringify(found)) as StudioProject;
    setProject(clone);
    setSelectedTrackId(clone.tracks[0]?.id || '');
    setSelectedStepId(null);
    setEvalError(null);
  };

  const handleCaptureScene = () => {
    setProject((prev) => {
      const idx = prev.scenes.length + 1;
      const id = `sc_${Date.now()}`;
      const newScene = {
        id,
        name: `${idx} · Scene ${idx}`,
        color: TRACK_COLORS[(idx - 1) % TRACK_COLORS.length],
        bpm: prev.bpm,
        scaleRoot: prev.scaleRoot,
        scaleType: prev.scaleType,
        tracks: JSON.parse(JSON.stringify(prev.tracks)) as Track[],
      };
      return {
        ...prev,
        scenes: [...prev.scenes.slice(0, 5), newScene],
        activeSceneId: id,
      };
    });
  };

  const handleExportProject = () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase()}.strudel-studio.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const handleImportProject = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as StudioProject;
        if (parsed && Array.isArray(parsed.tracks) && parsed.tracks.length > 0) {
          setProject(parsed);
          setSelectedTrackId(parsed.tracks[0].id);
          setSelectedStepId(null);
        }
      } catch {
        setEvalError('Invalid project JSON file.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="studio-shell">
      <TopTransportBar
        project={project}
        factoryProjects={factoryProjects}
        runtimeStatus={runtimeStatus}
        cycleNow={cycleNow}
        browserOpen={browserOpen}
        codeOpen={codeOpen}
        onTogglePlay={() => void handleTogglePlay()}
        onHush={handleHush}
        onBpmChange={(bpm) => setProject((p) => ({ ...p, bpm }))}
        onScaleChange={(scaleRoot, scaleType) => setProject((p) => ({ ...p, scaleRoot, scaleType }))}
        onMasterGainChange={(masterGain) => setProject((p) => ({ ...p, masterGain }))}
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
          open={browserOpen}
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
            onSelectTrack={(id) => {
              setSelectedTrackId(id);
              setSelectedStepId(null);
            }}
            onSelectStep={(stepId) => setSelectedStepId(stepId)}
            onToggleStepActive={(trackId, stepId) => {
              updateTrack(trackId, (t) => ({
                ...t,
                steps: t.steps.map((s) => {
                  if (s.id !== stepId) return s;
                  if (s.value === '~') {
                    const fallback =
                      t.mode === 'drum'
                        ? 'bd'
                        : t.mode === 'chord'
                          ? 'Cm7'
                          : t.mode === 'note'
                            ? `c${t.params.noteOctave}`
                            : '0';
                    return { ...s, value: fallback, active: true };
                  }
                  return { ...s, active: !s.active };
                }),
              }));
            }}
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
            rackOpen={rackOpen}
            scaleRoot={project.scaleRoot}
            scaleType={project.scaleType}
            onChangePadMode={setPadMode}
            onToggleRack={handleToggleRack}
            onPadPress={handlePadPress}
            onRemoveLastStep={handleRemoveLastStep}
            onUpdateSelectedStep={handleUpdateSelectedStep}
            onDeleteSelectedStep={handleDeleteSelectedStep}
          />

          {rackOpen && (
            <DeviceChainRack
              track={selectedTrack}
              onUpdateTrack={handleUpdateSelectedTrack}
            />
          )}
        </div>

        <CodeInspectorDrawer
          open={codeOpen}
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
