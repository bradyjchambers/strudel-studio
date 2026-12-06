import { describe, expect, it } from 'vitest';
import { createFactoryProjects } from '../../data/factoryProjects';
import { buildStarterFrame, getMacrosForRole } from '../../data/roleCatalog';
import type { StudioProject } from '../../types/studio';
import {
  COALESCE_WINDOW_MS,
  MAX_HISTORY,
  canRedo,
  canUndo,
  createHistoryState,
  historyReducer,
} from '../historyReducer';

function makeProject(): StudioProject {
  return createFactoryProjects()[0];
}

describe('historyReducer', () => {
  it('supports basic undo and redo and returns same state on empty stack', () => {
    const initial = makeProject();
    let state = createHistoryState(initial);

    expect(canUndo(state)).toBe(false);
    expect(canRedo(state)).toBe(false);
    expect(historyReducer(state, { type: 'UNDO' })).toBe(state);
    expect(historyReducer(state, { type: 'REDO' })).toBe(state);

    state = historyReducer(state, {
      type: 'PROJECT_ACTION',
      action: { type: 'SET_BPM', bpm: 140 },
      timestamp: 1000,
    });
    expect(canUndo(state)).toBe(true);
    expect(canRedo(state)).toBe(false);
    expect(state.present.bpm).toBe(140);

    state = historyReducer(state, { type: 'UNDO' });
    expect(state.present.bpm).toBe(134);
    expect(canUndo(state)).toBe(false);
    expect(canRedo(state)).toBe(true);

    state = historyReducer(state, { type: 'REDO' });
    expect(state.present.bpm).toBe(140);
    expect(canUndo(state)).toBe(true);
    expect(canRedo(state)).toBe(false);
  });

  it('caps history at MAX_HISTORY (100) steps', () => {
    const initial = makeProject();
    let state = createHistoryState(initial);

    for (let i = 1; i <= 125; i++) {
      // Space timestamps beyond COALESCE_WINDOW_MS so every edit is a distinct step
      state = historyReducer(state, {
        type: 'PROJECT_ACTION',
        action: { type: 'SET_BPM', bpm: 100 + i },
        timestamp: i * 1000,
      });
    }

    expect(state.past).toHaveLength(MAX_HISTORY);
    expect(state.present.bpm).toBe(225);

    // Undo all 100 steps
    for (let i = 0; i < MAX_HISTORY; i++) {
      state = historyReducer(state, { type: 'UNDO' });
    }
    expect(canUndo(state)).toBe(false);
    expect(state.present.bpm).toBe(125);
  });

  it('clears future stack on a new edit after undo', () => {
    const initial = makeProject();
    let state = createHistoryState(initial);

    state = historyReducer(state, {
      type: 'PROJECT_ACTION',
      action: { type: 'SET_BPM', bpm: 140 },
      timestamp: 1000,
    });
    state = historyReducer(state, {
      type: 'PROJECT_ACTION',
      action: { type: 'SET_BPM', bpm: 150 },
      timestamp: 2000,
    });

    state = historyReducer(state, { type: 'UNDO' });
    expect(state.present.bpm).toBe(140);
    expect(canRedo(state)).toBe(true);

    state = historyReducer(state, {
      type: 'PROJECT_ACTION',
      action: { type: 'SET_BPM', bpm: 145 },
      timestamp: 3000,
    });
    expect(state.present.bpm).toBe(145);
    expect(canRedo(state)).toBe(false);
    expect(state.future).toHaveLength(0);
  });

  it('coalesces rapid knob drags within COALESCE_WINDOW_MS into 1 undo step', () => {
    const initial = makeProject();
    const frameId = initial.frames[0].id;
    const startLpf = initial.frames[0].params.lpf;
    let state = createHistoryState(initial);

    const steps = [5000, 4000, 3000, 2000, 1200];
    steps.forEach((lpf, i) => {
      state = historyReducer(state, {
        type: 'PROJECT_ACTION',
        action: {
          type: 'UPDATE_FRAME',
          frameId,
          updater: (f) => ({ ...f, params: { ...f.params, lpf } }),
        },
        timestamp: 1000 + i * 50,
      });
    });

    expect(state.past).toHaveLength(1);
    expect(state.present.frames[0].params.lpf).toBe(1200);

    // Beyond COALESCE_WINDOW_MS starts a new undo step
    state = historyReducer(state, {
      type: 'PROJECT_ACTION',
      action: {
        type: 'UPDATE_FRAME',
        frameId,
        updater: (f) => ({ ...f, params: { ...f.params, lpf: 800 } }),
      },
      timestamp: 1000 + 4 * 50 + COALESCE_WINDOW_MS + 10,
    });
    expect(state.past).toHaveLength(2);

    state = historyReducer(state, { type: 'UNDO' });
    expect(state.present.frames[0].params.lpf).toBe(1200);

    state = historyReducer(state, { type: 'UNDO' });
    expect(state.present.frames[0].params.lpf).toBe(startLpf);
  });

  it('coalesces slow knob drag with BEGIN_GESTURE / END_GESTURE and separates consecutive drags', () => {
    const initial = makeProject();
    const frameId = initial.frames[0].id;
    const startLpf = initial.frames[0].params.lpf;
    let state = createHistoryState(initial);

    // First slow drag (each update > 2000ms apart)
    state = historyReducer(state, {
      type: 'BEGIN_GESTURE',
      coalesceKey: `frame:${frameId}:param:lpf`,
    });
    state = historyReducer(state, {
      type: 'PROJECT_ACTION',
      action: {
        type: 'UPDATE_FRAME',
        frameId,
        updater: (f) => ({ ...f, params: { ...f.params, lpf: 4000 } }),
      },
      timestamp: 1000,
    });
    state = historyReducer(state, {
      type: 'PROJECT_ACTION',
      action: {
        type: 'UPDATE_FRAME',
        frameId,
        updater: (f) => ({ ...f, params: { ...f.params, lpf: 2500 } }),
      },
      timestamp: 5000,
    });
    state = historyReducer(state, { type: 'END_GESTURE' });

    expect(state.past).toHaveLength(1);
    expect(state.present.frames[0].params.lpf).toBe(2500);

    // Second drag on the SAME knob immediately after END_GESTURE must be a separate undo step
    state = historyReducer(state, {
      type: 'BEGIN_GESTURE',
      coalesceKey: `frame:${frameId}:param:lpf`,
    });
    state = historyReducer(state, {
      type: 'PROJECT_ACTION',
      action: {
        type: 'UPDATE_FRAME',
        frameId,
        updater: (f) => ({ ...f, params: { ...f.params, lpf: 900 } }),
      },
      timestamp: 5010,
    });
    state = historyReducer(state, { type: 'END_GESTURE' });

    expect(state.past).toHaveLength(2);
    expect(state.present.frames[0].params.lpf).toBe(900);

    state = historyReducer(state, { type: 'UNDO' });
    expect(state.present.frames[0].params.lpf).toBe(2500);

    state = historyReducer(state, { type: 'UNDO' });
    expect(state.present.frames[0].params.lpf).toBe(startLpf);
  });

  it('never coalesces discrete edits even within COALESCE_WINDOW_MS', () => {
    const initial = makeProject();
    const frameId = initial.frames[0].id;
    const laneId = initial.frames[0].lanes![0].id;
    const cellId = initial.frames[0].lanes![0].cells[0].id;
    let state = createHistoryState(initial);

    state = historyReducer(state, {
      type: 'PROJECT_ACTION',
      action: { type: 'TOGGLE_CELL_ACTIVE', frameId, laneId, cellId },
      timestamp: 1000,
    });
    state = historyReducer(state, {
      type: 'PROJECT_ACTION',
      action: { type: 'TOGGLE_CELL_ACTIVE', frameId, laneId, cellId },
      timestamp: 1050,
    });
    state = historyReducer(state, {
      type: 'PROJECT_ACTION',
      action: {
        type: 'UPDATE_FRAME',
        frameId,
        updater: (f) => ({ ...f, muted: !f.muted }),
      },
      timestamp: 1100,
    });

    expect(state.past).toHaveLength(3);
  });

  it('does not push history or clear future on no-op actions', () => {
    const initial = makeProject();
    let state = createHistoryState(initial);

    state = historyReducer(state, {
      type: 'PROJECT_ACTION',
      action: { type: 'SET_BPM', bpm: 140 },
      timestamp: 1000,
    });
    state = historyReducer(state, { type: 'UNDO' });
    expect(canRedo(state)).toBe(true);

    // No-op: deleting non-existent frame or setting same BPM
    const afterNoop1 = historyReducer(state, {
      type: 'PROJECT_ACTION',
      action: { type: 'DELETE_FRAME', frameId: 'nonexistent' },
      timestamp: 2000,
    });
    expect(afterNoop1).toBe(state);
    expect(canRedo(afterNoop1)).toBe(true);

    const afterNoop2 = historyReducer(state, {
      type: 'PROJECT_ACTION',
      action: { type: 'SET_BPM', bpm: initial.bpm },
      timestamp: 2100,
    });
    expect(afterNoop2).toBe(state);
    expect(canRedo(afterNoop2)).toBe(true);
  });

  it('resets past, future, and coalesce state on RESET_HISTORY', () => {
    const p1 = makeProject();
    const p2 = createFactoryProjects()[1];
    let state = createHistoryState(p1);

    state = historyReducer(state, { type: 'BEGIN_GESTURE' });
    state = historyReducer(state, {
      type: 'PROJECT_ACTION',
      action: { type: 'SET_BPM', bpm: 150 },
      timestamp: 1000,
    });
    expect(canUndo(state)).toBe(true);

    const reset = historyReducer(state, { type: 'RESET_HISTORY', project: p2 });
    expect(reset.present).toBe(p2);
    expect(reset.past).toHaveLength(0);
    expect(reset.future).toHaveLength(0);
    expect(reset.gestureActive).toBe(false);
    expect(reset.lastCoalesceKey).toBeNull();
  });

  it('coalesces Texture/FX Movement macro (params.mods) and nullable crush/coarse drags inside BEGIN_GESTURE..END_GESTURE into a single Undo step', () => {
    const base = makeProject();
    const textureFrame = buildStarterFrame('texture', base.frames.length);
    const samplerFrame = buildStarterFrame('sampler', base.frames.length + 1);
    const initial: StudioProject = {
      ...base,
      frames: [...base.frames, textureFrame, samplerFrame],
    };

    const movementMacro = getMacrosForRole('texture').find((m) => m.id === 'movement')!;
    const crushMacro = getMacrosForRole('sampler').find((m) => m.id === 'crush')!;
    const initialMod = textureFrame.params.mods.lpf;

    let state = createHistoryState(initial);

    // Drag Texture/FX Movement macro across 0 -> 0.4 -> 0.85 -> 0 -> 0.5 with >2000ms gaps
    state = historyReducer(state, { type: 'BEGIN_GESTURE' });
    for (const [idx, val] of [0, 0.4, 0.85, 0, 0.5].entries()) {
      state = historyReducer(state, {
        type: 'PROJECT_ACTION',
        action: {
          type: 'UPDATE_FRAME',
          frameId: textureFrame.id,
          updater: (f) => movementMacro.setValue(f, val),
        },
        timestamp: 1000 + idx * 3000,
      });
    }
    state = historyReducer(state, { type: 'END_GESTURE' });

    expect(state.past).toHaveLength(1);
    const draggedTexture = state.present.frames.find((f) => f.id === textureFrame.id)!;
    expect(movementMacro.getValue(draggedTexture)).toBeCloseTo(0.5, 1);

    // Drag Sampler Crush macro crossing null <-> number transitions
    state = historyReducer(state, { type: 'BEGIN_GESTURE' });
    for (const [idx, val] of [12, 8, 4, 16].entries()) {
      state = historyReducer(state, {
        type: 'PROJECT_ACTION',
        action: {
          type: 'UPDATE_FRAME',
          frameId: samplerFrame.id,
          updater: (f) => crushMacro.setValue(f, val),
        },
        timestamp: 20000 + idx * 3000,
      });
    }
    state = historyReducer(state, { type: 'END_GESTURE' });

    expect(state.past).toHaveLength(2);
    expect(state.present.frames.find((f) => f.id === samplerFrame.id)!.params.crush).toBeNull();

    // Single Undo restores sampler crush, second Undo restores texture Movement macro
    state = historyReducer(state, { type: 'UNDO' });
    expect(state.present.frames.find((f) => f.id === textureFrame.id)!.params.mods.lpf).toBeDefined();

    state = historyReducer(state, { type: 'UNDO' });
    expect(state.present.frames.find((f) => f.id === textureFrame.id)!.params.mods.lpf).toEqual(initialMod);
  });
});
