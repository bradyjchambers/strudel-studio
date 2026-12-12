# Brief: Task P4c — Upgraded Explorer UI, Virtualised List, Favorites, Drag-Drop & Off-Role Badge

## Goal
Implement the full Phase P4 Explorer panel (`src/components/SoundBrowser.tsx`), zero-dependency virtualised list (`src/components/ui/VirtualList.tsx`), `/` search focus shortcut, drag-drop onto Frame / Drum Lane / `+ Add Frame` area, neutral `off-role` frame header badge, persisted `♥ Favorites`, carried-over `Progressions` section, and token-only CSS styling.

## Relevant Spec Excerpts (OVERHAUL.md §7.3, §7.9, §7B.5, D4, D16, G11, G14)
- **Explorer (§7.3):**
  - Search box at top (filters by name/id/tag/description, debounced **120 ms**, `/` focuses it).
  - Role chips row: auto-set to the selected frame's role whenever selected frame or its role changes; user can click any chip to browse other roles without mutating the frame; **`Show all`** toggle (default **off**):
    - **Off:** collapsible sections sorted `★ Best fit`, then `○ Compatible`, then dimmed `Other` (showing ★ / ○ / Other tier markers/subheaders).
    - **On:** flat alphabetical virtualised list across all matching sounds.
  - Collapsible sections (when `Show all` is off):
    - **`♥ Favorites`** (pinned at top when `favorites.length > 0`).
    - **`Progressions`** (carried over from §7.9: diatonic chord progressions in the selected frame's effective key + `COMMON_CHORDS`; shown first right after Favorites when `selectedFrame.role` is `'chords' | 'pad' | 'arp'`, and collapsed/last otherwise; `▶` previews and `Use` fills the selected Chords/Pad/Arp frame's cells or stamps into the selected step).
    - **`Drum Kits`** · **`Drum Hits`** · **`Synths`** · **`Samples`** · **`Noise / FX`** (Spike S4 confirmed soundfonts/wavetables are NOT bundled, so do NOT render Soundfonts/Wavetables sections).
  - Rows: name, source-type icon (`lucide-react`), tier badge (`★` Butter / `○` Sage), variant count hint for multi-sample folders, **Heart** favorite toggle (`localStorage` via `prefs.ts`), visible **`▶`** preview button, and **`Use`** button.
  - Interactions:
    - **Click** row = audition (~500 ms) on selected frame's settings.
    - **Double-click** row or click **`Use`** = apply to selected frame (`kit` → bank; `hit` on lane role → add lane; `hit` on non-lane / `synth` / `sample` / `noise` → `source.sound`).
    - **Drag** row (`explorer-sound` payload) → drop onto FrameRow (apply kit/hit/synth/sample without switching role), drop onto a Drum/Percussion lane (replace that lane's `sound` or `bank`), or drop onto the `+ Add Frame` footer area (create new frame with `payload.bestRole` and apply sound/bank).
  - Off-role drop/selection → allowed (D4), neutral `"off-role"` badge on frame header (`isFrameSourceOffRole(frame, soundIndex)`).
  - Loading/Offline states:
    - `sampleStatus === 'loading'`: skeleton rows + `"Loading sounds… (${loadedPackCount} of ${totalPackCount} packs)"`.
    - `sampleStatus === 'offline-synths-only'`: `"Offline — synths only"` banner.

## Exact Files to Touch
1. `src/components/ui/VirtualList.tsx` (new):
   - Zero-dependency virtualised vertical list supporting variable item heights via prefix-sum offsets + binary search, `overscan = 8`, `ResizeObserver` with safe jsdom fallback.
2. `src/components/__tests__/VirtualList.test.tsx` (new):
   - Verify 2,000+ items render only a small visible slice (< 60 DOM items).
3. `src/utils/dragPayload.ts`:
   - Add `'explorer-sound'` variant to `StudioDragPayload`:
     `{ kind: 'explorer-sound'; soundKey: string; sourceType: 'kit' | 'hit' | 'synth' | 'sample' | 'noise'; sound: string; bank?: string; bestRole: Role }`.
4. `src/hooks/useShortcuts.ts` & `src/hooks/__tests__/useShortcuts.test.ts`:
   - Add `{ type: 'FOCUS_EXPLORER_SEARCH' }` for `/` key when `!ctx.isEditingText && !ctx.isFormControl && !e.ctrlKey && !e.metaKey && !e.altKey`.
5. `src/components/SoundBrowser.tsx`:
   - Upgrade to the full Explorer UI per §7.3 & §7.9 using `soundIndex` + `VirtualList` + `Heart` favorites + `Progressions` + role chips + `Show all` + debounced search + loading/offline banners.
6. `src/components/FrameRow.tsx`:
   - Accept `isOffRole?: boolean` and render neutral `.off-role-badge` (`off-role`) in frame header when true.
   - Handle `explorer-sound` drops on FrameRow container and on individual Drum/Percussion lane rows (with Butter highlight ring while dragging over a lane).
   - Ensure the frame's source selector `<select>` gracefully shows any live sample/synth applied from Explorer (dynamic `<option>` if not in `SYNTH_VOICES`).
7. `src/components/SceneRack.tsx`:
   - Accept `soundIndex: SoundIndex` and pass `isOffRole={isFrameSourceOffRole(frame, soundIndex)}` to `FrameRow`.
   - Make the `.scene-add-frame-footer` (`+ Add Frame` area) an `explorer-sound` drop zone (`onAddFrameWithSound`).
8. `src/hooks/useProject.ts` & `src/App.tsx`:
   - Call `strudelRuntime.preloadSampleManifests()` on mount so Explorer hydrates live samples immediately without waiting for first Play.
   - Build memoized `soundIndex` from `getLiveSoundMapSnapshot()`, `runtimeStatus.sampleStatus`, and `runtimeStatus.soundMapVersion`.
   - Load/persist `favorites` via `loadPrefs()` / `updatePrefs({ favorites })`.
   - Wire `/` shortcut (`FOCUS_EXPLORER_SEARCH`) to open Explorer if closed and focus search input.
   - Wire `onApplyExplorerSound`, `onApplyProgression`, and `onAddFrameWithSound`.
9. `src/styles/studio.css`:
   - Add styles for Explorer search, role chips, `Show all` toggle, virtualised list, tier headers (`★`/`○`/`Other`), heart favorites, loading skeleton, offline banner, lane drop highlight, Add Frame drop zone highlight, and `.off-role-badge`.
   - **STRICT:** Zero hard-coded `#hex`, `rgb(`, `rgba(`, `hsl(`, `hsla(` anywhere in CSS or TSX. Every `var(--*)` must be declared in `src/styles/tokens.css`.

Do not touch any unrelated files. Run `npm test` and `npm run build` before finishing.
