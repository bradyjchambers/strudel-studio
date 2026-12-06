import React, { useEffect, useRef } from 'react';
import { Palette, X } from 'lucide-react';

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
  onOpenStyleLab?: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ open, onClose, onOpenStyleLab }) => {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="studio-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-card">
        <div className="dialog-head">
          <h2>STRUDEL STUDIO — Producer Quick Guide</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close guide">
            <X size={16} />
          </button>
        </div>

        <div className="dialog-content">
          <section>
            <h3>How Visual Frames Compile to Real Strudel</h3>
            <ul>
              <li>
                <strong>Every Frame = One Cycle Loop:</strong> All unmuted frames are wrapped in{' '}
                <code>stack(...)</code> and evaluated live on <code>@strudel/web</code>. Different step counts
                (e.g., 5 steps over 4 steps) automatically create locked polyrhythms.
              </li>
              <li>
                <strong>5 Frame Roles:</strong> <code>DRUM</code> (<code>s(...)</code> + vintage drum banks),{' '}
                <code>SCALE</code> (<code>n(...)</code> locked to global root &amp; scale),{' '}
                <code>NOTE</code> (chromatic notes), <code>CHORD</code> (auto-expanded polyphonic chord voicings),
                and <code>RAW</code> (pure Strudel code frame).
              </li>
              <li>
                <strong>Signal LFOs (~):</strong> Click the small <code>~</code> badge above LPF, HPF, Pan, FM, Gain,
                Detune, or Speed knobs to modulate them with <code>sine.range(...).slow(N)</code> or{' '}
                <code>perlin</code>/<code>rand</code>.
              </li>
            </ul>
          </section>

          <section>
            <h3>Controls &amp; Shortcuts</h3>
            <div className="shortcut-grid">
              <div><kbd>Space</kbd> Play / Stop Transport</div>
              <div><kbd>Esc</kbd> HUSH (Panic Silence)</div>
              <div><kbd>Shift + Drag Knob</kbd> 10× Fine Tune</div>
              <div><kbd>Double-Click Knob</kbd> Reset to Default</div>
              <div><kbd>Drag Sound / Pad</kbd> Drop directly onto any step</div>
              <div><kbd>Click Step</kbd> Select for Step Inspector</div>
              <div><kbd>LED / Right-Click</kbd> Mute / Unmute step (<code>~</code>)</div>
              <div><kbd>Delete / Backspace</kbd> Clear selected step to <code>~</code></div>
              <div><kbd>1 – 6</kbd> Trigger Snapshot Slots</div>
              <div><kbd>Ctrl + Enter</kbd> Evaluate Live Code Override</div>
            </div>
          </section>

          <section>
            <h3>Mini-Notation Cheat Sheet</h3>
            <div className="cheat-grid">
              <code>bd sd hh sd</code> <span>Evenly spaced steps per cycle</span>
              <code>~</code> <span>Rest / silence</span>
              <code>hh*4</code> <span>Ratchet / repeat 4× inside step</span>
              <code>bd:2</code> <span>Sample bank variation #2</span>
              <code>sd?0.5</code> <span>50% probability trigger</span>
              <code>&lt;0 3 5&gt;</code> <span>Cycle alternation (1 per loop)</span>
              <code>bd(5,16,2)</code> <span>Euclidean 5 pulses in 16 steps, rot 2</span>
              <code>[c3,eb3,g3]</code> <span>Polyphonic chord stack</span>
            </div>
          </section>

          <footer className="dialog-footer">
            <span>
              Licensed under <strong>AGPL-3.0-or-later</strong> · Powered by{' '}
              <a href="https://codeberg.org/uzu/strudel" target="_blank" rel="noreferrer">
                Strudel
              </a>
            </span>
            <div className="dialog-footer-actions">
              {onOpenStyleLab && (
                <button
                  type="button"
                  className="mini-btn accent"
                  onClick={() => {
                    onClose();
                    onOpenStyleLab();
                  }}
                >
                  <Palette size={13} />
                  <span>Style Lab</span>
                </button>
              )}
              {import.meta.env.VITE_REPO_URL && (
                <a href={import.meta.env.VITE_REPO_URL} target="_blank" rel="noreferrer">
                  Source Code (GitHub)
                </a>
              )}
            </div>
          </footer>
        </div>
      </div>
    </dialog>
  );
};
