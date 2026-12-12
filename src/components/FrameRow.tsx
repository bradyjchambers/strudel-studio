import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Plus,
  Shapes,
  Trash2,
  X,
} from 'lucide-react';
import { ROLE_CATALOG, getPresetById, getPresetsForRole, getRoleMeta } from '../data/roleCatalog';
import { DIRT_SAMPLES, DRUM_BANKS, DRUM_HITS, SYNTH_VOICES } from '../data/soundCatalog';
import { compileFrameMiniNotation } from '../engine/compiler';
import {
  isLaneRole,
  makeCell,
  makeEmptyCell,
  nextCellId,
  resizeCellsToCount,
  resolveEffectiveKey,
  roleColorToken,
} from '../engine/frameHelpers';
import {
  SCALE_ROOTS,
  SCALE_TYPES,
  expandChordSymbol,
  generateEuclidean,
  resolveScaleDegreeLabel,
  resolveScaleDegreeStrudelNote,
} from '../engine/musicTheory';
import { type SampleLoadStatus, strudelRuntime } from '../engine/strudelRuntime';
import {
  applyTrialCandidateToCell,
  type TrialDirection,
  type TrialState,
} from '../engine/trialEngine';
import {
  MAX_STEPS_PER_FRAME,
  type Cell,
  type Frame,
  type FrameKeyMode,
  type GridResolution,
  type Lane,
  type LoopBars,
  type ProjectKey,
  type Role,
} from '../types/studio';
import {
  getStudioDragData,
  hasStudioDragData,
  setStudioDragData,
} from '../utils/dragPayload';
import { TrialInlineBar } from './TrialInlineBar';
import { RoleIcon } from './ui/RoleIcon';
import { RotaryKnob } from './ui/RotaryKnob';

interface FrameRowProps {
  frame: Frame;
  isSelected: boolean;
  selectedLaneId: string | null;
  selectedCellId: string | null;
  activePlayheadStep: number;
  activePlayheadBar?: number;
  sampleStatus: SampleLoadStatus;
  projectKey: ProjectKey;
  loopBars: LoopBars;
  grid: GridResolution;
  canDelete: boolean;
  isOffRole?: boolean;
  trialState?: TrialState | null;
  onSelectFrame: () => void;
  onSelectCell: (cellId: string | null, laneId?: string | null) => void;
  onStepTrial?: (direction: TrialDirection) => void;
  onCommitTrial?: () => void;
  onCancelTrial?: () => void;
  onToggleCellActive: (cellId: string, laneId?: string) => void;
  onUpdateFrame: (updater: (f: Frame) => Frame) => void;
  onApplyPreset: (presetId: string, useFallback?: boolean) => void;
  onChangeFrameRole: (role: Role, mode: 'apply-defaults' | 'keep-sound') => void;
  onDuplicateFrame: () => void;
  onDeleteFrame: () => void;
  onAddLane: (sound?: string) => void;
  onDeleteLane: (laneId: string) => void;
  onUpdateLane: (laneId: string, updater: (lane: Lane) => Lane) => void;
}

const PITCHED_KEY_ROLES: ReadonlySet<Role> = new Set(['bass', 'lead', 'chords', 'pad', 'arp']);

interface RolePopoverPosition {
  left: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

function isEmptyRestCell(cell: Cell): boolean {
  return !cell.active && cell.notes.length === 0;
}

function applyBankToFrame(f: Frame, bank: string): Frame {
  const { presetId: _discarded, ...rest } = f;
  return {
    ...rest,
    source: { ...f.source, bank },
    params: { ...f.params, bank },
  };
}

function applySynthToFrame(f: Frame, sound: string): Frame {
  const { presetId: _discarded, ...rest } = f;
  const prevSound = (f.source.sound || f.params.sound || '').toLowerCase();
  let nextCells = f.cells;
  if (!isLaneRole(f.role) && f.role !== 'custom' && f.pitchInput === 'none' && f.cells) {
    nextCells = f.cells.map((cell) => {
      if (cell.notes.length === 0) return cell;
      const updated = cell.notes.map((tok) => (tok.toLowerCase() === prevSound ? sound : tok));
      return updated.some((n, idx) => n !== cell.notes[idx]) ? { ...cell, notes: updated } : cell;
    });
  }
  return {
    ...rest,
    source: { ...f.source, sound },
    params: { ...f.params, sound },
    ...(nextCells !== undefined ? { cells: nextCells } : {}),
  };
}

export const FrameRow: React.FC<FrameRowProps> = React.memo(({
  frame,
  isSelected,
  selectedLaneId,
  selectedCellId,
  activePlayheadStep,
  activePlayheadBar,
  sampleStatus,
  projectKey,
  loopBars,
  grid: _grid,
  canDelete,
  isOffRole = false,
  trialState = null,
  onSelectFrame,
  onSelectCell,
  onStepTrial,
  onCommitTrial,
  onCancelTrial,
  onToggleCellActive,
  onUpdateFrame,
  onApplyPreset,
  onChangeFrameRole,
  onDuplicateFrame,
  onDeleteFrame,
  onAddLane,
  onDeleteLane,
  onUpdateLane,
}) => {
  const [dropOverCellId, setDropOverCellId] = useState<string | null>(null);
  const [dropOverLaneId, setDropOverLaneId] = useState<string | null>(null);
  const [dropOverRow, setDropOverRow] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [showMiniRow, setShowMiniRow] = useState(frame.useRawMini);
  const [rolePickerOpen, setRolePickerOpen] = useState(false);
  const [pendingRole, setPendingRole] = useState<Role | null>(null);
  const [rolePopoverPos, setRolePopoverPos] = useState<RolePopoverPosition | null>(null);
  const rolePickerRef = useRef<HTMLDivElement>(null);
  const roleBadgeBtnRef = useRef<HTMLButtonElement>(null);
  const rolePopoverRef = useRef<HTMLDivElement>(null);

  const updateRolePopoverPosition = useCallback(() => {
    const btn = roleBadgeBtnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 12;
    const gap = 4;
    const popEl = rolePopoverRef.current;
    const popWidth = Math.min(popEl?.offsetWidth || 220, vw - pad * 2);
    const popHeight = popEl?.scrollHeight || 320;
    const left = Math.max(pad, Math.min(rect.left, vw - popWidth - pad));
    const spaceBelow = vh - rect.bottom - gap - pad;
    const spaceAbove = rect.top - gap - pad;

    if (spaceBelow < popHeight && spaceAbove > spaceBelow) {
      const bottom = Math.max(pad, vh - rect.top + gap);
      const maxHeight = Math.max(120, Math.min(vh - pad * 2, vh - bottom - pad));
      setRolePopoverPos({ left, bottom, maxHeight });
    } else {
      const top = Math.max(pad, Math.min(rect.bottom + gap, vh - pad - 120));
      const maxHeight = Math.max(120, Math.min(vh - pad * 2, vh - top - pad));
      setRolePopoverPos({ left, top, maxHeight });
    }
  }, []);

  useLayoutEffect(() => {
    if (!rolePickerOpen) return;
    updateRolePopoverPosition();
  }, [rolePickerOpen, pendingRole, updateRolePopoverPosition]);

  useEffect(() => {
    if (!rolePickerOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (rolePickerRef.current && !rolePickerRef.current.contains(e.target as Node)) {
        setRolePickerOpen(false);
        setPendingRole(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setRolePickerOpen(false);
        setPendingRole(null);
        roleBadgeBtnRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', updateRolePopoverPosition);
    window.addEventListener('scroll', updateRolePopoverPosition, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', updateRolePopoverPosition);
      window.removeEventListener('scroll', updateRolePopoverPosition, true);
    };
  }, [rolePickerOpen, updateRolePopoverPosition]);

  const roleMeta = getRoleMeta(frame.role);
  const rolePresets = useMemo(() => getPresetsForRole(frame.role), [frame.role]);
  const matchedPresetId =
    frame.presetId && rolePresets.some((p) => p.id === frame.presetId) ? frame.presetId : '';
  const activePreset = frame.presetId ? getPresetById(frame.presetId) : undefined;
  const isSampleUnavailable = Boolean(
    activePreset?.requiresSample &&
      (sampleStatus === 'offline-synths-only' ||
        !strudelRuntime.isSoundAvailable(activePreset.sound, activePreset.bank)),
  );
  const miniVisible = showMiniRow || frame.useRawMini;

  const miniPreview = compileFrameMiniNotation(frame);
  const euclidOn = frame.transforms.euclid.enabled;
  const laneMode = isLaneRole(frame.role);
  const showKeyControls = PITCHED_KEY_ROLES.has(frame.role);
  const showPitchToggle = frame.role === 'bass' || frame.role === 'lead';

  const currentStepCount = laneMode
    ? frame.lanes?.[0]?.cells.length ?? 0
    : frame.cells?.length ?? 0;

  const effectiveKey = resolveEffectiveKey(frame.key, projectKey) ?? projectKey;

  const drumLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    DRUM_HITS.forEach((d) => map.set(d.id, d.label));
    DIRT_SAMPLES.forEach((s) => map.set(s.id, s.shortLabel));
    return map;
  }, []);

  const laneSoundOptions = useMemo(
    () => [
      ...DRUM_HITS.map((d) => ({ id: d.id, label: `${d.id} · ${d.label}` })),
      ...DIRT_SAMPLES.map((s) => ({ id: s.id, label: `${s.id} · ${s.label}` })),
    ],
    [],
  );

  const auditionCellOnFrame = (notes: string[], variant = 0, laneBank?: string) => {
    const primary = notes[0];
    if (!primary || primary === '~') return;

    const soundId = frame.source.sound || frame.params.sound;
    const bankId = laneBank !== undefined ? laneBank : (frame.source.bank ?? frame.params.bank);
    const oct = frame.octave ?? frame.params.noteOctave;

    if (laneMode || frame.pitchInput === 'none') {
      void strudelRuntime.audition(
        {
          s: primary,
          ...(bankId ? { bank: bankId } : {}),
          n: variant,
          gain: frame.params.gain,
        },
        0.32,
      );
      return;
    }

    if (frame.pitchInput === 'degrees') {
      const deg = Number(primary);
      if (Number.isFinite(deg)) {
        const note = resolveScaleDegreeStrudelNote(deg, effectiveKey.root, effectiveKey.scale, oct);
        void strudelRuntime.audition(
          {
            note,
            s: soundId || 'sawtooth',
            lpf: Math.min(18000, frame.params.lpf),
            gain: 0.7,
          },
          0.35,
        );
      }
      return;
    }

    if (frame.pitchInput === 'chords') {
      notes.forEach((atom) => {
        const expanded = expandChordSymbol(atom, oct).replace(/^\[|\]$/g, '');
        expanded
          .split(',')
          .map((n) => n.trim())
          .filter(Boolean)
          .forEach((n) => {
            void strudelRuntime.audition(
              { note: n, s: soundId || 'supersaw', lpf: 2400, gain: 0.25 },
              0.5,
            );
          });
      });
      return;
    }

    notes.forEach((n) => {
      void strudelRuntime.audition(
        { note: n, s: soundId || 'sawtooth', lpf: 2400, gain: 0.55 },
        0.35,
      );
    });
  };

  const formatCellDisplay = (cell: Cell): { main: string; sub?: string } => {
    if (cell.notes.length === 0) {
      return { main: '+', sub: 'empty' };
    }
    const main = cell.notes.join('+');
    if (frame.pitchInput === 'degrees' && cell.notes.length === 1) {
      const deg = Number(cell.notes[0]);
      if (Number.isFinite(deg)) {
        return {
          main,
          sub: resolveScaleDegreeLabel(
            deg,
            effectiveKey.root,
            effectiveKey.scale,
            frame.octave ?? frame.params.noteOctave,
          ),
        };
      }
    }
    if ((laneMode || frame.pitchInput === 'none') && cell.notes.length === 1) {
      return {
        main,
        sub: drumLabelMap.get(cell.notes[0]),
      };
    }
    return { main };
  };

  const handleAddEmptySteps = (count: number) => {
    const firstNewId = nextCellId();
    onUpdateFrame((f) => {
      const curCount = isLaneRole(f.role)
        ? f.lanes?.[0]?.cells.length ?? 0
        : f.cells?.length ?? 0;
      const roomLeft = Math.max(0, MAX_STEPS_PER_FRAME - curCount);
      const toAdd = Math.min(count, roomLeft);
      if (toAdd <= 0) return f;
      const nextCount = curCount + toAdd;
      const nextStepsPerBar = Math.max(1, Math.round(nextCount / loopBars));

      if (isLaneRole(f.role) && f.lanes) {
        return {
          ...f,
          stepsPerBar: nextStepsPerBar,
          lanes: f.lanes.map((lane, lIdx) => ({
            ...lane,
            cells: [
              ...lane.cells,
              ...Array.from({ length: toAdd }, (_, idx) =>
                makeEmptyCell(lIdx === 0 && idx === 0 ? firstNewId : undefined),
              ),
            ],
          })),
        };
      }

      return {
        ...f,
        stepsPerBar: nextStepsPerBar,
        cells: [
          ...(f.cells ?? []),
          ...Array.from({ length: toAdd }, (_, idx) =>
            makeEmptyCell(idx === 0 ? firstNewId : undefined),
          ),
        ],
      };
    });
    onSelectFrame();
    onSelectCell(firstNewId, laneMode ? (selectedLaneId ?? frame.lanes?.[0]?.id ?? null) : null);
  };

  const handleRemoveLast = () => {
    onUpdateFrame((f) => {
      if (isLaneRole(f.role) && f.lanes) {
        const curCount = f.lanes[0]?.cells.length ?? 0;
        if (curCount <= 1) return f;
        const nextCount = curCount - 1;
        return {
          ...f,
          stepsPerBar: Math.max(1, Math.round(nextCount / loopBars)),
          lanes: f.lanes.map((lane) => ({
            ...lane,
            cells: lane.cells.length > 1 ? lane.cells.slice(0, -1) : lane.cells,
          })),
        };
      }
      const curCells = f.cells ?? [];
      if (curCells.length <= 1) return f;
      return {
        ...f,
        stepsPerBar: Math.max(1, Math.round((curCells.length - 1) / loopBars)),
        cells: curCells.slice(0, -1),
      };
    });
  };

  const handleDoubleLength = () => {
    onUpdateFrame((f) => {
      if (isLaneRole(f.role) && f.lanes) {
        const curCount = f.lanes[0]?.cells.length ?? 0;
        if (curCount === 0 || curCount >= MAX_STEPS_PER_FRAME) return f;
        const nextCount = Math.min(MAX_STEPS_PER_FRAME, curCount * 2);
        return {
          ...f,
          stepsPerBar: Math.max(1, Math.round(nextCount / loopBars)),
          lanes: f.lanes.map((lane) => ({
            ...lane,
            cells: resizeCellsToCount(lane.cells, nextCount),
          })),
        };
      }
      const curCells = f.cells ?? [];
      if (curCells.length === 0 || curCells.length >= MAX_STEPS_PER_FRAME) return f;
      const nextCount = Math.min(MAX_STEPS_PER_FRAME, curCells.length * 2);
      return {
        ...f,
        stepsPerBar: Math.max(1, Math.round(nextCount / loopBars)),
        cells: resizeCellsToCount(curCells, nextCount),
      };
    });
  };

  const handleBakeEuclid = () => {
    const { sound, pulses, steps, offset } = frame.transforms.euclid;
    const bools = generateEuclidean(pulses, steps, offset);
    const baked: Cell[] = bools.map((hit) =>
      hit ? makeCell([sound || 'bd']) : makeEmptyCell(),
    );
    onUpdateFrame((f) => {
      const baseTransform = {
        ...f.transforms,
        euclid: { ...f.transforms.euclid, enabled: false },
      };
      if (isLaneRole(f.role) && f.lanes?.length) {
        const targetLaneId = selectedLaneId ?? f.lanes[0].id;
        return {
          ...f,
          stepsPerBar: Math.max(1, Math.round(baked.length / loopBars)),
          transforms: baseTransform,
          lanes: f.lanes.map((lane) =>
            lane.id === targetLaneId
              ? { ...lane, cells: baked }
              : { ...lane, cells: resizeCellsToCount(lane.cells, baked.length) },
          ),
        };
      }
      return {
        ...f,
        stepsPerBar: Math.max(1, Math.round(baked.length / loopBars)),
        cells: baked,
        transforms: baseTransform,
      };
    });
  };

  const handleDropOnCell = (
    e: React.DragEvent<HTMLElement>,
    targetCellId: string,
    targetLaneId?: string,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDropOverCellId(null);
    setDropOverLaneId(null);
    setDropOverRow(false);

    const payload = getStudioDragData(e);
    if (!payload) return;

    onSelectFrame();

    const stampTokenIntoCell = (val: string, variant = 0) => {
      const targetLane = targetLaneId
        ? frame.lanes?.find((l) => l.id === targetLaneId)
        : undefined;
      auditionCellOnFrame(val === '~' ? [] : [val], variant, targetLane?.bank);

      const stamp = (c: Cell): Cell => ({
        ...c,
        notes: val === '~' ? [] : [val],
        active: val !== '~',
        variant: variant > 0 ? variant : undefined,
      });

      onUpdateFrame((f) => {
        const nextTransforms = {
          ...f.transforms,
          euclid: { ...f.transforms.euclid, enabled: false },
        };
        if (isLaneRole(f.role) && f.lanes && targetLaneId) {
          return {
            ...f,
            transforms: nextTransforms,
            lanes: f.lanes.map((lane) =>
              lane.id === targetLaneId
                ? {
                    ...lane,
                    cells: lane.cells.map((c) => (c.id === targetCellId ? stamp(c) : c)),
                  }
                : lane,
            ),
          };
        }
        return {
          ...f,
          transforms: nextTransforms,
          cells: (f.cells ?? []).map((c) => (c.id === targetCellId ? stamp(c) : c)),
        };
      });
      onSelectCell(targetCellId, targetLaneId ?? null);
    };

    if (payload.kind === 'token') {
      stampTokenIntoCell(payload.value, payload.variant ?? 0);
      return;
    }

    if (payload.kind === 'explorer-sound') {
      if (payload.sourceType === 'kit') {
        onUpdateFrame((f) => applyBankToFrame(f, payload.bank || payload.sound));
        return;
      }
      if (payload.sourceType === 'synth' && !laneMode) {
        onUpdateFrame((f) => applySynthToFrame(f, payload.sound));
        return;
      }
      stampTokenIntoCell(payload.sound, 0);
      return;
    }

    if (payload.kind === 'step' && payload.frameId === frame.id && payload.cellId !== targetCellId) {
      if (targetLaneId && payload.laneId && payload.laneId !== targetLaneId) {
        return;
      }
      const copyMode = e.altKey;
      onUpdateFrame((f) => {
        if (isLaneRole(f.role) && f.lanes && targetLaneId) {
          const srcLaneId = payload.laneId ?? targetLaneId;
          if (srcLaneId !== targetLaneId) return f;
          return {
            ...f,
            lanes: f.lanes.map((lane) => {
              if (lane.id !== targetLaneId) return lane;
              const srcIdx = lane.cells.findIndex((c) => c.id === payload.cellId);
              const dstIdx = lane.cells.findIndex((c) => c.id === targetCellId);
              if (srcIdx < 0 || dstIdx < 0) return lane;
              const next = [...lane.cells];
              const src = next[srcIdx];
              if (copyMode) {
                next[dstIdx] = { ...src, id: next[dstIdx].id, notes: [...src.notes] };
              } else {
                const dst = next[dstIdx];
                next[dstIdx] = src;
                next[srcIdx] = dst;
              }
              return { ...lane, cells: next };
            }),
          };
        }

        const cells = f.cells ?? [];
        const srcIdx = cells.findIndex((c) => c.id === payload.cellId);
        const dstIdx = cells.findIndex((c) => c.id === targetCellId);
        if (srcIdx < 0 || dstIdx < 0) return f;
        const next = [...cells];
        const src = next[srcIdx];
        if (copyMode) {
          next[dstIdx] = { ...src, id: next[dstIdx].id, notes: [...src.notes] };
        } else {
          const dst = next[dstIdx];
          next[dstIdx] = src;
          next[srcIdx] = dst;
        }
        return { ...f, cells: next };
      });
      onSelectCell(copyMode ? targetCellId : payload.cellId, targetLaneId ?? null);
      return;
    }

    if (payload.kind === 'bank') {
      // NEVER switch role on bank drop (D4 / G5)
      onUpdateFrame((f) => applyBankToFrame(f, payload.bankId));
    } else if (payload.kind === 'synth') {
      // NEVER switch role on synth drop (D4 / G5)
      onUpdateFrame((f) => applySynthToFrame(f, payload.synthId));
    }
  };

  const handleDropOnRow = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    setDropOverRow(false);
    setDropOverLaneId(null);
    setDropOverCellId(null);

    const payload = getStudioDragData(e);
    if (!payload) return;

    onSelectFrame();

    if (payload.kind === 'bank') {
      // NEVER switch role on bank drop (D4 / G5)
      onUpdateFrame((f) => applyBankToFrame(f, payload.bankId));
      return;
    }

    if (payload.kind === 'synth') {
      // NEVER switch role on synth drop (D4 / G5)
      onUpdateFrame((f) => applySynthToFrame(f, payload.synthId));
      return;
    }

    if (payload.kind === 'explorer-sound') {
      if (payload.sourceType === 'kit') {
        onUpdateFrame((f) => applyBankToFrame(f, payload.bank || payload.sound));
      } else if (payload.sourceType === 'hit' && laneMode) {
        onAddLane(payload.sound);
      } else {
        onUpdateFrame((f) => applySynthToFrame(f, payload.sound));
      }
      return;
    }

    if (payload.kind === 'token') {
      const val = payload.value;
      const variant = payload.variant ?? 0;
      const targetLaneId = laneMode ? (selectedLaneId ?? frame.lanes?.[0]?.id ?? null) : null;
      const targetLane = targetLaneId
        ? frame.lanes?.find((l) => l.id === targetLaneId)
        : undefined;
      auditionCellOnFrame(val === '~' ? [] : [val], variant, targetLane?.bank);

      const newId = nextCellId();
      let chosenCellId = newId;

      onUpdateFrame((f) => {
        if (isLaneRole(f.role) && f.lanes?.length) {
          const laneId = targetLaneId ?? f.lanes[0].id;
          const lane = f.lanes.find((l) => l.id === laneId) ?? f.lanes[0];
          const emptyIdx = lane.cells.findIndex(isEmptyRestCell);
          if (emptyIdx >= 0) {
            chosenCellId = lane.cells[emptyIdx].id;
            return {
              ...f,
              lanes: f.lanes.map((l) =>
                l.id === lane.id
                  ? {
                      ...l,
                      cells: l.cells.map((c, idx) =>
                        idx === emptyIdx
                          ? {
                              ...c,
                              notes: val === '~' ? [] : [val],
                              active: val !== '~',
                              variant: variant > 0 ? variant : undefined,
                            }
                          : c,
                      ),
                    }
                  : l,
              ),
            };
          }
          if (lane.cells.length >= MAX_STEPS_PER_FRAME) return f;
          const created: Cell = {
            id: newId,
            notes: val === '~' ? [] : [val],
            length: 1,
            active: val !== '~',
            ...(variant > 0 ? { variant } : {}),
          };
          return {
            ...f,
            lanes: f.lanes.map((l) =>
              l.id === lane.id
                ? { ...l, cells: [...l.cells, created] }
                : { ...l, cells: [...l.cells, makeEmptyCell()] },
            ),
          };
        }

        const cells = f.cells ?? [];
        const emptyIdx = cells.findIndex(isEmptyRestCell);
        if (emptyIdx >= 0) {
          chosenCellId = cells[emptyIdx].id;
          const next = [...cells];
          next[emptyIdx] = {
            ...next[emptyIdx],
            notes: val === '~' ? [] : [val],
            active: val !== '~',
            variant: variant > 0 ? variant : undefined,
          };
          return { ...f, cells: next };
        }
        if (cells.length >= MAX_STEPS_PER_FRAME) return f;
        return {
          ...f,
          cells: [
            ...cells,
            {
              id: newId,
              notes: val === '~' ? [] : [val],
              length: 1,
              active: val !== '~',
              ...(variant > 0 ? { variant } : {}),
            },
          ],
        };
      });
      onSelectCell(chosenCellId, targetLaneId);
    }
  };

  const handleDropOnLane = (e: React.DragEvent<HTMLElement>, laneId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDropOverLaneId(null);
    setDropOverRow(false);
    setDropOverCellId(null);

    const payload = getStudioDragData(e);
    if (!payload) return;

    onSelectFrame();

    if (payload.kind === 'explorer-sound') {
      if (payload.sourceType === 'kit') {
        const nextBank = payload.bank || payload.sound;
        onUpdateLane(laneId, (l) => ({ ...l, bank: nextBank }));
        const targetLane = frame.lanes?.find((l) => l.id === laneId);
        void strudelRuntime.audition(
          { s: targetLane?.sound || 'bd', bank: nextBank, gain: frame.params.gain },
          0.4,
        );
        return;
      }

      const nextSound = payload.sound;
      onUpdateLane(laneId, (l) => ({
        ...l,
        sound: nextSound,
        cells: l.cells.map((c) =>
          c.active && c.notes.length === 1 && c.notes[0] === l.sound
            ? { ...c, notes: [nextSound] }
            : c,
        ),
      }));
      const laneBank = frame.lanes?.find((l) => l.id === laneId)?.bank ?? (frame.source.bank ?? frame.params.bank);
      void strudelRuntime.audition(
        { s: nextSound, ...(laneBank ? { bank: laneBank } : {}), gain: frame.params.gain },
        0.4,
      );
      return;
    }

    if (payload.kind === 'bank') {
      onUpdateLane(laneId, (l) => ({ ...l, bank: payload.bankId }));
      return;
    }

    if (payload.kind === 'synth') {
      onUpdateLane(laneId, (l) => ({
        ...l,
        sound: payload.synthId,
        cells: l.cells.map((c) =>
          c.active && c.notes.length === 1 && c.notes[0] === l.sound
            ? { ...c, notes: [payload.synthId] }
            : c,
        ),
      }));
      return;
    }

    if (payload.kind === 'token') {
      const val = payload.value;
      const variant = payload.variant ?? 0;
      const targetLane = frame.lanes?.find((l) => l.id === laneId);
      auditionCellOnFrame(val === '~' ? [] : [val], variant, targetLane?.bank);
      onUpdateLane(laneId, (l) => {
        const emptyIdx = l.cells.findIndex(isEmptyRestCell);
        if (emptyIdx < 0) return l;
        return {
          ...l,
          cells: l.cells.map((c, idx) =>
            idx === emptyIdx
              ? {
                  ...c,
                  notes: val === '~' ? [] : [val],
                  active: val !== '~',
                  variant: variant > 0 ? variant : undefined,
                }
              : c,
          ),
        };
      });
    }
  };

  const renderCellGrid = (cells: Cell[], laneId?: string, laneBank?: string) => (
    <div className="step-chips">
      {cells.map((cell, idx) => {
        const isPlayingNow = activePlayheadStep === idx;
        const isCellSelected = selectedCellId === cell.id;
        const isTrialCell = Boolean(
          trialState &&
            trialState.frameId === frame.id &&
            trialState.cellId === cell.id &&
            trialState.laneId === laneId,
        );
        const displayCell =
          isTrialCell && trialState ? applyTrialCandidateToCell(cell, trialState) : cell;
        const isEmptySlot = !isTrialCell && isEmptyRestCell(cell);
        const isDropTarget = dropOverCellId === cell.id;
        const display = formatCellDisplay(displayCell);

        return (
          <div
            key={cell.id}
            draggable
            onDragStart={(e) => {
              e.stopPropagation();
              setStudioDragData(
                e,
                { kind: 'step', frameId: frame.id, cellId: cell.id, ...(laneId ? { laneId } : {}) },
                cell.notes.join(',') || '~',
              );
            }}
            onDragOver={(e) => {
              if (hasStudioDragData(e)) {
                e.preventDefault();
                e.stopPropagation();
                setDropOverCellId(cell.id);
                setDropOverRow(false);
              }
            }}
            onDragLeave={() => {
              if (dropOverCellId === cell.id) setDropOverCellId(null);
            }}
            onDrop={(e) => handleDropOnCell(e, cell.id, laneId)}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!isSelected) onSelectFrame();
              onSelectCell(cell.id, laneId ?? null);
              onToggleCellActive(cell.id, laneId);
            }}
            onClick={(e) => {
              e.stopPropagation();
              onSelectCell(cell.id, laneId ?? null);
              if (cell.active && cell.notes.length > 0) {
                auditionCellOnFrame(cell.notes, cell.variant ?? 0, laneBank);
              }
            }}
            className={`step-chip ${
              isTrialCell
                ? 'is-trial'
                : isEmptySlot
                  ? 'empty-slot'
                  : cell.active
                    ? 'active'
                    : 'muted-step'
            } ${isPlayingNow ? 'playhead' : ''} ${
              isCellSelected ? 'step-selected' : ''
            } ${isDropTarget ? 'drop-target' : ''}`}
            title={
              isTrialCell && trialState
                ? `Trial (${trialState.candidate.label}) — ←/→ candidate, ↑/↓ variation, Enter Keep, Esc Cancel`
                : isEmptySlot
                  ? `Step ${idx + 1} (Empty) — Click to Trial, or drag any sound/pad here`
                  : `Step ${idx + 1}: ${cell.notes.join(', ')} — Click to select/inspect · Click LED or Right-Click to mute · Drag to swap (Alt+Drag to copy)`
            }
          >
            <div className="step-top-bar">
              <span className="step-idx">{idx + 1}</span>
              {isTrialCell ? (
                <span className="step-trial-pill">Trial</span>
              ) : (
                <button
                  type="button"
                  className={`step-led-btn ${cell.active && !isEmptySlot ? 'on' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!isSelected) onSelectFrame();
                    onSelectCell(cell.id, laneId ?? null);
                    onToggleCellActive(cell.id, laneId);
                  }}
                  title={cell.active && !isEmptySlot ? 'Mute this step (~)' : 'Activate this step'}
                  aria-label={`Toggle step ${idx + 1} active`}
                />
              )}
            </div>

            <span className="step-val">{display.main}</span>
            {display.sub ? <span className="step-sub">{display.sub}</span> : null}

            <span className="step-badges">
              {displayCell.length > 1 ? <em className="step-len-badge">×{displayCell.length}</em> : null}
              {displayCell.variant ? <em className="badge-var">:{displayCell.variant}</em> : null}
              {displayCell.subdiv && displayCell.subdiv > 1 ? <em className="badge-rat">*{displayCell.subdiv}</em> : null}
              {displayCell.probability && displayCell.probability < 0.99 ? (
                <em className="badge-prob">?{Math.round(displayCell.probability * 100)}</em>
              ) : null}
              {displayCell.altValues && displayCell.altValues.length > 1 ? (
                <em className="badge-alt">&lt;&gt;</em>
              ) : null}
            </span>
          </div>
        );
      })}
    </div>
  );

  return (
    <div
      className={`track-row ${isSelected ? 'selected' : ''} ${frame.muted ? 'is-muted' : ''} ${
        collapsed ? 'is-collapsed' : ''
      } ${dropOverRow ? 'drop-over-row' : ''}`}
      style={{ '--frame-color': frame.color.startsWith('var(') ? frame.color : roleColorToken(frame.role) } as React.CSSProperties}
      onClick={onSelectFrame}
      onDragOver={(e) => {
        if (hasStudioDragData(e)) {
          e.preventDefault();
          setDropOverRow(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setDropOverRow(false);
        }
      }}
      onDrop={handleDropOnRow}
    >
      {/* Left Frame Mixer Header */}
      <div className="track-header">
        <div className="track-color-bar" style={{ background: 'var(--frame-color)' }} />

        <div className="track-meta">
          <div className="track-title-row">
            <button
              type="button"
              className="mini-icon-btn frame-collapse-btn"
              onClick={(e) => {
                e.stopPropagation();
                setCollapsed((prev) => !prev);
              }}
              aria-expanded={!collapsed}
              aria-label={collapsed ? 'Expand frame' : 'Collapse frame'}
              title={collapsed ? 'Expand frame' : 'Collapse frame'}
            >
              {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
            </button>
            <input
              type="text"
              className="track-name-input"
              value={frame.name}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                const name = e.target.value;
                onUpdateFrame((f) => ({ ...f, name }));
              }}
              aria-label="Frame name"
            />
            {isOffRole && (
              <span
                className="off-role-badge"
                title="Current sound is outside this role's typical palette"
              >
                off-role
              </span>
            )}
            <span className="orbit-badge" title={`FX Bus Orbit ${frame.params.orbit}`}>
              ORB {frame.params.orbit}
            </span>
          </div>

          <div className="track-selects-row" onClick={(e) => e.stopPropagation()}>
            <div className="role-picker-wrap" ref={rolePickerRef}>
              <button
                ref={roleBadgeBtnRef}
                type="button"
                className="role-badge-btn"
                aria-haspopup="dialog"
                aria-expanded={rolePickerOpen}
                aria-label={`Frame role: ${roleMeta.name}. Click to change role`}
                onClick={() => {
                  setRolePickerOpen((prev) => {
                    if (prev) setPendingRole(null);
                    return !prev;
                  });
                }}
              >
                <span className="role-badge-icon" style={{ color: roleMeta.colorToken }}>
                  <RoleIcon role={frame.role} size={12} />
                </span>
                <span className="role-badge-label">{roleMeta.name}</span>
                <ChevronDown size={11} className="role-badge-chevron" />
              </button>

              {rolePickerOpen && (
                <div
                  ref={rolePopoverRef}
                  className="role-picker-popover"
                  role="dialog"
                  aria-label="Change frame role"
                  style={
                    rolePopoverPos
                      ? {
                          left: `${rolePopoverPos.left}px`,
                          ...(rolePopoverPos.top !== undefined ? { top: `${rolePopoverPos.top}px` } : {}),
                          ...(rolePopoverPos.bottom !== undefined ? { bottom: `${rolePopoverPos.bottom}px` } : {}),
                          maxHeight: `${rolePopoverPos.maxHeight}px`,
                        }
                      : undefined
                  }
                >
                  {pendingRole === null ? (
                    <div className="role-picker-list">
                      {ROLE_CATALOG.map((meta) => (
                        <button
                          key={meta.id}
                          type="button"
                          className={`role-picker-item ${meta.id === frame.role ? 'current' : ''}`}
                          onClick={() => {
                            if (meta.id === frame.role) {
                              setRolePickerOpen(false);
                              return;
                            }
                            setPendingRole(meta.id);
                          }}
                        >
                          <span
                            className="role-picker-swatch"
                            style={{ background: meta.colorToken }}
                            aria-hidden="true"
                          />
                          <span className="role-picker-icon" style={{ color: meta.colorToken }}>
                            <RoleIcon role={meta.id} size={13} />
                          </span>
                          <span className="role-picker-name">{meta.name}</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="role-confirm-panel">
                      <div className="role-confirm-heading">
                        Change to {getRoleMeta(pendingRole).name}?
                      </div>
                      <div className="role-confirm-actions">
                        <button
                          type="button"
                          className="mini-btn accent full-width"
                          onClick={() => {
                            onChangeFrameRole(pendingRole, 'apply-defaults');
                            setPendingRole(null);
                            setRolePickerOpen(false);
                          }}
                        >
                          Apply new role defaults
                        </button>
                        <button
                          type="button"
                          className="mini-btn full-width"
                          onClick={() => {
                            onChangeFrameRole(pendingRole, 'keep-sound');
                            setPendingRole(null);
                            setRolePickerOpen(false);
                          }}
                        >
                          Keep my sound
                        </button>
                        <button
                          type="button"
                          className="mini-btn role-confirm-cancel full-width"
                          onClick={() => {
                            setPendingRole(null);
                            setRolePickerOpen(false);
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {frame.role !== 'custom' && (
              <select
                className="mini-select preset-select"
                aria-label="Frame preset"
                value={matchedPresetId}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) return;
                  const preset = getPresetById(val);
                  const useFallback = Boolean(
                    preset?.requiresSample &&
                      (sampleStatus === 'offline-synths-only' ||
                        !strudelRuntime.isSoundAvailable(preset.sound, preset.bank)),
                  );
                  onApplyPreset(val, useFallback);
                }}
              >
                {!matchedPresetId && <option value="">Preset…</option>}
                {rolePresets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}

            {laneMode ? (
              (() => {
                const currentBank = frame.source.bank ?? frame.params.bank ?? '';
                const hasCustomBank =
                  Boolean(currentBank) && !DRUM_BANKS.some((b) => b.id === currentBank);
                return (
                  <select
                    className="mini-select"
                    value={currentBank}
                    onChange={(e) => {
                      const bank = e.target.value;
                      onUpdateFrame((f) => applyBankToFrame(f, bank));
                    }}
                    aria-label="Drum machine bank"
                  >
                    {hasCustomBank && <option value={currentBank}>{currentBank}</option>}
                    {DRUM_BANKS.map((b) => (
                      <option key={b.id || 'default'} value={b.id}>{b.label}</option>
                    ))}
                  </select>
                );
              })()
            ) : frame.role !== 'custom' ? (
              (() => {
                const currentSound = frame.source.sound || frame.params.sound;
                const baseOptions =
                  frame.role === 'sampler' || frame.role === 'texture'
                    ? [...DIRT_SAMPLES, ...SYNTH_VOICES]
                    : SYNTH_VOICES;
                const hasCustomSound =
                  Boolean(currentSound) && !baseOptions.some((s) => s.id === currentSound);
                return (
                  <select
                    className="mini-select"
                    value={currentSound}
                    onChange={(e) => {
                      const sound = e.target.value;
                      onUpdateFrame((f) => applySynthToFrame(f, sound));
                    }}
                    aria-label="Synth voice"
                  >
                    {hasCustomSound && <option value={currentSound}>{currentSound}</option>}
                    {baseOptions.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                );
              })()
            ) : null}
          </div>

          {isSampleUnavailable && (
            <span
              className="sample-unavailable-tag"
              title="Sample pack unavailable — using synth fallback"
            >
              sample unavailable
            </span>
          )}

          {(showPitchToggle || showKeyControls) && (
            <div className="frame-key-controls" onClick={(e) => e.stopPropagation()}>
              {showPitchToggle && (
                <select
                  className="mini-select"
                  value={frame.pitchInput}
                  onChange={(e) => {
                    const pitchInput = e.target.value as 'notes' | 'degrees';
                    onUpdateFrame((f) => ({ ...f, pitchInput }));
                  }}
                  aria-label="Pitch input mode"
                  title="Switch between chromatic Notes and scale Degrees"
                >
                  <option value="notes">Notes</option>
                  <option value="degrees">Degrees</option>
                </select>
              )}

              {showKeyControls && (
                <>
                  <select
                    className="mini-select"
                    value={frame.key.mode}
                    onChange={(e) => {
                      const mode = e.target.value as FrameKeyMode;
                      onUpdateFrame((f) => ({
                        ...f,
                        key:
                          mode === 'custom'
                            ? {
                                mode: 'custom',
                                root: f.key.root || projectKey.root,
                                scale: f.key.scale || projectKey.scale,
                              }
                            : { mode },
                      }));
                    }}
                    aria-label="Frame key mode"
                    title="Frame Key Mode: Follow Project, Custom, or Free"
                  >
                    <option value="follow">Follow</option>
                    <option value="custom">Custom</option>
                    <option value="free">Free</option>
                  </select>

                  {frame.key.mode === 'custom' && (
                    <>
                      <select
                        className="mini-select"
                        value={frame.key.root || projectKey.root}
                        onChange={(e) => {
                          const root = e.target.value;
                          onUpdateFrame((f) => ({
                            ...f,
                            key: {
                              mode: 'custom',
                              root,
                              scale: f.key.scale || projectKey.scale,
                            },
                          }));
                        }}
                        aria-label="Frame custom key root"
                      >
                        {SCALE_ROOTS.map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                      <select
                        className="mini-select"
                        value={frame.key.scale || projectKey.scale}
                        onChange={(e) => {
                          const scale = e.target.value;
                          onUpdateFrame((f) => ({
                            ...f,
                            key: {
                              mode: 'custom',
                              root: f.key.root || projectKey.root,
                              scale,
                            },
                          }));
                        }}
                        aria-label="Frame custom scale"
                      >
                        {SCALE_TYPES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        <div className="track-mixer-controls" onClick={(e) => e.stopPropagation()}>
          <div className="ms-buttons">
            <button
              type="button"
              className={`ms-btn mute ${frame.muted ? 'active' : ''}`}
              onClick={() => onUpdateFrame((f) => ({ ...f, muted: !f.muted }))}
              title="Mute Frame"
            >
              M
            </button>
            <button
              type="button"
              className={`ms-btn solo ${frame.solo ? 'active' : ''}`}
              onClick={() => onUpdateFrame((f) => ({ ...f, solo: !f.solo }))}
              title="Solo Frame"
            >
              S
            </button>
          </div>

          <RotaryKnob
            label="VOL"
            size="sm"
            value={frame.params.gain}
            min={0}
            max={1.3}
            step={0.02}
            defaultValue={0.75}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(gain) => onUpdateFrame((f) => ({ ...f, params: { ...f.params, gain } }))}
          />
          <RotaryKnob
            label="PAN"
            size="sm"
            bipolar
            value={frame.params.pan}
            min={0}
            max={1}
            step={0.02}
            defaultValue={0.5}
            format={(v) =>
              Math.abs(v - 0.5) < 0.03
                ? 'C'
                : v < 0.5
                  ? `L${Math.round((0.5 - v) * 200)}`
                  : `R${Math.round((v - 0.5) * 200)}`
            }
            onChange={(pan) => onUpdateFrame((f) => ({ ...f, params: { ...f.params, pan } }))}
          />
        </div>
      </div>

      {/* Right Pattern Body */}
      <div className="track-body">
        {collapsed && (
          <div className="track-collapsed-summary" onClick={(e) => e.stopPropagation()}>
            <span className="collapsed-summary-meta">
              {frame.role === 'custom'
                ? 'Raw Strudel code'
                : laneMode
                  ? `${frame.lanes?.length ?? 0} lanes · ${currentStepCount} steps`
                  : `${currentStepCount} steps · ${frame.source.sound || frame.params.sound}`}
              {activePreset ? ` · ${activePreset.name}` : ''}
            </span>
            <div className="collapsed-summary-actions">
              <button
                type="button"
                className="mini-icon-btn"
                onClick={onDuplicateFrame}
                title="Duplicate Frame"
                aria-label="Duplicate Frame"
              >
                <Copy size={13} />
              </button>
              {canDelete && (
                <button
                  type="button"
                  className="mini-icon-btn danger"
                  onClick={onDeleteFrame}
                  title="Delete Frame"
                  aria-label="Delete Frame"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          </div>
        )}

        <div className="track-pattern-area">
          {frame.role === 'custom' ? (
            <div className="custom-track-editor" onClick={(e) => e.stopPropagation()}>
              <div className="custom-track-toolbar">
                <button
                  type="button"
                  className="mini-icon-btn"
                  onClick={onDuplicateFrame}
                  title="Duplicate Frame"
                >
                  <Copy size={13} />
                </button>
                {canDelete && (
                  <button
                    type="button"
                    className="mini-icon-btn danger"
                    onClick={onDeleteFrame}
                    title="Delete Frame"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
              <textarea
                value={frame.customCode}
                placeholder='s("bd [sd,cp] hh*4").bank("RolandTR909").room(0.4)'
                onChange={(e) => {
                  const customCode = e.target.value;
                  onUpdateFrame((f) => ({ ...f, customCode }));
                }}
              />
            </div>
          ) : (
            <>
              {/* Step Grid, Multi-Lane Drum Stack, or Euclidean Visualizer */}
              <div className={`steps-grid-wrap ${laneMode && !euclidOn ? 'is-lane-stack' : ''}`}>
              {euclidOn ? (
                <div className="euclid-bar" onClick={(e) => e.stopPropagation()}>
                  <div className="euclid-dots">
                    {generateEuclidean(
                      frame.transforms.euclid.pulses,
                      frame.transforms.euclid.steps,
                      frame.transforms.euclid.offset,
                    ).map((hit, idx) => (
                      <span
                        key={idx}
                        className={`euclid-dot ${hit ? 'hit' : ''} ${
                          activePlayheadStep >= 0 &&
                          Math.floor(
                            (activePlayheadStep / Math.max(1, currentStepCount)) *
                              frame.transforms.euclid.steps,
                          ) === idx
                            ? 'now'
                            : ''
                        }`}
                      >
                        {hit ? frame.transforms.euclid.sound : '·'}
                      </span>
                    ))}
                  </div>
                  <div className="euclid-controls">
                    <label>
                      Sound
                      <input
                        type="text"
                        value={frame.transforms.euclid.sound}
                        onChange={(e) =>
                          onUpdateFrame((f) => ({
                            ...f,
                            transforms: {
                              ...f.transforms,
                              euclid: { ...f.transforms.euclid, sound: e.target.value },
                            },
                          }))
                        }
                      />
                    </label>
                    <label>
                      Pulses ({frame.transforms.euclid.pulses})
                      <input
                        type="range"
                        min={0}
                        max={frame.transforms.euclid.steps}
                        value={frame.transforms.euclid.pulses}
                        onChange={(e) =>
                          onUpdateFrame((f) => ({
                            ...f,
                            transforms: {
                              ...f.transforms,
                              euclid: { ...f.transforms.euclid, pulses: Number(e.target.value) },
                            },
                          }))
                        }
                      />
                    </label>
                    <label>
                      Steps ({frame.transforms.euclid.steps})
                      <input
                        type="range"
                        min={2}
                        max={24}
                        value={frame.transforms.euclid.steps}
                        onChange={(e) =>
                          onUpdateFrame((f) => {
                            const steps = Number(e.target.value);
                            return {
                              ...f,
                              transforms: {
                                ...f.transforms,
                                euclid: {
                                  ...f.transforms.euclid,
                                  steps,
                                  pulses: Math.min(steps, f.transforms.euclid.pulses),
                                },
                              },
                            };
                          })
                        }
                      />
                    </label>
                    <label>
                      Rot ({frame.transforms.euclid.offset})
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, frame.transforms.euclid.steps - 1)}
                        value={frame.transforms.euclid.offset}
                        onChange={(e) =>
                          onUpdateFrame((f) => ({
                            ...f,
                            transforms: {
                              ...f.transforms,
                              euclid: { ...f.transforms.euclid, offset: Number(e.target.value) },
                            },
                          }))
                        }
                      />
                    </label>
                    <button type="button" className="mini-btn accent" onClick={handleBakeEuclid}>
                      Bake to Steps
                    </button>
                  </div>
                </div>
              ) : laneMode ? (
                <div className="drum-lanes-stack">
                  {(frame.lanes ?? []).map((lane) => {
                    const hasCustomSound = !laneSoundOptions.some((o) => o.id === lane.sound);
                    return (
                      <div
                        key={lane.id}
                        className={`drum-lane-row ${dropOverLaneId === lane.id ? 'drop-over-lane' : ''}`}
                        onDragOver={(e) => {
                          if (hasStudioDragData(e)) {
                            e.preventDefault();
                            e.stopPropagation();
                            setDropOverLaneId(lane.id);
                            setDropOverRow(false);
                          }
                        }}
                        onDragLeave={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                            setDropOverLaneId((prev) => (prev === lane.id ? null : prev));
                          }
                        }}
                        onDrop={(e) => handleDropOnLane(e, lane.id)}
                      >
                        <div className="drum-lane-head" onClick={(e) => e.stopPropagation()}>
                          <select
                            className="mini-select"
                            value={lane.sound}
                            onChange={(e) => {
                              const nextSound = e.target.value;
                              onUpdateLane(lane.id, (l) => ({
                                ...l,
                                sound: nextSound,
                                cells: l.cells.map((c) =>
                                  c.active && c.notes.length === 1 && c.notes[0] === l.sound
                                    ? { ...c, notes: [nextSound] }
                                    : c,
                                ),
                              }));
                            }}
                            aria-label={`Lane sound (${lane.sound})`}
                          >
                            {hasCustomSound && <option value={lane.sound}>{lane.sound}</option>}
                            {laneSoundOptions.map((opt) => (
                              <option key={opt.id} value={opt.id}>{opt.label}</option>
                            ))}
                          </select>

                          <button
                            type="button"
                            className={`ms-btn mute ${lane.mute ? 'active' : ''}`}
                            onClick={() => onUpdateLane(lane.id, (l) => ({ ...l, mute: !l.mute }))}
                            title="Mute Lane"
                            aria-label={`Mute lane ${lane.sound}`}
                          >
                            M
                          </button>

                          {(frame.lanes?.length ?? 0) > 1 && (
                            <button
                              type="button"
                              className="mini-icon-btn danger"
                              onClick={() => onDeleteLane(lane.id)}
                              title="Remove Lane"
                              aria-label={`Remove lane ${lane.sound}`}
                            >
                              <X size={11} />
                            </button>
                          )}
                        </div>

                        {renderCellGrid(lane.cells, lane.id, lane.bank)}
                      </div>
                    );
                  })}

                </div>
              ) : (
                renderCellGrid(frame.cells ?? [])
              )}

              {/* Step Length & Frame Utility Strip */}
              <div className="track-step-tools" onClick={(e) => e.stopPropagation()}>
                <span className="step-count-pill" title="Steps per Loop">
                  {euclidOn
                    ? `${frame.transforms.euclid.pulses}/${frame.transforms.euclid.steps}`
                    : `${currentStepCount} ST`}
                </span>
                {loopBars > 1 && activePlayheadStep >= 0 && activePlayheadBar !== undefined && (
                  <span className="step-count-pill">B{activePlayheadBar + 1}/{loopBars}</span>
                )}
                {laneMode && !euclidOn && (
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => onAddLane()}
                    title="Add Drum/Percussion Lane"
                  >
                    <Plus size={11} /> Lane
                  </button>
                )}
                <button
                  type="button"
                  className="mini-btn"
                  onClick={handleRemoveLast}
                  title="Remove last step"
                >
                  −
                </button>
                <button
                  type="button"
                  className="mini-btn accent"
                  onClick={() => handleAddEmptySteps(1)}
                  title="Add 1 empty step slot (drag or click any sound to fill)"
                >
                  +1
                </button>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => handleAddEmptySteps(4)}
                  title="Add 4 empty step slots"
                >
                  +4
                </button>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={handleDoubleLength}
                  title="Duplicate current steps (×2)"
                >
                  ×2
                </button>
                <button
                  type="button"
                  className={`mini-icon-btn ${euclidOn ? 'active' : ''}`}
                  onClick={() =>
                    onUpdateFrame((f) => ({
                      ...f,
                      transforms: {
                        ...f.transforms,
                        euclid: { ...f.transforms.euclid, enabled: !f.transforms.euclid.enabled },
                      },
                    }))
                  }
                  title="Toggle Euclidean Rhythm Generator (k,n,r)"
                >
                  <Shapes size={13} />
                </button>
                <button
                  type="button"
                  className={`mini-icon-btn ${miniVisible ? 'active' : ''}`}
                  onClick={() => setShowMiniRow((prev) => !prev)}
                  aria-pressed={miniVisible}
                  aria-label="Toggle Mini-Notation bar"
                  title="Toggle Mini-Notation bar (</>)"
                >
                  <Code2 size={13} />
                </button>
                <button
                  type="button"
                  className="mini-icon-btn"
                  onClick={onDuplicateFrame}
                  title="Duplicate Frame"
                >
                  <Copy size={13} />
                </button>
                {canDelete && (
                  <button
                    type="button"
                    className="mini-icon-btn danger"
                    onClick={onDeleteFrame}
                    title="Delete Frame"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>

            {/* Inline Trial Bar */}
            {trialState &&
              trialState.frameId === frame.id &&
              onStepTrial &&
              onCommitTrial &&
              onCancelTrial && (
                <TrialInlineBar
                  trial={trialState}
                  onStep={onStepTrial}
                  onCommit={onCommitTrial}
                  onCancel={onCancelTrial}
                />
              )}

            {/* Inline Mini-Notation Bar */}
            {miniVisible && (
              <div className="mini-notation-bar" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className={`mini-pill ${frame.useRawMini ? 'active' : ''}`}
                  onClick={() =>
                    onUpdateFrame((f) => ({
                      ...f,
                      useRawMini: !f.useRawMini,
                      rawMini: !f.useRawMini && !f.rawMini ? miniPreview : f.rawMini,
                    }))
                  }
                  title="Switch between visual Step Chips and raw Strudel Mini-Notation editing"
                >
                  {frame.useRawMini ? 'RAW MINI' : 'MINI'}
                </button>
                {frame.useRawMini ? (
                  <input
                    type="text"
                    className="mini-raw-input"
                    value={frame.rawMini}
                    onChange={(e) => {
                      const rawMini = e.target.value;
                      onUpdateFrame((f) => ({ ...f, rawMini }));
                    }}
                  />
                ) : (
                  <code className="mini-preview-text">"{miniPreview}"</code>
                )}
                {frame.useRawMini && (
                  <button
                    type="button"
                    className="mini-icon-btn"
                    onClick={() => onUpdateFrame((f) => ({ ...f, useRawMini: false }))}
                    title="Return to visual Step Chips"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            )}
          </>
        )}
        </div>
      </div>
    </div>
  );
});
