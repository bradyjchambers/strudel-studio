import { describe, it, expect } from 'vitest';
import { CURATED_SOUND_TAGS } from '../soundTags';
import type { Role } from '../../types/studio';

const VALID_ROLES: Role[] = [
  'drums',
  'percussion',
  'bass',
  'lead',
  'chords',
  'pad',
  'arp',
  'sampler',
  'texture',
  'custom',
];

describe('CURATED_SOUND_TAGS', () => {
  it('has between 75 and 100 entries', () => {
    const keys = Object.keys(CURATED_SOUND_TAGS);
    expect(keys.length).toBeGreaterThanOrEqual(75);
    expect(keys.length).toBeLessThanOrEqual(100);
  });

  it('uses lowercase keys only', () => {
    for (const key of Object.keys(CURATED_SOUND_TAGS)) {
      expect(key).toBe(key.toLowerCase());
    }
  });

  it('has non-empty bestRoles for every entry', () => {
    for (const entry of Object.values(CURATED_SOUND_TAGS)) {
      expect(Array.isArray(entry.bestRoles)).toBe(true);
      expect(entry.bestRoles.length).toBeGreaterThan(0);
    }
  });

  it('uses valid Role values for bestRoles and compatibleRoles', () => {
    for (const entry of Object.values(CURATED_SOUND_TAGS)) {
      for (const role of entry.bestRoles) {
        expect(VALID_ROLES).toContain(role);
      }
      if (entry.compatibleRoles) {
        for (const role of entry.compatibleRoles) {
          expect(VALID_ROLES).toContain(role);
        }
      }
    }
  });
});
