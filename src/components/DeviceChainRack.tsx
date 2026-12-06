import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import {
  getMacrosForRole,
  getRoleMeta,
  ROLE_CATALOG,
} from '../data/roleCatalog';
import {
  createDefaultParams,
  createDefaultTransforms,
  DRUM_BANKS,
} from '../data/soundCatalog';
import {
  getEffectiveStepsPerBar,
  getTargetCellCount,
  isLaneRole,
  resizeCellsToCount,
  stepsPerBarForGrid,
} from '../engine/frameHelpers';
import { SCALE_ROOTS, SCALE_TYPES } from '../engine/musicTheory';
import type {
  EveryAction,
  Frame,
  FrameKeyMode,
  FrameParams,
  GridResolution,
  LoopBars,
  ModConfig,
  ModTarget,
  ModWave,
  ProjectKey,
  Role,
  SometimesAction,
  TransformConfig,
} from '../types/studio';
import { RoleIcon } from './ui/RoleIcon';
import { RotaryKnob } from './ui/RotaryKnob';

type SoundDesignerTab =
  | 'source'
  | 'envelope'
  | 'filter'
  | 'drive'
  | 'space'
  | 'modulation'
  | 'pattern'
  | 'frame';

interface DeviceChainRackProps {
  frame: Frame | undefined;
  open: boolean;
  height: number;
  projectKey: ProjectKey;
  grid: GridResolution;
  loopBars: LoopBars;
  onToggleOpen: () => void;
  onStartResize?: (e: React.PointerEvent) => void;
  isResizing?: boolean;
  onUpdateFrame: (updater: (f: Frame) => Frame) => void;
  onChangeFrameRole: (
    frameId: string,
    role: Role,
    mode: 'apply-defaults' | 'keep-sound',
  ) => void;
}

const VOWELS: Array<{ id: FrameParams['vowel']; label: string }> = [
  { id: '', label: 'OFF' },
  { id: 'a', label: 'A' },
  { id: 'e', label: 'E' },
  { id: 'i', label: 'I' },
  { id: 'o', label: 'O' },
  { id: 'u', label: 'U' },
];

const SD_TABS: Array<{ id: SoundDesignerTab; label: string }> = [
  { id: 'source', label: 'Source' },
  { id: 'envelope', label: 'Envelope' },
  { id: 'filter', label: 'Filter' },
  { id: 'drive', label: 'Drive' },
  { id: 'space', label: 'Space' },
  { id: 'modulation', label: 'Modulation' },
  { id: 'pattern', label: 'Pattern FX' },
  { id: 'frame', label: 'Frame' },
];

const PITCHED_ROLES: ReadonlySet<Role> = new Set([
  'bass',
  'lead',
  'chords',
  'pad',
  'arp',
]);

const STEPS_PER_BAR_OPTIONS = [4, 6, 8, 12, 16, 24, 32] as const;

const MOD_WAVES: Array<{ id: ModWave; label: string }> = [
  { id: 'sine', label: 'Sine' },
  { id: 'saw', label: 'Saw' },
  { id: 'tri', label: 'Tri' },
  { id: 'square', label: 'Square' },
  { id: 'perlin', label: 'Perlin' },
  { id: 'rand', label: 'Rand' },
];

const MOD_TARGET_META: Array<{
  target: ModTarget;
  label: string;
  defaultMin: number;
  defaultMax: number;
  step: number;
  boundsMin: number;
  boundsMax: number;
}> = [
  { target: 'lpf', label: 'LPF', defaultMin: 300, defaultMax: 3000, step: 10, boundsMin: 20, boundsMax: 20000 },
  { target: 'hpf', label: 'HPF', defaultMin: 80, defaultMax: 1200, step: 10, boundsMin: 20, boundsMax: 16000 },
  { target: 'pan', label: 'PAN', defaultMin: 0.1, defaultMax: 0.9, step: 0.05, boundsMin: 0, boundsMax: 1 },
  { target: 'fm', label: 'FM', defaultMin: 0, defaultMax: 4, step: 0.1, boundsMin: 0, boundsMax: 24 },
  { target: 'gain', label: 'GAIN', defaultMin: 0.3, defaultMax: 0.9, step: 0.02, boundsMin: 0, boundsMax: 1.5 },
  { target: 'detune', label: 'DETUNE', defaultMin: 0.05, defaultMax: 0.5, step: 0.01, boundsMin: 0, boundsMax: 1 },
  { target: 'speed', label: 'SPEED', defaultMin: 0.5, defaultMax: 1.5, step: 0.05, boundsMin: -4, boundsMax: 4 },
];

export const DeviceChainRack: React.FC<DeviceChainRackProps> = React.memo(({
  frame,
  open,
  height,
  projectKey,
  grid,
  loopBars,
  onToggleOpen,
  onStartResize,
  isResizing = false,
  onUpdateFrame,
  onChangeFrameRole,
}) => {
  const [activeTab, setActiveTab] = useState<SoundDesignerTab>('source');
  const [pendingRole, setPendingRole] = useState<Role | null>(null);

  useEffect(() => {
    setPendingRole(null);
  }, [frame?.id, frame?.role]);

  const setParam = <K extends keyof FrameParams>(key: K, val: FrameParams[K]) => {
    onUpdateFrame((f) => ({
      ...f,
      params: { ...f.params, [key]: val },
    }));
  };

  const setMod = (target: ModTarget, cfg: ModConfig | undefined) => {
    onUpdateFrame((f) => {
      const nextMods = { ...f.params.mods };
      if (!cfg) delete nextMods[target];
      else nextMods[target] = cfg;
      return {
        ...f,
        params: { ...f.params, mods: nextMods },
      };
    });
  };

  const setTransform = <K extends keyof TransformConfig>(key: K, val: TransformConfig[K]) => {
    onUpdateFrame((f) => ({
      ...f,
      transforms: { ...f.transforms, [key]: val },
    }));
  };

  const resetChain = () => {
    onUpdateFrame((f) => {
      const { presetId: _discarded, ...rest } = f;
      return {
        ...rest,
        source: {
          sound: f.source.sound || f.params.sound,
          ...(f.source.bank !== undefined ? { bank: f.source.bank } : {}),
        },
        octave: f.octave ?? f.params.noteOctave,
        params: createDefaultParams({
          sound: f.source.sound || f.params.sound,
          bank: f.source.bank ?? f.params.bank,
          noteOctave: f.octave ?? f.params.noteOctave,
          orbit: f.params.orbit,
        }),
        transforms: createDefaultTransforms(),
      };
    });
  };

  const applyStepsPerBar = (nextVal: number | undefined) => {
    const normalized =
      nextVal === undefined
        ? undefined
        : Math.max(1, Math.min(64, Math.round(nextVal)));
    onUpdateFrame((f) => {
      if (f.role === 'custom') return f;
      const targetCount = getTargetCellCount({ stepsPerBar: normalized }, loopBars, grid);
      const nextLanes = f.lanes
        ? f.lanes.map((lane) => ({
            ...lane,
            cells: resizeCellsToCount(lane.cells, targetCount),
          }))
        : undefined;
      const nextCells = f.cells ? resizeCellsToCount(f.cells, targetCount) : undefined;
      const { stepsPerBar: _discarded, ...rest } = f;
      return {
        ...rest,
        ...(normalized !== undefined ? { stepsPerBar: normalized } : {}),
        ...(nextLanes !== undefined ? { lanes: nextLanes } : {}),
        ...(nextCells !== undefined ? { cells: nextCells } : {}),
      };
    });
  };

  const p = frame?.params;
  const tf = frame?.transforms;
  const roleMeta = frame ? getRoleMeta(frame.role) : null;
  const macros = frame ? getMacrosForRole(frame.role) : [];
  const activeModCount = p
    ? MOD_TARGET_META.filter(({ target }) => Boolean(p.mods[target]?.enabled)).length
    : 0;
  const isMelodicNonLane = frame ? !isLaneRole(frame.role) && frame.role !== 'custom' : false;
  const isPitchedRole = frame ? PITCHED_ROLES.has(frame.role) : false;

  // Live SVG ADSR curve preview
  const adsrPath = p
    ? (() => {
        const aW = Math.min(28, (p.attack / 1.5) * 28 + 3);
        const dW = Math.min(34, (p.decay / 2) * 34 + 6);
        const sY = 30 - p.sustain * 24;
        const rW = Math.min(32, (p.release / 2) * 32 + 4);
        return `M 2 30 L ${2 + aW} 4 L ${2 + aW + dW} ${sY.toFixed(1)} L ${96 - rW} ${sY.toFixed(1)} L 98 30`;
      })()
    : '';

  return (
    <section
      className={`sound-designer-shell ${open ? 'is-open' : 'is-collapsed'}`}
      style={open ? { height } : undefined}
      aria-label="Sound Designer"
    >
      {open && onStartResize && (
        <div
          className={`resize-handle-y ${isResizing ? 'is-dragging' : ''}`}
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize Sound Designer"
          onPointerDown={onStartResize}
        />
      )}

      <div className="sound-designer-bar">
        <div className="sound-designer-title">
          <span className="panel-title">SOUND DESIGNER</span>
          {frame && roleMeta ? (
            <span className="module-badge sd-frame-badge">
              <RoleIcon role={frame.role} size={13} />
              <span>{frame.name} · {roleMeta.name}</span>
            </span>
          ) : (
            <span className="muted-hint">No frame selected</span>
          )}
        </div>
        <div className="sound-designer-actions">
          {frame && (
            <button
              type="button"
              className="mini-icon-btn"
              onClick={resetChain}
              title="Reset FX & Transforms on this frame"
              aria-label="Reset FX and transforms"
            >
              <RotateCcw size={12} />
            </button>
          )}
          <button
            type="button"
            className="mini-btn"
            onClick={onToggleOpen}
            title={open ? 'Collapse Sound Designer' : 'Expand Sound Designer'}
            aria-label={open ? 'Collapse Sound Designer' : 'Expand Sound Designer'}
          >
            {open ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
          </button>
        </div>
      </div>

      {open &&
        (!frame || !p || !tf ? (
          <div className="sound-designer-empty">Select a frame to shape its sound</div>
        ) : (
          <div className="sound-designer-body" aria-label="Strudel Device Chain Rack">
            {/* Row 1 — 6 Role Macros Strip */}
            {macros.length > 0 ? (
              <div className="sd-macro-strip" aria-label="Role Macros">
                <span className="sd-macro-label">MACROS</span>
                <div className="sd-macro-knobs">
                  {macros.map((macro) => (
                    <div key={macro.id} className="macro-knob">
                      <RotaryKnob
                        label={macro.label}
                        strudelMethod={macro.strudelMethod}
                        value={macro.getValue(frame)}
                        min={macro.min}
                        max={macro.max}
                        step={macro.step}
                        defaultValue={macro.defaultValue}
                        logarithmic={macro.logarithmic}
                        bipolar={macro.bipolar}
                        accentColor={roleMeta?.colorToken ?? 'var(--accent)'}
                        format={macro.format}
                        modConfig={macro.modTarget ? p.mods[macro.modTarget] : undefined}
                        onModChange={
                          macro.modTarget
                            ? (cfg) => setMod(macro.modTarget!, cfg)
                            : undefined
                        }
                        onChange={(v) => onUpdateFrame((f) => macro.setValue(f, v))}
                      />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="sd-macro-strip is-empty">
                <span className="muted-hint">
                  Custom code frame — edit raw Strudel code in the Scene row.
                </span>
              </div>
            )}

            {/* Row 2 — 8 Tabs */}
            <div className="sd-tabs" role="tablist" aria-label="Sound Designer Sections">
              {SD_TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`sd-tab-${tab.id}`}
                    aria-selected={isActive}
                    aria-controls={`sd-panel-${tab.id}`}
                    className={`sd-tab ${isActive ? 'is-active' : ''}`}
                    onClick={() => setActiveTab(tab.id)}
                  >
                    <span>{tab.label}</span>
                    {tab.id === 'modulation' && activeModCount > 0 && (
                      <span className="sd-tab-badge">({activeModCount})</span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Active Tab Panel */}
            <div
              className="sd-tab-panel"
              role="tabpanel"
              id={`sd-panel-${activeTab}`}
              aria-labelledby={`sd-tab-${activeTab}`}
            >
              {activeTab === 'source' && (
                <div className="sd-tab-knobs">
                  {isMelodicNonLane && (
                    <RotaryKnob
                      label="OCTAVE"
                      strudelMethod="noteOctave"
                      value={frame.octave ?? p.noteOctave}
                      min={1}
                      max={6}
                      step={1}
                      defaultValue={3}
                      format={(v) => `C${Math.round(v)}`}
                      onChange={(v) =>
                        onUpdateFrame((f) => ({
                          ...f,
                          octave: v,
                          params: { ...f.params, noteOctave: v },
                        }))
                      }
                    />
                  )}
                  {(frame.source.sound || p.sound) === 'supersaw' && (
                    <RotaryKnob
                      label="DETUNE"
                      strudelMethod=".detune()"
                      value={p.detune}
                      min={0}
                      max={1}
                      step={0.01}
                      defaultValue={0.15}
                      modConfig={p.mods.detune}
                      onModChange={(cfg) => setMod('detune', cfg)}
                      onChange={(v) => setParam('detune', v)}
                    />
                  )}
                  <RotaryKnob
                    label="FM DEPTH"
                    strudelMethod=".fm()"
                    value={p.fm}
                    min={0}
                    max={12}
                    step={0.1}
                    defaultValue={0}
                    format={(v) => v.toFixed(1)}
                    modConfig={p.mods.fm}
                    onModChange={(cfg) => setMod('fm', cfg)}
                    onChange={(v) => setParam('fm', v)}
                  />
                  <RotaryKnob
                    label="FM RATIO"
                    strudelMethod=".fmh()"
                    value={p.fmh}
                    min={0.5}
                    max={8}
                    step={0.5}
                    defaultValue={2}
                    format={(v) => `${v}x`}
                    onChange={(v) => setParam('fmh', v)}
                  />
                  <RotaryKnob
                    label="SPEED"
                    strudelMethod=".speed()"
                    value={p.speed}
                    min={-2}
                    max={2}
                    step={0.05}
                    defaultValue={1}
                    bipolar
                    format={(v) => `${v.toFixed(2)}x`}
                    modConfig={p.mods.speed}
                    onModChange={(cfg) => setMod('speed', cfg)}
                    onChange={(v) => setParam('speed', v)}
                  />
                  <RotaryKnob
                    label="CLIP"
                    strudelMethod=".clip()"
                    value={p.clip}
                    min={0.1}
                    max={2}
                    step={0.05}
                    defaultValue={1}
                    format={(v) => `${Math.round(v * 100)}%`}
                    onChange={(v) => setParam('clip', v)}
                  />
                </div>
              )}

              {activeTab === 'envelope' && (
                <div className="sd-envelope-row">
                  <svg
                    width="112"
                    height="38"
                    viewBox="0 0 100 34"
                    className="adsr-svg"
                    aria-label="ADSR envelope curve"
                  >
                    <path
                      d={adsrPath}
                      fill="none"
                      stroke="var(--accent-secondary)"
                      strokeWidth="2"
                    />
                  </svg>
                  <div className="sd-tab-knobs">
                    <RotaryKnob
                      label="GAIN"
                      strudelMethod=".gain()"
                      value={p.gain}
                      min={0}
                      max={1.3}
                      step={0.02}
                      defaultValue={0.85}
                      format={(v) => `${Math.round(v * 100)}%`}
                      modConfig={p.mods.gain}
                      onModChange={(cfg) => setMod('gain', cfg)}
                      onChange={(v) => setParam('gain', v)}
                    />
                    <RotaryKnob
                      label="ATTACK"
                      strudelMethod=".attack()"
                      value={p.attack}
                      min={0.001}
                      max={1.5}
                      step={0.005}
                      defaultValue={0.005}
                      logarithmic
                      format={(v) => (v < 0.1 ? `${Math.round(v * 1000)}ms` : `${v.toFixed(2)}s`)}
                      onChange={(v) => setParam('attack', v)}
                    />
                    <RotaryKnob
                      label="DECAY"
                      strudelMethod=".decay()"
                      value={p.decay}
                      min={0.02}
                      max={2}
                      step={0.02}
                      defaultValue={0.25}
                      format={(v) => `${v.toFixed(2)}s`}
                      onChange={(v) => setParam('decay', v)}
                    />
                    <RotaryKnob
                      label="SUSTAIN"
                      strudelMethod=".sustain()"
                      value={p.sustain}
                      min={0}
                      max={1}
                      step={0.02}
                      defaultValue={0.6}
                      format={(v) => `${Math.round(v * 100)}%`}
                      onChange={(v) => setParam('sustain', v)}
                    />
                    <RotaryKnob
                      label="RELEASE"
                      strudelMethod=".release()"
                      value={p.release}
                      min={0.02}
                      max={2.5}
                      step={0.02}
                      defaultValue={0.15}
                      format={(v) => `${v.toFixed(2)}s`}
                      onChange={(v) => setParam('release', v)}
                    />
                  </div>
                </div>
              )}

              {activeTab === 'filter' && (
                <div className="sd-filter-row">
                  <div className="sd-inline-control">
                    <span className="sd-control-label">VOWEL</span>
                    <div className="vowel-pills" title="Formant Vowel Filter (.vowel)">
                      {VOWELS.map((vw) => (
                        <button
                          key={vw.id || 'off'}
                          type="button"
                          className={`mini-pill ${p.vowel === vw.id ? 'active' : ''}`}
                          onClick={() => setParam('vowel', vw.id)}
                        >
                          {vw.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="sd-tab-knobs">
                    <RotaryKnob
                      label="LPF CUT"
                      strudelMethod=".lpf()"
                      value={p.lpf}
                      min={80}
                      max={20000}
                      step={10}
                      defaultValue={20000}
                      logarithmic
                      format={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}Hz`)}
                      modConfig={p.mods.lpf}
                      onModChange={(cfg) => setMod('lpf', cfg)}
                      onChange={(v) => setParam('lpf', v)}
                    />
                    <RotaryKnob
                      label="LPF RES"
                      strudelMethod=".lpq()"
                      value={p.lpq}
                      min={1}
                      max={20}
                      step={0.5}
                      defaultValue={1}
                      format={(v) => v.toFixed(1)}
                      onChange={(v) => setParam('lpq', v)}
                    />
                    <RotaryKnob
                      label="ACID ENV"
                      strudelMethod=".lpenv()"
                      value={p.lpenv}
                      min={-6}
                      max={8}
                      step={0.2}
                      defaultValue={0}
                      bipolar
                      format={(v) => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1))}
                      onChange={(v) => setParam('lpenv', v)}
                    />
                    <RotaryKnob
                      label="ENV DEC"
                      strudelMethod=".lpd()"
                      value={p.lpd}
                      min={0.02}
                      max={1}
                      step={0.02}
                      defaultValue={0.2}
                      format={(v) => `${v.toFixed(2)}s`}
                      onChange={(v) => setParam('lpd', v)}
                    />
                    <RotaryKnob
                      label="HPF CUT"
                      strudelMethod=".hpf()"
                      value={p.hpf}
                      min={20}
                      max={8000}
                      step={10}
                      defaultValue={20}
                      logarithmic
                      format={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}Hz`)}
                      modConfig={p.mods.hpf}
                      onModChange={(cfg) => setMod('hpf', cfg)}
                      onChange={(v) => setParam('hpf', v)}
                    />
                  </div>
                </div>
              )}

              {activeTab === 'drive' && (
                <div className="sd-tab-knobs">
                  <RotaryKnob
                    label="SHAPE"
                    strudelMethod=".shape()"
                    value={p.shape}
                    min={0}
                    max={0.95}
                    step={0.02}
                    defaultValue={0}
                    format={(v) => `${Math.round(v * 100)}%`}
                    onChange={(v) => setParam('shape', v)}
                  />
                  <RotaryKnob
                    label="DISTORT"
                    strudelMethod=".distort()"
                    value={p.distort}
                    min={0}
                    max={4}
                    step={0.1}
                    defaultValue={0}
                    format={(v) => v.toFixed(1)}
                    onChange={(v) => setParam('distort', v)}
                  />
                  <RotaryKnob
                    label="BITCRUSH"
                    strudelMethod=".crush()"
                    value={p.crush ?? 16}
                    min={2}
                    max={16}
                    step={1}
                    defaultValue={16}
                    format={(v) => (v >= 16 ? 'OFF' : `${Math.round(v)}b`)}
                    onChange={(v) => setParam('crush', v >= 16 ? null : v)}
                  />
                  <RotaryKnob
                    label="SR REDUCE"
                    strudelMethod=".coarse()"
                    value={p.coarse ?? 1}
                    min={1}
                    max={24}
                    step={1}
                    defaultValue={1}
                    format={(v) => (v <= 1 ? 'OFF' : `÷${Math.round(v)}`)}
                    onChange={(v) => setParam('coarse', v <= 1 ? null : v)}
                  />
                </div>
              )}

              {activeTab === 'space' && (
                <div className="sd-space-row">
                  <div className="sd-inline-control">
                    <span className="sd-control-label">STEREO &amp; BUS</span>
                    <div className="space-flags">
                      <button
                        type="button"
                        className={`mini-pill ${p.juxRev ? 'active' : ''}`}
                        onClick={() => setParam('juxRev', !p.juxRev)}
                        title=".jux(rev) — play reversed pattern in opposite stereo channel"
                      >
                        JUX(REV)
                      </button>
                      <select
                        className="mini-select"
                        value={p.orbit}
                        onChange={(e) => setParam('orbit', Number(e.target.value))}
                        title="Audio Bus Orbit (.orbit)"
                        aria-label="Audio bus orbit"
                      >
                        {[1, 2, 3, 4, 5, 6].map((o) => (
                          <option key={o} value={o}>ORB {o}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="sd-tab-knobs">
                    <RotaryKnob
                      label="ROOM"
                      strudelMethod=".room()"
                      value={p.room}
                      min={0}
                      max={1}
                      step={0.02}
                      defaultValue={0}
                      format={(v) => `${Math.round(v * 100)}%`}
                      onChange={(v) => setParam('room', v)}
                    />
                    <RotaryKnob
                      label="SIZE"
                      strudelMethod=".size()"
                      value={p.size}
                      min={0.3}
                      max={6}
                      step={0.1}
                      defaultValue={2.0}
                      format={(v) => `${v.toFixed(1)}s`}
                      onChange={(v) => setParam('size', v)}
                    />
                    <RotaryKnob
                      label="DELAY"
                      strudelMethod=".delay()"
                      value={p.delay}
                      min={0}
                      max={1}
                      step={0.02}
                      defaultValue={0}
                      format={(v) => `${Math.round(v * 100)}%`}
                      onChange={(v) => setParam('delay', v)}
                    />
                    <RotaryKnob
                      label="DLY TIME"
                      strudelMethod=".delaytime()"
                      value={p.delayTime}
                      min={0.0625}
                      max={0.5}
                      step={0.0625}
                      defaultValue={0.1875}
                      format={(v) => `${Math.round(v * 16)}/16`}
                      onChange={(v) => setParam('delayTime', v)}
                    />
                    <RotaryKnob
                      label="FEEDBACK"
                      strudelMethod=".delayfeedback()"
                      value={p.delayFeedback}
                      min={0}
                      max={0.85}
                      step={0.02}
                      defaultValue={0.4}
                      format={(v) => `${Math.round(v * 100)}%`}
                      onChange={(v) => setParam('delayFeedback', v)}
                    />
                  </div>
                </div>
              )}

              {activeTab === 'modulation' && (
                <div className="sd-mod-list" aria-label="Signal LFO Modulators">
                  {MOD_TARGET_META.map((meta) => {
                    const cfg = p.mods[meta.target];
                    const isEnabled = Boolean(cfg?.enabled);
                    const wave = cfg?.wave ?? 'sine';
                    const modMin = cfg?.min ?? meta.defaultMin;
                    const modMax = cfg?.max ?? meta.defaultMax;
                    const cycles = cfg?.cycles ?? 4;

                    const updateModFields = (patch: Partial<ModConfig>) => {
                      setMod(meta.target, {
                        enabled: cfg?.enabled ?? true,
                        wave,
                        min: modMin,
                        max: modMax,
                        cycles,
                        ...patch,
                      });
                    };

                    return (
                      <div
                        key={meta.target}
                        className={`sd-mod-row ${isEnabled ? 'is-enabled' : ''}`}
                      >
                        <label className="sd-mod-enable">
                          <input
                            type="checkbox"
                            checked={isEnabled}
                            onChange={(e) => {
                              if (!cfg) {
                                setMod(meta.target, {
                                  enabled: e.target.checked,
                                  wave: 'sine',
                                  min: meta.defaultMin,
                                  max: meta.defaultMax,
                                  cycles: 4,
                                });
                              } else {
                                setMod(meta.target, { ...cfg, enabled: e.target.checked });
                              }
                            }}
                          />
                          <span className="sd-mod-target">{meta.label}</span>
                        </label>

                        <label className="sd-mod-field">
                          <span>Wave</span>
                          <select
                            className="mini-select"
                            value={wave}
                            onChange={(e) =>
                              updateModFields({
                                enabled: cfg ? cfg.enabled : true,
                                wave: e.target.value as ModWave,
                              })
                            }
                            aria-label={`${meta.label} modulator wave`}
                          >
                            {MOD_WAVES.map((w) => (
                              <option key={w.id} value={w.id}>{w.label}</option>
                            ))}
                          </select>
                        </label>

                        <label className="sd-mod-field">
                          <span>Min</span>
                          <input
                            type="number"
                            className="comb-num sd-mod-num"
                            min={meta.boundsMin}
                            max={meta.boundsMax}
                            step={meta.step}
                            value={modMin}
                            onChange={(e) => {
                              const next = Number(e.target.value);
                              if (!Number.isFinite(next)) return;
                              updateModFields({
                                enabled: cfg ? cfg.enabled : true,
                                min: next,
                              });
                            }}
                            aria-label={`${meta.label} modulator min`}
                          />
                        </label>

                        <label className="sd-mod-field">
                          <span>Max</span>
                          <input
                            type="number"
                            className="comb-num sd-mod-num"
                            min={meta.boundsMin}
                            max={meta.boundsMax}
                            step={meta.step}
                            value={modMax}
                            onChange={(e) => {
                              const next = Number(e.target.value);
                              if (!Number.isFinite(next)) return;
                              updateModFields({
                                enabled: cfg ? cfg.enabled : true,
                                max: next,
                              });
                            }}
                            aria-label={`${meta.label} modulator max`}
                          />
                        </label>

                        <label className="sd-mod-field">
                          <span>Cycles</span>
                          <input
                            type="number"
                            className="comb-num sd-mod-num"
                            min={0.25}
                            max={32}
                            step={0.5}
                            value={cycles}
                            onChange={(e) => {
                              const next = Number(e.target.value);
                              if (!Number.isFinite(next)) return;
                              updateModFields({
                                enabled: cfg ? cfg.enabled : true,
                                cycles: Math.max(0.25, next),
                              });
                            }}
                            aria-label={`${meta.label} modulator cycles`}
                          />
                        </label>

                        {cfg ? (
                          <button
                            type="button"
                            className="mini-btn danger sd-mod-clear"
                            onClick={() => setMod(meta.target, undefined)}
                            title={`Clear ${meta.label} modulator`}
                          >
                            Reset
                          </button>
                        ) : (
                          <span className="sd-mod-placeholder" aria-hidden="true" />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {activeTab === 'pattern' && (
                <div className="algo-grid sd-pattern-grid">
                  <div className="algo-knobs">
                    <RotaryKnob
                      label="FAST"
                      strudelMethod=".fast()"
                      value={tf.fast}
                      min={0.5}
                      max={4}
                      step={0.5}
                      defaultValue={1}
                      format={(v) => `${v}×`}
                      onChange={(v) => setTransform('fast', v)}
                    />
                    <RotaryKnob
                      label="SLOW"
                      strudelMethod=".slow()"
                      value={tf.slow}
                      min={1}
                      max={4}
                      step={0.5}
                      defaultValue={1}
                      format={(v) => `${v}×`}
                      onChange={(v) => setTransform('slow', v)}
                    />
                    <RotaryKnob
                      label="DEGRADE"
                      strudelMethod=".degradeBy()"
                      value={tf.degradeBy}
                      min={0}
                      max={0.85}
                      step={0.05}
                      defaultValue={0}
                      format={(v) => `${Math.round(v * 100)}%`}
                      onChange={(v) => setTransform('degradeBy', v)}
                    />
                    <RotaryKnob
                      label="NUDGE"
                      strudelMethod=".early() / .late()"
                      value={tf.earlyLate}
                      min={-0.1}
                      max={0.1}
                      step={0.005}
                      defaultValue={0}
                      bipolar
                      format={(v) => (v === 0 ? '0' : `${v > 0 ? '+' : ''}${Math.round(v * 1000)}m`)}
                      onChange={(v) => setTransform('earlyLate', v)}
                    />
                  </div>

                  <div className="algo-builders">
                    <div className="algo-toggles">
                      <button
                        type="button"
                        className={`mini-pill ${tf.rev ? 'active' : ''}`}
                        onClick={() => setTransform('rev', !tf.rev)}
                        title=".rev() — reverse pattern"
                      >
                        .rev()
                      </button>
                      <button
                        type="button"
                        className={`mini-pill ${tf.palindrome ? 'active' : ''}`}
                        onClick={() => setTransform('palindrome', !tf.palindrome)}
                        title=".palindrome() — forward then backward"
                      >
                        .palindrome()
                      </button>
                      <button
                        type="button"
                        className="mini-btn"
                        onClick={resetChain}
                        title="Reset FX & Transforms on this frame"
                      >
                        <RotateCcw size={11} />
                        <span>Reset FX</span>
                      </button>
                    </div>

                    {/* .every(N, action) */}
                    <div className="combinator-row">
                      <label className="comb-check">
                        <input
                          type="checkbox"
                          checked={tf.every.enabled}
                          onChange={(e) =>
                            setTransform('every', { ...tf.every, enabled: e.target.checked })
                          }
                        />
                        <span>.every(</span>
                      </label>
                      <input
                        type="number"
                        className="comb-num"
                        min={2}
                        max={16}
                        value={tf.every.cycles}
                        onChange={(e) =>
                          setTransform('every', {
                            ...tf.every,
                            cycles: Math.max(2, Number(e.target.value) || 2),
                          })
                        }
                      />
                      <span>,</span>
                      <select
                        className="mini-select"
                        value={tf.every.action}
                        onChange={(e) =>
                          setTransform('every', {
                            ...tf.every,
                            action: e.target.value as EveryAction,
                          })
                        }
                      >
                        <option value="rev">rev</option>
                        <option value="fast2">fast(2)</option>
                        <option value="slow2">slow(2)</option>
                        <option value="juxRev">jux(rev)</option>
                        <option value="crush4">crush(4)</option>
                        <option value="add7">+7 semi</option>
                        <option value="add12">+1 oct</option>
                        <option value="degrade">degrade</option>
                      </select>
                      <span>)</span>
                    </div>

                    {/* .sometimesBy(P, action) */}
                    <div className="combinator-row">
                      <label className="comb-check">
                        <input
                          type="checkbox"
                          checked={tf.sometimes.enabled}
                          onChange={(e) =>
                            setTransform('sometimes', {
                              ...tf.sometimes,
                              enabled: e.target.checked,
                            })
                          }
                        />
                        <span>.sometimesBy(</span>
                      </label>
                      <input
                        type="number"
                        className="comb-num"
                        min={0.1}
                        max={0.9}
                        step={0.1}
                        value={tf.sometimes.prob}
                        onChange={(e) =>
                          setTransform('sometimes', {
                            ...tf.sometimes,
                            prob: Math.max(0.05, Math.min(0.95, Number(e.target.value) || 0.25)),
                          })
                        }
                      />
                      <span>,</span>
                      <select
                        className="mini-select"
                        value={tf.sometimes.action}
                        onChange={(e) =>
                          setTransform('sometimes', {
                            ...tf.sometimes,
                            action: e.target.value as SometimesAction,
                          })
                        }
                      >
                        <option value="fast2">fast(2)</option>
                        <option value="rev">rev</option>
                        <option value="add12">+1 oct</option>
                        <option value="crush4">crush(4)</option>
                      </select>
                      <span>)</span>
                    </div>

                    {/* .off(time, +semitones) for melodic frames */}
                    {isMelodicNonLane && (
                      <div className="combinator-row">
                        <label className="comb-check">
                          <input
                            type="checkbox"
                            checked={tf.off.enabled}
                            onChange={(e) =>
                              setTransform('off', { ...tf.off, enabled: e.target.checked })
                            }
                          />
                          <span>.off(</span>
                        </label>
                        <select
                          className="mini-select"
                          value={tf.off.time}
                          onChange={(e) =>
                            setTransform('off', {
                              ...tf.off,
                              time: e.target.value as TransformConfig['off']['time'],
                            })
                          }
                        >
                          <option value="1/16">1/16</option>
                          <option value="1/8">1/8</option>
                          <option value="3/16">3/16</option>
                          <option value="1/4">1/4</option>
                        </select>
                        <span>, +</span>
                        <input
                          type="number"
                          className="comb-num"
                          min={-24}
                          max={24}
                          value={tf.off.semitones}
                          onChange={(e) =>
                            setTransform('off', {
                              ...tf.off,
                              semitones: Number(e.target.value) || 0,
                            })
                          }
                        />
                        <span>st)</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'frame' && (() => {
                const effectiveSteps = getEffectiveStepsPerBar(frame, grid);
                const gridSteps = stepsPerBarForGrid(grid);
                const isPresetSteps = STEPS_PER_BAR_OPTIONS.includes(
                  effectiveSteps as (typeof STEPS_PER_BAR_OPTIONS)[number],
                );
                return (
                  <div className="sd-frame-grid">
                    {/* Role */}
                    <div className="sd-frame-field sd-frame-field-wide">
                      <span className="sd-field-label">Role</span>
                      <div className="sd-field-control sd-role-control">
                        <select
                          className="mini-select"
                          value={pendingRole ?? frame.role}
                          onChange={(e) => {
                            const nextRole = e.target.value as Role;
                            setPendingRole(nextRole === frame.role ? null : nextRole);
                          }}
                          aria-label="Frame role"
                        >
                          {ROLE_CATALOG.map((meta) => (
                            <option key={meta.id} value={meta.id}>
                              {meta.name}
                            </option>
                          ))}
                        </select>
                        {pendingRole && pendingRole !== frame.role && (
                          <div className="sd-role-confirm" role="group" aria-label="Confirm role change">
                            <button
                              type="button"
                              className="mini-btn accent"
                              onClick={() => {
                                onChangeFrameRole(frame.id, pendingRole, 'apply-defaults');
                                setPendingRole(null);
                              }}
                            >
                              Apply defaults
                            </button>
                            <button
                              type="button"
                              className="mini-btn"
                              onClick={() => {
                                onChangeFrameRole(frame.id, pendingRole, 'keep-sound');
                                setPendingRole(null);
                              }}
                            >
                              Keep sound
                            </button>
                            <button
                              type="button"
                              className="mini-btn"
                              onClick={() => setPendingRole(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Pitch Input */}
                    <div className="sd-frame-field">
                      <span className="sd-field-label">Pitch Input</span>
                      <div className="sd-field-control">
                        {frame.role === 'bass' || frame.role === 'lead' ? (
                          <div className="sd-seg-group" role="group" aria-label="Pitch input">
                            <button
                              type="button"
                              className={`mini-pill ${frame.pitchInput === 'notes' ? 'active' : ''}`}
                              onClick={() => onUpdateFrame((f) => ({ ...f, pitchInput: 'notes' }))}
                            >
                              Notes
                            </button>
                            <button
                              type="button"
                              className={`mini-pill ${frame.pitchInput === 'degrees' ? 'active' : ''}`}
                              onClick={() => onUpdateFrame((f) => ({ ...f, pitchInput: 'degrees' }))}
                            >
                              Degrees
                            </button>
                          </div>
                        ) : (
                          <span className="sd-readonly-val">
                            {frame.pitchInput === 'chords' ? 'Chords' : 'None'}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Key Mode (pitched roles) */}
                    {isPitchedRole && (
                      <div className="sd-frame-field sd-frame-field-wide">
                        <span className="sd-field-label">Key Mode</span>
                        <div className="sd-field-control sd-key-mode-wrap">
                          <div className="sd-seg-group" role="group" aria-label="Key mode">
                            {(['follow', 'custom', 'free'] as FrameKeyMode[]).map((mode) => (
                              <button
                                key={mode}
                                type="button"
                                className={`mini-pill ${frame.key.mode === mode ? 'active' : ''}`}
                                onClick={() =>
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
                                  }))
                                }
                              >
                                {mode === 'follow' ? 'Follow' : mode === 'custom' ? 'Custom' : 'Free'}
                              </button>
                            ))}
                          </div>
                          {frame.key.mode === 'follow' && (
                            <span className="muted-hint">
                              (Project: {projectKey.root} {projectKey.scale})
                            </span>
                          )}
                          {frame.key.mode === 'custom' && (
                            <div className="sd-custom-key-selects">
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
                                aria-label="Custom key root"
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
                                aria-label="Custom key scale"
                              >
                                {SCALE_TYPES.map((s) => (
                                  <option key={s} value={s}>{s}</option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Octave (pitched roles) */}
                    {isPitchedRole && (
                      <div className="sd-frame-field">
                        <span className="sd-field-label">Octave</span>
                        <div className="sd-field-control">
                          <select
                            className="mini-select"
                            value={frame.octave ?? p.noteOctave}
                            onChange={(e) => {
                              const oct = Number(e.target.value);
                              onUpdateFrame((f) => ({
                                ...f,
                                octave: oct,
                                params: { ...f.params, noteOctave: oct },
                              }));
                            }}
                            aria-label="Frame octave"
                          >
                            {[1, 2, 3, 4, 5, 6].map((o) => (
                              <option key={o} value={o}>C{o}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}

                    {/* Steps / bar */}
                    {frame.role !== 'custom' && (
                      <div className="sd-frame-field sd-frame-field-wide">
                        <span className="sd-field-label">Steps / bar</span>
                        <div className="sd-field-control sd-steps-control">
                          <select
                            className="mini-select"
                            value={isPresetSteps ? String(effectiveSteps) : 'custom'}
                            onChange={(e) => {
                              if (e.target.value === 'custom') return;
                              applyStepsPerBar(Number(e.target.value));
                            }}
                            aria-label="Steps per bar preset"
                          >
                            {STEPS_PER_BAR_OPTIONS.map((count) => (
                              <option key={count} value={count}>
                                {count} / bar
                              </option>
                            ))}
                            {!isPresetSteps && (
                              <option value="custom">Custom ({effectiveSteps})</option>
                            )}
                          </select>
                          <input
                            type="number"
                            className="comb-num sd-steps-input"
                            min={1}
                            max={64}
                            value={effectiveSteps}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              if (!Number.isFinite(val) || val < 1) return;
                              applyStepsPerBar(val);
                            }}
                            aria-label="Custom steps per bar"
                          />
                          {frame.stepsPerBar !== undefined && (
                            <button
                              type="button"
                              className="mini-btn"
                              onClick={() => applyStepsPerBar(undefined)}
                            >
                              Reset to grid ({gridSteps})
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Bank */}
                    <div className="sd-frame-field">
                      <span className="sd-field-label">Bank</span>
                      <div className="sd-field-control">
                        <select
                          className="mini-select"
                          value={frame.source.bank ?? p.bank ?? ''}
                          onChange={(e) => {
                            const nextBank = e.target.value;
                            onUpdateFrame((f) => {
                              const { presetId: _discarded, ...rest } = f;
                              return {
                                ...rest,
                                source: { ...f.source, bank: nextBank },
                                params: { ...f.params, bank: nextBank },
                              };
                            });
                          }}
                          aria-label="Frame drum bank"
                        >
                          {DRUM_BANKS.map((b) => (
                            <option key={b.id || 'default'} value={b.id}>
                              {b.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Orbit */}
                    <div className="sd-frame-field">
                      <span className="sd-field-label">Orbit</span>
                      <div className="sd-field-control">
                        <select
                          className="mini-select"
                          value={p.orbit}
                          onChange={(e) => setParam('orbit', Number(e.target.value))}
                          aria-label="Frame audio orbit"
                        >
                          {[1, 2, 3, 4, 5, 6].map((o) => (
                            <option key={o} value={o}>Orbit {o}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        ))}
    </section>
  );
});
