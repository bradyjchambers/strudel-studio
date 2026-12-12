# Brief: Task P6b — Role-Specific UI Controls (Sound Designer, FrameRow, Step Editor, Perform Mode & Trial)

## Goal
Expose dedicated engine controls for **Arp**, **Sampler / Breaks**, and **Texture / FX** across Sound Designer (`src/components/DeviceChainRack.tsx`), Frame rows (`src/components/FrameRow.tsx`), Step Editor (`src/components/PerformancePadStrip.tsx`), Perform Mode (`src/components/PerformModeView.tsx`, `src/engine/auditionHelper.ts`), and Trial (`src/engine/trialEngine.ts`), with token-only CSS (`src/styles/studio.css`).

## Exact Files to Touch
1. `src/components/DeviceChainRack.tsx`:
   - Keep the 8 Sound Designer tabs (`Source · Envelope · Filter · Drive · Space · Modulation · Pattern FX · Frame`).
   - Inside **`Source`** tab (and quick Arp section inside `Pattern FX`), render role engine modules when selected frame matches:
     - **Arp (`frame.role === 'arp'`):** Enable toggle, Direction mode buttons (`Up`, `Down`, `Up-Down`, `Down-Up`, `Converge`, `Diverge`, `Random`), Rate buttons (`0.5×`, `1×`, `2×`, `4×`), Octaves (`1 Oct`, `2 Oct`, `3 Oct`), and Gate knob (`0.15..1.0`, `RotaryKnob`).
     - **Sampler / Breaks (`frame.role === 'sampler'`):** Mode buttons (`Slice`, `Splice`, `Chop`), Slice Count quick pills (`4`, `8`, `16`, `32`) + fine stepper/knob (`2..32`), Loop Fit (`Off`, `Fit`, `1B`, `2B`, `4B`), and 1-click slice pattern generators (`1→N`, `N→1`, `Stutter`, `Shuffle`) that update `frame.cells` in one undoable action.
     - **Texture / FX (`frame.role === 'texture'`):** Noise/Source pills (`Pink`, `White`, `Brown`, `Crackle`), Sweep Target (`LPF Wash`, `HPF Riser`, `BPF Band`), Sweep Period (`1B`, `2B`, `4B`, `8B`, `16B`), and Wide Stereo (`.jux(rev)`) toggle. Sync changes cleanly with `frame.params.mods` so compiler/Movement macro stay in sync!
2. `src/components/FrameRow.tsx`:
   - Show compact status pill on `arp` (`ARP · UP · 1×`) and `sampler` (`SLICE · 8`) frame headers.
   - Render `sampler` step cells cleanly (`SL 0`, `SL 1`, ... or `#0`..`#N` + handle legacy `amen` + `variant`).
3. `src/components/PerformancePadStrip.tsx` (Step Editor):
   - When `selectedFrame.role === 'sampler'`: render **Slice Pads `0 .. Math.min(16, sliceCount) - 1`** instead of drum hits, supporting `STAMP`, `REPLACE`, `AUDITION`, and drag-onto-step (stamping `'0'..'15'` and auditioning slice `[i / sliceCount, (i + 1) / sliceCount]`).
   - When `selectedFrame.role === 'texture'`: render **Texture Source Pads** (`pink`, `white`, `brown`, `crackle`) + quick bar-span stamps (`Whole Bar`, `Half Bar`).
4. `src/components/PerformModeView.tsx`, `src/engine/auditionHelper.ts`, `src/engine/trialEngine.ts`, `src/App.tsx`:
   - **Sampler in Perform Mode & Recording:** Use `sliceCount = frame.sampler?.sliceCount ?? 16` for slice audition (`begin = padIndex / sliceCount`, `end = (padIndex + 1) / sliceCount`), show `Math.min(16, sliceCount)` active slice pads, and record slice index `String(padIndex)` into cells!
   - **Trial (`src/engine/trialEngine.ts`):** For `sampler`, step slice index `0 .. (frame.sampler?.sliceCount ?? 16) - 1` and emit `String(sliceIndex)` (auditioning with `sliceCount`).
5. `src/styles/studio.css`:
   - Token-only styles (zero hard-coded `#hex`/`rgb`/`rgba`/`hsl`/`hsla` anywhere in CSS or TSX!).
6. Tests: update `trialEngine.test.ts` / `auditionHelper.test.ts` if sampler slice defaults changed, run `npm test` and `npm run build`, and report exact results.
