import { describe, expect, it } from 'vitest';
import { MAX_STEPS_PER_FRAME, type Cell, type ProjectKey, type V3Role } from '../../types/studio';
import {
  ALL_V3_ROLES,
  GRID_RESOLUTIONS,
  LOOP_BAR_OPTIONS,
  ROLE_IDS,
  defaultKeyModeForRole,
  defaultPitchInputForRole,
  getEffectiveStepsPerBar,
  getTargetCellCount,
  isLaneRole,
  makeCell,
  makeEmptyCell,
  makeLane,
  normalizeStrudelOutput,
  resizeCellsToCount,
  resolveEffectiveKey,
  stepsPerBarForGrid,
} from '../frameHelpers';

describe('frameHelpers', () => {
  it('exports expected role, loop bar, and grid constants', () => {
    expect(ROLE_IDS).toEqual([
      'drums',
      'percussion',
      'bass',
      'lead',
      'chords',
      'pad',
      'arp',
      'sampler',
      'texture',
    ]);
    expect(ALL_V3_ROLES).toEqual([...ROLE_IDS, 'custom']);
    expect(LOOP_BAR_OPTIONS).toEqual([1, 2, 4, 8]);
    expect(GRID_RESOLUTIONS).toEqual(['1/4', '1/8', '1/16', '1/8T', '1/16T']);
    expect(MAX_STEPS_PER_FRAME).toBe(256);
  });

  it('identifies lane roles correctly', () => {
    expect(isLaneRole('drums')).toBe(true);
    expect(isLaneRole('percussion')).toBe(true);
    const nonLaneRoles: V3Role[] = ['bass', 'lead', 'chords', 'pad', 'arp', 'sampler', 'texture', 'custom'];
    for (const role of nonLaneRoles) {
      expect(isLaneRole(role)).toBe(false);
    }
  });

  it('returns default pitch input and key mode per role', () => {
    expect(defaultPitchInputForRole('bass')).toBe('notes');
    expect(defaultPitchInputForRole('lead')).toBe('degrees');
    expect(defaultPitchInputForRole('chords')).toBe('chords');
    expect(defaultPitchInputForRole('pad')).toBe('chords');
    expect(defaultPitchInputForRole('arp')).toBe('chords');
    expect(defaultPitchInputForRole('drums')).toBe('none');
    expect(defaultPitchInputForRole('percussion')).toBe('none');
    expect(defaultPitchInputForRole('sampler')).toBe('none');
    expect(defaultPitchInputForRole('texture')).toBe('none');
    expect(defaultPitchInputForRole('custom')).toBe('none');

    expect(defaultKeyModeForRole('bass')).toBe('follow');
    expect(defaultKeyModeForRole('lead')).toBe('follow');
    expect(defaultKeyModeForRole('chords')).toBe('follow');
    expect(defaultKeyModeForRole('pad')).toBe('follow');
    expect(defaultKeyModeForRole('arp')).toBe('follow');
    expect(defaultKeyModeForRole('drums')).toBe('free');
    expect(defaultKeyModeForRole('percussion')).toBe('free');
    expect(defaultKeyModeForRole('sampler')).toBe('free');
    expect(defaultKeyModeForRole('texture')).toBe('free');
    expect(defaultKeyModeForRole('custom')).toBe('free');
  });

  it('computes steps per bar for all grid resolutions and frame overrides', () => {
    expect(stepsPerBarForGrid('1/4')).toBe(4);
    expect(stepsPerBarForGrid('1/8')).toBe(8);
    expect(stepsPerBarForGrid('1/8T')).toBe(12);
    expect(stepsPerBarForGrid('1/16')).toBe(16);
    expect(stepsPerBarForGrid('1/16T')).toBe(24);

    expect(getEffectiveStepsPerBar({}, '1/16')).toBe(16);
    expect(getEffectiveStepsPerBar({ stepsPerBar: 7 }, '1/16')).toBe(7);
    expect(getEffectiveStepsPerBar({ stepsPerBar: 12.6 }, '1/16')).toBe(13);
    expect(getEffectiveStepsPerBar({ stepsPerBar: 400 }, '1/16')).toBe(256);
    expect(getEffectiveStepsPerBar({ stepsPerBar: 0 }, '1/8')).toBe(8);
    expect(getEffectiveStepsPerBar({ stepsPerBar: -3 }, '1/8')).toBe(8);
    expect(getEffectiveStepsPerBar({ stepsPerBar: Number.NaN }, '1/8')).toBe(8);
  });

  it('computes target cell count and caps at MAX_STEPS_PER_FRAME (256)', () => {
    expect(getTargetCellCount({}, 1, '1/16')).toBe(16);
    expect(getTargetCellCount({}, 4, '1/16')).toBe(64);
    expect(getTargetCellCount({}, 8, '1/16T')).toBe(192);
    expect(getTargetCellCount({ stepsPerBar: 5 }, 4, '1/16')).toBe(20);
    expect(getTargetCellCount({ stepsPerBar: 48 }, 8, '1/16')).toBe(256);
    expect(getTargetCellCount({ stepsPerBar: 300 }, 2, '1/16')).toBe(256);
  });

  it('resolves effective key for follow, custom, and free modes', () => {
    const projectKey: ProjectKey = { root: 'F#', scale: 'minor' };

    const followed = resolveEffectiveKey({ mode: 'follow', root: 'C', scale: 'major' }, projectKey);
    expect(followed).toEqual({ root: 'F#', scale: 'minor' });
    expect(followed).not.toBe(projectKey);

    expect(resolveEffectiveKey({ mode: 'custom', root: 'D', scale: 'dorian' }, projectKey)).toEqual({
      root: 'D',
      scale: 'dorian',
    });
    expect(resolveEffectiveKey({ mode: 'custom', root: 'G' }, projectKey)).toEqual({
      root: 'G',
      scale: 'minor',
    });
    expect(resolveEffectiveKey({ mode: 'custom' }, projectKey)).toEqual({
      root: 'F#',
      scale: 'minor',
    });

    expect(resolveEffectiveKey({ mode: 'free', root: 'C', scale: 'major' }, projectKey)).toBeNull();
  });

  it('creates cells, empty cells, and lanes cleanly', () => {
    const c1 = makeCell(['c3', '', 'e3'], {
      length: 2.4,
      variant: 1,
      subdiv: 2,
      probability: 0.75,
      altValues: ['c3', 'g3'],
      velocity: 0.9,
      pendingUntilCycle: 4,
    });
    expect(c1.id).toMatch(/^cl_/);
    expect(c1.notes).toEqual(['c3', 'e3']);
    expect(c1.length).toBe(2);
    expect(c1.active).toBe(true);
    expect(c1.variant).toBe(1);
    expect(c1.subdiv).toBe(2);
    expect(c1.probability).toBe(0.75);
    expect(c1.altValues).toEqual(['c3', 'g3']);
    expect(c1.velocity).toBe(0.9);
    expect(c1.pendingUntilCycle).toBe(4);

    const mutedNote = makeCell(['c3'], { active: false, length: 0 });
    expect(mutedNote.active).toBe(false);
    expect(mutedNote.length).toBe(1);

    const restCell = makeCell([]);
    expect(restCell.active).toBe(false);
    expect(restCell.notes).toEqual([]);

    const emptyAuto = makeEmptyCell();
    expect(emptyAuto.id).toMatch(/^cl_/);
    expect(emptyAuto).toMatchObject({ notes: [], length: 1, active: false });
    expect(emptyAuto.id).not.toBe(c1.id);

    const emptyCustom = makeEmptyCell('custom_id');
    expect(emptyCustom).toEqual({ id: 'custom_id', notes: [], length: 1, active: false });

    const lane = makeLane('bd', [c1, emptyAuto], {
      bank: 'RolandTR909',
      gain: 0.85,
      tune: -2,
      mute: true,
    });
    expect(lane.id).toMatch(/^ln_/);
    expect(lane.sound).toBe('bd');
    expect(lane.cells).toHaveLength(2);
    expect(lane.bank).toBe('RolandTR909');
    expect(lane.gain).toBe(0.85);
    expect(lane.tune).toBe(-2);
    expect(lane.mute).toBe(true);
  });

  describe('resizeCellsToCount', () => {
    it('generates empty cells when input is empty and clamps bounds to 1..256', () => {
      const generated = resizeCellsToCount([], 4);
      expect(generated).toHaveLength(4);
      expect(generated.every((c) => c.notes.length === 0 && !c.active && c.length === 1)).toBe(true);
      expect(new Set(generated.map((c) => c.id)).size).toBe(4);

      expect(resizeCellsToCount([], 0)).toHaveLength(1);
      expect(resizeCellsToCount([], 999)).toHaveLength(256);
    });

    it('shallow-clones and clamps lengths when size is unchanged', () => {
      const cells: Cell[] = [
        makeCell(['c3'], { length: 4 }),
        makeCell(['e3'], { length: 5 }),
        makeCell(['g3'], { length: 3 }),
      ];
      const resized = resizeCellsToCount(cells, 3);
      expect(resized).toHaveLength(3);
      expect(resized[0]).not.toBe(cells[0]);
      expect(resized[0].notes).not.toBe(cells[0].notes);
      expect(resized.map((c) => c.length)).toEqual([3, 2, 1]);
      expect(resized.map((c) => c.id)).toEqual(cells.map((c) => c.id));
    });

    it('tiles cyclically with unique IDs and clamped lengths when growing', () => {
      const cells: Cell[] = [
        makeCell(['c3', 'g3'], { length: 2, probability: 0.8, altValues: ['c3', 'd3'] }),
        makeEmptyCell('rest_1'),
      ];
      const grown = resizeCellsToCount(cells, 5);
      expect(grown).toHaveLength(5);
      expect(new Set(grown.map((c) => c.id)).size).toBe(5);
      expect(grown[2].notes).toEqual(['c3', 'g3']);
      expect(grown[2].probability).toBe(0.8);
      expect(grown[2].altValues).toEqual(['c3', 'd3']);
      expect(grown[2].length).toBe(2);
      expect(grown[3].active).toBe(false);
      // Index 4 has target - index = 1, so length 2 clamps to 1
      expect(grown[4].notes).toEqual(['c3', 'g3']);
      expect(grown[4].length).toBe(1);

      const capped = resizeCellsToCount(cells, 512);
      expect(capped).toHaveLength(256);
      expect(new Set(capped.map((c) => c.id)).size).toBe(256);
    });

    it('slices and clamps remaining cell lengths when shrinking', () => {
      const cells: Cell[] = [
        makeCell(['c3'], { length: 4 }),
        makeCell(['d3'], { length: 3 }),
        makeCell(['e3'], { length: 2 }),
        makeCell(['f3'], { length: 1 }),
      ];
      const shrunk = resizeCellsToCount(cells, 2);
      expect(shrunk).toHaveLength(2);
      expect(shrunk[0].id).toBe(cells[0].id);
      expect(shrunk[1].id).toBe(cells[1].id);
      expect(shrunk[0].length).toBe(2);
      expect(shrunk[1].length).toBe(1);
    });
  });

  it('normalizes Strudel output by stripping comment lines and collapsing whitespace', () => {
    const raw = `
      setcpm(30)

      // Lead Synth
      note("c3 e3 g3")
        // filter sweep
        .s("sawtooth")
        .lpf(1200)
    `;
    expect(normalizeStrudelOutput(raw)).toBe(
      'setcpm(30) note("c3 e3 g3") .s("sawtooth") .lpf(1200)',
    );
    expect(normalizeStrudelOutput('// only comment\r\n  // indented\r\n')).toBe('');
  });
});
