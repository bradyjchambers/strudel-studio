import React from 'react';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import { createDefaultParams, createDefaultTransforms } from '../data/soundCatalog';
import { isLaneRole } from '../engine/frameHelpers';
import type {
  EveryAction,
  Frame,
  FrameParams,
  ModConfig,
  ModTarget,
  SometimesAction,
  TransformConfig,
} from '../types/studio';
import { RotaryKnob } from './ui/RotaryKnob';

interface DeviceChainRackProps {
  frame: Frame | undefined;
  open: boolean;
  height: number;
  onToggleOpen: () => void;
  onStartResize?: (e: React.PointerEvent) => void;
  isResizing?: boolean;
  onUpdateFrame: (updater: (f: Frame) => Frame) => void;
}

const VOWELS: Array<{ id: FrameParams['vowel']; label: string }> = [
  { id: '', label: 'OFF' },
  { id: 'a', label: 'A' },
  { id: 'e', label: 'E' },
  { id: 'i', label: 'I' },
  { id: 'o', label: 'O' },
  { id: 'u', label: 'U' },
];

export const DeviceChainRack: React.FC<DeviceChainRackProps> = React.memo(({
  frame,
  open,
  height,
  onToggleOpen,
  onStartResize,
  isResizing = false,
  onUpdateFrame,
}) => {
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
    onUpdateFrame((f) => ({
      ...f,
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
    }));
  };

  const p = frame?.params;
  const tf = frame?.transforms;
  // Mini SVG ADSR path preview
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
          {frame ? (
            <span className="module-badge">
              {frame.name} · {frame.role.toUpperCase()}
            </span>
          ) : (
            <span className="muted-hint">No frame selected</span>
          )}
        </div>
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

      {open &&
        (!frame || !p || !tf ? (
          <div className="sound-designer-empty">Select a frame to shape its sound</div>
        ) : (
          <div className="device-rack sound-designer-body" aria-label="Strudel Device Chain Rack">
      {/* 1. SOURCE / VOICE */}
      <div className="device-module">
        <div className="module-head">
          <span>1 · SOURCE / FM</span>
          <span className="module-badge">{frame.role.toUpperCase()}</span>
        </div>
        <div className="module-knobs">
          {!isLaneRole(frame.role) && frame.role !== 'custom' && (
            <RotaryKnob
              label="OCTAVE"
              strudelMethod="noteOctave"
              value={frame.octave ?? p.noteOctave}
              min={1}
              max={6}
              step={1}
              defaultValue={3}
              accentColor={frame.color}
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
              accentColor={frame.color}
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
            accentColor={frame.color}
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
            accentColor={frame.color}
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
            accentColor={frame.color}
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
            accentColor={frame.color}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => setParam('clip', v)}
          />
        </div>
      </div>

      {/* 2. AMP ENVELOPE */}
      <div className="device-module">
        <div className="module-head">
          <span>2 · AMP ADSR</span>
          <svg width="100" height="32" viewBox="0 0 100 34" className="adsr-svg">
            <path d={adsrPath} fill="none" stroke={frame.color} strokeWidth="2" />
          </svg>
        </div>
        <div className="module-knobs">
          <RotaryKnob
            label="GAIN"
            strudelMethod=".gain()"
            value={p.gain}
            min={0}
            max={1.3}
            step={0.02}
            defaultValue={0.85}
            accentColor={frame.color}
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
            accentColor={frame.color}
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
            accentColor={frame.color}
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
            accentColor={frame.color}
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
            accentColor={frame.color}
            format={(v) => `${v.toFixed(2)}s`}
            onChange={(v) => setParam('release', v)}
          />
        </div>
      </div>

      {/* 3. FILTER & 303 ACID ENV */}
      <div className="device-module">
        <div className="module-head">
          <span>3 · FILTER / 303</span>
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
        <div className="module-knobs">
          <RotaryKnob
            label="LPF CUT"
            strudelMethod=".lpf()"
            value={p.lpf}
            min={80}
            max={20000}
            step={10}
            defaultValue={20000}
            logarithmic
            accentColor="var(--accent-cyan)"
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
            accentColor="var(--accent-cyan)"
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
            accentColor="var(--accent-magenta)"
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
            accentColor="var(--accent-magenta)"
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
            accentColor="var(--accent-lime)"
            format={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}Hz`)}
            modConfig={p.mods.hpf}
            onModChange={(cfg) => setMod('hpf', cfg)}
            onChange={(v) => setParam('hpf', v)}
          />
        </div>
      </div>

      {/* 4. DRIVE & LO-FI */}
      <div className="device-module">
        <div className="module-head">
          <span>4 · DRIVE / LO-FI</span>
        </div>
        <div className="module-knobs">
          <RotaryKnob
            label="SHAPE"
            strudelMethod=".shape()"
            value={p.shape}
            min={0}
            max={0.95}
            step={0.02}
            defaultValue={0}
            accentColor="var(--accent-amber)"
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
            accentColor="var(--accent-coral)"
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
            accentColor="var(--accent-violet)"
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
            accentColor="var(--accent-violet)"
            format={(v) => (v <= 1 ? 'OFF' : `÷${Math.round(v)}`)}
            onChange={(v) => setParam('coarse', v <= 1 ? null : v)}
          />
        </div>
      </div>

      {/* 5. SPACE & ORBIT */}
      <div className="device-module">
        <div className="module-head">
          <span>5 · SPACE / BUS</span>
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
            >
              {[1, 2, 3, 4, 5, 6].map((o) => (
                <option key={o} value={o}>ORB {o}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="module-knobs">
          <RotaryKnob
            label="ROOM"
            strudelMethod=".room()"
            value={p.room}
            min={0}
            max={1}
            step={0.02}
            defaultValue={0}
            accentColor="var(--accent-violet)"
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
            accentColor="var(--accent-violet)"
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
            accentColor="var(--accent-cyan)"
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
            accentColor="var(--accent-cyan)"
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
            accentColor="var(--accent-cyan)"
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => setParam('delayFeedback', v)}
          />
        </div>
      </div>

      {/* 6. ALGORITHMIC PATTERN TRANSFORMERS */}
      <div className="device-module wide-module">
        <div className="module-head">
          <span>6 · STRUDEL ALGORITHMS</span>
          <button type="button" className="mini-icon-btn" onClick={resetChain} title="Reset FX & Transforms on this frame">
            <RotateCcw size={12} />
          </button>
        </div>
        <div className="algo-grid">
          <div className="algo-knobs">
            <RotaryKnob
              label="FAST"
              strudelMethod=".fast()"
              value={tf.fast}
              min={0.5}
              max={4}
              step={0.5}
              defaultValue={1}
              accentColor="var(--accent-gold)"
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
              accentColor="var(--accent-gold)"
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
              accentColor="var(--accent-coral)"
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
              accentColor="var(--accent-teal)"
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
            </div>

            {/* .every(N, action) */}
            <div className="combinator-row">
              <label className="comb-check">
                <input
                  type="checkbox"
                  checked={tf.every.enabled}
                  onChange={(e) => setTransform('every', { ...tf.every, enabled: e.target.checked })}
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
                  setTransform('every', { ...tf.every, cycles: Math.max(2, Number(e.target.value) || 2) })
                }
              />
              <span>,</span>
              <select
                className="mini-select"
                value={tf.every.action}
                onChange={(e) => setTransform('every', { ...tf.every, action: e.target.value as EveryAction })}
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
                  onChange={(e) => setTransform('sometimes', { ...tf.sometimes, enabled: e.target.checked })}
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
                  setTransform('sometimes', { ...tf.sometimes, action: e.target.value as SometimesAction })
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
            {!isLaneRole(frame.role) && frame.role !== 'custom' && (
              <div className="combinator-row">
                <label className="comb-check">
                  <input
                    type="checkbox"
                    checked={tf.off.enabled}
                    onChange={(e) => setTransform('off', { ...tf.off, enabled: e.target.checked })}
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
                    setTransform('off', { ...tf.off, semitones: Number(e.target.value) || 0 })
                  }
                />
                <span>st)</span>
              </div>
            )}
          </div>
        </div>
      </div>
          </div>
        ))}
    </section>
  );
});
