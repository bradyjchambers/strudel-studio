import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { makeStep } from '../data/factoryProjects';
import { compileProject } from '../engine/compiler';
import {
  canRedo,
  canUndo,
  createHistoryState,
  historyReducer,
} from '../state/historyReducer';
import {
  createTrackForMode,
  duplicateTrackItem,
} from '../state/projectReducer';
import {
  CURRENT_SCHEMA_VERSION,
  loadStoredProject,
  parseImportedProject,
  saveStoredProject,
} from '../storage/projectSchema';
import type {
  PadInteractionMode,
  StepItem,
  StudioProject,
  Track,
  TrackMode,
} from '../types/studio';

export interface UseProjectOptions {
  factoryProjects: StudioProject[];
  padMode?: PadInteractionMode;
  onError?: (err: string | null) => void;
}

export function useProject({
  factoryProjects,
  padMode = 'stamp',
  onError,
}: UseProjectOptions) {
  const [history, dispatch] = useReducer(
    historyReducer,
    factoryProjects[0],
    (fallback) => createHistoryState(loadStoredProject(fallback))
  );

  const project = history.present;
  const compiledCode = useMemo(() => compileProject(project), [project]);

  const [selectedTrackId, setSelectedTrackId] = useState<string>(
    () => project.tracks[0]?.id || ''
  );
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);

  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  // Persist project edits to localStorage with schemaVersion
  useEffect(() => {
    saveStoredProject(project);
  }, [project]);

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

  // Sync selection cleanly if undo/redo/delete removes the selected track or step
  useEffect(() => {
    if (project.tracks.length > 0 && !project.tracks.some((t) => t.id === selectedTrackId)) {
      setSelectedTrackId(project.tracks[0].id);
      setSelectedStepId(null);
    }
  }, [project.tracks, selectedTrackId]);

  useEffect(() => {
    if (
      selectedStepId !== null &&
      (!selectedTrack || !selectedTrack.steps.some((s) => s.id === selectedStepId))
    ) {
      setSelectedStepId(null);
    }
  }, [selectedTrack, selectedStepId]);

  // Pointer gesture coalescing for knobs and range sliders
  const gestureActiveRef = useRef(false);
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('.knob-dial, input[type="range"]')) {
        gestureActiveRef.current = true;
        dispatch({ type: 'BEGIN_GESTURE' });
      }
    };

    const onPointerEnd = () => {
      if (gestureActiveRef.current) {
        gestureActiveRef.current = false;
        dispatch({ type: 'END_GESTURE' });
      }
    };

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
    };
  }, []);

  const undo = useCallback(() => {
    dispatch({ type: 'UNDO' });
  }, []);

  const redo = useCallback(() => {
    dispatch({ type: 'REDO' });
  }, []);

  const setBpm = useCallback((bpm: number) => {
    dispatch({ type: 'PROJECT_ACTION', action: { type: 'SET_BPM', bpm } });
  }, []);

  const setScale = useCallback((scaleRoot: string, scaleType: string) => {
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'SET_SCALE', scaleRoot, scaleType },
    });
  }, []);

  const setMasterGain = useCallback((masterGain: number) => {
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'SET_MASTER_GAIN', masterGain },
    });
  }, []);

  const updateTrack = useCallback((trackId: string, updater: (t: Track) => Track) => {
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'UPDATE_TRACK', trackId, updater },
    });
  }, []);

  const handleAddTrack = useCallback(
    (mode: TrackMode) => {
      const newTrack = createTrackForMode(mode, project.tracks.length);
      dispatch({
        type: 'PROJECT_ACTION',
        action: { type: 'ADD_TRACK', track: newTrack },
      });
      setSelectedTrackId(newTrack.id);
      setSelectedStepId(null);
    },
    [project.tracks.length]
  );

  const handleDuplicateTrack = useCallback(
    (trackId: string) => {
      const src = project.tracks.find((t) => t.id === trackId);
      if (!src) return;
      const copy = duplicateTrackItem(src, project.tracks.length);
      dispatch({
        type: 'PROJECT_ACTION',
        action: { type: 'DUPLICATE_TRACK', copy },
      });
      setSelectedTrackId(copy.id);
    },
    [project.tracks]
  );

  const handleDeleteTrack = useCallback(
    (trackId: string) => {
      if (project.tracks.length <= 1) return;
      const remaining = project.tracks.filter((t) => t.id !== trackId);
      if (remaining.length === project.tracks.length) return;
      dispatch({
        type: 'PROJECT_ACTION',
        action: { type: 'DELETE_TRACK', trackId },
      });
      if (selectedTrackId === trackId) {
        setSelectedTrackId(remaining[0]?.id || '');
        setSelectedStepId(null);
      }
    },
    [project.tracks, selectedTrackId]
  );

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

  const handleApplyBank = useCallback(
    (bank: string) => {
      if (!selectedTrack) return;
      dispatch({
        type: 'PROJECT_ACTION',
        action: { type: 'APPLY_BANK', trackId: selectedTrack.id, bank },
      });
    },
    [selectedTrack]
  );

  const handleApplySynth = useCallback(
    (sound: string) => {
      if (!selectedTrack) return;
      dispatch({
        type: 'PROJECT_ACTION',
        action: { type: 'APPLY_SYNTH', trackId: selectedTrack.id, sound },
      });
    },
    [selectedTrack]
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
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'REMOVE_LAST_STEP', trackId: selectedTrack.id },
    });
  }, [selectedTrack]);

  const handleUpdateSelectedStep = useCallback(
    (updater: (s: StepItem) => StepItem) => {
      if (!selectedTrack || !selectedStep) return;
      dispatch({
        type: 'PROJECT_ACTION',
        action: {
          type: 'UPDATE_STEP',
          trackId: selectedTrack.id,
          stepId: selectedStep.id,
          updater,
        },
      });
    },
    [selectedStep, selectedTrack]
  );

  const handleDeleteSelectedStep = useCallback(() => {
    if (!selectedTrack || !selectedStep) return;
    dispatch({
      type: 'PROJECT_ACTION',
      action: {
        type: 'DELETE_STEP',
        trackId: selectedTrack.id,
        stepId: selectedStep.id,
      },
    });
    setSelectedStepId(null);
  }, [selectedStep, selectedTrack]);

  const handleToggleStepActive = useCallback((trackId: string, stepId: string) => {
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'TOGGLE_STEP_ACTIVE', trackId, stepId },
    });
  }, []);

  const handleClearSelectedStep = useCallback(() => {
    if (!selectedTrack || !selectedStep) return;
    dispatch({
      type: 'PROJECT_ACTION',
      action: {
        type: 'CLEAR_STEP',
        trackId: selectedTrack.id,
        stepId: selectedStep.id,
      },
    });
  }, [selectedStep, selectedTrack]);

  const handleToggleOverride = useCallback((enabled: boolean) => {
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'TOGGLE_CODE_OVERRIDE', enabled },
    });
    onErrorRef.current?.(null);
  }, []);

  const handleChangeCustomCode = useCallback((code: string) => {
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'SET_CUSTOM_CODE', code },
    });
  }, []);

  const handleLoadFactoryProject = useCallback(
    (projId: string) => {
      const found = factoryProjects.find((fp) => fp.id === projId);
      if (!found) return;
      const clone = JSON.parse(JSON.stringify(found)) as StudioProject;
      dispatch({
        type: 'PROJECT_ACTION',
        action: { type: 'LOAD_PROJECT', project: clone },
      });
      setSelectedTrackId(clone.tracks[0]?.id || '');
      setSelectedStepId(null);
      onErrorRef.current?.(null);
    },
    [factoryProjects]
  );

  const handleTriggerScene = useCallback((sceneId: string) => {
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'TRIGGER_SCENE', sceneId },
    });
  }, []);

  const handleCaptureScene = useCallback(() => {
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'CAPTURE_SCENE' },
    });
  }, []);

  const handleExportProject = useCallback(() => {
    const payload = { ...project, schemaVersion: CURRENT_SCHEMA_VERSION };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase()}.strudel-studio.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }, [project]);

  const handleImportProject = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = parseImportedProject(String(reader.result));
      if (!result.ok) {
        onErrorRef.current?.(result.error);
        return;
      }
      dispatch({
        type: 'PROJECT_ACTION',
        action: { type: 'LOAD_PROJECT', project: result.project },
      });
      setSelectedTrackId(result.project.tracks[0]?.id || '');
      setSelectedStepId(null);
      onErrorRef.current?.(null);
    };
    reader.onerror = () => {
      onErrorRef.current?.('Unable to read project file.');
    };
    reader.readAsText(file);
  }, []);

  return {
    project,
    compiledCode,
    selectedTrackId,
    setSelectedTrackId,
    selectedStepId,
    setSelectedStepId,
    selectedTrack,
    selectedStepIndex,
    selectedStep,
    undo,
    redo,
    canUndo: canUndo(history),
    canRedo: canRedo(history),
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
  };
}
