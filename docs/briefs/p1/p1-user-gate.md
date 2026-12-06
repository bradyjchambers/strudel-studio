# Phase P1 User Gate: Model, Vocabulary & Compiler Sign-Off

Welcome to the **Phase P1 User Gate**! We have completed a major foundational upgrade to Strudel Studio's engine, vocabulary, and song data model. Below is a quick guide on what you can now do, followed by a simple checklist to verify everything sounds and feels right.

---

## What You Can Do Now

- **Frames & Snapshots Naming:** Familiar concepts have been updated to clearer musical terms — *Tracks* are now **Frames**, *SceneSnapshots* are now **Snapshots**, and *TrackModes* are now **Roles**.
- **Simultaneous Drum Lanes:** Build complex drum grooves with multiple stacked lanes per frame (kick, snare, hats, percussion all playing independently).
- **Per-Frame Key Freedom:** Set individual melodic frames to follow the global song key, a custom key, or stay completely free.
- **Longer Loops & Higher Grid Resolution:** Extend your song up to **8 bars** (`8B`) and increase step resolution up to **256 steps per frame**.
- **Multi-Note Chords & Held Notes:** Enter chords easily in steps (e.g. `c3, eb3, g3`) or make notes sustain longer across steps with custom lengths.
- **Drop Any Sound Without Forced Mode Switches:** Drop synths onto drum frames or drum kits onto bass frames without the app forcing unwanted mode changes.
- **Automatic Upgrades:** Your existing saved songs and factory projects upgrade seamlessly to the new v3 format, while keeping your previous backups safe.

---

## User Verification Checklist

1. **Listen to every built-in project:** Load each factory song from the top dropdown, press Play, and confirm they sound just like before — and sweep the Master Volume slider to hear smooth output level control.
2. **Play simultaneous drum hits:** On a Drums frame, click **+ Lane** (or use a multi-lane drum frame like Offbeat Hats), choose a second drum sound (e.g., Snare or Clap), and activate the same step number (such as Step 1) on both lanes — confirm you hear both hits together on that beat.
3. **Test per-frame Key independence:** Select a melodic frame (such as Bass or Lead), set its Key menu to **Free**, and then change the **KEY** at the top of the app — confirm the Free frame's pitch stays unchanged while frames set to **Follow** transpose cleanly.
4. **Try chords & held notes:** Select a melodic step and in the Step Inspector either enter multiple comma-separated notes (e.g., `c3, eb3, g3`) or increase **Len** above 1 — confirm chords stack cleanly and longer notes hold across steps.
5. **Drop any sound without forced mode switches:** Drag or apply a synth sound onto a Drums frame (or a drum kit onto a Bass frame) — confirm the frame keeps its Role and does not jump modes.
6. **Loop length, Undo/Redo & reload persistence:** Switch **LOOP** (e.g., `1B` → `2B`) or **GRID** in the top bar, press **Ctrl+Z / Ctrl+Shift+Z** (or `Cmd+Z / Cmd+Shift+Z`) to undo/redo, and reload the page — confirm your upgraded song persists cleanly.

---

> [!IMPORTANT]
> Please reply **"approved"** when you are ready to start **Phase P2 (Layout Shell & Visual Refresh)**.
