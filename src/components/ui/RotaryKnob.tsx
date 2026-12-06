import React, { useEffect, useRef, useState } from 'react';
import type { ModConfig, ModWave } from '../../types/studio';

interface RotaryKnobProps {
  label: string;
  strudelMethod?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue: number;
  logarithmic?: boolean;
  bipolar?: boolean;
  accentColor?: string;
  size?: 'sm' | 'md';
  format?: (val: number) => string;
  onChange: (val: number) => void;
  modConfig?: ModConfig;
  onModChange?: (cfg: ModConfig | undefined) => void;
}

const WAVES: Array<{ id: ModWave; label: string }> = [
  { id: 'sine', label: 'Sine ~' },
  { id: 'tri', label: 'Tri △' },
  { id: 'saw', label: 'Saw ⟋' },
  { id: 'square', label: 'Square ⊓' },
  { id: 'perlin', label: 'Perlin ∿' },
  { id: 'rand', label: 'Random ⚄' },
];

function valueToNorm(val: number, min: number, max: number, logarithmic?: boolean): number {
  const clamped = Math.max(min, Math.min(max, val));
  if (logarithmic && min > 0) {
    return (Math.log(clamped) - Math.log(min)) / (Math.log(max) - Math.log(min));
  }
  return (clamped - min) / (max - min || 1);
}

function normToValue(norm: number, min: number, max: number, step: number, logarithmic?: boolean): number {
  const n = Math.max(0, Math.min(1, norm));
  let raw: number;
  if (logarithmic && min > 0) {
    raw = Math.exp(Math.log(min) + n * (Math.log(max) - Math.log(min)));
  } else {
    raw = min + n * (max - min);
  }
  const snapped = Math.round(raw / step) * step;
  return Number(Math.max(min, Math.min(max, snapped)).toFixed(4));
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = Math.abs(endAngle - startAngle) <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export const RotaryKnob: React.FC<RotaryKnobProps> = ({
  label,
  strudelMethod,
  value,
  min,
  max,
  step = 0.01,
  defaultValue,
  logarithmic = false,
  bipolar = false,
  accentColor = 'var(--accent-secondary)',
  size = 'md',
  format,
  onChange,
  modConfig,
  onModChange,
}) => {
  const [dragging, setDragging] = useState(false);
  const [modOpen, setModOpen] = useState(false);
  const dragRef = useRef<{ startY: number; startNorm: number } | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const norm = valueToNorm(value, min, max, logarithmic);
  const minAngle = -135;
  const maxAngle = 135;
  const angle = minAngle + norm * (maxAngle - minAngle);

  const pxSize = size === 'sm' ? 36 : 48;
  const cx = pxSize / 2;
  const cy = pxSize / 2;
  const r = size === 'sm' ? 13 : 18;

  const trackArc = describeArc(cx, cy, r, minAngle, maxAngle);
  let valueArc = '';
  if (bipolar) {
    const midAngle = 0;
    valueArc = angle >= midAngle
      ? describeArc(cx, cy, r, midAngle, angle)
      : describeArc(cx, cy, r, angle, midAngle);
  } else if (norm > 0.005) {
    valueArc = describeArc(cx, cy, r, minAngle, angle);
  }

  let modArc = '';
  if (modConfig?.enabled) {
    const m1 = valueToNorm(modConfig.min, min, max, logarithmic);
    const m2 = valueToNorm(modConfig.max, min, max, logarithmic);
    const a1 = minAngle + Math.min(m1, m2) * (maxAngle - minAngle);
    const a2 = minAngle + Math.max(m1, m2) * (maxAngle - minAngle);
    if (Math.abs(a2 - a1) > 2) {
      modArc = describeArc(cx, cy, r + 3.5, a1, a2);
    }
  }

  const pointerTip = polarToCartesian(cx, cy, r - 3, angle);
  const pointerBase = polarToCartesian(cx, cy, 4, angle);

  useEffect(() => {
    if (!modOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setModOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [modOpen]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragRef.current = { startY: e.clientY, startNorm: norm };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dy = dragRef.current.startY - e.clientY;
    const sensitivity = e.shiftKey ? 520 : 180;
    const nextNorm = Math.max(0, Math.min(1, dragRef.current.startNorm + dy / sensitivity));
    onChange(normToValue(nextNorm, min, max, step, logarithmic));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 1 : -1;
    const stepNorm = e.shiftKey ? 0.01 : 0.04;
    onChange(normToValue(norm + delta * stepNorm, min, max, step, logarithmic));
  };

  const displayVal = format
    ? format(value)
    : Number.isInteger(step)
      ? `${Math.round(value)}`
      : value.toFixed(2);

  const toggleMod = () => {
    if (!onModChange) return;
    if (!modConfig) {
      onModChange({
        enabled: true,
        wave: 'sine',
        min: Number(normToValue(0.15, min, max, step, logarithmic)),
        max: Number(normToValue(0.85, min, max, step, logarithmic)),
        cycles: 4,
      });
    } else {
      onModChange({ ...modConfig, enabled: !modConfig.enabled });
    }
  };

  return (
    <div
      className={`knob-wrap ${size} ${dragging ? 'is-dragging' : ''} ${modConfig?.enabled ? 'has-mod' : ''}`}
      title={strudelMethod ? `${label} — Strudel ${strudelMethod} (Double-click to reset, Shift+drag for fine tune)` : label}
    >
      <div className="knob-top-row">
        <span className="knob-label">{label}</span>
        {onModChange && (
          <button
            type="button"
            className={`knob-mod-btn ${modConfig?.enabled ? 'active' : ''}`}
            onClick={() => setModOpen((v) => !v)}
            title="Assign Strudel Signal LFO modulator (.sine / .perlin / .rand)"
          >
            {modConfig?.enabled ? <span className="knob-lfo-dot" aria-label="LFO active" /> : '~'}
          </button>
        )}
      </div>

      <div
        className="knob-dial"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => onChange(defaultValue)}
        onWheel={handleWheel}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
            e.preventDefault();
            onChange(normToValue(norm + 0.04, min, max, step, logarithmic));
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
            e.preventDefault();
            onChange(normToValue(norm - 0.04, min, max, step, logarithmic));
          }
        }}
      >
        <svg width={pxSize} height={pxSize} viewBox={`0 0 ${pxSize} ${pxSize}`}>
          <circle cx={cx} cy={cy} r={r - 3} className="knob-body" />
          <path d={trackArc} className="knob-track" />
          {modArc && <path d={modArc} className="knob-mod-arc" />}
          {valueArc && <path d={valueArc} className="knob-value-arc" style={{ stroke: accentColor }} />}
          <line
            x1={pointerBase.x}
            y1={pointerBase.y}
            x2={pointerTip.x}
            y2={pointerTip.y}
            className="knob-pointer"
            style={{ stroke: modConfig?.enabled ? 'var(--knob-pointer-mod)' : 'var(--knob-pointer)' }}
          />
        </svg>
      </div>

      <span className="knob-readout">
        {modConfig?.enabled ? `${modConfig.wave}~` : displayVal}
      </span>

      {modOpen && onModChange && (
        <div className="mod-popover" ref={popoverRef}>
          <div className="mod-popover-head">
            <span>Signal LFO · {strudelMethod || label}</span>
            <button type="button" className="mini-btn" onClick={toggleMod}>
              {modConfig?.enabled ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="mod-waves">
            {WAVES.map((w) => (
              <button
                key={w.id}
                type="button"
                className={`mini-pill ${modConfig?.wave === w.id ? 'active' : ''}`}
                onClick={() =>
                  onModChange({
                    enabled: true,
                    wave: w.id,
                    min: modConfig?.min ?? normToValue(0.15, min, max, step, logarithmic),
                    max: modConfig?.max ?? normToValue(0.85, min, max, step, logarithmic),
                    cycles: modConfig?.cycles ?? 4,
                  })
                }
              >
                {w.label}
              </button>
            ))}
          </div>

          <div className="mod-fields">
            <label>
              <span>Min</span>
              <input
                type="number"
                step={step}
                value={modConfig?.min ?? min}
                onChange={(e) =>
                  onModChange({
                    enabled: true,
                    wave: modConfig?.wave ?? 'sine',
                    min: Number(e.target.value),
                    max: modConfig?.max ?? max,
                    cycles: modConfig?.cycles ?? 4,
                  })
                }
              />
            </label>
            <label>
              <span>Max</span>
              <input
                type="number"
                step={step}
                value={modConfig?.max ?? max}
                onChange={(e) =>
                  onModChange({
                    enabled: true,
                    wave: modConfig?.wave ?? 'sine',
                    min: modConfig?.min ?? min,
                    max: Number(e.target.value),
                    cycles: modConfig?.cycles ?? 4,
                  })
                }
              />
            </label>
            <label>
              <span>Slow (Cycles)</span>
              <input
                type="number"
                min={0.25}
                max={32}
                step={0.5}
                value={modConfig?.cycles ?? 4}
                onChange={(e) =>
                  onModChange({
                    enabled: true,
                    wave: modConfig?.wave ?? 'sine',
                    min: modConfig?.min ?? min,
                    max: modConfig?.max ?? max,
                    cycles: Math.max(0.25, Number(e.target.value) || 1),
                  })
                }
              />
            </label>
          </div>
          {modConfig?.enabled && (
            <button
              type="button"
              className="mini-btn danger full-width"
              onClick={() => {
                onModChange(undefined);
                setModOpen(false);
              }}
            >
              Clear Modulator
            </button>
          )}
        </div>
      )}
    </div>
  );
};
