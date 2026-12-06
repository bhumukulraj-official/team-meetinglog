# Accessibility and Responsive Verification Results — MeetingLog (Prompt 56)

- **Timestamp (UTC):** `2026-12-06T15:49:58Z`
- **Target standard:** WCAG 2.2 Level AA technical measures (`02-STANDARDS.md §S4`, `§S12`) — *no formal accessibility certification is claimed (`docs/product/SCOPE.md`)*.
- **Automated runner:** `npx vitest run tests/integration/a11y-axe-56.test.tsx` (`axe-core@4.14.1` with zero disabled rules + `@testing-library/user-event` keyboard-only DOM harness + `src/app/globals.css` luminance/target/reflow verifier).

---

## 1. Automated `axe-core` Audit Across Key Screens and States

Command executed:
```bash
npx vitest run tests/integration/a11y-axe-56.test.tsx
```

| Screen / Component | State Tested | `axe-core` Violations | Status |
|---|---|---:|---|
| `/login` (`AppShell` + `LoginForm`) | Normal (unauthenticated) | `0` | `PASS` |
| `/login` (`AppShell` + `LoginForm`) | Validation error (`role="alert"`, `aria-invalid`, `aria-describedby`) | `0` | `PASS` |
| `/calls` (`CallsScreen`) | Populated list + create-call form | `0` | `PASS` |
| `/calls` (`CallsScreen`) | Empty list (`EmptyState`) | `0` | `PASS` |
| `/calls` (`CallsScreen`) | Server error (`ErrorState`) | `0` | `PASS` |
| `/calls` (`CallsScreen`) | Permission denied (`PermissionDeniedState`) | `0` | `PASS` |
| `/calls/[id]` (`CallDetailScreen`) | Populated call + linked task form + tasks | `0` | `PASS` |
| `/board` (`BoardScreen`) | Populated columns (`Open`, `In Progress` + `Overdue`, `Approved / Done`) | `0` | `PASS` |
| `/board` (`BoardScreen`) | Empty columns (`No tasks in Open`, etc.) | `0` | `PASS` |
| `/board` (`BoardScreen`) | Permission denied (`PermissionDeniedState`) | `0` | `PASS` |
| `/exports` (`ExportsScreen`) | Empty export history (`No exports generated yet`) | `0` | `PASS` |
| `/exports` (`ExportsScreen`) | Populated export batch + `Download CSV` action | `0` | `PASS` |
| `/exports` (`ExportsScreen`) | Permission denied (`PermissionDeniedState`) | `0` | `PASS` |
| `/history` (`HistoryScreen`) | Populated call/task/audit timeline | `0` | `PASS` |
| `/history` (`HistoryScreen`) | Permission denied (`PermissionDeniedState`) | `0` | `PASS` |

---

## 2. Violation Found and Fixed in Prompt 56

1. **Finding (`src/app/globals.css` `--border` token — WCAG 2.2 AA 1.4.11 Non-text Contrast):**
   - **Before:** `--border: #94a3b8` against `--surface: #ffffff` measured `2.56:1` (`< 3.0:1` minimum for form input/button boundaries).
   - **Fix:** Updated `--border` to `#64748b` (`4.76:1` against `#ffffff`, `4.47:1` against `--bg: #f8fafc`).

---

## 3. Measured Contrast Ratios (`src/app/globals.css`)

| Pair | Foreground | Background | Measured Ratio | WCAG 2.2 AA Minimum | Result |
|---|---|---|---:|---:|---|
| Body text on page | `#0f172a` | `#f8fafc` | `16.76:1` | `4.5:1` | `PASS` |
| Body text on card | `#0f172a` | `#ffffff` | `17.85:1` | `4.5:1` | `PASS` |
| Muted text on card | `#334155` | `#ffffff` | `9.92:1` | `4.5:1` | `PASS` |
| Primary button text | `#ffffff` | `#1d4ed8` | `6.70:1` | `4.5:1` | `PASS` |
| Link text on card | `#1d4ed8` | `#ffffff` | `6.70:1` | `4.5:1` | `PASS` |
| Overdue / Danger badge | `#991b1b` | `#fef2f2` | `7.35:1` | `4.5:1` | `PASS` |
| Approved / Success badge | `#166534` | `#f0fdf4` | `6.72:1` | `4.5:1` | `PASS` |
| In Progress / Warning badge | `#92400e` | `#fffbeb` | `6.65:1` | `4.5:1` | `PASS` |
| Input & button borders | `#64748b` | `#ffffff` | `4.76:1` | `3.0:1` | `PASS` |

Non-colour-only cues: every board card renders explicit text badges (`Status: Open`, `Status: In Progress`, `Status: Approved / Done`, `Overdue`) alongside column headings.

---

## 4. Keyboard-Only, Target-Size, Reflow & Reduced-Motion Checks

| Check | Automated / CSS Verification | Human Visual / Assistive Pass |
|---|---|---|
| **Keyboard-only Journey J1** (`Sign in` → `Skip to main content` → record call → add task → move `Open` → `In Progress` → `Approve / Done` → `Generate approved CSV`) | `PASS` (`tests/integration/a11y-axe-56.test.tsx` executes full J1 via `Tab` and `{Enter}` with zero pointer clicks; board uses explicit `button` controls with no drag-only interactions) | `NOT RUN` (pending human browser keyboard walkthrough before M3) |
| **Target size (`≥ 24×24 CSS px`, WCAG 2.5.8)** | `PASS` (`button, .btn, input, select` enforce `min-height: 2.5rem; min-width: 2.5rem` [`40×40 px`]; `.checkbox-input` enforces `1.5rem × 1.5rem` [`24×24 px`] inside `2.5rem`-tall `.checkbox-label`) | `NOT RUN` (pending human touch-device check) |
| **320 px width & 200% zoom reflow (WCAG 1.4.10)** | `PASS` (CSS rules verified: `html, body { overflow-x: hidden }`, `.board-grid { flex-direction: column }` below `960px`, `.field-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)) }`) | `NOT RUN` (no headless Chromium binary installed in sandbox; pending human browser DevTools 320 px / 200% zoom visual check) |
| **Reduced motion (WCAG 2.3.3)** | `PASS` (`@media (prefers-reduced-motion: reduce)` collapses animation/transition durations to `0.01ms` and `scroll-behavior: auto`) | `NOT RUN` (pending human OS setting check) |
| **Screen reader announcements (`LiveRegion`)** | `PASS` (`role="status" aria-live="polite" aria-atomic="true"` verified in DOM across save/move/approve/error transitions) | `NOT RUN` (pending human NVDA/VoiceOver/TalkBack check) |
