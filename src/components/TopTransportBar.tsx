import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Circle,
  Clock,
  Code2,
  Download,
  HelpCircle,
  Keyboard,
  PanelLeft,
  Play,
  Plus,
  Redo2,
  Settings,
  Square,
  Undo2,
  Upload,
  VolumeX,
} from 'lucide-react';
import { GRID_RESOLUTIONS, LOOP_BAR_OPTIONS } from '../engine/frameHelpers';
import { SCALE_ROOTS, SCALE_TYPES } from '../engine/musicTheory';
import { strudelRuntime, type RuntimeStatus } from '../engine/strudelRuntime';
import type { GridResolution, LoopBars, Snapshot, StudioProject } from '../types/studio';
import { lerpCssColor } from '../utils/colorInterp';

interface TopTransportBarProps {
  project: StudioProject;
  factoryProjects: StudioProject[];
  runtimeStatus: RuntimeStatus;
  cycleNow: number;
  browserOpen: boolean;
  codeOpen: boolean;
  performModeOpen: boolean;
  metronomeEnabled: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onTogglePlay: () => void;
  onHush: () => void;
  onBpmChange: (bpm: number) => void;
  onProjectKeyChange: (root: string, scale: string) => void;
  onLoopBarsChange: (loopBars: LoopBars) => void;
  onGridChange: (grid: GridResolution) => void;
  onMasterGainChange: (gain: number) => void;
  onLoadProject: (projId: string) => void;
  onTriggerSnapshot: (snapshotId: string) => void;
  onCaptureSnapshot: () => void;
  onExportProject: () => void;
  onImportProject: (file: File) => void;
  onToggleBrowser: () => void;
  onToggleCode: () => void;
  onTogglePerformMode: () => void;
  onToggleMetronome: () => void;
  onOpenSettings: () => void;
  onOpenHelp: () => void;
}

export const TopTransportBar: React.FC<TopTransportBarProps> = ({
  project,
  factoryProjects,
  runtimeStatus,
  cycleNow,
  browserOpen,
  codeOpen,
  performModeOpen,
  metronomeEnabled,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onTogglePlay,
  onHush,
  onBpmChange,
  onProjectKeyChange,
  onLoopBarsChange,
  onGridChange,
  onMasterGainChange,
  onLoadProject,
  onTriggerSnapshot,
  onCaptureSnapshot,
  onExportProject,
  onImportProject,
  onToggleBrowser,
  onToggleCode,
  onTogglePerformMode,
  onToggleMetronome,
  onOpenSettings,
  onOpenHelp,
}) => {
  const [vizMode, setVizMode] = useState<'spectrum' | 'wave'>('spectrum');
  const [recording, setRecording] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tapTimesRef = useRef<number[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const cpm = (project.bpm / 4).toFixed(2).replace(/\.00$/, '');
  const safeCycle = Math.max(0, cycleNow);
  const bar = Math.floor(safeCycle) + 1;
  const beat = Math.floor((safeCycle % 1) * 4) + 1;

  // Real-time AnalyserNode Spectrum / Oscilloscope Canvas
  useEffect(() => {
    let raf = 0;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) return;

    let frame = 0;
    const draw = () => {
      frame = (frame + 1) % 2;
      if (frame !== 0 && runtimeStatus.playing) {
        raf = requestAnimationFrame(draw);
        return;
      }
      const w = canvas.width;
      const h = canvas.height;
      ctx2d.clearRect(0, 0, w, h);

      const styles = getComputedStyle(document.documentElement);
      const vizIdleLine = styles.getPropertyValue('--viz-idle-line').trim();
      const vizBarLow = styles.getPropertyValue('--viz-bar-low').trim();
      const vizBarHigh = styles.getPropertyValue('--viz-bar-high').trim();
      const vizPeak = styles.getPropertyValue('--viz-peak').trim();
      const vizWave = styles.getPropertyValue('--viz-wave').trim();

      const analyser = strudelRuntime.getAnalyser();
      if (!analyser || !runtimeStatus.playing) {
        ctx2d.strokeStyle = vizIdleLine;
        ctx2d.lineWidth = 1;
        ctx2d.beginPath();
        ctx2d.moveTo(0, h / 2);
        ctx2d.lineTo(w, h / 2);
        ctx2d.stroke();
        raf = requestAnimationFrame(draw);
        return;
      }

      if (vizMode === 'spectrum') {
        const buf = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(buf);
        const bars = 28;
        const step = Math.floor(buf.length * 0.55 / bars);
        const barW = w / bars;

        for (let i = 0; i < bars; i++) {
          const val = buf[i * step] / 255;
          const bh = Math.max(2, val * (h - 4));
          const t = bars > 1 ? i / (bars - 1) : 0;
          ctx2d.fillStyle = val > 0.8 ? vizPeak : lerpCssColor(vizBarLow, vizBarHigh, t);
          ctx2d.fillRect(i * barW + 1, h - bh, Math.max(2, barW - 2), bh);
        }
      } else {
        const buf = new Uint8Array(analyser.fftSize);
        analyser.getByteTimeDomainData(buf);
        ctx2d.strokeStyle = vizWave;
        ctx2d.lineWidth = 1.6;
        ctx2d.beginPath();
        const slice = w / buf.length;
        for (let i = 0; i < buf.length; i += 2) {
          const v = buf[i] / 128.0;
          const y = (v * h) / 2;
          if (i === 0) ctx2d.moveTo(0, y);
          else ctx2d.lineTo(i * slice, y);
        }
        ctx2d.stroke();
      }

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [vizMode, runtimeStatus.playing]);

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimesRef.current = recent.slice(-5);

    if (recent.length >= 2) {
      let sum = 0;
      for (let i = 1; i < recent.length; i++) {
        sum += recent[i] - recent[i - 1];
      }
      const avgMs = sum / (recent.length - 1);
      const bpm = Math.round(60000 / avgMs);
      onBpmChange(Math.max(40, Math.min(220, bpm)));
    }
  };

  const handleRecordToggle = async () => {
    if (!recording) {
      await strudelRuntime.ensureInitialized();
      const started = strudelRuntime.startRecording();
      if (started) setRecording(true);
    } else {
      await strudelRuntime.stopRecordingAndDownload(project.name);
      setRecording(false);
    }
  };

  const statusBadge = (() => {
    if (runtimeStatus.lastError) return { text: 'EVAL ERR', cls: 'err', title: runtimeStatus.lastError };
    if (runtimeStatus.sampleStatus === 'loading') return { text: 'LOADING KITS...', cls: 'warn', title: 'Loading Strudel dough-samples' };
    if (runtimeStatus.sampleStatus === 'offline-synths-only') return { text: 'SYNTH MODE', cls: 'warn', title: 'Offline/blocked sample CDN — built-in Strudel synths active' };
    if (runtimeStatus.initialized) return { text: 'ENGINE READY', cls: 'ok', title: 'Strudel @strudel/web + dough-samples ready' };
    return { text: 'STANDBY', cls: 'idle', title: 'Click Play or any sound to initialize Strudel engine' };
  })();

  return (
    <header className="transport-bar">
      {/* Row A: Transport, Clock, Tempo, Key, Loop/Grid, Undo/Redo */}
      <div className="transport-row transport-row-a">
        <div className="transport-group brand-group">
          <button
            type="button"
            className={`icon-btn ${browserOpen ? 'active' : ''}`}
            onClick={onToggleBrowser}
            title="Toggle Explorer"
            aria-label="Toggle Explorer"
          >
            <PanelLeft size={15} />
          </button>
          <div className="brand-mark">
            <span className="brand-dot" />
            <span className="brand-name">STRUDEL STUDIO</span>
          </div>
          <span className={`status-pill ${statusBadge.cls}`} title={statusBadge.title}>
            {statusBadge.cls === 'ok' ? (
              <Check size={11} strokeWidth={2.5} aria-hidden="true" />
            ) : statusBadge.cls === 'err' || statusBadge.cls === 'warn' ? (
              <AlertTriangle size={11} strokeWidth={2.2} aria-hidden="true" />
            ) : (
              <Circle size={8} aria-hidden="true" />
            )}
            <span>{statusBadge.text}</span>
          </span>
        </div>

        <div className="transport-group play-group">
          <button
            type="button"
            className={`transport-play-btn ${runtimeStatus.playing ? 'playing' : ''}`}
            onClick={onTogglePlay}
            title="Play / Stop (Space)"
          >
            {runtimeStatus.playing ? <Square size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
            <span>{runtimeStatus.playing ? 'STOP' : 'PLAY'}</span>
          </button>

          <button
            type="button"
            className="transport-hush-btn"
            onClick={onHush}
            title="HUSH — Instant Panic Stop (Esc)"
          >
            <VolumeX size={13} />
            <span>HUSH</span>
          </button>

          <div className="lcd-clock" title="Current Strudel Cycle : Beat">
            <span className="lcd-label">CYC</span>
            <span className="lcd-digits">
              {String(bar).padStart(2, '0')}:{beat}
            </span>
            <span className={`beat-led ${runtimeStatus.playing && beat === 1 ? 'pulse' : runtimeStatus.playing ? 'tick' : ''}`} />
          </div>
        </div>

        <div className="transport-group tempo-group">
          <div className="lcd-control">
            <span className="lcd-label">BPM</span>
            <input
              type="number"
              className="lcd-input"
              min={40}
              max={220}
              value={project.bpm}
              onChange={(e) => onBpmChange(Math.max(40, Math.min(220, Number(e.target.value) || 120)))}
              aria-label="Tempo BPM"
            />
            <span className="cpm-sub">{cpm} CPM</span>
          </div>

          <button type="button" className="mini-btn" onClick={handleTapTempo} title="Tap Tempo">
            TAP
          </button>

          <div className="scale-lock-group" title="Global Project Key for frames in Follow mode">
            <span className="lcd-label">KEY</span>
            <select
              className="studio-select"
              value={project.key.root}
              onChange={(e) => onProjectKeyChange(e.target.value, project.key.scale)}
              aria-label="Global Root Note"
            >
              {SCALE_ROOTS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <select
              className="studio-select"
              value={project.key.scale}
              onChange={(e) => onProjectKeyChange(project.key.root, e.target.value)}
              aria-label="Global Scale Type"
            >
              {SCALE_TYPES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div className="scale-lock-group" title="Global Loop Length in Bars">
            <span className="lcd-label">LOOP</span>
            <select
              className="studio-select"
              value={project.loopBars}
              onChange={(e) => onLoopBarsChange(Number(e.target.value) as LoopBars)}
              aria-label="Loop Bars"
            >
              {LOOP_BAR_OPTIONS.map((bars) => (
                <option key={bars} value={bars}>{bars}B</option>
              ))}
            </select>
          </div>

          <div className="scale-lock-group" title="Global Step Grid Resolution">
            <span className="lcd-label">GRID</span>
            <select
              className="studio-select"
              value={project.grid}
              onChange={(e) => onGridChange(e.target.value as GridResolution)}
              aria-label="Grid Resolution"
            >
              {GRID_RESOLUTIONS.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 size={14} />
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (Ctrl+Shift+Z)"
          >
            <Redo2 size={14} />
          </button>
        </div>
      </div>

      {/* Row B: Project, Snapshots 1–6 +, REC, Import/Export, Master Vol, Analyser, Code, Help */}
      <div className="transport-row transport-row-b">
        <div className="transport-group scene-group">
          <select
            className="studio-select project-select"
            value={project.id}
            onChange={(e) => onLoadProject(e.target.value)}
            aria-label="Load Factory Project"
            title="Load Genre Template Project"
          >
            {factoryProjects.map((fp) => (
              <option key={fp.id} value={fp.id}>
                {fp.name}
              </option>
            ))}
          </select>

          <div className="scene-pills" title="Snapshots (Keys 1–6) — switch full pattern snapshots seamlessly">
            <span className="lcd-label">SNAP</span>
            {project.snapshots.slice(0, 6).map((sc: Snapshot, idx: number) => (
              <button
                key={sc.id}
                type="button"
                className={`scene-pill ${project.activeSnapshotId === sc.id ? 'active' : ''}`}
                style={{ '--snapshot-color': sc.color } as React.CSSProperties}
                onClick={() => onTriggerSnapshot(sc.id)}
                title={`${sc.name} (Key ${idx + 1})`}
              >
                {idx + 1}
              </button>
            ))}
            <button
              type="button"
              className="scene-pill add"
              onClick={onCaptureSnapshot}
              title="Capture current mix into a new Snapshot slot"
              aria-label="Capture Snapshot"
            >
              <Plus size={12} />
            </button>
          </div>
        </div>

        <div className="transport-group right-group">
          <button
            type="button"
            className={`rec-btn ${recording ? 'recording' : ''}`}
            onClick={handleRecordToggle}
            title={recording ? 'Stop recording & download .webm audio' : 'Record live Strudel audio output'}
          >
            <Circle size={10} fill={recording ? 'currentColor' : 'none'} className={recording ? 'rec-dot-pulse' : undefined} />
            <span>{recording ? 'STOP REC' : 'REC'}</span>
          </button>

          <button type="button" className="icon-btn" onClick={onExportProject} title="Export Project JSON" aria-label="Export Project JSON">
            <Download size={14} />
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => fileInputRef.current?.click()}
            title="Import Project JSON"
            aria-label="Import Project JSON"
          >
            <Upload size={14} />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportProject(f);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            className={`mini-btn perform-toggle-btn ${performModeOpen ? 'active accent' : ''}`}
            onClick={onTogglePerformMode}
            aria-pressed={performModeOpen}
            title="Toggle Perform Mode (P to enter / Esc to exit)"
          >
            <Keyboard size={13} />
            <span>Perform</span>
          </button>

          <button
            type="button"
            className={`mini-btn metronome-btn ${metronomeEnabled ? 'active' : ''}`}
            onClick={onToggleMetronome}
            aria-pressed={metronomeEnabled}
            title="Toggle Metronome Click (accent on beat 1)"
            aria-label="Toggle Metronome"
          >
            <Clock size={13} />
            <span>Click</span>
          </button>

          <button
            type="button"
            className="icon-btn settings-btn"
            onClick={onOpenSettings}
            title="Input, MIDI & Latency Settings"
            aria-label="Settings"
          >
            <Settings size={14} />
          </button>

          <div className="master-vol" title="Master Output Gain">
            <Activity size={13} />
            <input
              type="range"
              min={0}
              max={1.2}
              step={0.05}
              value={project.masterGain}
              onChange={(e) => onMasterGainChange(Number(e.target.value))}
              aria-label="Master Volume"
            />
          </div>

          <canvas
            ref={canvasRef}
            width={86}
            height={22}
            className="viz-canvas"
            onClick={() => setVizMode((m) => (m === 'spectrum' ? 'wave' : 'spectrum'))}
            title="Click to toggle Spectrum / Oscilloscope"
          />

          <button
            type="button"
            className={`mini-btn code-toggle ${codeOpen ? 'accent' : ''}`}
            onClick={onToggleCode}
            title="Toggle Code Panel"
          >
            <Code2 size={13} />
            <span>Code</span>
          </button>

          <button type="button" className="icon-btn" onClick={onOpenHelp} title="Producer Guide & Shortcuts" aria-label="Producer Guide & Shortcuts">
            <HelpCircle size={15} />
          </button>
        </div>
      </div>
    </header>
  );
};
