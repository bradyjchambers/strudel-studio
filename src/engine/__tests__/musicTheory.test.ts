import { describe, expect, it } from 'vitest';
import {
  expandChordSymbol,
  generateEuclidean,
  getDiatonicChords,
  resolveScaleDegreeLabel,
  resolveScaleDegreeStrudelNote,
} from '../musicTheory';

describe('musicTheory', () => {
  it('generates standard Bjorklund Euclidean rhythms', () => {
    const tresillo = generateEuclidean(3, 8, 0);
    expect(tresillo).toEqual([true, false, false, true, false, false, true, false]);

    const rotated = generateEuclidean(3, 8, 1);
    expect(rotated).toEqual([false, true, false, false, true, false, false, true]);

    const cinquillo = generateEuclidean(5, 8, 0);
    expect(cinquillo.filter(Boolean)).toHaveLength(5);
    expect(cinquillo).toHaveLength(8);
  });

  it('expands chord symbols into polyphonic Strudel bracket groups', () => {
    expect(expandChordSymbol('Cm7', 3)).toBe('[c3,eb3,g3,bb3]');
    expect(expandChordSymbol('Cm9', 3)).toBe('[c3,eb3,g3,bb3,d4]');
    expect(expandChordSymbol('Abmaj7', 3)).toBe('[ab3,c4,eb4,g4]');
    expect(expandChordSymbol('~', 3)).toBe('~');
  });

  it('resolves scale degree notes and display labels', () => {
    expect(resolveScaleDegreeLabel(0, 'C', 'minor', 3)).toBe('C3');
    expect(resolveScaleDegreeLabel(2, 'C', 'minor', 3)).toBe('Eb3');
    expect(resolveScaleDegreeStrudelNote(4, 'C', 'minor', 3)).toBe('g3');
    expect(resolveScaleDegreeStrudelNote(7, 'C', 'minor', 3)).toBe('c4');
  });

  it('generates diatonic chords for a key', () => {
    const cMinor = getDiatonicChords('C', 'minor');
    expect(cMinor).toHaveLength(7);
    expect(cMinor[0].symbol).toBe('Cm7');
    expect(cMinor[2].symbol).toBe('Ebmaj7');
  });
});
