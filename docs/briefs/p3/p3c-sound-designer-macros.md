# P3c Brief — Sound Designer Overhaul (6 Role Macros + 8 Tabs + Frame Tab)

## Scope & Files
1. `src/components/DeviceChainRack.tsx`
2. `src/App.tsx` (pass `projectKey`, `grid`, `loopBars`, `onChangeFrameRole` into `DeviceChainRack`)
3. `src/styles/studio.css` (style macro strip, tab bar, tab panel, Modulation overview list, Frame tab grid)

## Rules
- Use exact existing `RotaryKnob` props from `src/components/ui/RotaryKnob.tsx`.
- Use ONLY semantic `var(--*)` CSS tokens declared in `src/styles/tokens.css` (no `#hex`, `rgb(`, `rgba(`, `hsl(`, `hsla(` in `studio.css` or `src/components/**/*.tsx`). Note: use `var(--accent)` / `var(--primary)` (Coral) for active tab underline since `--accent-primary` is not in `tokens.css`.
- Never include project-level controls (no BPM, project key editor, or master gain) in Sound Designer.

## Specifications

### 1. Header Bar (`.sound-designer-bar`)
- Keep `SOUND DESIGNER` title, resize handle (`.resize-handle-y`), and collapse button (`ChevronDown` / `ChevronUp`).
- Show `<RoleIcon role={frame.role} size={13} />` + `{frame.name} · {getRoleMeta(frame.role).name}` in the badge when a frame is selected.
- Include the Reset FX button (`RotateCcw`) in the header bar (and/or Pattern FX tab) so resetting frame params/transforms is always accessible.
- When no frame is selected: keep `<div className="sound-designer-empty">Select a frame to shape its sound</div>`.

### 2. Row 1 — Role Macros Strip (`.sd-macro-strip`)
- Read macros via `getMacrosForRole(frame.role)`.
- When `macros.length > 0` (9 non-custom roles): render horizontal strip with `MACROS` label and all 6 macros as `RotaryKnob`s (featured via `.macro-knob` wrapper class).
- Wire each macro knob: `label`, `strudelMethod`, `value={macro.getValue(frame)}`, `min`, `max`, `step`, `defaultValue`, `logarithmic`, `bipolar`, `format`, `modConfig`, `onModChange`, `onChange={(v) => onUpdateFrame((f) => macro.setValue(f, v))}`.
- When `macros.length === 0` (`custom` role): render concise muted note `Custom code frame — edit raw Strudel code in the Scene row.`

### 3. Row 2 — 8 Tabs (`.sd-tabs`, `role="tablist"`, default active tab: `'source'`, active tab gets Coral underline)
1. **Source**: Octave (non-lane non-custom), Detune (when `supersaw`), FM Depth, FM Ratio, Speed, Clip.
2. **Envelope**: Live SVG ADSR curve + Gain, Attack, Decay, Sustain, Release.
3. **Filter**: Vowel pills (`OFF A E I O U`) + LPF Cut, LPF Res, Acid Env (`lpenv`), Env Dec (`lpd`), HPF Cut.
4. **Drive**: Shape, Distort, Bitcrush, SR Reduce.
5. **Space**: `JUX(REV)` toggle + Orbit select + Room, Size, Delay, Dly Time, Feedback.
6. **Modulation**: Overview list of all 7 targets (`lpf`, `hpf`, `pan`, `fm`, `gain`, `detune`, `speed`).
   - Show active count badge on tab button when >= 1 target has `enabled: true` (e.g. `Modulation (1)`).
   - Each row: Target name (`LPF`, `HPF`, `PAN`, `FM`, `GAIN`, `DETUNE`, `SPEED`), Enable checkbox (initializes default range if unconfigured), Wave `<select>`, `Min`, `Max`, `Cycles` inputs, and Clear/Reset button when configured.
7. **Pattern FX**: Fast, Slow, Degrade, Nudge knobs + `.rev()` & `.palindrome()` pills + `.every()`, `.sometimesBy()`, and (for non-lane non-custom) `.off()` combinator rows + Reset FX button.
8. **Frame**:
   - **Role**: `<select>` of `ROLE_CATALOG` with inline confirm bar (`Apply defaults` / `Keep sound` / `Cancel`) calling `onChangeFrameRole(frame.id, pendingRole, mode)` (clears `pendingRole` when `frame.id` changes).
   - **Pitch Input**: For `bass` and `lead`, toggle buttons `Notes` | `Degrees`; otherwise read-only (`Chords` / `None`).
   - **Key Mode** (for pitched roles `bass`, `lead`, `chords`, `pad`, `arp`): `Follow` | `Custom` | `Free` toggle buttons; when `Follow`, show `(Project: ${projectKey.root} ${projectKey.scale})`; when `Custom`, render `Root` (`SCALE_ROOTS`) and `Scale` (`SCALE_TYPES`) selects.
   - **Octave** (for pitched roles): select `1..6` (`C1..C6`) updating `frame.octave` and `frame.params.noteOctave`.
   - **Steps / bar**: select/input showing `getEffectiveStepsPerBar(frame, grid)` (`4, 6, 8, 12, 16, 24, 32` or custom `1..64`) + `Reset to grid (${stepsPerBarForGrid(grid)})` button when `frame.stepsPerBar !== undefined`; resizes `frame.lanes` / `frame.cells` via `resizeCellsToCount(..., getTargetCellCount({ stepsPerBar: nextVal }, loopBars, grid))`.
   - **Bank**: `<select>` of `DRUM_BANKS` (updates `source.bank` and `params.bank`, clears `presetId`).
   - **Orbit**: `<select>` `1..6` (updates `params.orbit`).

### 4. Layout & Fit at 260px Default Height
- `.sound-designer-body` as vertical flex container (`display: flex; flex-direction: column; overflow-y: auto;`) with `.sd-macro-strip`, `.sd-tabs`, and `.sd-tab-panel` with zero horizontal page scroll at 1024px / 1366px / 1920px.
