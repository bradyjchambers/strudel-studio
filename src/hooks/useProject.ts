import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { compileProject } from '../engine/compiler';
import { isLaneRole, makeCell, makeEmptyCell } from '../engine/frameHelpers';
import { expandChordSymbol } from '../engine/musicTheory';
import {
  getEarliestPendingUntilCycle,
  hasPendingCells,
} from '../engine/recordingEngine';
import type { IndexedSound } from '../engine/soundIndex';
import { strudelRuntime } from '../engine/strudelRuntime';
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
import {
  MAX_STEPS_PER_FRAME,
  type Cell,
  type Frame,
  type GridResolution,
  type Lane,
  type LoopBars,
  type PadInteractionMode,
  type Role,
  type StudioProject,
} from '../types/studio';

export interface UseProjectOptions {
  factoryProjects: StudioProject[];
  padMode?: PadInteractionMode;
  onError?: (err: string | null) => void;
}

function isEmptyRestCell(cell: Cell): boolean {
  return !cell.active && cell.notes.length === 0;
}

export function useProject({
  factoryProjects,
  padMode = 'stamp',
  onError,
}: UseProjectOptions) {
  const [history, dispatch] = useReducer(
    historyReducer,
    factoryProjects[0],
    (fallback) => createHistoryState(loadStoredProject(fallback)),
  );

  const project = history.present;
  const pendingProject = useMemo(() => hasPendingCells(project), [project]);
  const earliestPendingUntilCycle = useMemo(
    () => getEarliestPendingUntilCycle(project),
    [project],
  );
  const compiledCode = useMemo(
    () =>
      pendingProject && strudelRuntime.isPlaying()
        ? compileProject(project, { currentCycle: strudelRuntime.getCycleNow() })
        : compileProject(project),
    [project, pendingProject],
  );

  const [selectedFrameId, setSelectedFrameId] = useState<string>(
    () => project.frames[0]?.id || '',
  );
  const [selectedLaneId, setSelectedLaneId] = useState<string | null>(
    () => project.frames[0]?.lanes?.[0]?.id ?? null,
  );
  const [selectedCellId, setSelectedCellId] = useState<string | null>(null);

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
    [project.frames, selectedFrameId],
  );

  const selectedLane = useMemo<Lane | undefined>(() => {
    if (!selectedFrame || !isLaneRole(selectedFrame.role) || !selectedFrame.lanes?.length) {
      return undefined;
    }
    if (selectedLaneId) {
      const byId = selectedFrame.lanes.find((l) => l.id === selectedLaneId);
      if (byId) return byId;
    }
    if (selectedCellId) {
      const byCell = selectedFrame.lanes.find((l) =>
        l.cells.some((c) => c.id === selectedCellId),
      );
      if (byCell) return byCell;
    }
    return selectedFrame.lanes[0];
  }, [selectedFrame, selectedLaneId, selectedCellId]);

  const selectedCellIndex = useMemo(() => {
    if (!selectedFrame || !selectedCellId) return -1;
    if (isLaneRole(selectedFrame.role)) {
      return selectedLane ? selectedLane.cells.findIndex((c) => c.id === selectedCellId) : -1;
    }
    return (selectedFrame.cells ?? []).findIndex((c) => c.id === selectedCellId);
  }, [selectedFrame, selectedLane, selectedCellId]);

  const selectedCell = useMemo<Cell | undefined>(() => {
    if (!selectedFrame || selectedCellIndex < 0) return undefined;
    if (isLaneRole(selectedFrame.role)) {
      return selectedLane?.cells[selectedCellIndex];
    }
    return selectedFrame.cells?.[selectedCellIndex];
  }, [selectedFrame, selectedLane, selectedCellIndex]);

  // Sync selection cleanly if undo/redo/delete removes the selected frame, lane, or cell
  useEffect(() => {
    if (project.frames.length > 0 && !project.frames.some((f) => f.id === selectedFrameId)) {
      const nextFrame = project.frames[0];
      setSelectedFrameId(nextFrame.id);
      setSelectedLaneId(nextFrame.lanes?.[0]?.id ?? null);
      setSelectedCellId(null);
    }
  }, [project.frames, selectedFrameId]);

  useEffect(() => {
    if (!selectedFrame) return;
    if (isLaneRole(selectedFrame.role)) {
      const lanes = selectedFrame.lanes ?? [];
      if (selectedLaneId !== null && !lanes.some((l) => l.id === selectedLaneId)) {
        setSelectedLaneId(lanes[0]?.id ?? null);
      }
      if (
        selectedCellId !== null &&
        !lanes.some((l) => l.cells.some((c) => c.id === selectedCellId))
      ) {
        setSelectedCellId(null);
      }
    } else {
      if (selectedLaneId !== null) {
        setSelectedLaneId(null);
      }
      if (
        selectedCellId !== null &&
        !(selectedFrame.cells ?? []).some((c) => c.id === selectedCellId)
      ) {
        setSelectedCellId(null);
      }
    }
  }, [selectedFrame, selectedLaneId, selectedCellId]);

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

  const beginTake = useCallback(() => {
    dispatch({ type: 'BEGIN_TAKE' });
  }, []);

  const updateLiveProject = useCallback(
    (updater: (project: StudioProject) => StudioProject) => {
      dispatch({ type: 'UPDATE_LIVE_PROJECT', updater });
    },
    [],
  );

  const commitTake = useCallback(() => {
    dispatch({ type: 'COMMIT_TAKE' });
  }, []);

  const maturePendingCells = useCallback((currentCycle: number) => {
    dispatch({ type: 'MATURE_PENDING_CELLS', currentCycle });
  }, []);

  const clearPendingCells = useCallback(() => {
    dispatch({ type: 'CLEAR_PENDING_CELLS' });
  }, []);

  const setBpm = useCallback((bpm: number) => {
    dispatch({ type: 'PROJECT_ACTION', action: { type: 'SET_BPM', bpm } });
  }, []);

  const setProjectKey = useCallback((root: string, scale: string) => {
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'SET_PROJECT_KEY', root, scale },
    });
  }, []);

  const setLoopBars = useCallback((loopBars: LoopBars) => {
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'SET_LOOP_BARS', loopBars },
    });
  }, []);

  const setGrid = useCallback((grid: GridResolution) => {
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'SET_GRID', grid },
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
    (role: Role, useFallback = false): Frame => {
      const newFrame = createFrameForRole(
        role,
        project.frames.length,
        project.loopBars,
        project.grid,
        project.key,
        { useFallback },
      );
      dispatch({
        type: 'PROJECT_ACTION',
        action: { type: 'ADD_FRAME', frame: newFrame },
      });
      setSelectedFrameId(newFrame.id);
      setSelectedLaneId(newFrame.lanes?.[0]?.id ?? null);
      setSelectedCellId(null);
      return newFrame;
    },
    [project.frames.length, project.loopBars, project.grid, project.key],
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
      setSelectedLaneId(copy.lanes?.[0]?.id ?? null);
      setSelectedCellId(null);
    },
    [project.frames],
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
        const nextFrame = remaining[0];
        setSelectedFrameId(nextFrame?.id || '');
        setSelectedLaneId(nextFrame?.lanes?.[0]?.id ?? null);
        setSelectedCellId(null);
      }
    },
    [project.frames, selectedFrameId],
  );

  const addLane = useCallback((frameId: string, sound?: string) => {
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'ADD_LANE', frameId, sound },
    });
  }, []);

  const deleteLane = useCallback((frameId: string, laneId: string) => {
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'DELETE_LANE', frameId, laneId },
    });
  }, []);

  const updateLane = useCallback(
    (frameId: string, laneId: string, updater: (lane: Lane) => Lane) => {
      dispatch({
        type: 'PROJECT_ACTION',
        action: { type: 'UPDATE_LANE', frameId, laneId, updater },
      });
    },
    [],
  );

  const handleStampOrReplace = useCallback(
    (token: string, variant = 0) => {
      if (!selectedFrame) return;

      const makeStampedCell = (prev: Cell): Cell => ({
        ...prev,
        notes: token === '~' ? [] : [token],
        active: token !== '~',
        variant: variant > 0 ? variant : undefined,
      });

      if (isLaneRole(selectedFrame.role)) {
        const targetLane = selectedLane ?? selectedFrame.lanes?.[0];
        if (!targetLane) return;
        const cells = targetLane.cells;

        // 1. REPLACE mode: overwrite currently selected cell and advance selection
        if (padMode === 'replace' && selectedCell) {
          const curIdx = cells.findIndex((c) => c.id === selectedCell.id);
          const nextIdx = curIdx >= 0 ? (curIdx + 1) % cells.length : -1;
          const nextCellId = nextIdx >= 0 ? cells[nextIdx]?.id : selectedCell.id;

          updateLane(selectedFrame.id, targetLane.id, (lane) => ({
            ...lane,
            cells: lane.cells.map((c) => (c.id === selectedCell.id ? makeStampedCell(c) : c)),
          }));
          if (nextCellId) {
            setSelectedLaneId(targetLane.id);
            setSelectedCellId(nextCellId);
          }
          return;
        }

        // 2. STAMP mode with an armed empty slot: fill it & advance to next empty slot
        if (selectedCell && isEmptyRestCell(selectedCell)) {
          const curIdx = cells.findIndex((c) => c.id === selectedCell.id);
          const nextEmpty = cells.find((c, idx) => idx > curIdx && isEmptyRestCell(c));

          updateLane(selectedFrame.id, targetLane.id, (lane) => ({
            ...lane,
            cells: lane.cells.map((c) => (c.id === selectedCell.id ? makeStampedCell(c) : c)),
          }));
          setSelectedLaneId(targetLane.id);
          setSelectedCellId(nextEmpty ? nextEmpty.id : selectedCell.id);
          return;
        }

        // 3. STAMP mode when lane has empty (~) rest slots: fill first empty slot
        const firstEmptyIdx = token !== '~' ? cells.findIndex((c) => isEmptyRestCell(c)) : -1;
        if (firstEmptyIdx >= 0) {
          const targetId = cells[firstEmptyIdx].id;
          const nextEmpty = cells.find((c, idx) => idx > firstEmptyIdx && isEmptyRestCell(c));

          updateLane(selectedFrame.id, targetLane.id, (lane) => ({
            ...lane,
            cells: lane.cells.map((c, idx) => (idx === firstEmptyIdx ? makeStampedCell(c) : c)),
          }));
          setSelectedLaneId(targetLane.id);
          setSelectedCellId(nextEmpty ? nextEmpty.id : targetId);
          return;
        }

        // 4. Otherwise append a new cell to target lane (and keep other lanes aligned) up to 256
        if (cells.length >= MAX_STEPS_PER_FRAME) return;
        const newCell = makeCell(token === '~' ? [] : [token], {
          active: token !== '~',
          ...(variant > 0 ? { variant } : {}),
        });

        updateFrame(selectedFrame.id, (f) => {
          const lanes = f.lanes ?? [];
          return {
            ...f,
            lanes: lanes.map((lane) => {
              if (lane.cells.length >= MAX_STEPS_PER_FRAME) return lane;
              if (lane.id === targetLane.id) {
                return { ...lane, cells: [...lane.cells, newCell] };
              }
              return { ...lane, cells: [...lane.cells, makeEmptyCell()] };
            }),
          };
        });
        setSelectedLaneId(targetLane.id);
        setSelectedCellId(newCell.id);
        return;
      }

      // Non-lane frame (melodic / chords / sampler / texture)
      const cells = selectedFrame.cells ?? [];

      // 1. REPLACE mode
      if (padMode === 'replace' && selectedCell) {
        const curIdx = cells.findIndex((c) => c.id === selectedCell.id);
        const nextIdx = curIdx >= 0 ? (curIdx + 1) % cells.length : -1;
        const nextCellId = nextIdx >= 0 ? cells[nextIdx]?.id : selectedCell.id;

        updateFrame(selectedFrame.id, (f) => ({
          ...f,
          cells: (f.cells ?? []).map((c) => (c.id === selectedCell.id ? makeStampedCell(c) : c)),
        }));
        if (nextCellId) setSelectedCellId(nextCellId);
        return;
      }

      // 2. STAMP mode with armed empty slot
      if (selectedCell && isEmptyRestCell(selectedCell)) {
        const curIdx = cells.findIndex((c) => c.id === selectedCell.id);
        const nextEmpty = cells.find((c, idx) => idx > curIdx && isEmptyRestCell(c));

        updateFrame(selectedFrame.id, (f) => ({
          ...f,
          cells: (f.cells ?? []).map((c) => (c.id === selectedCell.id ? makeStampedCell(c) : c)),
        }));
        setSelectedCellId(nextEmpty ? nextEmpty.id : selectedCell.id);
        return;
      }

      // 3. STAMP mode filling first empty slot
      const firstEmptyIdx = token !== '~' ? cells.findIndex((c) => isEmptyRestCell(c)) : -1;
      if (firstEmptyIdx >= 0) {
        const targetId = cells[firstEmptyIdx].id;
        const nextEmpty = cells.find((c, idx) => idx > firstEmptyIdx && isEmptyRestCell(c));

        updateFrame(selectedFrame.id, (f) => ({
          ...f,
          cells: (f.cells ?? []).map((c, idx) => (idx === firstEmptyIdx ? makeStampedCell(c) : c)),
        }));
        setSelectedCellId(nextEmpty ? nextEmpty.id : targetId);
        return;
      }

      // 4. Append new cell up to MAX_STEPS_PER_FRAME (256), never switching role
      if (cells.length >= MAX_STEPS_PER_FRAME) return;
      const newCell = makeCell(token === '~' ? [] : [token], {
        active: token !== '~',
        ...(variant > 0 ? { variant } : {}),
      });

      updateFrame(selectedFrame.id, (f) => {
        const curCells = f.cells ?? [];
        if (curCells.length >= MAX_STEPS_PER_FRAME) return f;
        return {
          ...f,
          cells: [...curCells, newCell],
        };
      });
      setSelectedCellId(newCell.id);
    },
    [padMode, selectedCell, selectedFrame, selectedLane, updateFrame, updateLane],
  );

  const handleApplyBank = useCallback(
    (bank: string) => {
      if (!selectedFrame) return;
      dispatch({
        type: 'PROJECT_ACTION',
        action: { type: 'APPLY_BANK', frameId: selectedFrame.id, bank },
      });
    },
    [selectedFrame],
  );

  const handleApplySynth = useCallback(
    (sound: string) => {
      if (!selectedFrame) return;
      dispatch({
        type: 'PROJECT_ACTION',
        action: { type: 'APPLY_SYNTH', frameId: selectedFrame.id, sound },
      });
    },
    [selectedFrame],
  );

  const applySoundUpdatingCells = useCallback((f: Frame, sound: string): Frame => {
    const { presetId: _discarded, ...rest } = f;
    const prevSound = (f.source.sound || f.params.sound || '').toLowerCase();
    let nextCells = f.cells;
    if (!isLaneRole(f.role) && f.role !== 'custom' && f.pitchInput === 'none' && f.cells) {
      nextCells = f.cells.map((cell) => {
        if (cell.notes.length === 0) return cell;
        const updated = cell.notes.map((tok) => (tok.toLowerCase() === prevSound ? sound : tok));
        return updated.some((n, idx) => n !== cell.notes[idx])
          ? { ...cell, notes: updated }
          : cell;
      });
    }
    return {
      ...rest,
      source: { ...f.source, sound },
      params: { ...f.params, sound },
      ...(nextCells !== undefined ? { cells: nextCells } : {}),
    };
  }, []);

  const handleApplyExplorerSound = useCallback(
    (item: IndexedSound) => {
      if (!selectedFrame) return;
      if (item.section === 'kits') {
        handleApplyBank(item.bank || item.id);
        return;
      }
      if (item.section === 'hits' && isLaneRole(selectedFrame.role)) {
        addLane(selectedFrame.id, item.id);
        return;
      }
      if (
        !isLaneRole(selectedFrame.role) &&
        selectedFrame.role !== 'custom' &&
        selectedFrame.pitchInput === 'none'
      ) {
        updateFrame(selectedFrame.id, (f) => applySoundUpdatingCells(f, item.id));
        return;
      }
      handleApplySynth(item.id);
    },
    [selectedFrame, handleApplyBank, addLane, updateFrame, applySoundUpdatingCells, handleApplySynth],
  );

  const handleApplyProgression = useCallback(
    (chords: string[]) => {
      if (!selectedFrame || chords.length === 0) return;
      if (
        selectedFrame.role !== 'chords' &&
        selectedFrame.role !== 'pad' &&
        selectedFrame.role !== 'arp'
      ) {
        handleStampOrReplace(chords[0], 0);
        return;
      }

      updateFrame(selectedFrame.id, (f) => {
        const curCells = f.cells ?? [];
        const cellCount = Math.max(curCells.length, chords.length);
        const nextCells: Cell[] = Array.from({ length: cellCount }, () => makeEmptyCell());
        const oct = f.octave ?? f.params.noteOctave ?? 3;

        for (let i = 0; i < chords.length; i += 1) {
          const start = Math.floor((i * cellCount) / chords.length);
          const end = Math.floor(((i + 1) * cellCount) / chords.length);
          const span = Math.max(1, end - start);

          if (f.role === 'arp') {
            const expanded = expandChordSymbol(chords[i], oct).replace(/^\[|\]$/g, '');
            const arpNotes = expanded
              .split(',')
              .map((n) => n.trim())
              .filter(Boolean);
            for (let s = start; s < end; s += 1) {
              const token = arpNotes.length > 0 ? arpNotes[(s - start) % arpNotes.length] : chords[i];
              nextCells[s] = makeCell([token]);
            }
          } else {
            nextCells[start] = makeCell([chords[i]], { length: span });
          }
        }

        return {
          ...f,
          cells: nextCells,
          useRawMini: false,
        };
      });
    },
    [selectedFrame, handleStampOrReplace, updateFrame],
  );

  const handleAddFrameWithSound = useCallback(
    (
      payload: {
        sourceType: 'kit' | 'hit' | 'synth' | 'sample' | 'noise';
        sound: string;
        bank?: string;
        bestRole: Role;
      },
      useFallback = false,
    ): Frame => {
      const created = handleAddFrame(payload.bestRole, useFallback);

      if (payload.sourceType === 'kit') {
        const bank = payload.bank || payload.sound;
        dispatch({
          type: 'PROJECT_ACTION',
          action: { type: 'APPLY_BANK', frameId: created.id, bank },
        });
        return {
          ...created,
          source: { ...created.source, bank },
          params: { ...created.params, bank },
        };
      }

      if (payload.sourceType === 'hit' && isLaneRole(created.role)) {
        const hasHitLane = created.lanes?.some(
          (l) => l.sound.toLowerCase() === payload.sound.toLowerCase(),
        );
        if (!hasHitLane) {
          updateFrame(created.id, (f) => {
            const lanes = f.lanes ?? [];
            if (lanes.length === 0) return f;
            const first = lanes[0];
            const updatedFirst: Lane = {
              ...first,
              sound: payload.sound,
              cells: first.cells.map((c) =>
                c.active && c.notes.length === 1 && c.notes[0] === first.sound
                  ? { ...c, notes: [payload.sound] }
                  : c,
              ),
            };
            const { presetId: _discarded, ...rest } = f;
            return {
              ...rest,
              source: { ...f.source, sound: payload.sound },
              params: { ...f.params, sound: payload.sound },
              lanes: [updatedFirst, ...lanes.slice(1)],
            };
          });
        }
        return {
          ...created,
          source: { ...created.source, sound: payload.sound },
          params: { ...created.params, sound: payload.sound },
        };
      }

      updateFrame(created.id, (f) => applySoundUpdatingCells(f, payload.sound));
      return {
        ...created,
        source: { ...created.source, sound: payload.sound },
        params: { ...created.params, sound: payload.sound },
      };
    },
    [handleAddFrame, updateFrame, applySoundUpdatingCells],
  );

  const handleApplyPreset = useCallback(
    (frameId: string, presetId: string, useFallback = false) => {
      dispatch({
        type: 'PROJECT_ACTION',
        action: { type: 'APPLY_PRESET', frameId, presetId, useFallback },
      });
    },
    [],
  );

  const handleChangeFrameRole = useCallback(
    (
      frameId: string,
      role: Role,
      mode: 'apply-defaults' | 'keep-sound',
      useFallback = false,
    ) => {
      dispatch({
        type: 'PROJECT_ACTION',
        action: {
          type: 'CHANGE_FRAME_ROLE',
          frameId,
          role,
          mode,
          projectKey: project.key,
          useFallback,
        },
      });
    },
    [project.key],
  );

  const handleUpdateSelectedFrame = useCallback(
    (updater: (f: Frame) => Frame) => {
      if (!selectedFrame) return;
      updateFrame(selectedFrame.id, updater);
    },
    [selectedFrame, updateFrame],
  );

  const handlePadPress = useCallback(
    (val: string) => handleStampOrReplace(val, 0),
    [handleStampOrReplace],
  );

  const handleRemoveLastCell = useCallback(() => {
    if (!selectedFrame) return;
    dispatch({
      type: 'PROJECT_ACTION',
      action: { type: 'REMOVE_LAST_CELL', frameId: selectedFrame.id },
    });
  }, [selectedFrame]);

  const handleUpdateSelectedCell = useCallback(
    (updater: (c: Cell) => Cell) => {
      if (!selectedFrame || !selectedCell) return;
      dispatch({
        type: 'PROJECT_ACTION',
        action: {
          type: 'UPDATE_CELL',
          frameId: selectedFrame.id,
          cellId: selectedCell.id,
          laneId: selectedLane?.id,
          updater,
        },
      });
    },
    [selectedCell, selectedFrame, selectedLane],
  );

  const updateCell = useCallback(
    (frameId: string, cellId: string, laneId: string | undefined, updater: (c: Cell) => Cell) => {
      dispatch({
        type: 'PROJECT_ACTION',
        action: {
          type: 'UPDATE_CELL',
          frameId,
          cellId,
          laneId,
          updater,
        },
      });
    },
    [],
  );

  const handleDeleteSelectedCell = useCallback(() => {
    if (!selectedFrame || !selectedCell) return;
    dispatch({
      type: 'PROJECT_ACTION',
      action: {
        type: 'DELETE_CELL',
        frameId: selectedFrame.id,
        cellId: selectedCell.id,
        laneId: selectedLane?.id,
      },
    });
    setSelectedCellId(null);
  }, [selectedCell, selectedFrame, selectedLane]);

  const handleToggleCellActive = useCallback(
    (frameId: string, cellId: string, laneId?: string) => {
      dispatch({
        type: 'PROJECT_ACTION',
        action: { type: 'TOGGLE_CELL_ACTIVE', frameId, cellId, laneId },
      });
    },
    [],
  );

  const handleClearSelectedCell = useCallback(() => {
    if (!selectedFrame || !selectedCell) return;
    dispatch({
      type: 'PROJECT_ACTION',
      action: {
        type: 'CLEAR_CELL',
        frameId: selectedFrame.id,
        cellId: selectedCell.id,
        laneId: selectedLane?.id,
      },
    });
  }, [selectedCell, selectedFrame, selectedLane]);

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
      setSelectedLaneId(clone.frames[0]?.lanes?.[0]?.id ?? null);
      setSelectedCellId(null);
      onErrorRef.current?.(null);
    },
    [factoryProjects],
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
      setSelectedLaneId(result.project.frames[0]?.lanes?.[0]?.id ?? null);
      setSelectedCellId(null);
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
    earliestPendingUntilCycle,
    selectedFrameId,
    setSelectedFrameId,
    selectedLaneId,
    setSelectedLaneId,
    selectedCellId,
    setSelectedCellId,
    selectedFrame,
    selectedLane,
    selectedCellIndex,
    selectedCell,
    undo,
    redo,
    canUndo: canUndo(history),
    canRedo: canRedo(history),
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
    handleApplyBank,
    handleApplySynth,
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
  };
}
