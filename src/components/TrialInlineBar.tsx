import React from 'react';
import type { TrialDirection, TrialState } from '../engine/trialEngine';

interface TrialInlineBarProps {
  trial: TrialState;
  onStep: (direction: TrialDirection) => void;
  onCommit: () => void;
  onCancel: () => void;
}

/**
 * Compact inline Trial control bar showing the active candidate and keyboard/pointer controls.
 */
export const TrialInlineBar: React.FC<TrialInlineBarProps> = ({
  trial,
  onStep,
  onCommit,
  onCancel,
}) => {
  const { candidate } = trial;

  return (
    <div
      className="trial-inline-bar"
      role="region"
      aria-label="Trial candidate controls"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="trial-inline-info">
        <span className="trial-badge">Trial</span>
        <span className="trial-candidate-label">{candidate.label}</span>
        {candidate.subLabel ? (
          <span className="trial-candidate-sub">{candidate.subLabel}</span>
        ) : null}
      </div>

      <div className="trial-inline-controls">
        <span className="trial-axis-group">
          <button
            type="button"
            className="mini-btn"
            onClick={() => onStep('left')}
            title={`Previous ${candidate.primaryAxisLabel} (←)`}
            aria-label={`Previous ${candidate.primaryAxisLabel}`}
          >
            ←
          </button>
          <button
            type="button"
            className="mini-btn"
            onClick={() => onStep('right')}
            title={`Next ${candidate.primaryAxisLabel} (→)`}
            aria-label={`Next ${candidate.primaryAxisLabel}`}
          >
            →
          </button>
          <span className="trial-axis-name">{candidate.primaryAxisLabel}</span>
        </span>

        <span className="trial-axis-group">
          <button
            type="button"
            className="mini-btn"
            onClick={() => onStep('down')}
            title={`Previous ${candidate.secondaryAxisLabel} (↓)`}
            aria-label={`Previous ${candidate.secondaryAxisLabel}`}
          >
            ↓
          </button>
          <button
            type="button"
            className="mini-btn"
            onClick={() => onStep('up')}
            title={`Next ${candidate.secondaryAxisLabel} (↑)`}
            aria-label={`Next ${candidate.secondaryAxisLabel}`}
          >
            ↑
          </button>
          <span className="trial-axis-name">{candidate.secondaryAxisLabel}</span>
        </span>

        <button
          type="button"
          className="mini-btn trial-keep-btn"
          onClick={onCommit}
          title="Keep candidate (Enter)"
        >
          Enter · Keep
        </button>

        <button
          type="button"
          className="mini-btn"
          onClick={onCancel}
          title="Cancel Trial (Esc)"
        >
          Esc · Cancel
        </button>
      </div>
    </div>
  );
};
