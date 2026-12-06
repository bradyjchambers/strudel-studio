import React from 'react';
import { computeFramePlayhead } from '../engine/playhead';
import type { SampleLoadStatus } from '../engine/strudelRuntime';
import type {
  Frame,
  GridResolution,
  Lane,
  LoopBars,
  ProjectKey,
  Role,
} from '../types/studio';
import { AddFramePopover } from './AddFramePopover';
import { FrameRow } from './FrameRow';

interface SceneRackProps {
  frames: Frame[];
  selectedFrameId: string;
  selectedLaneId: string | null;
  selectedCellId: string | null;
  cycleNow: number;
  isPlaying: boolean;
  sampleStatus: SampleLoadStatus;
  projectKey: ProjectKey;
  loopBars: LoopBars;
  grid: GridResolution;
  onSelectFrame: (frameId: string) => void;
  onSelectCell: (cellId: string | null, laneId?: string | null) => void;
  onToggleCellActive: (frameId: string, cellId: string, laneId?: string) => void;
  onUpdateFrame: (frameId: string, updater: (f: Frame) => Frame) => void;
  onAddFrame: (role: Role) => void;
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
  projectKey,
  loopBars,
  grid,
  onSelectFrame,
  onSelectCell,
  onToggleCellActive,
  onUpdateFrame,
  onAddFrame,
  onApplyPreset,
  onChangeFrameRole,
  onDuplicateFrame,
  onDeleteFrame,
  onAddLane,
  onDeleteLane,
  onUpdateLane,
}) => {
  const hasSolo = frames.some((f) => f.solo);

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
              onSelectFrame={() => onSelectFrame(frame.id)}
              onSelectCell={onSelectCell}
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

      <div className="add-frame-footer">
        <AddFramePopover onAddFrame={onAddFrame} />
      </div>
    </section>
  );
};
