import React, { useState } from 'react';
import { computeFramePlayhead } from '../engine/playhead';
import { isFrameSourceOffRole, type SoundIndex } from '../engine/soundIndex';
import type { SampleLoadStatus } from '../engine/strudelRuntime';
import type { TrialDirection, TrialState } from '../engine/trialEngine';
import type {
  Frame,
  GridResolution,
  Lane,
  LoopBars,
  ProjectKey,
  Role,
} from '../types/studio';
import {
  getStudioDragData,
  hasStudioDragData,
  type StudioDragPayload,
} from '../utils/dragPayload';
import { AddFramePopover } from './AddFramePopover';
import { FrameRow } from './FrameRow';

export type ExplorerSoundDragPayload = Extract<StudioDragPayload, { kind: 'explorer-sound' }>;

interface SceneRackProps {
  frames: Frame[];
  selectedFrameId: string;
  selectedLaneId: string | null;
  selectedCellId: string | null;
  cycleNow: number;
  isPlaying: boolean;
  sampleStatus: SampleLoadStatus;
  soundIndex: SoundIndex;
  projectKey: ProjectKey;
  loopBars: LoopBars;
  grid: GridResolution;
  trialState?: TrialState | null;
  onSelectFrame: (frameId: string) => void;
  onSelectCell: (cellId: string | null, laneId?: string | null) => void;
  onSelectFrameCell?: (frameId: string, cellId: string | null, laneId?: string | null) => void;
  onStepTrial?: (direction: TrialDirection) => void;
  onCommitTrial?: () => void;
  onCancelTrial?: () => void;
  onToggleCellActive: (frameId: string, cellId: string, laneId?: string) => void;
  onUpdateFrame: (frameId: string, updater: (f: Frame) => Frame) => void;
  onAddFrame: (role: Role) => void;
  onAddFrameWithSound: (payload: ExplorerSoundDragPayload) => void;
  onApplyPreset: (frameId: string, presetId: string, useFallback?: boolean) => void;
  onChangeFrameRole: (frameId: string, role: Role, mode: 'apply-defaults' | 'keep-sound') => void;
  onDuplicateFrame: (frameId: string) => void;
  onDeleteFrame: (frameId: string) => void;
  onAddLane: (frameId: string, sound?: string) => void;
  onDeleteLane: (frameId: string, laneId: string) => void;
  onUpdateLane: (frameId: string, laneId: string, updater: (lane: Lane) => Lane) => void;
}

export const SceneRack: React.FC<SceneRackProps> = ({
  frames,
  selectedFrameId,
  selectedLaneId,
  selectedCellId,
  cycleNow,
  isPlaying,
  sampleStatus,
  soundIndex,
  projectKey,
  loopBars,
  grid,
  trialState = null,
  onSelectFrame,
  onSelectCell,
  onSelectFrameCell,
  onStepTrial,
  onCommitTrial,
  onCancelTrial,
  onToggleCellActive,
  onUpdateFrame,
  onAddFrame,
  onAddFrameWithSound,
  onApplyPreset,
  onChangeFrameRole,
  onDuplicateFrame,
  onDeleteFrame,
  onAddLane,
  onDeleteLane,
  onUpdateLane,
}) => {
  const hasSolo = frames.some((f) => f.solo);
  const [dropOverFooter, setDropOverFooter] = useState(false);

  const handleDropOnFooter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDropOverFooter(false);
    const payload = getStudioDragData(e);
    if (!payload) return;
    if (payload.kind === 'explorer-sound') {
      onAddFrameWithSound(payload);
    }
  };

  return (
    <section className="track-rack" aria-label="Scene Frames">
      <div className="rack-toolbar">
        <span className="panel-title">SCENE · STACK()</span>
        <span className="frame-count-badge">
          {frames.length} {frames.length === 1 ? 'frame' : 'frames'}
        </span>
      </div>

      <div className="track-list">
        {frames.map((frame) => {
          const ph = computeFramePlayhead(frame, cycleNow, loopBars, isPlaying, hasSolo);
          return (
            <FrameRow
              key={frame.id}
              frame={frame}
              isSelected={frame.id === selectedFrameId}
              selectedLaneId={frame.id === selectedFrameId ? selectedLaneId : null}
              selectedCellId={frame.id === selectedFrameId ? selectedCellId : null}
              activePlayheadStep={ph.stepIndex}
              activePlayheadBar={ph.barIndex}
              sampleStatus={sampleStatus}
              projectKey={projectKey}
              loopBars={loopBars}
              grid={grid}
              canDelete={frames.length > 1}
              isOffRole={isFrameSourceOffRole(frame, soundIndex)}
              trialState={trialState && trialState.frameId === frame.id ? trialState : null}
              onSelectFrame={() => onSelectFrame(frame.id)}
              onSelectCell={(cellId, laneId) =>
                onSelectFrameCell
                  ? onSelectFrameCell(frame.id, cellId, laneId)
                  : onSelectCell(cellId, laneId)
              }
              onStepTrial={onStepTrial}
              onCommitTrial={onCommitTrial}
              onCancelTrial={onCancelTrial}
              onToggleCellActive={(cellId, laneId) => onToggleCellActive(frame.id, cellId, laneId)}
              onUpdateFrame={(updater) => onUpdateFrame(frame.id, updater)}
              onApplyPreset={(presetId, useFallback) => onApplyPreset(frame.id, presetId, useFallback)}
              onChangeFrameRole={(role, mode) => onChangeFrameRole(frame.id, role, mode)}
              onDuplicateFrame={() => onDuplicateFrame(frame.id)}
              onDeleteFrame={() => onDeleteFrame(frame.id)}
              onAddLane={(sound) => onAddLane(frame.id, sound)}
              onDeleteLane={(laneId) => onDeleteLane(frame.id, laneId)}
              onUpdateLane={(laneId, updater) => onUpdateLane(frame.id, laneId, updater)}
            />
          );
        })}
      </div>

      <div
        className={`add-frame-footer scene-add-frame-footer ${dropOverFooter ? 'drop-over-footer' : ''}`}
        onDragOver={(e) => {
          if (hasStudioDragData(e)) {
            e.preventDefault();
            setDropOverFooter(true);
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            setDropOverFooter(false);
          }
        }}
        onDrop={handleDropOnFooter}
      >
        <AddFramePopover onAddFrame={onAddFrame} />
        {dropOverFooter && (
          <span className="add-frame-drop-hint">Drop to create a new frame with this sound</span>
        )}
      </div>
    </section>
  );
};
