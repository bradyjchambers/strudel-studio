# Model Plan — Which Gemini 4 model, at which thinking level, for each overhaul task

> Companion to [OVERHAUL.md](./OVERHAUL.md). Goal: **spend the expensive models only where mistakes are expensive**, and let cheaper models do mechanical work.
> Phase and section references (P0–P7, §, S1–S8, G#) point into OVERHAUL.md.

---

## 1. The models (verified against Gemini API docs, Dec 2026)

| Model | Role in this project | Thinking levels available | Default level | Verified? |
|---|---|---|---|---|
| **Gemini 4 Carbon** | Flagship. Hardest reasoning, long-horizon architecture, correctness-critical design. Slowest, most expensive. | low · medium · high | medium (**`high` is its maximum**) | Official docs: thinking levels, "most capable reasoning model" |
| **Gemini 4 Neon** | The workhorse ("sweet spot"): near-Carbon intelligence, faster, leaner on tokens. Best default for agents and repo-level coding. | low · medium · high · **xhigh** | high | Official docs for levels; "~32% cheaper per task than Carbon" is from Google's Antigravity marketing page via search, not the API docs |
| **Gemini 4 Hydrogen** | Fast everyday execution and quick iterations. Default model for managed agents. | low · medium · high · **xhigh** | high | Official docs for levels; positioning from secondary sources |
| **Gemini 4 Argon** | Lightest/cheapest tier for short, simple tasks. | low · medium · high | medium | ⚠ Secondary sources only. Docs list it with Carbon's thinking levels, so **confirm what your Antigravity model picker actually offers and tweak the table below if Argon isn't available or behaves differently.** |

All four have a 1M-token context window, text/image/video/audio/PDF input, function calling and code execution. (Image input matters: screenshot reviews work on any tier.)

**Thinking level in plain terms** (from the docs): `low` = fewest tokens/fastest; `medium` = interactive coding, faster, lower tokens; `high` = balanced, recommended default for Neon/Hydrogen; `xhigh` = deepest reasoning but can **overthink and burn tokens on simple tasks** — Google says to reserve it for hard multi-step problems where `high` fell short. `minimal` is **not** supported on Gemini 4.

> Your shorthand "Neon Medium vs Carbon High" maps to: Neon at `medium` thinking vs Carbon at `high` thinking. Carbon cannot go above `high`; Neon/Hydrogen can go to `xhigh`.

---

## 2. Cost ladder (cheapest → priciest, per task)

`Argon Low` < `Hydrogen Low` < `Hydrogen Medium` < `Neon Medium` < `Neon High` < `Carbon Medium` ≈ `Neon xhigh` < `Carbon High`

(Approximate ordering from the docs/positioning; exact cost depends on thinking tokens. For Carbon the Gemini API list price was \$2/\$10 per 1M tokens in/out through Nov 2026 and \$4/\$20 from Dec 1 2026 — if Antigravity bills quota differently, the ordering still holds.)

---

## 3. Roles and default models

| Role | What it does | Default model | When to bump | When to drop |
|---|---|---|---|---|
| **Orchestrator** | Reads OVERHAUL.md, splits a phase into small tasks, writes worker briefs, reviews results, runs gates, decides escalations | **Neon High** | **Carbon High** only for the 3 "critical design" tasks in §5 | Never below Neon Medium (it makes judgement calls) |
| **Implementer (substantive)** | Writes non-trivial logic: reducer, compiler, migration, indexer, input layer | **Neon Medium** | Neon High if tests fail twice; Carbon High for the flagged tasks | — |
| **Implementer (mechanical)** | Renames, CSS tokenisation, restyling, adding tests to a known pattern, docs | **Hydrogen Medium** | Neon Medium if it breaks the build twice | **Argon Low/Medium** for pure find-and-replace / boilerplate |
| **Reviewer** (reads diff, hunts bugs/regressions) | Independent review *before* merge | **Neon High** (never the same model+context that wrote the code) | Carbon High on P1 and P5c only | Hydrogen Medium for CSS-only or docs-only diffs |
| **Researcher** (read-only lookups, spike reports) | Reads Strudel docs/source, summarises, no edits | **Hydrogen Medium** | Neon High for spikes S1/S2/S3 (experimental, subtle) | Argon Low for "find where X is defined" |
| **Gate writer** (plain-English user checklists) | Turns acceptance criteria into click-through scripts | **Hydrogen Low** | — | — |
| **Visual QA** (compare screenshots to §7B) | Looks at before/after images at 3 widths | **Neon Medium** (needs taste + attention to detail) | — | Hydrogen Medium for pure contrast/overflow checks |

---

## 4. Per-phase assignment table

Legend — **O** = orchestrator, **W** = worker (implementer), **R** = reviewer. Format: `Model Level`.

| Phase / task | O | W | R | Why this tier |
|---|---|---|---|---|
| **P0a** Golden-snapshot tests for all factory projects | Neon High | **Hydrogen Medium** | Hydrogen Medium | Repetitive; correctness is checked by the tests themselves |
| **P0b** Reducer + typed actions + undo/redo history (D12) | Neon High | **Neon Medium** | **Neon High** | Architecture touching every mutation; subtle (gesture coalescing) |
| **P0c** `schemaVersion` + validate + migrate pipeline | Neon High | **Neon Medium** | Neon High | Data-loss risk |
| **P0d** Split `App.tsx` into container + hooks | Neon High | **Neon Medium** | Neon High | Large mechanical-but-risky refactor; tests protect it |
| **P0e** Prefs storage module | Neon High | **Hydrogen Medium** | Hydrogen Medium | Small, well-specified |
| **P0g** Tokenise CSS colours (no visual change) | Neon High | **Hydrogen Medium** | Hydrogen Medium (+ screenshot pixel-diff) | Mechanical |
| **P0 gate checklist** | — | Hydrogen Low | — | |
| **P1a** Mechanical renames (Track→Frame, Scene→Snapshot…) | Neon High | **Argon Medium** → Hydrogen Medium if build breaks | Hydrogen Medium | Pure refactor; compiler + tests prove it |
| **P1b** New data model types (§5) | **Neon High** | **Neon High** | **Carbon High** | One wrong field choice ripples through everything |
| **P1c** Compiler rewrite: lanes, stacks, lengths, per-frame key, loopBars (§5) | **Neon High** | **Neon High** | **Carbon High** | Core audio correctness; many edge cases; pure function with tests |
| **P1d** Migration v2→v3 (lossless) | Neon High | **Neon High** | Carbon High (same review as P1c) | Data-loss risk, role-mapping rules |
| **P1e** Remove silent mode switching; raise 32-step cap | Neon High | Hydrogen Medium | Hydrogen Medium | Small |
| **P2** Layout shell, collapse/resize/persist, per-frame playhead | Neon High | **Neon Medium** | Neon High | Layout logic + state persistence |
| **P2** Responsive drawers < 1280 px; CSS polish | Neon High | **Hydrogen Medium** | Hydrogen Medium | CSS-heavy |
| **P2b** `palette.ts` + `tokens.ts` (derived neutrals, role colours) | Neon High | **Neon Medium** | Hydrogen Medium | Colour maths; contrast tests give objective checks |
| **P2b** Restyle every component from tokens | Neon High | **Hydrogen Medium** (one component group per task) | Neon Medium (visual QA) | Volume work; QA by screenshots |
| **P2b** Style Lab page | Neon High | **Neon Medium** | Hydrogen Medium | Moderate UI, self-contained |
| **P3a** Role catalog, starters, migration role map | Neon High | **Hydrogen Medium** | Hydrogen Medium | Data entry from §6 tables |
| **P3b** Add Frame popover, role change flow, preset dropdown | Neon High | **Neon Medium** | Hydrogen Medium | UI logic |
| **P3c** Macros → parameter aliasing, Frame tab | Neon High | **Neon Medium** | Hydrogen Medium | |
| **P3 Listening Gate** (prepare checklist for the user) | Neon High | Hydrogen Low | — | **The human decides sound quality — no model approves presets** |
| **P3 preset tuning after user feedback** | Neon High | **Hydrogen Medium** | — | Iterating numbers from the user's notes |
| **P4 S4 spike** (what does `soundMap` expose?) | Neon High | **Hydrogen Medium** (researcher) | — | Dump & summarise |
| **P4a** Sound index service + tagging rules | Neon High | **Neon Medium** | Neon High | Logic + tests with fixtures |
| **P4b** Curated tag table (~80 entries) | — | **Argon Medium** | Hydrogen Medium | Data entry |
| **P4c** Explorer UI: virtualised list, search, favourites, drag-drop | Neon High | **Neon Medium** | Neon High | Performance + DnD rules |
| **P5 spikes S1, S2** (double-trigger, scheduler↔audio-time mapping) | **Neon High** | **Neon High** | **Carbon High** (reads the spike report and decides the final timing design) | The riskiest unknown in the project; wrong answer = unusable recording |
| **P5a** Input scope manager | Neon High | **Neon Medium** | Neon High | Replaces global handler; subtle focus rules |
| **P5b** Audition-from-keys + Perform Mode UI shell | Neon High | **Neon Medium** | Hydrogen Medium | UI |
| **P5c** Recording engine (quantise, latency maths, takes, pending cells) | **Neon High** | **Carbon High** *(or Neon High with Carbon High review — see §5)* | **Carbon High** | Hardest correctness problem; unit-testable maths |
| **P5d** Trial (candidate overlay, commit/cancel) | Neon High | **Neon Medium** | Neon High | State overlay logic |
| **P5e** Web MIDI + latency calibration dialog | Neon High | **Neon Medium** | Neon High | Browser API quirks; can't be fully tested without hardware |
| **P6** Arp / Sampler / Texture roles | Neon High | **Neon Medium** (S6/S7 spikes by Hydrogen Medium researcher) | Neon High | Needs Strudel semantics |
| **P7** A11y pass | Neon High | **Neon Medium** | Hydrogen Medium | Needs care but pattern-based |
| **P7** README, Help modal copy, contribution guide | Neon High | **Argon Medium** or Hydrogen Low | Hydrogen Medium | Prose from existing spec |
| **Every phase** User-gate checklist & Evolution Log entry | — | **Hydrogen Low** | — | |
| **Every phase** Merge review (diff vs. spec, regression hunt) | — | — | **Neon High** (Carbon High only for P1, P5c) | Independent set of eyes |

---

## 5. Where Carbon High is justified (and nowhere else)

Only **three** review/design points get Carbon High — everything else stays on Neon/Hydrogen/Argon:

1. **P1b–P1d: data model + compiler + migration** — the contract every later phase depends on; a mistake here multiplies cost across P2–P7. *Use Carbon High as reviewer of Neon High's implementation*, not as implementer (cheaper, nearly as safe).
2. **P5 spikes S1/S2 conclusion** — Carbon High reads Neon's spike report and decides the timing architecture (when to commit cells, how cycle position maps to audio time).
3. **P5c recording engine** — default plan: **Neon High implements, Carbon High reviews** with the unit-test suite. Escalate to Carbon High as implementer only if Neon fails the timing tests twice.

If the budget is tight: drop Carbon from #1 and review with **Neon xhigh** instead; keep Carbon for #2/#3.

---

## 6. Escalation ladder (so the orchestrator never has to guess)

1. Start at the model in the table.
2. If `npm run build` or `npm test` fails after **two** attempts → bump the worker **one tier** (Argon→Hydrogen→Neon) or **one level** (Medium→High). Log it.
3. If it still fails after **two more** attempts → the orchestrator (Neon High) reads the failure itself and rewrites the brief; do **not** keep re-running the same worker.
4. `xhigh` is allowed only for **one** attempt on a problem that failed at High, and never for prose, extraction, CSS, or renames (the docs warn it can overthink).
5. Carbon is only entered per §5, or by explicit orchestrator decision **recorded in the Evolution Log with the reason**.
6. Anything marked "user decides" (sound quality, visual taste, vocabulary changes) is **never** delegated to any model — prepare the gate and wait.

---

## 7. Token-saving rules for the orchestrator

1. **Never paste all of OVERHAUL.md into a worker.** Give each worker: the task, the relevant § numbers (quote only those sections), the exact files to touch, acceptance tests, and "do not touch anything else".
2. **One task = one component/function group = one worker context.** Many small contexts on cheap models beat one large context on an expensive one.
3. **Use read-only researcher agents for lookups** (Strudel docs, soundMap dumps) and have them return ≤ 30 lines, not raw output.
4. **Truncate command output** (`npm test` tail, `tsc` first 30 errors); never feed full logs to a model.
5. **Tests as the judge.** Prefer an objective check (golden tests, contrast tests, grep for hard-coded colours, build) over asking a larger model to eyeball code.
6. **Reviewer gets the diff + spec section only**, not the full conversation history.
7. **Re-use briefs.** Store worker briefs in `docs/briefs/<phase>/<task>.md` so retries don't regenerate them.
8. **Set thinking level explicitly**; don't leave Neon/Hydrogen on the default `high` for mechanical tasks.
9. **Batch Hydrogen/Argon tasks** for restyle/rename work: one worker per component group, in parallel when files don't overlap.
10. **Stop early:** if a task fits "rename/replace/format", use the cheapest tier and rely on build+tests.

---

## 8. Quick cheat sheet

| If the task is… | Use |
|---|---|
| Find/replace, boilerplate, prose, data entry | **Argon Low/Medium** |
| Restyle CSS/components, known-pattern tests, docs, checklists | **Hydrogen Low/Medium** |
| New logic with clear spec and tests (reducer, indexer, layout, UI behaviour) | **Neon Medium** |
| Orchestration, planning, reviews, tricky spikes, retry after failure | **Neon High** |
| Data-model/compiler contract review, timing architecture | **Carbon High** (3 places only) |
| Stuck after High, hard multi-step problem | one **xhigh** attempt on Neon, then rethink the brief |

> Revisit this table after P0: record real token use and failure rates per tier in the Evolution Log and move tasks down a tier where the cheaper model succeeded first time.
