import React from 'react';
import { Plus } from 'lucide-react';
import type { Track, TrackMode } from '../types/studio';
import { TrackRow } from './TrackRow';

interface TrackRackProps {
  tracks: Track[];
  selectedTrackId: string;
  selectedStepId: string | null;
  cycleNow: number;
  isPlaying: boolean;
  scaleRoot: string;
  scaleType: string;
  onSelectTrack: (trackId: string) => void;
  onSelectStep: (stepId: string | null) => void;
  onToggleStepActive: (trackId: string, stepId: string) => void;
  onUpdateTrack: (trackId: string, updater: (t: Track) => Track) => void;
  onAddTrack: (mode: TrackMode) => void;
  onDuplicateTrack: (trackId: string) => void;
  onDeleteTrack: (trackId: string) => void;
}

export const TrackRack: React.FC<TrackRackProps> = ({
  tracks,
  selectedTrackId,
  selectedStepId,
  cycleNow,
  isPlaying,
  scaleRoot,
  scaleType,
  onSelectTrack,
  onSelectStep,
  onToggleStepActive,
  onUpdateTrack,
  onAddTrack,
  onDuplicateTrack,
  onDeleteTrack,
}) => {
  const computePlayheadStep = (track: Track): number => {
    if (!isPlaying || track.muted || track.mode === 'custom') return -1;
    const len = track.steps.length;
    if (len === 0) return -1;
    const speedFactor = (track.transforms.fast || 1) / (track.transforms.slow || 1);
    const safeCycle = Math.max(0, cycleNow);
    const phase = (((safeCycle * speedFactor) % 1) + 1) % 1;
    const rawIdx = Math.floor(phase * len);
    return track.transforms.rev ? len - 1 - rawIdx : rawIdx;
  };

  return (
    <section className="track-rack" aria-label="Pattern Sequencer Tracks">
      <div className="rack-toolbar">
        <span className="panel-title">CYCLE SEQUENCER · STACK()</span>
        <div className="add-track-buttons">
          <button type="button" className="mini-btn accent" onClick={() => onAddTrack('drum')}>
            <Plus size={12} /> Drum Track
          </button>
          <button type="button" className="mini-btn" onClick={() => onAddTrack('scale')}>
            <Plus size={12} /> Scale Synth
          </button>
          <button type="button" className="mini-btn" onClick={() => onAddTrack('chord')}>
            <Plus size={12} /> Chord Pad
          </button>
          <button type="button" className="mini-btn" onClick={() => onAddTrack('note')}>
            <Plus size={12} /> Note Synth
          </button>
          <button type="button" className="mini-btn" onClick={() => onAddTrack('custom')}>
            <Plus size={12} /> Raw Code
          </button>
        </div>
      </div>

      <div className="track-list">
        {tracks.map((track) => (
          <TrackRow
            key={track.id}
            track={track}
            isSelected={track.id === selectedTrackId}
            selectedStepId={track.id === selectedTrackId ? selectedStepId : null}
            activePlayheadStep={computePlayheadStep(track)}
            scaleRoot={scaleRoot}
            scaleType={scaleType}
            canDelete={tracks.length > 1}
            onSelectTrack={() => onSelectTrack(track.id)}
            onSelectStep={onSelectStep}
            onToggleStepActive={(stepId) => onToggleStepActive(track.id, stepId)}
            onUpdateTrack={(updater) => onUpdateTrack(track.id, updater)}
            onDuplicateTrack={() => onDuplicateTrack(track.id)}
            onDeleteTrack={() => onDeleteTrack(track.id)}
          />
        ))}
      </div>
    </section>
  );
};
