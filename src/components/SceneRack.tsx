import React from 'react';
import { Plus } from 'lucide-react';
import type { Frame, Role } from '../types/studio';
import { FrameRow } from './FrameRow';

interface SceneRackProps {
  frames: Frame[];
  selectedFrameId: string;
  selectedStepId: string | null;
  cycleNow: number;
  isPlaying: boolean;
  scaleRoot: string;
  scaleType: string;
  onSelectFrame: (frameId: string) => void;
  onSelectStep: (stepId: string | null) => void;
  onToggleStepActive: (frameId: string, stepId: string) => void;
  onUpdateFrame: (frameId: string, updater: (f: Frame) => Frame) => void;
  onAddFrame: (role: Role) => void;
  onDuplicateFrame: (frameId: string) => void;
  onDeleteFrame: (frameId: string) => void;
}

export const SceneRack: React.FC<SceneRackProps> = ({
  frames,
  selectedFrameId,
  selectedStepId,
  cycleNow,
  isPlaying,
  scaleRoot,
  scaleType,
  onSelectFrame,
  onSelectStep,
  onToggleStepActive,
  onUpdateFrame,
  onAddFrame,
  onDuplicateFrame,
  onDeleteFrame,
}) => {
  const computePlayheadStep = (frame: Frame): number => {
    if (!isPlaying || frame.muted || frame.role === 'custom') return -1;
    const len = frame.steps.length;
    if (len === 0) return -1;
    const speedFactor = (frame.transforms.fast || 1) / (frame.transforms.slow || 1);
    const safeCycle = Math.max(0, cycleNow);
    const phase = (((safeCycle * speedFactor) % 1) + 1) % 1;
    const rawIdx = Math.floor(phase * len);
    return frame.transforms.rev ? len - 1 - rawIdx : rawIdx;
  };

  return (
    <section className="track-rack" aria-label="Scene Frames">
      <div className="rack-toolbar">
        <span className="panel-title">SCENE · STACK()</span>
        <div className="add-track-buttons">
          <button type="button" className="mini-btn accent" onClick={() => onAddFrame('drum')}>
            <Plus size={12} /> Drum Frame
          </button>
          <button type="button" className="mini-btn" onClick={() => onAddFrame('scale')}>
            <Plus size={12} /> Scale Synth
          </button>
          <button type="button" className="mini-btn" onClick={() => onAddFrame('chord')}>
            <Plus size={12} /> Chord Pad
          </button>
          <button type="button" className="mini-btn" onClick={() => onAddFrame('note')}>
            <Plus size={12} /> Note Synth
          </button>
          <button type="button" className="mini-btn" onClick={() => onAddFrame('custom')}>
            <Plus size={12} /> Raw Code
          </button>
        </div>
      </div>

      <div className="track-list">
        {frames.map((frame) => (
          <FrameRow
            key={frame.id}
            frame={frame}
            isSelected={frame.id === selectedFrameId}
            selectedStepId={frame.id === selectedFrameId ? selectedStepId : null}
            activePlayheadStep={computePlayheadStep(frame)}
            scaleRoot={scaleRoot}
            scaleType={scaleType}
            canDelete={frames.length > 1}
            onSelectFrame={() => onSelectFrame(frame.id)}
            onSelectStep={onSelectStep}
            onToggleStepActive={(stepId) => onToggleStepActive(frame.id, stepId)}
            onUpdateFrame={(updater) => onUpdateFrame(frame.id, updater)}
            onDuplicateFrame={() => onDuplicateFrame(frame.id)}
            onDeleteFrame={() => onDeleteFrame(frame.id)}
          />
        ))}
      </div>
    </section>
  );
};
