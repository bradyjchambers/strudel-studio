import React from 'react';
import { Plus } from 'lucide-react';
import { computeFramePlayhead } from '../engine/playhead';
import type {
  Frame,
  GridResolution,
  Lane,
  LoopBars,
  ProjectKey,
  Role,
} from '../types/studio';
import { FrameRow } from './FrameRow';

interface SceneRackProps {
  frames: Frame[];
  selectedFrameId: string;
  selectedLaneId: string | null;
  selectedCellId: string | null;
  cycleNow: number;
  isPlaying: boolean;
  projectKey: ProjectKey;
  loopBars: LoopBars;
  grid: GridResolution;
  onSelectFrame: (frameId: string) => void;
  onSelectCell: (cellId: string | null, laneId?: string | null) => void;
  onToggleCellActive: (frameId: string, cellId: string, laneId?: string) => void;
  onUpdateFrame: (frameId: string, updater: (f: Frame) => Frame) => void;
  onAddFrame: (role: Role) => void;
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
  projectKey,
  loopBars,
  grid,
  onSelectFrame,
  onSelectCell,
  onToggleCellActive,
  onUpdateFrame,
  onAddFrame,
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
        <div className="add-track-buttons">
          <button type="button" className="mini-btn accent" onClick={() => onAddFrame('drums')}>
            <Plus size={12} /> Drums
          </button>
          <button type="button" className="mini-btn" onClick={() => onAddFrame('bass')}>
            <Plus size={12} /> Bass
          </button>
          <button type="button" className="mini-btn" onClick={() => onAddFrame('lead')}>
            <Plus size={12} /> Lead
          </button>
          <button type="button" className="mini-btn" onClick={() => onAddFrame('chords')}>
            <Plus size={12} /> Chords
          </button>
          <button type="button" className="mini-btn" onClick={() => onAddFrame('custom')}>
            <Plus size={12} /> Raw Code
          </button>
        </div>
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
              projectKey={projectKey}
              loopBars={loopBars}
              grid={grid}
              canDelete={frames.length > 1}
              onSelectFrame={() => onSelectFrame(frame.id)}
              onSelectCell={onSelectCell}
              onToggleCellActive={(cellId, laneId) => onToggleCellActive(frame.id, cellId, laneId)}
              onUpdateFrame={(updater) => onUpdateFrame(frame.id, updater)}
              onDuplicateFrame={() => onDuplicateFrame(frame.id)}
              onDeleteFrame={() => onDeleteFrame(frame.id)}
              onAddLane={(sound) => onAddLane(frame.id, sound)}
              onDeleteLane={(laneId) => onDeleteLane(frame.id, laneId)}
              onUpdateLane={(laneId, updater) => onUpdateLane(frame.id, laneId, updater)}
            />
          );
        })}
      </div>
    </section>
  );
};
