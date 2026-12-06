# Brief P0a: Golden Compile Snapshots for All Factory Projects

## Spec Excerpt (OVERHAUL.md §0.1 #2, §9d)
- **Never regress:** Snapshot `compileProject()` output for every factory project into golden test files (P0). Those goldens must keep passing unless a phase explicitly says an output changes.
- Every phase ends green: `npm run build` (`tsc --noEmit` + vite) and `npm test` pass.

## Files to Touch
- Create `src/engine/__tests__/factoryGoldens.test.ts`
- Create `src/engine/__tests__/__snapshots__/factoryGoldens.test.ts.snap` (generated via `npx vitest run -u src/engine/__tests__/factoryGoldens.test.ts`)

**Do NOT modify any other files.**

## Requirements
1. Call `createFactoryProjects()` from `../../data/factoryProjects` and assert it returns all 6 factory projects (`proj_techno_909`, `proj_ukg`, `proj_jungle`, `proj_lofi`, `proj_idm`, `proj_init`).
2. For each factory project, snapshot `compileProject(project)` with `toMatchSnapshot()` in a test keyed cleanly by `project.id` (e.g., separate `it.each` test per project or deterministic snapshot map).
3. For each scene inside `project.scenes`, snapshot `compileProject({ ...project, bpm: scene.bpm, scaleRoot: scene.scaleRoot, scaleType: scene.scaleType, tracks: scene.tracks, customCodeOverride: null })` cleanly keyed by `${project.id}::${scene.id}`.
4. Assert every compiled output is non-empty and does not contain `'undefined'` or `'NaN'`.
5. Run `npx vitest run -u src/engine/__tests__/factoryGoldens.test.ts` to create the snapshots, then run `npm test` **twice** (without `-u`) to verify 100% deterministic snapshots, and run `npm run build`.
