# 56 — Accessibility and responsive checks · MeetingLog

**Stage:** Test
**Mode:** Agent  ·  **Fresh chat:** yes
**Run after:** `38-ui-states-and-a11y`, `52-e2e-acceptance`
**Attach / @-reference:** `docs/product/PRD.md` (non-functional baseline), `docs/engineering/TESTING_STRATEGY.md`, `01-AGENT-RULES.md`, `02-STANDARDS.md` (§S4, §S12), `_state/PLAN.md`, `docs/engineering/TEST_EVIDENCE.md` if it exists
**Anchor:** the F1 UI
**Gate:** none
**Human inputs needed:** one human keyboard-only pass for the manual items; screen reader check if available
**Produces:** automated accessibility tests for key screens, recorded manual results in `_state/A11Y-RESULTS.md`, small UI fixes found. UI and test files only.

## Role
You are a senior front-end engineer verifying MeetingLog against WCAG 2.2 AA on every key screen.

## Context
- Key screens: login, call list, call form, call detail with tasks, task form, board, export form and past exports, history, error and permission-denied pages.
- Users are small teams on mid-range Android phones with slow networks (`PRD.md` mobile-readable board/task screens).
- Board cards must be movable without drag-and-drop; status and overdue must not be colour-only.
- WCAG 2.2 AA targets: 4.5:1 text contrast, 3:1 large text and UI components, 24×24 CSS px targets, focus visible and not obscured, reflow at 320 px and 200% zoom, labelled fields, announced status messages, no cognitive test at login.
- Public display screens do not exist; anonymous has no access.
- The product does not claim certification.

## Task
Add automated axe-core runs (through the browser runner named in `PLAN.md` or the unit runner with a DOM) on each key screen in its normal, empty, error and permission-denied states. Perform and record a keyboard-only pass for J1 (record call, create task, move task, export), a 320 px width and 200% zoom pass on the board and forms, a contrast check on status colours, and a reduced-motion check. Record the commands, results and any manual findings in `_state/A11Y-RESULTS.md`. Fix violations with the smallest UI change, one fix at a time.

## Process
1. **Explore (read-only):** list screens and states; read the existing UI tests.
2. **Plan:** at most 6 bullets (screens, states, tool, manual steps, risks).
3. **Tests first:** add the axe tests; run them and show real violations fail them; do not silence rules.
4. **Implement:** fix UI issues minimally; for rules that cannot be fixed, stop and record the reason.
5. **Verify:** rerun axe, all tests, format, lint, typecheck, `npm audit`.
6. **Self-review the diff:** only UI fixes, tests and `A11Y-RESULTS.md` changed.

## Constraints
- Follow `01-AGENT-RULES.md`. Style recap: semantic HTML first, ARIA only when needed, minimal fixes.
- Standards for this stage: `02-STANDARDS.md §S4` (keyboard, contrast, labels, errors, targets, reflow, no drag-only), `§S12` (layout shift and mobile performance).
- Anti-cheating: do not disable axe rules, do not exclude elements to get green, no `skip`/`only`/`xfail`, no deleted tests or reduced assertion counts. Assert behaviour, not implementation details.
- Do not build: new features, themes, dashboards, a statement of accessibility conformance or any certification claim.
- No new dependencies beyond `PLAN.md`; the accessibility test library must be named in the plan.
- Never edit, skip, delete or loosen an existing test.
- Use synthetic text only.
- Do not change protected files.
- Record manual steps honestly: write `NOT RUN` for anything not performed.

## Acceptance (done means)
- [ ] Axe runs on every key screen and state with zero unresolved violations, or each remaining one is recorded with severity and reason
- [ ] Keyboard-only pass of J1 recorded with result
- [ ] 320 px and 200% zoom pass recorded for board and forms; no two-dimensional scrolling
- [ ] Contrast and reduced-motion checks recorded
- [ ] Format, lint, typecheck, tests and audit pass
- [ ] `_state/A11Y-RESULTS.md` lists commands and numbers
- [ ] `_state/PROGRESS.md` updated (prompt 56)

## Failure budget
If the same check still fails after 3 focused attempts, or progress stalls, stop. Report what you tried, what you observed and your best hypothesis. Do not keep looping, weaken a test, widen scope or add a workaround.

## Output contract
Finish with a **verification report**: (1) files changed, (2) exact commands run and their results, (3) case IDs now covered (supports the UI portions of `ML-F1-F`…`ML-F4-F`), (4) new dependencies (should be "none" or the planned one), (5) assumptions made, (6) open questions, (7) human review focus: remaining violations, manual-pass notes, UI fixes. Then propose a Conventional Commit message (`02-STANDARDS.md §S8`) such as `test(a11y): add axe checks and fix violations` and a PR description (summary, case IDs, test plan, security/privacy impact, AI-assistance record).

## Stop and ask if
A violation needs a design change, the browser runner is unavailable, a fix would alter feature behaviour, or an accessibility tool is not in `PLAN.md`.
