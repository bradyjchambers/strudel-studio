import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  Palette,
  Play,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { tokenizeStrudel, type SyntaxToken } from '../engine/syntaxHighlight';
import {
  DEFAULT_PALETTE,
  PALETTE_KEYS,
  PALETTE_META,
  contrastRatio,
  isValidHex,
  normalizeHex,
  parsePaletteJson,
  serializePaletteJson,
  type PaletteKey,
  type StudioPalette,
} from '../theme/palette';
import { deriveThemeTokens, evaluateThemeContrast } from '../theme/tokens';
import type { ModConfig } from '../types/studio';
import { RotaryKnob } from './ui/RotaryKnob';

interface StyleLabProps {
  palette: StudioPalette;
  onChangePalette: (next: StudioPalette) => void;
  onResetPalette: () => void;
  onBackToStudio: () => void;
}

type RoleKey =
  | 'drums'
  | 'percussion'
  | 'sampler'
  | 'bass'
  | 'lead'
  | 'arp'
  | 'chords'
  | 'pad'
  | 'texture'
  | 'custom';

const ROLE_FAMILIES: ReadonlyArray<{
  family: string;
  roles: ReadonlyArray<{ key: RoleKey; label: string; token: string; cssVar: string }>;
}> = [
  {
    family: 'Rhythm',
    roles: [
      { key: 'drums', label: 'Drums', token: '--role-drums', cssVar: 'var(--role-drums)' },
      { key: 'percussion', label: 'Percussion', token: '--role-percussion', cssVar: 'var(--role-percussion)' },
      { key: 'sampler', label: 'Sampler', token: '--role-sampler', cssVar: 'var(--role-sampler)' },
    ],
  },
  {
    family: 'Low & Lead',
    roles: [
      { key: 'bass', label: 'Bass', token: '--role-bass', cssVar: 'var(--role-bass)' },
      { key: 'lead', label: 'Lead', token: '--role-lead', cssVar: 'var(--role-lead)' },
      { key: 'arp', label: 'Arp', token: '--role-arp', cssVar: 'var(--role-arp)' },
    ],
  },
  {
    family: 'Harmony & Space',
    roles: [
      { key: 'chords', label: 'Chords', token: '--role-chords', cssVar: 'var(--role-chords)' },
      { key: 'pad', label: 'Pad', token: '--role-pad', cssVar: 'var(--role-pad)' },
      { key: 'texture', label: 'Texture', token: '--role-texture', cssVar: 'var(--role-texture)' },
    ],
  },
  {
    family: 'Custom',
    roles: [
      { key: 'custom', label: 'Custom', token: '--role-custom', cssVar: 'var(--role-custom)' },
    ],
  },
];

const DERIVED_TOKEN_ROWS: ReadonlyArray<{ token: string; label: string; cssVar: string }> = [
  { token: '--bg', label: 'App background', cssVar: 'var(--bg)' },
  { token: '--surface', label: 'Panel surface', cssVar: 'var(--surface)' },
  { token: '--raised', label: 'Raised control', cssVar: 'var(--raised)' },
  { token: '--hover', label: 'Hover surface', cssVar: 'var(--hover)' },
  { token: '--border', label: 'Subtle border', cssVar: 'var(--border)' },
  { token: '--border-strong', label: 'Strong UI border', cssVar: 'var(--border-strong)' },
  { token: '--text', label: 'Primary text', cssVar: 'var(--text)' },
  { token: '--text-dim', label: 'Secondary text', cssVar: 'var(--text-dim)' },
  { token: '--text-muted', label: 'Muted text', cssVar: 'var(--text-muted)' },
  { token: '--ink', label: 'Dark ink on bright fill', cssVar: 'var(--ink)' },
  { token: '--accent', label: 'Primary accent (Coral)', cssVar: 'var(--accent)' },
  { token: '--accent-secondary', label: 'Secondary accent (Teal)', cssVar: 'var(--accent-secondary)' },
  { token: '--select', label: 'Selection / playhead (Butter)', cssVar: 'var(--select)' },
  { token: '--soft', label: 'Soft tint fill', cssVar: 'var(--soft)' },
];

const GALLERY_CODE = 'setcpm(33.5)\ns("bd sd").bank("RolandTR909").gain(0.78)';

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

export const StyleLab: React.FC<StyleLabProps> = ({
  palette,
  onChangePalette,
  onResetPalette,
  onBackToStudio,
}) => {
  const [hexInputs, setHexInputs] = useState<Record<PaletteKey, string>>(() => ({ ...palette }));
  const [cutoffHz, setCutoffHz] = useState(1400);
  const [modCutoffHz, setModCutoffHz] = useState(880);
  const [lfoMod, setLfoMod] = useState<ModConfig | undefined>({
    enabled: true,
    wave: 'sine',
    min: 220,
    max: 3200,
    cycles: 4,
  });
  const [jsonInput, setJsonInput] = useState(() => serializePaletteJson(palette));
  const [copied, setCopied] = useState(false);
  const [importStatus, setImportStatus] = useState<{ kind: 'ok' | 'err'; message: string } | null>(null);

  useEffect(() => {
    setHexInputs({ ...palette });
    setJsonInput(serializePaletteJson(palette));
  }, [palette]);

  const metaByKey = useMemo(() => {
    const map = {} as Record<PaletteKey, (typeof PALETTE_META)[number]>;
    for (const item of PALETTE_META) {
      map[item.key] = item;
    }
    return map;
  }, []);

  const derivedTokens = useMemo(() => deriveThemeTokens(palette), [palette]);
  const contrastChecks = useMemo(() => evaluateThemeContrast(palette), [palette]);
  const passingCount = useMemo(
    () => contrastChecks.filter((item) => item.pass).length,
    [contrastChecks],
  );
  const highlightedCode = useMemo(() => tokenizeStrudel(GALLERY_CODE), []);

  const handlePickerChange = (key: PaletteKey, nextHex: string) => {
    const normalized = normalizeHex(nextHex);
    if (!normalized) return;
    setHexInputs((prev) => ({ ...prev, [key]: normalized }));
    onChangePalette({ ...palette, [key]: normalized });
  };

  const handleHexTextChange = (key: PaletteKey, raw: string) => {
    setHexInputs((prev) => ({ ...prev, [key]: raw }));
    const trimmed = raw.trim();
    const bareLength = trimmed.startsWith('#') ? trimmed.length - 1 : trimmed.length;
    if (bareLength === 6) {
      const normalized = normalizeHex(trimmed);
      if (normalized && isValidHex(normalized)) {
        onChangePalette({ ...palette, [key]: normalized });
      }
    }
  };

  const handleHexTextBlur = (key: PaletteKey) => {
    const trimmed = hexInputs[key].trim();
    if (isValidHex(trimmed)) {
      const normalized = normalizeHex(trimmed);
      if (normalized) {
        setHexInputs((prev) => ({ ...prev, [key]: normalized }));
        if (normalized !== palette[key]) {
          onChangePalette({ ...palette, [key]: normalized });
        }
        return;
      }
    }
    setHexInputs((prev) => ({ ...prev, [key]: palette[key] }));
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(serializePaletteJson(palette));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setImportStatus({ kind: 'err', message: 'Clipboard access unavailable in this browser.' });
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([serializePaletteJson(palette)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'strudel-studio-palette.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleApplyJson = () => {
    const parsed = parsePaletteJson(jsonInput);
    if (!parsed) {
      setImportStatus({
        kind: 'err',
        message: 'Invalid palette JSON. Provide all 5 keys (primary, secondary, tertiary, quaternary, quinary) as valid hex colours.',
      });
      return;
    }
    onChangePalette(parsed);
    setImportStatus({ kind: 'ok', message: 'Applied 5-colour palette JSON to live studio theme.' });
  };

  const handleReset = () => {
    onResetPalette();
    setImportStatus({ kind: 'ok', message: 'Reset to default 5-colour studio palette.' });
  };

  return (
    <div className="style-lab-page">
      <header className="style-lab-header">
        <div className="style-lab-header-left">
          <button type="button" className="mini-btn" onClick={onBackToStudio}>
            <ArrowLeft size={14} />
            <span>Back to Studio</span>
          </button>
          <div className="style-lab-title-wrap">
            <h1 className="style-lab-title">
              <Palette size={18} />
              <span>STYLE LAB</span>
            </h1>
            <p className="style-lab-subtitle">
              Live 5-colour token editor — changes update the real studio theme immediately
            </p>
          </div>
        </div>

        <button type="button" className="mini-btn accent" onClick={handleReset}>
          <RotateCcw size={13} />
          <span>Reset to default palette</span>
        </button>
      </header>

      <main className="style-lab-body">
        <section className="style-lab-card">
          <div className="style-lab-section-head">
            <h2>1. 5-Colour Palette Editor</h2>
            <span className="style-lab-meta-note">Persisted in local preferences</span>
          </div>
          <div className="style-lab-grid palette-editor-grid">
            {PALETTE_KEYS.map((key) => {
              const meta = metaByKey[key];
              const isValidDraft = isValidHex(hexInputs[key].trim()) || Boolean(normalizeHex(hexInputs[key]));
              return (
                <div key={key} className="palette-swatch-card">
                  <div className="palette-swatch-top">
                    <span className="palette-key-label">{meta.label}</span>
                    <span className="palette-key-name">{meta.name}</span>
                  </div>
                  <div className="palette-swatch-row">
                    <input
                      type="color"
                      className="palette-color-picker"
                      value={palette[key]}
                      aria-label={`${meta.label} (${meta.name}) colour picker`}
                      onChange={(e) => handlePickerChange(key, e.target.value)}
                    />
                    <input
                      type="text"
                      className={`palette-hex-input ${isValidDraft ? '' : 'is-invalid'}`}
                      value={hexInputs[key]}
                      placeholder={DEFAULT_PALETTE[key]}
                      aria-label={`${meta.label} (${meta.name}) hex value`}
                      spellCheck={false}
                      onChange={(e) => handleHexTextChange(key, e.target.value)}
                      onBlur={() => handleHexTextBlur(key)}
                    />
                  </div>
                  <p className="palette-key-desc">{meta.description}</p>
                </div>
              );
            })}
          </div>
        </section>

        <section className="style-lab-card">
          <div className="style-lab-section-head">
            <h2>2. WCAG Contrast Audit</h2>
            <span
              className={`status-pill ${passingCount === contrastChecks.length ? 'ok' : 'err'}`}
            >
              {passingCount} / {contrastChecks.length} PASSING
            </span>
          </div>
          <div className="style-lab-table-wrap">
            <table className="contrast-table">
              <thead>
                <tr>
                  <th>Pair</th>
                  <th>Category</th>
                  <th>Ratio</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {contrastChecks.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <div className="contrast-pair-cell">
                        <span
                          className="contrast-preview-chip"
                          style={{ color: row.fg, backgroundColor: row.bg }}
                        >
                          Aa
                        </span>
                        <div>
                          <div className="contrast-pair-label">{row.label}</div>
                          <div className="contrast-pair-tokens">
                            {row.fgToken} on {row.bgToken}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="mono-cell">
                      {row.category === 'text' ? 'TEXT >= 4.5' : 'UI >= 3.0'}
                    </td>
                    <td className="mono-cell">{row.ratio.toFixed(2)} : 1</td>
                    <td>
                      <span className={`status-pill ${row.pass ? 'ok' : 'err'}`}>
                        {row.pass ? '✓ PASS' : '⚠ FAIL'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="style-lab-card">
          <div className="style-lab-section-head">
            <h2>3. Role Colour Chips</h2>
            <span className="style-lab-meta-note">10 instrument roles across 4 families</span>
          </div>
          <div className="role-family-grid">
            {ROLE_FAMILIES.map((group) => (
              <div key={group.family} className="role-family-group">
                <h3 className="role-family-title">{group.family}</h3>
                <div className="role-chip-grid">
                  {group.roles.map((role) => {
                    const resolved = derivedTokens[role.token];
                    const inkRatio =
                      resolved && resolved.startsWith('#')
                        ? `${contrastRatio(derivedTokens['--ink'], resolved).toFixed(2)} : 1 vs ink`
                        : 'alpha tint';
                    return (
                      <div key={role.key} className="role-chip-card">
                        <span
                          className="role-chip-swatch"
                          style={{ backgroundColor: role.cssVar, color: 'var(--ink)' }}
                        >
                          ink
                        </span>
                        <div className="role-chip-meta">
                          <strong>{role.label}</strong>
                          <code>{resolved}</code>
                          <small>{inkRatio}</small>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="style-lab-card">
          <div className="style-lab-section-head">
            <h2>4. Component Gallery (Live on Real Tokens)</h2>
            <span className="style-lab-meta-note">Interactive preview</span>
          </div>

          <div className="style-lab-gallery-stack">
            <div className="gallery-block">
              <div className="gallery-label">Buttons &amp; Status Badges</div>
              <div className="gallery-row">
                <button type="button" className="transport-play-btn">
                  <Play size={12} fill="currentColor" />
                  <span>PLAY</span>
                </button>
                <button type="button" className="mini-btn accent">+ Lane</button>
                <button type="button" className="mini-btn style-lab-ghost-btn">Cancel</button>
                <button type="button" className="mini-btn danger style-lab-danger-btn">
                  <AlertTriangle size={12} />
                  <span>Delete</span>
                </button>
                <span className="status-pill ok">✓ ENGINE READY</span>
                <span className="status-pill warn">● LOADING...</span>
                <span className="status-pill err">⚠ EVAL ERR</span>
              </div>
            </div>

            <div className="gallery-block">
              <div className="gallery-label">Rotary Knobs &amp; Step Chips</div>
              <div className="gallery-row">
                <RotaryKnob
                  label="LPF"
                  strudelMethod=".lpf()"
                  value={cutoffHz}
                  min={80}
                  max={12000}
                  step={10}
                  defaultValue={1400}
                  logarithmic
                  accentColor="var(--accent-secondary)"
                  format={(v) => `${Math.round(v)}Hz`}
                  onChange={setCutoffHz}
                />
                <RotaryKnob
                  label="LFO Cutoff"
                  strudelMethod=".lpf(sine)"
                  value={modCutoffHz}
                  min={80}
                  max={12000}
                  step={10}
                  defaultValue={880}
                  logarithmic
                  accentColor="var(--accent-secondary)"
                  format={(v) => `${Math.round(v)}Hz`}
                  onChange={setModCutoffHz}
                  modConfig={lfoMod}
                  onModChange={setLfoMod}
                />

                <div className="gallery-step-row">
                  <div className="step-chip active style-lab-demo-step">
                    <div className="step-top-bar">
                      <span className="step-idx">1</span>
                      <span className="step-led-btn on" />
                    </div>
                    <span className="step-val">bd</span>
                    <span className="step-sub">Active</span>
                  </div>
                  <div className="step-chip empty-slot">
                    <div className="step-top-bar">
                      <span className="step-idx">2</span>
                      <span className="step-led-btn" />
                    </div>
                    <span className="step-val">+</span>
                    <span className="step-sub">Empty</span>
                  </div>
                  <div className="step-chip active step-selected style-lab-demo-step">
                    <div className="step-top-bar">
                      <span className="step-idx">3</span>
                      <span className="step-led-btn on" />
                    </div>
                    <span className="step-val">sd</span>
                    <span className="step-sub">Selected</span>
                  </div>
                  <div className="step-chip active playhead style-lab-demo-step">
                    <div className="step-top-bar">
                      <span className="step-idx">4</span>
                      <span className="step-led-btn on" />
                    </div>
                    <span className="step-val">hh</span>
                    <span className="step-sub">Playhead</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="gallery-block gallery-split">
              <div>
                <div className="gallery-label">Explorer Row</div>
                <div className="browser-item selected">
                  <div className="browser-item-main">
                    <div className="browser-item-top">
                      <strong>Roland TR-909 Kick</strong>
                      <span className="code-chip">bd</span>
                    </div>
                    <small>Punchy house bass drum · s(&quot;bd&quot;).bank(&quot;RolandTR909&quot;)</small>
                  </div>
                  <div className="browser-item-actions">
                    <button type="button" className="mini-btn accent">Stamp</button>
                  </div>
                </div>
              </div>

              <div>
                <div className="gallery-label">Highlighted Strudel Code</div>
                <pre className="code-readonly style-lab-code">
                  <code>{renderHighlightedTokens(highlightedCode)}</code>
                </pre>
              </div>
            </div>
          </div>
        </section>

        <section className="style-lab-card">
          <div className="style-lab-section-head">
            <h2>5. Derived Tokens Table</h2>
            <span className="style-lab-meta-note">Computed live from the 5 base colours</span>
          </div>
          <div className="style-lab-table-wrap">
            <table className="token-table">
              <thead>
                <tr>
                  <th>Swatch</th>
                  <th>Token</th>
                  <th>Role</th>
                  <th>Resolved Value</th>
                </tr>
              </thead>
              <tbody>
                {DERIVED_TOKEN_ROWS.map((item) => (
                  <tr key={item.token}>
                    <td>
                      <span className="token-swatch" style={{ backgroundColor: item.cssVar }} />
                    </td>
                    <td className="mono-cell">{item.token}</td>
                    <td>{item.label}</td>
                    <td className="mono-cell">{derivedTokens[item.token]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="style-lab-card">
          <div className="style-lab-section-head">
            <h2>6. Export / Import Theme JSON</h2>
            <div className="style-lab-json-actions">
              <button type="button" className="mini-btn" onClick={() => void handleCopyJson()}>
                {copied ? <Check size={13} /> : <Copy size={13} />}
                <span>{copied ? 'Copied!' : 'Copy Theme JSON'}</span>
              </button>
              <button type="button" className="mini-btn" onClick={handleDownloadJson}>
                <Download size={13} />
                <span>Download .json</span>
              </button>
            </div>
          </div>

          <div className="style-lab-json-panel">
            <textarea
              className="style-lab-json-textarea"
              value={jsonInput}
              onChange={(e) => {
                setJsonInput(e.target.value);
                if (importStatus) setImportStatus(null);
              }}
              rows={7}
              spellCheck={false}
              aria-label="Theme JSON input"
            />
            <div className="style-lab-json-footer">
              <button type="button" className="mini-btn accent" onClick={handleApplyJson}>
                <Upload size={13} />
                <span>Apply JSON</span>
              </button>
              {importStatus && (
                <span className={`status-pill ${importStatus.kind}`}>
                  {importStatus.kind === 'ok' ? '✓ ' : '⚠ '}
                  {importStatus.message}
                </span>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
