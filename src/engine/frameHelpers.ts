import {
  type Cell,
  type FrameKeyConfig,
  type FrameKeyMode,
  type GridResolution,
  type Lane,
  type LoopBars,
  MAX_STEPS_PER_FRAME,
  type PitchInputMode,
  type ProjectKey,
  type RoleId,
  type Frame,
  type Role,
} from '../types/studio';

export const ROLE_IDS: readonly RoleId[] = [
  'drums',
  'percussion',
  'bass',
  'lead',
  'chords',
  'pad',
  'arp',
  'sampler',
  'texture',
] as const;

export const ALL_ROLES: readonly Role[] = [...ROLE_IDS, 'custom'] as const;

export const LOOP_BAR_OPTIONS: readonly LoopBars[] = [1, 2, 4, 8] as const;

export const GRID_RESOLUTIONS: readonly GridResolution[] = [
  '1/4',
  '1/8',
  '1/16',
  '1/8T',
  '1/16T',
] as const;

const GRID_STEPS_PER_BAR: Record<GridResolution, number> = {
  '1/4': 4,
  '1/8': 8,
  '1/16': 16,
  '1/8T': 12,
  '1/16T': 24,
};

let idCounter = 0;

export function nextCellId(): string {
  idCounter += 1;
  return `cl_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

export function nextLaneId(): string {
  idCounter += 1;
  return `ln_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

/** Returns true for multi-lane drum/percussion roles. */
export function isLaneRole(role: Role): boolean {
  return role === 'drums' || role === 'percussion';
}

const ROLE_COLOR_TOKENS: Record<Role, string> = {
  drums: 'var(--role-drums)',
  percussion: 'var(--role-percussion)',
  sampler: 'var(--role-sampler)',
  bass: 'var(--role-bass)',
  lead: 'var(--role-lead)',
  arp: 'var(--role-arp)',
  chords: 'var(--role-chords)',
  pad: 'var(--role-pad)',
  texture: 'var(--role-texture)',
  custom: 'var(--role-custom)',
};

/** Returns the CSS variable reference for a role's family colour token. */
export function roleColorToken(role: Role): string {
  return ROLE_COLOR_TOKENS[role] ?? 'var(--role-custom)';
}

/** Default pitch input mode for a given role. */
export function defaultPitchInputForRole(role: Role): PitchInputMode {
  switch (role) {
    case 'bass':
      return 'notes';
    case 'lead':
      return 'degrees';
    case 'chords':
    case 'pad':
    case 'arp':
      return 'chords';
    case 'drums':
    case 'percussion':
    case 'sampler':
    case 'texture':
    case 'custom':
      return 'none';
  }
}

/** Default key-follow mode for a given role. */
export function defaultKeyModeForRole(role: Role): FrameKeyMode {
  switch (role) {
    case 'bass':
    case 'lead':
    case 'chords':
    case 'pad':
    case 'arp':
      return 'follow';
    default:
      return 'free';
  }
}

/** Number of steps in one bar for a given global grid resolution. */
export function stepsPerBarForGrid(grid: GridResolution): number {
  return GRID_STEPS_PER_BAR[grid];
}

/** Effective steps per bar for a frame, respecting any valid polyrhythm override. */
export function getEffectiveStepsPerBar(
  frame: Pick<Frame, 'stepsPerBar'>,
  grid: GridResolution,
): number {
  if (
    typeof frame.stepsPerBar === 'number' &&
    Number.isFinite(frame.stepsPerBar) &&
    frame.stepsPerBar >= 1
  ) {
    return Math.min(MAX_STEPS_PER_FRAME, Math.round(frame.stepsPerBar));
  }
  return stepsPerBarForGrid(grid);
}

/** Target cell count for a frame across `loopBars`, capped at `MAX_STEPS_PER_FRAME`. */
export function getTargetCellCount(
  frame: Pick<Frame, 'stepsPerBar'>,
  loopBars: LoopBars,
  grid: GridResolution,
): number {
  return Math.max(
    1,
    Math.min(MAX_STEPS_PER_FRAME, loopBars * getEffectiveStepsPerBar(frame, grid)),
  );
}

/** Resolves a frame's effective key given the project key, or `null` when `'free'`. */
export function resolveEffectiveKey(
  frameKey: FrameKeyConfig,
  projectKey: ProjectKey,
): ProjectKey | null {
  switch (frameKey.mode) {
    case 'follow':
      return { root: projectKey.root, scale: projectKey.scale };
    case 'custom':
      return {
        root: frameKey.root || projectKey.root,
        scale: frameKey.scale || projectKey.scale,
      };
    case 'free':
      return null;
  }
}

/** Creates a new `Cell` with a unique `cl_...` ID and sanitized fields. */
export function makeCell(
  notes: string[],
  opts?: Partial<Omit<Cell, 'id' | 'notes'>>,
): Cell {
  const cleanNotes = notes.filter(Boolean);
  const rawLength = opts?.length ?? 1;
  const length = Number.isFinite(rawLength) ? Math.max(1, Math.round(rawLength)) : 1;

  return {
    ...opts,
    ...(opts?.altValues !== undefined ? { altValues: [...opts.altValues] } : {}),
    id: nextCellId(),
    notes: cleanNotes,
    length,
    active: opts?.active ?? cleanNotes.length > 0,
  };
}

/** Creates an inactive rest cell. */
export function makeEmptyCell(id?: string): Cell {
  return {
    id: id || nextCellId(),
    notes: [],
    length: 1,
    active: false,
  };
}

/** Creates a new drum/percussion `Lane` with a unique `ln_...` ID. */
export function makeLane(
  sound: string,
  cells: Cell[],
  opts?: Partial<Omit<Lane, 'id' | 'sound' | 'cells'>>,
): Lane {
  return {
    ...opts,
    id: nextLaneId(),
    sound,
    cells,
  };
}

function cloneCellForTarget(cell: Cell, index: number, target: number, id: string): Cell {
  const rawLength = Number.isFinite(cell.length) ? Math.round(cell.length) : 1;
  const clampedLength = Math.max(1, Math.min(rawLength, target - index));
  return {
    ...cell,
    id,
    notes: [...cell.notes],
    ...(cell.altValues !== undefined ? { altValues: [...cell.altValues] } : {}),
    length: clampedLength,
  };
}

/**
 * Resizes a cell array to `targetCount` (clamped to `1..MAX_STEPS_PER_FRAME`),
 * tiling cyclically when growing, slicing when shrinking, and clamping cell lengths
 * so every cell satisfies `index + cell.length <= target`.
 */
export function resizeCellsToCount(cells: Cell[], targetCount: number): Cell[] {
  const safeTarget = Number.isFinite(targetCount) ? Math.round(targetCount) : 1;
  const target = Math.max(1, Math.min(MAX_STEPS_PER_FRAME, safeTarget));

  if (cells.length === 0) {
    return Array.from({ length: target }, () => makeEmptyCell());
  }

  if (cells.length === target) {
    return cells.map((cell, idx) => cloneCellForTarget(cell, idx, target, cell.id));
  }

  if (cells.length > target) {
    return cells
      .slice(0, target)
      .map((cell, idx) => cloneCellForTarget(cell, idx, target, cell.id));
  }

  const seenIds = new Set<string>();
  const result: Cell[] = [];
  for (let i = 0; i < target; i++) {
    const source = cells[i % cells.length];
    const keepOriginalId = i < cells.length && Boolean(source.id) && !seenIds.has(source.id);
    const id = keepOriginalId ? source.id : nextCellId();
    seenIds.add(id);
    result.push(cloneCellForTarget(source, i, target, id));
  }
  return result;
}

/** Strips `// ...` comment lines and collapses whitespace for structural comparisons. */
export function normalizeStrudelOutput(code: string): string {
  return code
    .split(/\r?\n/)
    .filter((line) => !/^\s*\/\//.test(line))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}
