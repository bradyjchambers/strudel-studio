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
  createFrameForRole,
  duplicateFrameItem,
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
  Frame,
  Role,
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

  const [selectedFrameId, setSelectedFrameId] = useState<string>(
    () => project.frames[0]?.id || ''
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

  const selectedFrame = useMemo(
    () => project.frames.find((f) => f.id === selectedFrameId) || project.frames[0],
    [project.frames, selectedFrameId]
  );

  const selectedStepIndex = useMemo(
    () => (selectedFrame ? selectedFrame.steps.findIndex((s) => s.id === selectedStepId) : -1),
    [selectedFrame, selectedStepId]
  );

  const selectedStep = useMemo(
    () => (selectedStepIndex >= 0 && selectedFrame ? selectedFrame.steps[selectedStepIndex] : undefined),
    [selectedFrame, selectedStepIndex]
  );

  // Sync selection cleanly if undo/redo/delete removes the selected frame or step
  useEffect(() => {
    if (project.frames.length > 0 && !project.frames.some((f) => f.id === selectedFrameId)) {
      setSelectedFrameId(project.frames[0].id);
      setSelectedStepId(null);
    }
  }, [project.frames, selectedFrameId]);

  useEffect(() => {
    if (
      selectedStepId !== null &&
      (!selectedFrame || !selectedFrame.steps.some((s) => s.id === selectedStepId))
    ) {
      setSelectedStepId(null);
    }
  }, [selectedFrame, selectedStepId]);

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

  const updateFrame = useCallback((frameId: string, updater: (f: Frame) => Frame) => {
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'UPDATE_FRAME', frameId, updater },
    });
  }, []);

  const handleAddFrame = useCallback(
    (role: Role) => {
      const newFrame = createFrameForRole(role, project.frames.length);
      dispatch({
        type: 'PROJECT_ACTION',
        action: { type: 'ADD_FRAME', frame: newFrame },
      });
      setSelectedFrameId(newFrame.id);
      setSelectedStepId(null);
    },
    [project.frames.length]
  );

  const handleDuplicateFrame = useCallback(
    (frameId: string) => {
      const src = project.frames.find((f) => f.id === frameId);
      if (!src) return;
      const copy = duplicateFrameItem(src, project.frames.length);
      dispatch({
        type: 'PROJECT_ACTION',
        action: { type: 'DUPLICATE_FRAME', copy },
      });
      setSelectedFrameId(copy.id);
    },
    [project.frames]
  );

  const handleDeleteFrame = useCallback(
    (frameId: string) => {
      if (project.frames.length <= 1) return;
      const remaining = project.frames.filter((f) => f.id !== frameId);
      if (remaining.length === project.frames.length) return;
      dispatch({
        type: 'PROJECT_ACTION',
        action: { type: 'DELETE_FRAME', frameId },
      });
      if (selectedFrameId === frameId) {
        setSelectedFrameId(remaining[0]?.id || '');
        setSelectedStepId(null);
      }
    },
    [project.frames, selectedFrameId]
  );

  const handleStampOrReplace = useCallback(
    (token: string, variant = 0, suggestedRole?: Role) => {
      if (!selectedFrame) return;

      // 1. REPLACE mode: overwrite currently selected step and advance selection
      if (padMode === 'replace' && selectedStep) {
        const curIdx = selectedFrame.steps.findIndex((s) => s.id === selectedStep.id);
        const nextIdx = curIdx >= 0 ? (curIdx + 1) % selectedFrame.steps.length : -1;
        const nextStepId = nextIdx >= 0 ? selectedFrame.steps[nextIdx]?.id : selectedStep.id;

        updateFrame(selectedFrame.id, (f) => ({
          ...f,
          steps: f.steps.map((s) =>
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
        const curIdx = selectedFrame.steps.findIndex((s) => s.id === selectedStep.id);
        const nextEmpty = selectedFrame.steps.find(
          (s, idx) => idx > curIdx && s.value === '~'
        );
        updateFrame(selectedFrame.id, (f) => ({
          ...f,
          steps: f.steps.map((s) =>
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

      // 3. STAMP mode when frame already has empty (~) rest slots created via +1/+4: fill first empty slot
      const firstEmptyIdx =
        token !== '~' ? selectedFrame.steps.findIndex((s) => s.value === '~') : -1;
      if (firstEmptyIdx >= 0) {
        const targetId = selectedFrame.steps[firstEmptyIdx].id;
        const nextEmpty = selectedFrame.steps.find(
          (s, idx) => idx > firstEmptyIdx && s.value === '~'
        );
        updateFrame(selectedFrame.id, (f) => ({
          ...f,
          steps: f.steps.map((s, idx) =>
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

      // 4. Otherwise append a new step at the end of the frame
      const newStep = makeStep(token, {
        active: token !== '~',
        ...(variant > 0 ? { variant } : {}),
      });

      updateFrame(selectedFrame.id, (f) => ({
        ...f,
        role: f.steps.length === 0 && suggestedRole ? suggestedRole : f.role,
        steps: f.steps.length >= 32 ? f.steps : [...f.steps, newStep],
      }));
      setSelectedStepId(newStep.id);
    },
    [padMode, selectedStep, selectedFrame, updateFrame]
  );

  const handleApplyBank = useCallback(
    (bank: string) => {
      if (!selectedFrame) return;
      dispatch({
        type: 'PROJECT_ACTION',
        action: { type: 'APPLY_BANK', frameId: selectedFrame.id, bank },
      });
    },
    [selectedFrame]
  );

  const handleApplySynth = useCallback(
    (sound: string) => {
      if (!selectedFrame) return;
      dispatch({
        type: 'PROJECT_ACTION',
        action: { type: 'APPLY_SYNTH', frameId: selectedFrame.id, sound },
      });
    },
    [selectedFrame]
  );

  const handleUpdateSelectedFrame = useCallback(
    (updater: (f: Frame) => Frame) => {
      if (!selectedFrame) return;
      updateFrame(selectedFrame.id, updater);
    },
    [selectedFrame, updateFrame]
  );

  const handlePadPress = useCallback(
    (val: string) => handleStampOrReplace(val, 0),
    [handleStampOrReplace]
  );

  const handleRemoveLastStep = useCallback(() => {
    if (!selectedFrame) return;
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'REMOVE_LAST_STEP', frameId: selectedFrame.id },
    });
  }, [selectedFrame]);

  const handleUpdateSelectedStep = useCallback(
    (updater: (s: StepItem) => StepItem) => {
      if (!selectedFrame || !selectedStep) return;
      dispatch({
        type: 'PROJECT_ACTION',
        action: {
          type: 'UPDATE_STEP',
          frameId: selectedFrame.id,
          stepId: selectedStep.id,
          updater,
        },
      });
    },
    [selectedStep, selectedFrame]
  );

  const handleDeleteSelectedStep = useCallback(() => {
    if (!selectedFrame || !selectedStep) return;
    dispatch({
      type: 'PROJECT_ACTION',
      action: {
        type: 'DELETE_STEP',
        frameId: selectedFrame.id,
        stepId: selectedStep.id,
      },
    });
    setSelectedStepId(null);
  }, [selectedStep, selectedFrame]);

  const handleToggleStepActive = useCallback((frameId: string, stepId: string) => {
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'TOGGLE_STEP_ACTIVE', frameId, stepId },
    });
  }, []);

  const handleClearSelectedStep = useCallback(() => {
    if (!selectedFrame || !selectedStep) return;
    dispatch({
      type: 'PROJECT_ACTION',
      action: {
        type: 'CLEAR_STEP',
        frameId: selectedFrame.id,
        stepId: selectedStep.id,
      },
    });
  }, [selectedStep, selectedFrame]);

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
      setSelectedFrameId(clone.frames[0]?.id || '');
      setSelectedStepId(null);
      onErrorRef.current?.(null);
    },
    [factoryProjects]
  );

  const handleTriggerSnapshot = useCallback((snapshotId: string) => {
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'TRIGGER_SNAPSHOT', snapshotId },
    });
  }, []);

  const handleCaptureSnapshot = useCallback(() => {
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'CAPTURE_SNAPSHOT' },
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
      setSelectedFrameId(result.project.frames[0]?.id || '');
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
    selectedFrameId,
    setSelectedFrameId,
    selectedStepId,
    setSelectedStepId,
    selectedFrame,
    selectedStepIndex,
    selectedStep,
    undo,
    redo,
    canUndo: canUndo(history),
    canRedo: canRedo(history),
    setBpm,
    setScale,
    setMasterGain,
    updateFrame,
    handleAddFrame,
    handleDuplicateFrame,
    handleDeleteFrame,
    handleStampOrReplace,
    handleApplyBank,
    handleApplySynth,
    handleUpdateSelectedFrame,
    handlePadPress,
    handleRemoveLastStep,
    handleUpdateSelectedStep,
    handleDeleteSelectedStep,
    handleToggleStepActive,
    handleClearSelectedStep,
    handleToggleOverride,
    handleChangeCustomCode,
    handleLoadFactoryProject,
    handleTriggerSnapshot,
    handleCaptureSnapshot,
    handleExportProject,
    handleImportProject,
  };
}
