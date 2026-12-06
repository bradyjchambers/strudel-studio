import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FileCode2,
  PanelRightClose,
  PanelRightOpen,
  Play,
  RotateCcw,
} from 'lucide-react';
import { tokenizeStrudel, type SyntaxToken } from '../engine/syntaxHighlight';

interface CodeInspectorDrawerProps {
  open: boolean;
  width?: number;
  isOverlay?: boolean;
  compiledCode: string;
  customCodeOverride: string | null;
  evalError: string | null;
  onToggleOpen: () => void;
  onToggleOverride: (enabled: boolean) => void;
  onChangeCustomCode: (code: string) => void;
  onEvalCustomNow: () => void;
}

const REFERENCE_SNIPPETS = [
  { fn: 's("bd sd")', desc: 'Play drum/sample mini-notation' },
  { fn: '.bank("RolandTR909")', desc: 'Switch drum machine kit' },
  { fn: 'n("0 2 4").scale("C2:minor")', desc: 'Scale-locked melodic degrees' },
  { fn: '.lpf(800).lpq(8).lpenv(4)', desc: 'Resonant 303 acid filter env' },
  { fn: '.every(4, rev)', desc: 'Apply transform every N cycles' },
  { fn: 'sine.range(300, 2400).slow(4)', desc: 'Continuous LFO signal modulation' },
];

function renderHighlightedTokens(tokens: SyntaxToken[]): React.ReactNode {
  return tokens.map((token, idx) =>
    token.type === 'plain' ? (
      token.text
    ) : (
      <span key={idx} className={`syntax-${token.type}`}>
        {token.text}
      </span>
    ),
  );
}

export const CodeInspectorDrawer: React.FC<CodeInspectorDrawerProps> = React.memo(({
  open,
  width,
  isOverlay = false,
  compiledCode,
  customCodeOverride,
  evalError,
  onToggleOpen,
  onToggleOverride,
  onChangeCustomCode,
  onEvalCustomNow,
}) => {
  const [copied, setCopied] = useState(false);
  const highlightedCode = useMemo(() => tokenizeStrudel(compiledCode), [compiledCode]);
  const highlightedSnippets = useMemo(
    () => REFERENCE_SNIPPETS.map((item) => ({ ...item, tokens: tokenizeStrudel(item.fn) })),
    [],
  );

  if (!open) {
    if (isOverlay) return null;
    return (
      <aside className="collapsed-rail right-rail" aria-label="Expand Code Panel">
        <button
          type="button"
          className="rail-expand-btn"
          onClick={onToggleOpen}
          title="Expand Code Panel"
        >
          <PanelRightOpen size={14} />
          <span className="rail-vertical-label">CODE</span>
        </button>
      </aside>
    );
  }

  const isOverride = customCodeOverride !== null;
  const activeCode = isOverride ? customCodeOverride : compiledCode;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleDownloadJs = () => {
    const blob = new Blob([activeCode], { type: 'text/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'strudel-studio-pattern.strudel.js';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  return (
    <aside
      className={isOverlay ? 'code-drawer is-overlay' : 'code-drawer'}
      style={!isOverlay && width ? { width } : undefined}
      aria-label="Live Strudel Code Inspector"
    >
      <div className="drawer-head">
        <span className="panel-title">CODE</span>
        <div className="drawer-actions">
          <button type="button" className="mini-btn" onClick={handleCopy} title="Copy for strudel.cc">
            {copied ? <Check size={12} /> : <Copy size={12} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button type="button" className="mini-btn" onClick={handleDownloadJs} title="Download .strudel.js">
            <FileCode2 size={12} />
          </button>
          <button
            type="button"
            className="mini-icon-btn"
            onClick={onToggleOpen}
            title="Collapse Code Panel"
            aria-label="Collapse Code Panel"
          >
            <PanelRightClose size={13} />
          </button>
        </div>
      </div>

      <div className="override-bar">
        <label className="override-toggle">
          <input
            type="checkbox"
            checked={isOverride}
            onChange={(e) => onToggleOverride(e.target.checked)}
          />
          <span>Live Code Override</span>
        </label>

        {isOverride && (
          <div className="override-btns">
            <button type="button" className="mini-btn accent" onClick={onEvalCustomNow} title="Evaluate (Ctrl+Enter)">
              <Play size={11} /> Eval
            </button>
            <button
              type="button"
              className="mini-btn"
              onClick={() => onToggleOverride(false)}
              title="Discard override & sync back to Visual UI"
            >
              <RotateCcw size={11} /> Sync UI
            </button>
          </div>
        )}
      </div>

      {evalError && <div className="eval-error-banner">{evalError}</div>}

      {isOverride ? (
        <textarea
          className="code-editor"
          spellCheck={false}
          value={customCodeOverride}
          onChange={(e) => onChangeCustomCode(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              onEvalCustomNow();
            }
          }}
        />
      ) : (
        <pre className="code-readonly">
          <code>{renderHighlightedTokens(highlightedCode)}</code>
        </pre>
      )}

      <div className="ref-section">
        <span className="panel-title">STRUDEL SYNTAX CHEAT SHEET</span>
        <div className="ref-list">
          {highlightedSnippets.map((item) => (
            <div key={item.fn} className="ref-item">
              <code>{renderHighlightedTokens(item.tokens)}</code>
              <span>{item.desc}</span>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
});
