import { describe, expect, it } from 'vitest';
import { createFactoryProjects } from '../../data/factoryProjects';
import { buildStarterFrame } from '../../data/roleCatalog';
import { DRUM_HITS } from '../../data/soundCatalog';
import {
  canUndo,
  createHistoryState,
  historyReducer,
} from '../../state/historyReducer';
import type { Frame, StudioProject } from '../../types/studio';
import { compileProject } from '../compiler';
import { makeCell, makeEmptyCell, makeLane } from '../frameHelpers';
import { expandChordSymbol } from '../musicTheory';
import { buildSoundIndex } from '../soundIndex';
import {
  TRIAL_CHORD_QUALITIES,
  TRIAL_STEP_THROTTLE_MS,
  applyTrialCandidateToCell,
  applyTrialOverlay,
  buildTrialAuditionOptions,
  createTrialState,
  findNextEmptySlot,
  shouldThrottleTrialStep,
  stepTrialCandidate,
} from '../trialEngine';

function makeProjectWithFrame(frame: Frame, root = 'C', scale = 'minor'): StudioProject {
  const base = createFactoryProjects()[0];
  return {
    ...base,
    key: { root, scale },
    frames: [frame],
  };
}

describe('trialEngine', () => {
  describe('drums / percussion axes', () => {
    it('cycles DRUM_HITS on left/right and sample variant :0..:15 on up/down', () => {
      const frame = buildStarterFrame('drums', 0, 1, '1/16', { root: 'C', scale: 'minor' });
      const secondLane = frame.lanes![1]; // cp
      const emptyCell = secondLane.cells.find((c) => !c.active && c.notes.length === 0)!;

      let trial = createTrialState(
        { frame, projectKey: { root: 'C', scale: 'minor' } },
        { cellId: emptyCell.id, laneId: secondLane.id },
      )!;
      expect(trial).not.toBeNull();
      expect(trial.axisKind).toBe('drums');
      expect(trial.candidate.notes).toEqual(['cp']);
      expect(trial.candidate.variant).toBeUndefined();

      // Right cycles to next DRUM_HITS entry ('hh')
      const cpIdx = DRUM_HITS.findIndex((h) => h.id === 'cp');
      trial = stepTrialCandidate(trial, 'right', {
        frame,
        projectKey: { root: 'C', scale: 'minor' },
      });
      expect(trial.candidate.notes).toEqual([DRUM_HITS[(cpIdx + 1) % DRUM_HITS.length].id]);

      // Left cycles back to 'cp', and another left goes to 'sd'
      trial = stepTrialCandidate(trial, 'left', {
        frame,
        projectKey: { root: 'C', scale: 'minor' },
      });
      expect(trial.candidate.notes).toEqual(['cp']);

      // Up increments variant :1 .. :15 and clamps at 15
      trial = stepTrialCandidate(trial, 'up', {
        frame,
        projectKey: { root: 'C', scale: 'minor' },
      });
      expect(trial.candidate.variant).toBe(1);
      expect(trial.candidate.label).toBe('cp:1');

      for (let i = 0; i < 20; i += 1) {
        trial = stepTrialCandidate(trial, 'up', {
          frame,
          projectKey: { root: 'C', scale: 'minor' },
        });
      }
      expect(trial.candidate.variant).toBe(15);

      // Down clamps at 0 (no variant field)
      for (let i = 0; i < 20; i += 1) {
        trial = stepTrialCandidate(trial, 'down', {
          frame,
          projectKey: { root: 'C', scale: 'minor' },
        });
      }
      expect(trial.candidate.variant).toBeUndefined();
      expect(trial.candidate.label).toBe('cp');
    });
  });

  describe('melodic notes axes (effective key vs chromatic Free)', () => {
    it('steps in effective key order when following or custom key and changes octave on up/down', () => {
      const bass = buildStarterFrame('bass', 0, 1, '1/16', { root: 'C', scale: 'minor' });
      bass.pitchInput = 'notes';
      bass.key = { mode: 'follow' };
      bass.octave = 2;
      const emptyCell = bass.cells!.find((c) => !c.active && c.notes.length === 0)!;

      let trial = createTrialState(
        { frame: bass, projectKey: { root: 'C', scale: 'minor' } },
        { cellId: emptyCell.id },
      )!;
      expect(trial.axisKind).toBe('notes');
      expect(trial.candidate.notes).toEqual(['c2']);

      // C minor scale: c2 -> d2 -> eb2 -> f2 -> g2 -> ab2 -> bb2
      const expectedNotes = ['c2', 'd2', 'eb2', 'f2', 'g2', 'ab2', 'bb2'];
      for (let i = 1; i < expectedNotes.length; i += 1) {
        trial = stepTrialCandidate(trial, 'right', {
          frame: bass,
          projectKey: { root: 'C', scale: 'minor' },
        });
        expect(trial.candidate.notes).toEqual([expectedNotes[i]]);
      }

      // Octave up from 2 -> 3
      trial = stepTrialCandidate(trial, 'up', {
        frame: bass,
        projectKey: { root: 'C', scale: 'minor' },
      });
      expect(trial.candidate.notes).toEqual(['bb3']);

      // Left wraps from bb3 -> ab3
      trial = stepTrialCandidate(trial, 'left', {
        frame: bass,
        projectKey: { root: 'C', scale: 'minor' },
      });
      expect(trial.candidate.notes).toEqual(['ab3']);

      // Octave down clamps at 1
      for (let i = 0; i < 6; i += 1) {
        trial = stepTrialCandidate(trial, 'down', {
          frame: bass,
          projectKey: { root: 'C', scale: 'minor' },
        });
      }
      expect(trial.candidate.notes).toEqual(['ab1']);
    });

    it('steps chromatically when frame key mode is Free', () => {
      const bass = buildStarterFrame('bass', 0, 1, '1/16', { root: 'C', scale: 'minor' });
      bass.pitchInput = 'notes';
      bass.key = { mode: 'free' };
      bass.octave = 3;
      const emptyCell = bass.cells!.find((c) => !c.active && c.notes.length === 0)!;

      let trial = createTrialState(
        { frame: bass, projectKey: { root: 'C', scale: 'minor' } },
        { cellId: emptyCell.id },
      )!;
      expect(trial.candidate.notes).toEqual(['c3']);
      expect(trial.candidate.subLabel).toBe('Chromatic (Free)');

      const chromatic: string[] = [];
      for (let i = 0; i < 12; i += 1) {
        chromatic.push(trial.candidate.notes[0]);
        trial = stepTrialCandidate(trial, 'right', {
          frame: bass,
          projectKey: { root: 'C', scale: 'minor' },
        });
      }
      expect(chromatic).toEqual([
        'c3', 'db3', 'd3', 'eb3', 'e3', 'f3', 'gb3', 'g3', 'ab3', 'a3', 'bb3', 'b3',
      ]);
      // Wraps cleanly back to c3
      expect(trial.candidate.notes).toEqual(['c3']);
    });
  });

  describe('melodic degrees axes', () => {
    it('cycles scale degrees 0..7 on left/right and shifts octave on up/down', () => {
      const lead = buildStarterFrame('lead', 0, 1, '1/16', { root: 'C', scale: 'minor' });
      lead.octave = 4;
      const emptyCell = lead.cells!.find((c) => !c.active && c.notes.length === 0)!;

      let trial = createTrialState(
        { frame: lead, projectKey: { root: 'C', scale: 'minor' } },
        { cellId: emptyCell.id },
      )!;
      expect(trial.axisKind).toBe('degrees');
      expect(trial.candidate.notes).toEqual(['0']);

      for (let deg = 1; deg <= 7; deg += 1) {
        trial = stepTrialCandidate(trial, 'right', {
          frame: lead,
          projectKey: { root: 'C', scale: 'minor' },
        });
        expect(trial.candidate.notes).toEqual([String(deg)]);
      }

      // Wrap 7 -> 0
      trial = stepTrialCandidate(trial, 'right', {
        frame: lead,
        projectKey: { root: 'C', scale: 'minor' },
      });
      expect(trial.candidate.notes).toEqual(['0']);

      // Up shifts octave from 4 -> 5 (+7 scale steps in 7-note scale)
      trial = stepTrialCandidate(trial, 'up', {
        frame: lead,
        projectKey: { root: 'C', scale: 'minor' },
      });
      expect(trial.candidate.notes).toEqual(['7']);
      expect(trial.candidate.audition.note).toBe('c5');

      // Down twice shifts octave 5 -> 4 -> 3 (-7 steps relative to base octave 4)
      trial = stepTrialCandidate(trial, 'down', {
        frame: lead,
        projectKey: { root: 'C', scale: 'minor' },
      });
      trial = stepTrialCandidate(trial, 'down', {
        frame: lead,
        projectKey: { root: 'C', scale: 'minor' },
      });
      expect(trial.candidate.notes).toEqual(['-7']);
      expect(trial.candidate.audition.note).toBe('c3');
    });
  });

  describe('chords / pad / arp axes', () => {
    it('cycles diatonic chords I..vii° and qualities triad / 7th / sus / 9th for chords, pad, and arp', () => {
      for (const role of ['chords', 'pad', 'arp'] as const) {
        const frame = buildStarterFrame(role, 0, 1, '1/16', { root: 'C', scale: 'minor' });
        frame.cells = [makeEmptyCell(), ...(frame.cells ?? []).slice(1)];
        const emptyCell = frame.cells[0];

        let trial = createTrialState(
          { frame, projectKey: { root: 'C', scale: 'minor' } },
          { cellId: emptyCell.id },
        )!;
        expect(trial.axisKind).toBe('chords');
        expect(trial.candidate.notes).toEqual(['Cm']);

        // Cycle qualities on degree I (Cm -> Cm7 -> Csus4 -> Cm9 -> Cm)
        const qualitiesSeen: string[] = [];
        for (let q = 0; q < TRIAL_CHORD_QUALITIES.length; q += 1) {
          const sym = trial.candidate.notes[0];
          qualitiesSeen.push(sym);
          expect(expandChordSymbol(sym, 3)).toMatch(/^\[.+\]$/);
          trial = stepTrialCandidate(trial, 'up', {
            frame,
            projectKey: { root: 'C', scale: 'minor' },
          });
        }
        expect(qualitiesSeen).toEqual(['Cm', 'Cm7', 'Csus4', 'Cm9']);
        expect(trial.candidate.notes).toEqual(['Cm']);

        // Cycle all 7 diatonic chords in C minor
        const diatonicTriads: string[] = [];
        for (let deg = 0; deg < 7; deg += 1) {
          diatonicTriads.push(trial.candidate.notes[0]);
          trial = stepTrialCandidate(trial, 'right', {
            frame,
            projectKey: { root: 'C', scale: 'minor' },
          });
        }
        expect(diatonicTriads).toEqual(['Cm', 'Ddim', 'Eb', 'Fm', 'Gm', 'Ab', 'Bb']);

        // Switch to 7th quality and check degree ii° (half-diminished Dm7b5) and degree III (Ebmaj7)
        trial = stepTrialCandidate(trial, 'up', {
          frame,
          projectKey: { root: 'C', scale: 'minor' },
        });
        expect(trial.candidate.notes).toEqual(['Cm7']);
        trial = stepTrialCandidate(trial, 'right', {
          frame,
          projectKey: { root: 'C', scale: 'minor' },
        });
        expect(trial.candidate.notes).toEqual(['Dm7b5']);
        trial = stepTrialCandidate(trial, 'right', {
          frame,
          projectKey: { root: 'C', scale: 'minor' },
        });
        expect(trial.candidate.notes).toEqual(['Ebmaj7']);
      }
    });
  });

  describe('sampler axes', () => {
    it('cycles slice index 0..15 on left/right and source sample from soundIndex on up/down', () => {
      const soundIndex = buildSoundIndex({ sampleStatus: 'idle' });
      const sampler = buildStarterFrame('sampler', 0, 1, '1/16', { root: 'C', scale: 'minor' });
      const emptyCell = sampler.cells!.find((c) => !c.active && c.notes.length === 0)!;

      let trial = createTrialState(
        { frame: sampler, projectKey: { root: 'C', scale: 'minor' }, soundIndex },
        { cellId: emptyCell.id },
      )!;
      expect(trial.axisKind).toBe('sampler');
      expect(trial.candidate.notes).toEqual(['amen']);
      expect(trial.candidate.variant).toBeUndefined();
      expect(trial.candidate.audition.sliceIndex).toBe(0);

      // Right steps slice 0 -> 1 -> ... -> 15 -> 0
      trial = stepTrialCandidate(trial, 'right', {
        frame: sampler,
        projectKey: { root: 'C', scale: 'minor' },
        soundIndex,
      });
      expect(trial.candidate.variant).toBe(1);
      expect(trial.candidate.audition.sliceIndex).toBe(1);
      expect(trial.candidate.label).toBe('amen:1');

      trial = stepTrialCandidate(trial, 'left', {
        frame: sampler,
        projectKey: { root: 'C', scale: 'minor' },
        soundIndex,
      });
      trial = stepTrialCandidate(trial, 'left', {
        frame: sampler,
        projectKey: { root: 'C', scale: 'minor' },
        soundIndex,
      });
      expect(trial.candidate.variant).toBe(15);

      // Up changes source sample from soundIndex
      const firstSample = trial.candidate.notes[0];
      trial = stepTrialCandidate(trial, 'up', {
        frame: sampler,
        projectKey: { root: 'C', scale: 'minor' },
        soundIndex,
      });
      expect(trial.candidate.notes[0]).not.toBe(firstSample);
      expect(buildTrialAuditionOptions(sampler, trial)).toMatchObject({
        sound: trial.candidate.notes[0],
        sliceIndex: 15,
        sliceCount: 16,
      });
    });
  });

  describe('findNextEmptySlot', () => {
    it('finds the next empty slot after playhead, wraps around, and falls back when stopped', () => {
      const cells = [
        makeCell(['c3']),
        makeEmptyCell(), // idx 1
        makeCell(['eb3']),
        makeEmptyCell(), // idx 3
        makeEmptyCell(), // idx 4
      ];
      const frame = buildStarterFrame('bass', 0);
      frame.cells = cells;

      expect(findNextEmptySlot(frame, { playheadStep: 1 })).toEqual({
        frameId: frame.id,
        cellId: cells[3].id,
        stepIndex: 3,
      });
      // Wraps past end back to idx 1
      expect(findNextEmptySlot(frame, { playheadStep: 4 })).toEqual({
        frameId: frame.id,
        cellId: cells[1].id,
        stepIndex: 1,
      });
      // Stopped playhead (-1) picks first empty slot
      expect(findNextEmptySlot(frame, { playheadStep: -1 })).toEqual({
        frameId: frame.id,
        cellId: cells[1].id,
        stepIndex: 1,
      });
    });

    it('finds empty slots in lane frames and returns null when full or custom', () => {
      const laneA = makeLane('bd', [makeCell(['bd']), makeCell(['bd'])]);
      const laneB = makeLane('hh', [makeCell(['hh']), makeEmptyCell()]);
      const drums = buildStarterFrame('drums', 0);
      drums.lanes = [laneA, laneB];

      expect(findNextEmptySlot(drums, { laneId: laneA.id })).toBeNull();
      expect(
        findNextEmptySlot(drums, { laneId: laneA.id, fallbackOtherLanes: true }),
      ).toEqual({
        frameId: drums.id,
        laneId: laneB.id,
        cellId: laneB.cells[1].id,
        stepIndex: 1,
      });

      const custom = buildStarterFrame('custom', 0);
      expect(findNextEmptySlot(custom)).toBeNull();
    });
  });

  describe('applyTrialOverlay, throttle, and commit/cancel lifecycle', () => {
    it('overlays candidate onto cloned project without mutating input and compiles live', () => {
      const bass = buildStarterFrame('bass', 0, 1, '1/16', { root: 'C', scale: 'minor' });
      bass.pitchInput = 'notes';
      bass.octave = 2;
      const emptyCell = bass.cells!.find((c) => !c.active && c.notes.length === 0)!;
      const project = makeProjectWithFrame(bass);
      const beforeSnapshot = JSON.stringify(project);

      let trial = createTrialState(
        { frame: bass, projectKey: project.key },
        { cellId: emptyCell.id },
      )!;
      trial = stepTrialCandidate(trial, 'right', { frame: bass, projectKey: project.key }); // d2

      const overlaid = applyTrialOverlay(project, trial);
      expect(overlaid).not.toBe(project);
      expect(JSON.stringify(project)).toBe(beforeSnapshot);
      expect(emptyCell.active).toBe(false);
      expect(emptyCell.notes).toEqual([]);

      const overlaidCell = overlaid.frames[0].cells!.find((c) => c.id === emptyCell.id)!;
      expect(overlaidCell.active).toBe(true);
      expect(overlaidCell.notes).toEqual(['d2']);

      const compiledBase = compileProject(project);
      const compiledOverlay = compileProject(overlaid);
      expect(compiledOverlay).not.toBe(compiledBase);
      expect(compiledOverlay).toContain('d2');

      expect(applyTrialOverlay(project, null)).toBe(project);
    });

    it('throttles candidate steps at 250 ms', () => {
      expect(TRIAL_STEP_THROTTLE_MS).toBe(250);
      expect(shouldThrottleTrialStep(null, 1000)).toBe(false);
      expect(shouldThrottleTrialStep(1000, 1100)).toBe(true);
      expect(shouldThrottleTrialStep(1000, 1249)).toBe(true);
      expect(shouldThrottleTrialStep(1000, 1250)).toBe(false);
    });

    it('commits as one undoable UPDATE_CELL action and cancels without polluting history', () => {
      const chords = buildStarterFrame('chords', 0, 1, '1/16', { root: 'C', scale: 'minor' });
      const emptyCell = chords.cells!.find((c) => !c.active && c.notes.length === 0)!;
      const project = makeProjectWithFrame(chords);
      const history0 = createHistoryState(project);

      // Step through several candidates & overlay repeatedly — history stays clean
      let trial = createTrialState(
        { frame: chords, projectKey: project.key },
        { cellId: emptyCell.id },
      )!;
      trial = stepTrialCandidate(trial, 'right', { frame: chords, projectKey: project.key });
      trial = stepTrialCandidate(trial, 'up', { frame: chords, projectKey: project.key });
      applyTrialOverlay(history0.present, trial);
      expect(canUndo(history0)).toBe(false);
      expect(history0.present).toBe(project);

      // Commit with a single UPDATE_CELL action -> 1 undoable checkpoint
      const historyCommitted = historyReducer(history0, {
        type: 'PROJECT_ACTION',
        action: {
          type: 'UPDATE_CELL',
          frameId: trial.frameId,
          cellId: trial.cellId,
          laneId: trial.laneId,
          updater: (cell) => applyTrialCandidateToCell(cell, trial),
        },
      });
      expect(historyCommitted.past).toHaveLength(1);
      const committedCell = historyCommitted.present.frames[0].cells!.find(
        (c) => c.id === emptyCell.id,
      )!;
      expect(committedCell.active).toBe(true);
      expect(committedCell.notes).toEqual(['Dm7b5']);

      // Undo restores exact empty cell
      const historyUndone = historyReducer(historyCommitted, { type: 'UNDO' });
      const restoredCell = historyUndone.present.frames[0].cells!.find(
        (c) => c.id === emptyCell.id,
      )!;
      expect(restoredCell.active).toBe(false);
      expect(restoredCell.notes).toEqual([]);
    });
  });
});
