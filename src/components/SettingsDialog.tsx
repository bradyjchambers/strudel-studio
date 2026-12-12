import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Cable, RotateCcw, Sliders, Timer, X } from 'lucide-react';
import { strudelRuntime } from '../engine/strudelRuntime';
import {
  MIDI_UNSUPPORTED_MESSAGE,
  computeMedianLatencyOffsetMs,
  type MidiConnectionState,
} from '../input/midiInput';
import type { RecordMode } from '../storage/prefs';

export interface SettingsDialogProps {
  open: boolean;
  latencyMs: number;
  recordMode: RecordMode;
  countIn: boolean;
  midiState: MidiConnectionState;
  onClose: () => void;
  onChangeLatencyMs: (latencyMs: number) => void;
  onResetLatencyMs: () => void;
  onChangeRecordMode: (mode: RecordMode) => void;
  onToggleCountIn: () => void;
  onConnectMidi: () => void;
  onSelectMidiDevice: (deviceId: string | null) => void;
}

const TAP_TEST_BPM = 100;
const TAP_TEST_BEAT_COUNT = 8;
const TAP_TEST_BEAT_MS = 60000 / TAP_TEST_BPM; // 600 ms
const TAP_TEST_LEAD_IN_MS = 200;
const TAP_LOOKAHEAD_MS = 60;
const MIN_LATENCY_MS = -200;
const MAX_LATENCY_MS = 400;

interface TapTestSession {
  generation: number;
  expectedBeatsMs: number[];
  nextScheduleIdx: number;
  tappedByBeat: Map<number, number>;
}

function formatMs(ms: number): string {
  const rounded = Math.round(ms);
  return `${rounded > 0 ? `+${rounded}` : rounded} ms`;
}

export const SettingsDialog: React.FC<SettingsDialogProps> = ({
  open,
  latencyMs,
  recordMode,
  countIn,
  midiState,
  onClose,
  onChangeLatencyMs,
  onResetLatencyMs,
  onChangeRecordMode,
  onToggleCountIn,
  onConnectMidi,
  onSelectMidiDevice,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [tapTestActive, setTapTestActive] = useState(false);
  const [tapBeatIdx, setTapBeatIdx] = useState<number>(-1);
  const [tapCount, setTapCount] = useState(0);
  const [tapResultText, setTapResultText] = useState<string | null>(null);

  const tapSessionRef = useRef<TapTestSession | null>(null);
  const tapIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tapGenerationRef = useRef(0);
  const handledPointerTapRef = useRef(false);

  const stopTapTest = useCallback((resetResult = false) => {
    tapGenerationRef.current += 1;
    if (tapIntervalRef.current !== null) {
      clearInterval(tapIntervalRef.current);
      tapIntervalRef.current = null;
    }
    tapSessionRef.current = null;
    setTapTestActive(false);
    setTapBeatIdx(-1);
    setTapCount(0);
    if (resetResult) {
      setTapResultText(null);
    }
  }, []);

  const finishTapTest = useCallback(() => {
    const session = tapSessionRef.current;
    if (!session) return;
    const offsets = Array.from(session.tappedByBeat.values());
    stopTapTest(false);

    if (offsets.length === 0) {
      setTapResultText('No taps captured — press Space or Tap on each click.');
      return;
    }

    const median = computeMedianLatencyOffsetMs(offsets);
    const clamped = Math.max(MIN_LATENCY_MS, Math.min(MAX_LATENCY_MS, median));
    onChangeLatencyMs(clamped);
    setTapResultText(
      `Calibrated ${formatMs(clamped)} (median of ${offsets.length} tap${offsets.length === 1 ? '' : 's'}).`,
    );
  }, [onChangeLatencyMs, stopTapTest]);

  const recordTapAt = useCallback(
    (tapPerfMs: number) => {
      const session = tapSessionRef.current;
      if (!session) return;

      let bestBeat = -1;
      let bestAbs = Infinity;
      let bestOffset = 0;

      for (let i = 0; i < session.expectedBeatsMs.length; i += 1) {
        if (session.tappedByBeat.has(i)) continue;
        const offset = tapPerfMs - session.expectedBeatsMs[i];
        const abs = Math.abs(offset);
        if (offset >= -300 && offset <= 500 && abs < bestAbs) {
          bestAbs = abs;
          bestBeat = i;
          bestOffset = offset;
        }
      }

      if (bestBeat === -1) return;

      session.tappedByBeat.set(bestBeat, bestOffset);
      setTapCount(session.tappedByBeat.size);

      if (session.tappedByBeat.size >= TAP_TEST_BEAT_COUNT) {
        finishTapTest();
      }
    },
    [finishTapTest],
  );

  const handleStartTapTest = useCallback(async () => {
    if (tapTestActive) {
      stopTapTest(false);
      return;
    }

    setTapResultText(null);
    const myGen = ++tapGenerationRef.current;

    try {
      await strudelRuntime.ensureInitialized();
    } catch {
      // Allow UI tap test fallback even if WebAudio init is unavailable in headless environments
    }

    if (myGen !== tapGenerationRef.current || !open) {
      return;
    }

    const firstBeatMs = performance.now() + TAP_TEST_LEAD_IN_MS;
    const expectedBeatsMs = Array.from(
      { length: TAP_TEST_BEAT_COUNT },
      (_, i) => firstBeatMs + i * TAP_TEST_BEAT_MS,
    );

    tapSessionRef.current = {
      generation: myGen,
      expectedBeatsMs,
      nextScheduleIdx: 0,
      tappedByBeat: new Map(),
    };
    setTapTestActive(true);
    setTapBeatIdx(-1);
    setTapCount(0);

    tapIntervalRef.current = setInterval(() => {
      const session = tapSessionRef.current;
      if (!session || session.generation !== tapGenerationRef.current) {
        return;
      }

      const nowMs = performance.now();
      const ctx = strudelRuntime.getAudioContextSafe();

      while (
        session.nextScheduleIdx < TAP_TEST_BEAT_COUNT &&
        session.expectedBeatsMs[session.nextScheduleIdx] - nowMs <= TAP_LOOKAHEAD_MS
      ) {
        const beatIdx = session.nextScheduleIdx;
        const accent = beatIdx % 4 === 0;
        if (ctx) {
          const deltaSec = Math.max(
            0.002,
            (session.expectedBeatsMs[beatIdx] - nowMs) / 1000,
          );
          strudelRuntime.playClick(accent, ctx.currentTime + deltaSec);
        } else {
          strudelRuntime.playClick(accent);
        }
        session.nextScheduleIdx += 1;
      }

      let currentBeat = -1;
      for (let i = 0; i < TAP_TEST_BEAT_COUNT; i += 1) {
        if (nowMs >= session.expectedBeatsMs[i]) {
          currentBeat = i;
        }
      }
      setTapBeatIdx(currentBeat);

      if (nowMs >= session.expectedBeatsMs[TAP_TEST_BEAT_COUNT - 1] + 550) {
        finishTapTest();
      }
    }, 20);
  }, [finishTapTest, open, stopTapTest, tapTestActive]);

  // Sync <dialog> open/close state and clean up tap test when closing
  useEffect(() => {
    const el = dialogRef.current;
    if (open) {
      if (el && !el.open) el.showModal();
    } else {
      stopTapTest(true);
      if (el && el.open) el.close();
    }
  }, [open, stopTapTest]);

  useEffect(() => () => stopTapTest(false), [stopTapTest]);

  // Capture Space key presses during the 8-click tap test
  useEffect(() => {
    if (!open || !tapTestActive) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) {
          recordTapAt(performance.now());
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, tapTestActive, recordTapAt]);

  const midiBadgeClass =
    midiState.status === 'connected'
      ? 'is-ok'
      : midiState.status === 'error'
        ? 'is-err'
        : 'is-idle';

  const midiStatusText =
    midiState.status === 'connected'
      ? `Connected: ${midiState.activeDeviceName}`
      : midiState.status === 'connecting'
        ? 'Connecting...'
        : midiState.status === 'error'
          ? midiState.error || 'MIDI Error'
          : midiState.devices.length > 0
            ? 'Disconnected'
            : 'No device connected';

  return (
    <dialog
      ref={dialogRef}
      className="studio-dialog settings-dialog"
      aria-label="Input and Latency Settings"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-card">
        <div className="dialog-head">
          <h2>Input &amp; Latency Settings</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close settings"
          >
            <X size={16} />
          </button>
        </div>

        <div className="dialog-content settings-sections">
          {/* Latency Calibration */}
          <section className="settings-section" aria-label="Latency Calibration">
            <div className="settings-section-head">
              <h3>
                <Timer size={12} /> Latency Calibration
              </h3>
              <span className="settings-readout">{formatMs(latencyMs)}</span>
            </div>

            <div className="settings-slider-row">
              <label className="settings-field-label" htmlFor="settings-latency-slider">
                Offset
              </label>
              <input
                id="settings-latency-slider"
                type="range"
                className="settings-range"
                min={MIN_LATENCY_MS}
                max={MAX_LATENCY_MS}
                step={1}
                value={latencyMs}
                onChange={(e) => onChangeLatencyMs(Number(e.target.value))}
                aria-label="Latency compensation milliseconds"
              />
              <button
                type="button"
                className="mini-btn"
                onClick={() => {
                  stopTapTest(true);
                  onResetLatencyMs();
                }}
                title="Reset to hardware audio latency or 150 ms"
              >
                <RotateCcw size={12} />
                <span>Reset</span>
              </button>
            </div>

            <div className="settings-tap-row">
              <button
                type="button"
                className={`mini-btn ${tapTestActive ? 'danger' : 'accent'}`}
                onClick={() => void handleStartTapTest()}
              >
                {tapTestActive ? 'Stop Tap Test' : 'Start 8-Click Tap Test'}
              </button>

              {tapTestActive && (
                <button
                  type="button"
                  className="mini-btn settings-tap-pad"
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    handledPointerTapRef.current = true;
                    recordTapAt(performance.now());
                  }}
                  onClick={() => {
                    if (handledPointerTapRef.current) {
                      handledPointerTapRef.current = false;
                      return;
                    }
                    recordTapAt(performance.now());
                  }}
                >
                  Tap (Space)
                </button>
              )}

              <span className="muted-hint">
                {tapTestActive
                  ? `100 BPM · Taps: ${tapCount} / ${TAP_TEST_BEAT_COUNT}`
                  : '100 BPM · Tap Space or click Tap on each beat'}
              </span>
            </div>

            {tapTestActive && (
              <div className="settings-beat-dots" aria-label="Tap Test Beat Progress">
                {Array.from({ length: TAP_TEST_BEAT_COUNT }, (_, idx) => (
                  <span
                    key={idx}
                    className={`settings-beat-dot ${idx % 4 === 0 ? 'is-accent' : ''} ${tapBeatIdx === idx ? 'is-active' : ''} ${idx < tapBeatIdx ? 'is-passed' : ''}`}
                  >
                    {idx + 1}
                  </span>
                ))}
              </div>
            )}

            {tapResultText && (
              <div className="settings-status-note" role="status">
                {tapResultText}
              </div>
            )}
          </section>

          {/* Web MIDI */}
          <section className="settings-section" aria-label="MIDI Input">
            <div className="settings-section-head">
              <h3>
                <Cable size={12} /> MIDI Input
              </h3>
              {midiState.supported && (
                <span className={`settings-status-badge ${midiBadgeClass}`}>
                  {midiStatusText}
                </span>
              )}
            </div>

            {!midiState.supported ? (
              <p className="settings-unsupported" role="status">
                {MIDI_UNSUPPORTED_MESSAGE}
              </p>
            ) : (
              <div className="settings-midi-row">
                <button
                  type="button"
                  className="mini-btn accent"
                  onClick={onConnectMidi}
                >
                  Connect MIDI
                </button>

                <select
                  className="mini-select settings-midi-select"
                  aria-label="MIDI Input Device"
                  value={midiState.activeDeviceId ?? ''}
                  disabled={midiState.devices.length === 0}
                  onChange={(e) => onSelectMidiDevice(e.target.value || null)}
                >
                  <option value="">
                    {midiState.devices.length === 0
                      ? 'No MIDI inputs found'
                      : 'Select MIDI device...'}
                  </option>
                  {midiState.devices.map((dev) => (
                    <option key={dev.id} value={dev.id}>
                      {dev.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </section>

          {/* Recording Defaults */}
          <section className="settings-section" aria-label="Recording Defaults">
            <div className="settings-section-head">
              <h3>
                <Sliders size={12} /> Recording Defaults
              </h3>
            </div>

            <div className="settings-defaults-row">
              <label className="settings-inline-field">
                <span>Record Mode</span>
                <select
                  className="mini-select"
                  value={recordMode}
                  onChange={(e) => onChangeRecordMode(e.target.value as RecordMode)}
                  aria-label="Default Recording Mode"
                >
                  <option value="fillRests">Fill Rests</option>
                  <option value="overdub">Overdub</option>
                  <option value="replace">Replace</option>
                </select>
              </label>

              <label className="settings-check-field">
                <input
                  type="checkbox"
                  checked={countIn}
                  onChange={onToggleCountIn}
                />
                <span>1-bar Count-in before recording</span>
              </label>
            </div>
          </section>
        </div>
      </div>
    </dialog>
  );
};
