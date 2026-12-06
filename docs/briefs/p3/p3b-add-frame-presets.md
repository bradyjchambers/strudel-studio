# P3b — Add Frame Popover, Role Change Flow, Preset Dropdown, Frame Collapse & Audition-on-Create

## Files to Create / Modify
1. `src/components/ui/RoleIcon.tsx` (NEW)
2. `src/components/AddFramePopover.tsx` (NEW)
3. `src/components/SceneRack.tsx`
4. `src/components/FrameRow.tsx`
5. `src/components/SoundBrowser.tsx` (auto-tab switch on selected frame ID change)
6. `src/hooks/useProject.ts`
7. `src/App.tsx`
8. `src/styles/studio.css`

Do NOT touch `src/components/DeviceChainRack.tsx` (belongs to P3c).
Colour rule: NO literal `#hex`, `rgb(`, `rgba(`, `hsl(`, or `hsla(` in `studio.css` or `src/components/**/*.tsx`. Use ONLY existing `var(--*)` CSS custom properties from `src/styles/tokens.css`.

## Specifications

### 1. `src/components/ui/RoleIcon.tsx`
- Export `RoleIcon: React.FC<{ role: Role; size?: number; className?: string }>`.
- Map `getRoleMeta(role).icon` to Lucide icons:
  - `drum` -> `Drum`
  - `sparkles` -> `Sparkles`
  - `waves` -> `AudioWaveform`
  - `music` -> `Music`
  - `layers` -> `Layers`
  - `cloud` -> `Cloud`
  - `repeat` -> `Repeat`
  - `scissors` -> `Scissors`
  - `wind` -> `Wind`
  - `code` -> `Code2`

### 2. `src/components/AddFramePopover.tsx`
- Props: `onAddFrame: (role: Role) => void`.
- Pinned bottom-of-Scene `+ Add Frame` button (`aria-haspopup="dialog"`, `aria-expanded={open}`).
- Opens popover anchored above the button (`position: absolute; bottom: calc(100% + 8px); left: 12px; z-index: 40;`) with a 2-column grid of all 10 role cards from `ROLE_CATALOG`.
- Each `<button type="button" className="role-card">` shows a 4px left accent bar using `meta.colorToken`, `<RoleIcon role={meta.id} size={15} />`, `meta.name`, and `meta.oneLiner`.
- Keyboard navigation: opening focuses first card; `ArrowRight`/`ArrowLeft`/`ArrowDown`/`ArrowUp` navigate the 2-column grid; `Enter`/`Space` adds frame & closes; `Escape` closes & returns focus to trigger; outside click closes.

### 3. `src/components/SceneRack.tsx`
- Remove old 5 `+ Drums / + Bass / + Lead / + Chords / + Raw Code` buttons from `.rack-toolbar`.
- `.rack-toolbar`: `SCENE · STACK()` + frame count badge (`{frames.length} frames`).
- `.track-list` scrollable `flex: 1`, with `<div className="add-frame-footer"><AddFramePopover onAddFrame={onAddFrame} /></div>` pinned beneath `.track-list` inside `.track-rack`.
- Thread `sampleStatus`, `onApplyPreset`, and `onChangeFrameRole` down to `FrameRow`.

### 4. `src/components/FrameRow.tsx`
- Role badge + Change Role inline popover (`.role-picker-popover`) with all 10 roles and confirmation step (`Change to ${targetMeta.name}?` -> **Apply new role defaults** / **Keep my sound** / **Cancel**), Escape & outside-click dismissal.
- Preset `<select className="mini-select preset-select" aria-label="Frame preset">` for non-custom roles with `<option value="">Preset…</option>` when unmatched and offline sample fallback detection.
- Inline `<span className="sample-unavailable-tag">` when active preset requires a sample that is unavailable.
- Frame Collapse toggle (`collapsed` state, default `false`, `ChevronDown`/`ChevronRight`, `is-collapsed` on `.track-row`).
- MINI notation `</>` toggle (`showMiniRow`, defaulted to `frame.useRawMini`).
- Preserve VOL/PAN, bank/synth select, pitchInput/key controls, step controls, Euclid controls, lanes, and step grid.

### 5. `src/components/SoundBrowser.tsx`
- `useEffect` synced to `selectedFrame?.id` (reading `selectedFrame?.role`) to auto-switch Explorer tab (`drums`/`percussion` -> `banks`, `chords` -> `chords`, `sampler`/`texture` -> `samples`, `bass`/`lead`/`pad`/`arp` -> `synths`).

### 6. `src/hooks/useProject.ts` & `src/App.tsx`
- `handleAddFrame(role: Role): Frame` passes `project.key` to `createFrameForRole(...)` and returns the created `Frame`.
- Add `handleApplyPreset` and `handleChangeFrameRole`.
- `App.tsx`: `handleAddFrameWithAudition(role: Role)` auditions created frame when stopped and non-custom; pass `runtimeStatus.sampleStatus`, `handleApplyPreset`, and `handleChangeFrameRole` to `SceneRack`.

### 7. `src/styles/studio.css`
- Style `.add-frame-footer`, `.add-frame-popover`, `.role-card-grid`, `.role-card`, `.role-badge-btn`, `.role-picker-popover`, `.role-confirm-panel`, `.preset-select`, `.sample-unavailable-tag`, `.track-row.is-collapsed`, and `.track-rack` / `.track-list` layout using only semantic CSS variables from `src/styles/tokens.css`.
