import { describe, expect, it } from 'vitest';
import { createFactoryProjects } from '../../data/factoryProjects';
import { compileProject } from '../compiler';

const EXPECTED_PROJECT_IDS = [
  'proj_techno_909',
  'proj_ukg',
  'proj_jungle',
  'proj_lofi',
  'proj_idm',
  'proj_init',
];

const factoryProjects = createFactoryProjects();
const snapshotCases = factoryProjects.flatMap((project) =>
  project.snapshots.map((snapshot) => ({
    key: `${project.id}::${snapshot.id}`,
    project,
    snapshot,
  }))
);

function assertValidCompiledOutput(code: string) {
  expect(code.trim().length).toBeGreaterThan(0);
  expect(code).not.toContain('undefined');
  expect(code).not.toContain('NaN');
}

describe('factory project golden compile snapshots', () => {
  it('returns all 6 expected factory projects', () => {
    expect(factoryProjects.map((project) => project.id)).toEqual(EXPECTED_PROJECT_IDS);
  });

  it.each(factoryProjects.map((project) => ({ key: project.id, project })))(
    'compiles factory project $key deterministically',
    ({ project }) => {
      const code = compileProject(project);
      assertValidCompiledOutput(code);
      expect(code).toMatchSnapshot();
    }
  );

  it.each(snapshotCases)(
    'compiles factory scene $key deterministically',
    ({ project, snapshot }) => {
      const code = compileProject({
        ...project,
        bpm: snapshot.bpm,
        key: snapshot.key,
        loopBars: snapshot.loopBars,
        grid: snapshot.grid,
        frames: snapshot.frames,
        customCodeOverride: null,
      });
      assertValidCompiledOutput(code);
      expect(code).toMatchSnapshot();
    }
  );
});
