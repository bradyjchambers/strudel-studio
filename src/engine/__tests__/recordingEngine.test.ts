import { describe, expect, it } from 'vitest';
import { createFactoryProjects } from '../../data/factoryProjects';
import {
  createHistoryState,
  historyReducer,
} from '../../state/historyReducer';
import {
  PROJECT_STORAGE_KEY,
  loadStoredProject,
  parseImportedProject,
  type ProjectStorage,
} from '../../storage/projectSchema';
import type { NoteEvent } from '../../input/noteEvents';
import type { StudioProject } from '../../types/studio';
import { compileCellsMini, compileProject, compileVelocityMini } from '../compiler';
import {
  advanceCountInState,
  appendTakeRecord,
  applyRecordedNoteLength,
  applyRecordedNoteOn,
  computeCyclePositionFromEvent,
  computeHeldStepLength,
  computePendingUntilCycle,
  createCountInState,
  createTakeRecord,
  getEarliestPendingUntilCycle,
  hasPendingCells,
  quantizeCycleToStep,
} from '../recordingEngine';
import type { TimingContextSnapshot } from '../strudelRuntime';

function makeBaseProject(): StudioProject {
  const proj = createFactoryProjects()[0];
  return JSON.parse(JSON.stringify(proj)) as StudioProject;
}

describe('recordingEngine', () => {
  describe('computeCyclePositionFromEvent (S1/S2)', () => {
    it('uses getOutputTimestamp primary path without subtracting latencyMs and cancels clockDuration', () => {
      const timing: TimingContextSnapshot = {
        ctxCurrentTime: 10.0,
        perfNow: 5000,
        outputTimestamp: { contextTime: 9.85, performanceTime: 5000 },
        outputLatency: 0.12,
        baseLatency: 0.03,
        schedulerNow: 2.0,
        schedulerCps: 0.5,
        schedulerLatency: 0.1,
        clockDuration: 0.05,
      };
      // eventTimeMs = 5000 -> heardAudioTime = 9.85
      // compensatedAudioTime = 9.85 - 0.1 = 9.75
      // cyclePos = 2.0 + (9.75 - 10.0 + 0.05) * 0.5 = 2.0 - 0.1 = 1.9
      const cyclePos = computeCyclePositionFromEvent(5000, timing, { latencyMs: 150 });
      expect(cyclePos).toBeCloseTo(1.9, 6);
    });

    it('falls back to hwLatencySec when outputTimestamp is unavailable or zero', () => {
      const timing: TimingContextSnapshot = {
        ctxCurrentTime: 10.0,
        perfNow: 5000,
        outputTimestamp: { contextTime: 0, performanceTime: 0 },
        outputLatency: 0.1,
        baseLatency: 0.02,
        schedulerNow: 2.0,
        schedulerCps: 0.5,
        schedulerLatency: 0.1,
        clockDuration: 0.05,
      };
      // renderAtEvent = 10.0, hwLatency = 0.12 -> heardAudioTime = 9.88
      // compensated = 9.78 -> cyclePos = 2.0 + (9.78 - 10.0 + 0.05) * 0.5 = 1.915
      const cyclePos = computeCyclePositionFromEvent(5000, timing, { latencyMs: 150 });
      expect(cyclePos).toBeCloseTo(1.915, 6);
    });

    it('uses manualCalibration latencyMs directly when enabled', () => {
      const timing: TimingContextSnapshot = {
        ctxCurrentTime: 10.0,
        perfNow: 5000,
        outputTimestamp: { contextTime: 9.85, performanceTime: 5000 },
        outputLatency: 0.12,
        baseLatency: 0.03,
        schedulerNow: 2.0,
        schedulerCps: 0.5,
        schedulerLatency: 0.1,
        clockDuration: 0.05,
      };
      // renderAtEvent = 10.0, manual latency = 0.2s -> heard = 9.8
      // compensated = 9.7 -> cyclePos = 2.0 + (9.7 - 10.0 + 0.05) * 0.5 = 1.875
      const cyclePos = computeCyclePositionFromEvent(5000, timing, {
        latencyMs: 200,
        manualCalibration: true,
      });
      expect(cyclePos).toBeCloseTo(1.875, 6);
    });
  });

  describe('quantizeCycleToStep & computePendingUntilCycle', () => {
    it('applies 40% forward rounding and wraps stepIndex/barIndex at loop boundary', () => {
      // 1 bar, 16 steps: stepFrac = 0.59 -> stays on step 3
      const stay = quantizeCycleToStep(3.59 / 16, 1, 16);
      expect(stay.stepIndex).toBe(3);
      expect(stay.barIndex).toBe(0);

      // stepFrac = 0.60 -> rounds forward to step 4
      const forward = quantizeCycleToStep(3.6 / 16, 1, 16);
      expect(forward.stepIndex).toBe(4);
      expect(forward.barIndex).toBe(0);

      // Last step of 2-bar loop (step 31.65) wraps cleanly to bar 0, step 0
      const wrapped = quantizeCycleToStep((31.65 / 32) * 2, 2, 16);
      expect(wrapped.stepIndex).toBe(0);
      expect(wrapped.barIndex).toBe(0);
      expect(wrapped.roundedAbsStep).toBe(32);
    });

    it('computes pendingUntilCycle for near-end-of-cycle and forward-wrap hits', () => {
      // Near end of cycle 3 (step 63 of 4-bar 64-step loop -> targetHitCycle = 3.9375)
      const qEnd = quantizeCycleToStep(3.9375, 4, 16);
      const pEnd = computePendingUntilCycle(qEnd.roundedAbsStep, qEnd.totalSteps, 4, 0.5, 1);
      expect(pEnd).toBeCloseTo(4.4375, 6);

      // Forward-wrap into step 0 of cycle 4 (rawStep = 63.7 -> roundedAbsStep = 64 -> targetHitCycle = 4.0)
      const qWrap = quantizeCycleToStep((63.7 / 64) * 4, 4, 16);
      expect(qWrap.stepIndex).toBe(0);
      expect(qWrap.roundedAbsStep).toBe(64);
      const pWrap = computePendingUntilCycle(qWrap.roundedAbsStep, qWrap.totalSteps, 4, 0.5, 1);
      expect(pWrap).toBeCloseTo(4.5, 6);
    });

    it('scales holdCycles down when effectiveLoopCycles <= 0.35 * cps', () => {
      // 1-bar loop with fast(8) -> effectiveLoopCycles = 0.125, cps = 0.5 -> 0.35*0.5 = 0.175
      const p = computePendingUntilCycle(4, 16, 1, 0.5, 8);
      // targetHitCycle = 0.25, holdCycles = 0.5 * 0.125 = 0.0625
      expect(p).toBeCloseTo(0.3125, 6);
    });
  });

  describe('applyRecordedNoteOn & applyRecordedNoteLength', () => {
    it('respects fillRests, overdub, and replace modes on melodic and drum frames', () => {
      const proj = makeBaseProject();
      const drumFrame = proj.frames[0];
      const bassFrame = proj.frames.find((f) => f.role === 'bass')!;

      // Clear bass step 0 and occupy bass step 1
      bassFrame.cells![0] = { id: bassFrame.cells![0].id, notes: [], length: 1, active: false };
      bassFrame.cells![1] = { id: bassFrame.cells![1].id, notes: ['c2'], length: 1, active: true };

      // fillRests: writes empty step 0, skips occupied step 1
      const r1 = applyRecordedNoteOn(
        proj,
        { frameId: bassFrame.id, stepIndex: 0, notes: ['e2'], velocity: 0.8 },
        'fillRests',
      );
      expect(r1.wrote).toBe(true);
      expect(r1.project.frames.find((f) => f.id === bassFrame.id)!.cells![0].notes).toEqual(['e2']);

      const r2 = applyRecordedNoteOn(
        r1.project,
        { frameId: bassFrame.id, stepIndex: 1, notes: ['g2'], velocity: 0.8 },
        'fillRests',
      );
      expect(r2.wrote).toBe(false);

      // overdub: appends cleanly to melodic stack without duplicates
      const r3 = applyRecordedNoteOn(
        r1.project,
        { frameId: bassFrame.id, stepIndex: 1, notes: ['g2'], velocity: 0.75 },
        'overdub',
      );
      expect(r3.wrote).toBe(true);
      expect(r3.project.frames.find((f) => f.id === bassFrame.id)!.cells![1].notes).toEqual(['c2', 'g2']);

      // replace: first hit clears prior cell; second hit on same cell in same take stacks
      const touched = new Set<string>();
      const r4 = applyRecordedNoteOn(
        r3.project,
        { frameId: bassFrame.id, stepIndex: 1, notes: ['a2'], velocity: 0.9 },
        'replace',
        touched,
      );
      expect(r4.wrote).toBe(true);
      expect(r4.project.frames.find((f) => f.id === bassFrame.id)!.cells![1].notes).toEqual(['a2']);

      const r5 = applyRecordedNoteOn(
        r4.project,
        { frameId: bassFrame.id, stepIndex: 1, notes: ['c3'], velocity: 0.9 },
        'replace',
        touched,
      );
      expect(r5.project.frames.find((f) => f.id === bassFrame.id)!.cells![1].notes).toEqual(['a2', 'c3']);

      // Drum lane hit creates/activates target lane cell
      const lane = drumFrame.lanes![0];
      const r6 = applyRecordedNoteOn(
        r5.project,
        {
          frameId: drumFrame.id,
          laneId: lane.id,
          laneSound: lane.sound,
          stepIndex: 2,
          notes: [lane.sound],
          velocity: 0.8,
        },
        'overdub',
      );
      expect(r6.wrote).toBe(true);
      expect(r6.resolvedLaneId).toBe(lane.id);
    });

    it('computes held note length and clamps to remaining steps in frame', () => {
      expect(computeHeldStepLength(0, 0.25, 1, 16)).toBe(4);
      expect(computeHeldStepLength(0.5, 0.51, 1, 16)).toBe(1);

      const proj = makeBaseProject();
      const bassFrame = proj.frames.find((f) => f.role === 'bass')!;
      const stepCount = bassFrame.cells!.length;
      const lastIdx = stepCount - 2;
      bassFrame.cells![lastIdx] = {
        id: bassFrame.cells![lastIdx].id,
        notes: ['c2'],
        length: 1,
        active: true,
      };
      const updated = applyRecordedNoteLength(proj, {
        frameId: bassFrame.id,
        stepIndex: lastIdx,
        stepLength: 8,
      });
      expect(
        updated.frames.find((f) => f.id === bassFrame.id)!.cells![lastIdx].length,
      ).toBe(2);
    });
  });

  describe('Take history & non-history pending maturation', () => {
    it('commits a multi-note take as a single undoable snapshot and preserves non-history maturation', () => {
      const initial = makeBaseProject();
      const bassFrame = initial.frames.find((f) => f.role === 'bass')!;
      let history = createHistoryState(initial);

      history = historyReducer(history, { type: 'BEGIN_TAKE' });

      const hit1 = applyRecordedNoteOn(
        history.present,
        {
          frameId: bassFrame.id,
          stepIndex: 0,
          notes: ['c2'],
          velocity: 0.8,
          pendingUntilCycle: 0.5,
        },
        'overdub',
      );
      history = historyReducer(history, {
        type: 'UPDATE_LIVE_PROJECT',
        updater: () => hit1.project,
      });

      const hit2 = applyRecordedNoteOn(
        history.present,
        {
          frameId: bassFrame.id,
          stepIndex: 4,
          notes: ['g2'],
          velocity: 0.8,
          pendingUntilCycle: 0.75,
        },
        'overdub',
      );
      history = historyReducer(history, {
        type: 'UPDATE_LIVE_PROJECT',
        updater: () => hit2.project,
      });

      // Past is still empty until COMMIT_TAKE
      expect(history.past).toHaveLength(0);
      expect(hasPendingCells(history.present)).toBe(true);
      expect(getEarliestPendingUntilCycle(history.present)).toBe(0.5);

      // Non-history maturation clears expired pendingUntilCycle without pushing past
      history = historyReducer(history, { type: 'MATURE_PENDING_CELLS', currentCycle: 0.55 });
      expect(history.past).toHaveLength(0);
      expect(getEarliestPendingUntilCycle(history.present)).toBe(0.75);

      // Commit take pushes exactly 1 undo step
      history = historyReducer(history, { type: 'COMMIT_TAKE' });
      expect(history.past).toHaveLength(1);

      // Single UNDO reverts the entire take
      history = historyReducer(history, { type: 'UNDO' });
      expect(history.present).toBe(initial);

      // CLEAR_PENDING_CELLS strips pendingUntilCycle across present, past, and future without changing stacks
      history = historyReducer(history, { type: 'REDO' });
      expect(hasPendingCells(history.present)).toBe(true);
      history = historyReducer(history, { type: 'CLEAR_PENDING_CELLS' });
      expect(hasPendingCells(history.present)).toBe(false);
      expect(history.past).toHaveLength(1);
    });

    it('caps take records at 5 and supports count-in beat progression', () => {
      let takes = [] as ReturnType<typeof createTakeRecord>[];
      for (let i = 1; i <= 7; i++) {
        takes = appendTakeRecord(takes, createTakeRecord('frm_1', i, `tk_${i}`), 5);
      }
      expect(takes).toHaveLength(5);
      expect(takes[0].id).toBe('tk_7');
      expect(takes[4].id).toBe('tk_3');

      let ci = createCountInState(1.2);
      expect(ci.startCycle).toBe(2);
      expect(ci.targetArmCycle).toBe(3);

      const r1 = advanceCountInState(ci, 2.0);
      expect(r1.clicks).toHaveLength(1);
      expect(r1.clicks[0].accent).toBe(true);
      expect(r1.completed).toBe(false);

      const r2 = advanceCountInState(r1.state, 2.75);
      expect(r2.clicks).toHaveLength(3);
      expect(r2.completed).toBe(false);

      const r3 = advanceCountInState(r2.state, 3.0);
      expect(r3.completed).toBe(true);
    });
  });

  describe('S8 .velocity(...) compilation', () => {
    it('omits .velocity() for default velocities and emits aligned .velocity() before .slow()', () => {
      const proj = makeBaseProject();
      const bassFrame = proj.frames.find((f) => f.role === 'bass')!;
      expect(compileVelocityMini(bassFrame.cells!)).toBeNull();

      bassFrame.cells = [
        { id: 'c0', notes: ['c2'], length: 2, active: true, velocity: 0.8 },
        { id: 'c1', notes: [], length: 1, active: false },
        { id: 'c2', notes: ['g2'], length: 1, active: true, velocity: 0.65, pendingUntilCycle: 2.0 },
        { id: 'c3', notes: ['eb2'], length: 1, active: true, velocity: 0.9 },
      ];
      proj.loopBars = 2;

      // Before maturation (cycle 1.0): c2 is pending -> '~' in mini and '1' in velocity
      expect(compileCellsMini(bassFrame.cells, 'notes', 2, false, { currentCycle: 1.0 })).toBe(
        'c2@2 ~ eb2',
      );
      expect(compileVelocityMini(bassFrame.cells, { currentCycle: 1.0 })).toBe('0.8@2 1 0.9');

      // After maturation (cycle 2.0): c2 active
      expect(compileVelocityMini(bassFrame.cells, { currentCycle: 2.0 })).toBe('0.8@2 0.65 0.9');

      for (const f of proj.frames) {
        f.muted = f.id !== bassFrame.id;
      }

      const code = compileProject(proj, { currentCycle: 2.0 });
      const velIdx = code.indexOf('.velocity("0.8@2 0.65 0.9")');
      const slowIdx = code.indexOf('.slow(2)');
      expect(velIdx).toBeGreaterThan(-1);
      expect(slowIdx).toBeGreaterThan(velIdx);
    });
  });

  describe('E2E: 8-loop synthetic NoteEvent test proving zero double-triggers', () => {
    it('records across 8 loops with zero double-triggers and single-step undo', () => {
      const proj = makeBaseProject();
      proj.loopBars = 1;
      proj.bpm = 120; // cps = 0.5
      const bassFrame = proj.frames.find((f) => f.role === 'bass')!;
      // Clear all bass cells (16 steps) for deterministic verification
      bassFrame.pitchInput = 'notes';
      bassFrame.stepsPerBar = 16;
      bassFrame.cells = Array.from({ length: 16 }, (_, i) => ({
        id: `bass_c_${i}`,
        notes: [],
        length: 1,
        active: false,
      }));
      // Mute other frames so compileProject outputs only bassFrame
      for (const f of proj.frames) {
        f.muted = f.id !== bassFrame.id;
      }

      let history = createHistoryState(proj);
      history = historyReducer(history, { type: 'BEGIN_TAKE' });

      // Schedule synthetic NoteEvents across 8 loops (cycles 0..8), including:
      // - Loop 0: step 4 (cycle 0.25)
      // - Loop 1: forward-rounding hit at cycle 1 + 7.7/16 (rounds to step 8)
      // - Loop 2: wrap-around hit at cycle 2 + 15.8/16 (rounds forward into cycle 3.0, step 0!)
      // - Loop 4: overdub on step 4 (cycle 4.25)
      // - Loop 6: step 12 (cycle 6.75)
      const scriptedEvents: { triggerCycle: number; event: NoteEvent; expectedStep: number; note: string }[] = [
        {
          triggerCycle: 0.25,
          event: { kind: 'on', note: 48, velocity: 0.8, timestamp: 1000, source: 'keyboard' },
          expectedStep: 4,
          note: 'c3',
        },
        {
          triggerCycle: 1 + 7.7 / 16,
          event: { kind: 'on', note: 50, velocity: 0.8, timestamp: 2000, source: 'keyboard' },
          expectedStep: 8,
          note: 'd3',
        },
        {
          triggerCycle: 2 + 15.8 / 16,
          event: { kind: 'on', note: 52, velocity: 0.8, timestamp: 3000, source: 'keyboard' },
          expectedStep: 0,
          note: 'e3',
        },
        {
          triggerCycle: 4.25,
          event: { kind: 'on', note: 55, velocity: 0.8, timestamp: 4000, source: 'keyboard' },
          expectedStep: 4,
          note: 'g3',
        },
        {
          triggerCycle: 6.75,
          event: { kind: 'on', note: 57, velocity: 0.8, timestamp: 5000, source: 'keyboard' },
          expectedStep: 12,
          note: 'a3',
        },
      ];

      const recordedChecks: {
        stepIndex: number;
        targetHitCycle: number;
        nextPassCycle: number;
        pendingUntilCycle: number;
        seenOnCurrentPass: boolean;
        seenOnNextPass: boolean;
      }[] = [];

      const firedIndices = new Set<number>();
      const totalTicks = 8 * 64; // 64 ticks per loop across 8 loops

      for (let tick = 0; tick <= totalTicks; tick++) {
        const cycleNow = tick / 64;

        // 1. rAF maturation check (unquantized cycleNow)
        const earliest = getEarliestPendingUntilCycle(history.present);
        if (earliest !== null && cycleNow >= earliest) {
          history = historyReducer(history, {
            type: 'MATURE_PENDING_CELLS',
            currentCycle: cycleNow,
          });
        }

        // 2. Fire any scripted NoteEvents at or before cycleNow
        scriptedEvents.forEach((item, idx) => {
          if (firedIndices.has(idx) || cycleNow < item.triggerCycle) return;
          firedIndices.add(idx);

          const timing: TimingContextSnapshot = {
            ctxCurrentTime: 10.0,
            perfNow: item.event.timestamp,
            outputTimestamp: { contextTime: 9.85, performanceTime: item.event.timestamp },
            outputLatency: 0,
            baseLatency: 0,
            schedulerNow: item.triggerCycle,
            schedulerCps: 0.5,
            schedulerLatency: 0.1,
            clockDuration: 0.05,
          };
          // Adjust schedulerNow so computeCyclePositionFromEvent returns item.triggerCycle
          const rawPos = computeCyclePositionFromEvent(item.event.timestamp, timing);
          const calibratedTiming: TimingContextSnapshot = {
            ...timing,
            schedulerNow: item.triggerCycle + (item.triggerCycle - rawPos),
          };
          const cyclePos = computeCyclePositionFromEvent(item.event.timestamp, calibratedTiming);
          const q = quantizeCycleToStep(cyclePos, 1, 16);
          expect(q.stepIndex).toBe(item.expectedStep);

          const pendingUntilCycle = computePendingUntilCycle(
            q.roundedAbsStep,
            q.totalSteps,
            1,
            0.5,
            1,
          );
          const targetHitCycle = (q.roundedAbsStep / q.totalSteps) * 1;
          const res = applyRecordedNoteOn(
            history.present,
            {
              frameId: bassFrame.id,
              stepIndex: q.stepIndex,
              notes: [item.note],
              velocity: item.event.velocity,
              pendingUntilCycle,
            },
            'overdub',
          );
          expect(res.wrote).toBe(true);
          history = historyReducer(history, {
            type: 'UPDATE_LIVE_PROJECT',
            updater: () => res.project,
          });

          recordedChecks.push({
            stepIndex: q.stepIndex,
            targetHitCycle,
            nextPassCycle: targetHitCycle + 1,
            pendingUntilCycle,
            seenOnCurrentPass: false,
            seenOnNextPass: false,
          });
        });

        // 3. Simulate Cyclist lookahead query (0.1s * 0.5 cps = 0.05 cycles ahead)
        const queryCycle = cycleNow + 0.05;
        const compiled = compileProject(history.present, { currentCycle: queryCycle });
        const miniMatch = /note\("([^"]+)"\)/.exec(compiled);
        const tokens = miniMatch ? miniMatch[1].split(' ') : Array(16).fill('~');

        for (const check of recordedChecks) {
          // Immediately after commit (while queryCycle < pendingUntilCycle), the cell MUST be '~'
          if (queryCycle >= check.targetHitCycle && queryCycle < check.pendingUntilCycle) {
            if (tokens[check.stepIndex] !== '~' && check.stepIndex !== 4) {
              // Note: step 4 is overdubbed in loop 4 after already being active from loop 0
              check.seenOnCurrentPass = true;
            }
          }
          // On the next pass (>= nextPassCycle), the cell MUST be active (not '~')
          if (Math.abs(cycleNow - check.nextPassCycle) < 1 / 64) {
            if (tokens[check.stepIndex] !== '~') {
              check.seenOnNextPass = true;
            }
          }
        }
      }

      expect(recordedChecks).toHaveLength(5);
      for (const check of recordedChecks) {
        expect(check.seenOnCurrentPass).toBe(false);
        expect(check.seenOnNextPass).toBe(true);
      }

      // Commit 8-loop take -> exactly 1 undo step
      history = historyReducer(history, { type: 'COMMIT_TAKE' });
      expect(history.past).toHaveLength(1);
      expect(hasPendingCells(history.present)).toBe(false);

      // Single undo restores clean initial state
      history = historyReducer(history, { type: 'UNDO' });
      expect(history.present).toBe(proj);
    });
  });

  describe('Carbon High review regression tests', () => {
    it('finalizes active take chronologically and re-anchors takeBaseline on mid-take PROJECT_ACTION', () => {
      const initial = makeBaseProject();
      const bassFrame = initial.frames.find((f) => f.role === 'bass')!;
      bassFrame.cells![0] = { id: bassFrame.cells![0].id, notes: [], length: 1, active: false };
      bassFrame.cells![1] = { id: bassFrame.cells![1].id, notes: [], length: 1, active: false };
      let history = createHistoryState(initial);

      history = historyReducer(history, { type: 'BEGIN_TAKE' });
      history = historyReducer(history, {
        type: 'UPDATE_LIVE_PROJECT',
        updater: (p) =>
          applyRecordedNoteOn(
            p,
            { frameId: bassFrame.id, stepIndex: 0, notes: ['c3'], velocity: 0.8 },
            'overdub',
          ).project,
      });

      // No-op PROJECT_ACTION must preserve active takeBaseline untouched
      const beforeNoop = history;
      history = historyReducer(history, {
        type: 'PROJECT_ACTION',
        action: { type: 'SET_BPM', bpm: initial.bpm },
        timestamp: 900,
      });
      expect(history).toBe(beforeNoop);

      // Mid-take PROJECT_ACTION finalizes pre-edit take AND re-anchors takeBaseline to post-edit state
      history = historyReducer(history, {
        type: 'PROJECT_ACTION',
        action: { type: 'SET_BPM', bpm: 142 },
        timestamp: 1000,
      });

      expect(history.takeBaseline).toBe(history.present);
      expect(history.past).toHaveLength(2);
      expect(history.past[0]).toBe(initial);
      expect(history.past[1].bpm).toBe(initial.bpm);
      expect(
        history.past[1].frames.find((f) => f.id === bassFrame.id)!.cells![0].notes,
      ).toEqual(['c3']);
      expect(history.present.bpm).toBe(142);

      // Post-edit hit while still Armed
      history = historyReducer(history, {
        type: 'UPDATE_LIVE_PROJECT',
        updater: (p) =>
          applyRecordedNoteOn(
            p,
            { frameId: bassFrame.id, stepIndex: 1, notes: ['d3'], velocity: 0.8 },
            'overdub',
          ).project,
      });

      // Commit post-edit take segment
      history = historyReducer(history, { type: 'COMMIT_TAKE' });
      expect(history.takeBaseline).toBeUndefined();
      expect(history.past).toHaveLength(3);

      // Undo #1: reverts only post-edit hit (d3), keeping BPM=142 and c3
      history = historyReducer(history, { type: 'UNDO' });
      expect(history.present.bpm).toBe(142);
      expect(
        history.present.frames.find((f) => f.id === bassFrame.id)!.cells![0].notes,
      ).toEqual(['c3']);
      expect(
        history.present.frames.find((f) => f.id === bassFrame.id)!.cells![1].notes,
      ).toEqual([]);

      // Undo #2: reverts BPM=142 back to initial.bpm, keeping c3
      history = historyReducer(history, { type: 'UNDO' });
      expect(history.present.bpm).toBe(initial.bpm);
      expect(
        history.present.frames.find((f) => f.id === bassFrame.id)!.cells![0].notes,
      ).toEqual(['c3']);

      // Undo #3: reverts pre-edit hit (c3) back to initial
      history = historyReducer(history, { type: 'UNDO' });
      expect(history.present).toBe(initial);
    });

    it('does not leak stale altValues/subdiv/probability/variant in fillRests or overdub', () => {
      const proj = makeBaseProject();
      const bassFrame = proj.frames.find((f) => f.role === 'bass')!;
      bassFrame.cells![0] = {
        id: 'c_stale',
        notes: [],
        length: 4,
        active: false,
        altValues: ['c2', 'g2'],
        subdiv: 3,
        probability: 0.4,
        variant: 2,
      };

      const resFill = applyRecordedNoteOn(
        proj,
        { frameId: bassFrame.id, stepIndex: 0, notes: ['e2'], velocity: 0.85 },
        'fillRests',
      );
      expect(resFill.wrote).toBe(true);
      const writtenFill = resFill.project.frames.find((f) => f.id === bassFrame.id)!.cells![0];
      expect(writtenFill.altValues).toBeUndefined();
      expect(writtenFill.subdiv).toBeUndefined();
      expect(writtenFill.probability).toBeUndefined();
      expect(writtenFill.variant).toBeUndefined();
      expect(writtenFill.length).toBe(1);

      // Overdub stacking onto an active melodic cell with altValues drops altValues so stacked notes compile
      bassFrame.cells![1] = {
        id: 'c_active_alt',
        notes: ['c2'],
        length: 1,
        active: true,
        altValues: ['c2', 'g2'],
      };
      const resOverdub = applyRecordedNoteOn(
        proj,
        { frameId: bassFrame.id, stepIndex: 1, notes: ['e2'], velocity: 0.8 },
        'overdub',
      );
      const writtenOverdub = resOverdub.project.frames.find((f) => f.id === bassFrame.id)!.cells![1];
      expect(writtenOverdub.notes).toEqual(['c2', 'e2']);
      expect(writtenOverdub.altValues).toBeUndefined();
    });

    it('never shrinks an existing longer cell when applying held-note length on overdub', () => {
      const proj = makeBaseProject();
      const bassFrame = proj.frames.find((f) => f.role === 'bass')!;
      bassFrame.cells![0] = {
        id: 'c_long',
        notes: ['c2'],
        length: 4,
        active: true,
      };

      const updated = applyRecordedNoteLength(proj, {
        frameId: bassFrame.id,
        stepIndex: 0,
        stepLength: 2,
      });
      expect(updated.frames.find((f) => f.id === bassFrame.id)!.cells![0].length).toBe(4);
    });

    it('strips stale pendingUntilCycle in loadStoredProject and parseImportedProject', () => {
      const proj = makeBaseProject();
      const bassFrame = proj.frames.find((f) => f.role === 'bass')!;
      bassFrame.cells![0] = {
        ...bassFrame.cells![0],
        notes: ['c2'],
        active: true,
        pendingUntilCycle: 999,
      };
      const drumFrame = proj.frames[0];
      drumFrame.lanes![0].cells[0] = {
        ...drumFrame.lanes![0].cells[0],
        notes: ['bd'],
        active: true,
        pendingUntilCycle: 888,
      };

      const rawJson = JSON.stringify(proj);
      const imported = parseImportedProject(rawJson);
      expect(imported.ok).toBe(true);
      if (imported.ok) {
        expect(hasPendingCells(imported.project)).toBe(false);
      }

      const map = new Map<string, string>([[PROJECT_STORAGE_KEY, rawJson]]);
      const storage: ProjectStorage = {
        getItem: (k) => map.get(k) ?? null,
        setItem: (k, v) => {
          map.set(k, v);
        },
        removeItem: (k) => {
          map.delete(k);
        },
      };
      const loaded = loadStoredProject(makeBaseProject(), storage);
      expect(hasPendingCells(loaded)).toBe(false);
    });
  });
});
