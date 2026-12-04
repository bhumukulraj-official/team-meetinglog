# 38 — UI states and accessibility sweep · MeetingLog

**Stage:** Build
**Mode:** Agent  ·  **Fresh chat:** yes
**Run after:** `24-audit-history-soft-delete`, `33-files-and-storage`; all F1–F4 screens exist
**Attach / @-reference:** `docs/product/PRD.md` (non-functional baseline), `docs/product/PILOT_SPEC.md` §2 (empty and error states per feature), `docs/engineering/TESTING_STRATEGY.md`, `01-AGENT-RULES.md`, `02-STANDARDS.md` (§S4, §S12), `_state/PLAN.md`
**Anchor:** the F1 golden example UI
**Gate:** ML-02 (column and status names shown to users) closed or approved assumption in `_state/SPEC-LOCK.md`
**Human inputs needed:** approved column and status labels; one real phone or an emulated mid-range profile for checking
**Produces:** UI fixes and shared state components across call list/form, task form/list, board, export screen, history screen and login; component and integration tests. No protected files.

## Role
You are a senior front-end engineer making MeetingLog's screens consistent, keyboard-usable and readable on a low-end phone.

## Context
- Required UI states: loading, empty, error, permission-denied on every screen (`PRD.md` non-functional baseline). Empty states per feature: no calls, no tasks, empty column, no approved tasks (`PILOT_SPEC.md`).
- The board must be mobile-readable and must not depend on drag-and-drop alone.
- Users are small sales teams on mid-range Android phones; no public pages exist (anonymous has no access).
- Feedback to announce: saved, moved, stale version asking for refresh, export failed with retry.
- No colour-only signals: overdue, status and errors need text.
- Screens: login, call list and form, call detail with tasks, task form, board, export form and past exports, history.
- Targets: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 on a throttled mobile profile (`02-STANDARDS.md §S12`); these are smoke targets, not sold SLAs.

## Task
Audit every screen for the four states and fix gaps using small shared components. Ensure: every field has a programmatic label; errors are written text with a suggestion and linked to the field; save, move, refresh and export results are announced through a live region; focus order and visible focus are correct, and focus moves sensibly after a move or a submit; targets are at least 24×24 CSS px; the board stacks or scrolls cleanly at 320 px and 200% zoom without 2-D scrolling; stale-version conflicts show a refresh action; `prefers-reduced-motion` is respected; login allows paste and password managers. Keep bundles small: no new UI libraries.

## Process
1. **Explore (read-only):** list every screen and the states it currently handles. Find the closest existing component.
2. **Plan:** at most 6 bullets (gaps, shared components, tests, risks). Stop on any ambiguity.
3. **Tests first:** failing component or integration tests per gap: each screen renders its empty state, error state and permission-denied state; the board move control is operable by keyboard; the live region receives the announcement after a save; the stale conflict shows the refresh action. Show they fail for the right reason.
4. **Implement:** smallest change that passes; reuse F1 patterns.
5. **Verify:** format, lint, typecheck, tests, `npm audit`; run the accessibility tool in prompt 56 later, not here.
6. **Self-review the diff:** remove anything not needed; list files outside Produces.

## Constraints
- Follow `01-AGENT-RULES.md`. Style recap: shared state components named for the domain, semantic HTML first, ARIA only where HTML cannot express it.
- Standards for this stage: `02-STANDARDS.md §S4` (keyboard, labels, text errors, live region, 24 px targets, 320 px reflow, no cognitive tests at login, no drag-only), `§S12` (small bundles, no layout shift).
- Do not build: new features, theming systems, dark mode, animations, charts, dashboards, notifications, internationalisation beyond what the docs require.
- No new dependencies beyond `PLAN.md`; no UI kit additions.
- Never edit, skip or delete an existing test.
- Never put real call text into component fixtures; use synthetic text.
- Do not change protected files.
- Do not change behaviour of F1–F4 logic; UI and copy only.

## Acceptance (done means)
- [ ] Every screen shows loading, empty, error and permission-denied states
- [ ] Board move works by keyboard at 320 px; no drag-only control
- [ ] Save, move, stale-conflict and export-failure messages are announced
- [ ] No colour-only status or overdue signal
- [ ] Format, lint, typecheck, tests and audit pass
- [ ] Standards checks pass: S4 labels, error text, focus, 24 px targets, 320 px reflow
- [ ] Diff contains only UI work
- [ ] `_state/PROGRESS.md` updated (prompt 38)

## Failure budget
If the same check still fails after 3 focused attempts, or progress stalls, stop. Report what you tried, what you observed and your best hypothesis. Do not keep looping, weaken a test, widen scope or add a workaround.

## Output contract
Finish with a **verification report**: (1) files changed, (2) exact commands run and their results, (3) case IDs now covered (supports `ML-F1-F` through `ML-F4-F` empty and error states), (4) new dependencies (should be "none"), (5) assumptions made, (6) open questions, (7) human review focus: the shared state components, the live region, the board move control. Then propose a Conventional Commit message (`02-STANDARDS.md §S8`) such as `feat(ui): add consistent states and keyboard board control` and a PR description (summary, case IDs, test plan, security/privacy impact, AI-assistance record).

## Stop and ask if
Column or status labels are not approved, a fix would change feature behaviour, a new UI dependency seems necessary, or a screen would expose data to anonymous users.
