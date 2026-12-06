# Dependency & Licence Register — MeetingLog (`v0.1.0`)

- **Source of truth:** `package.json`, `package-lock.json` (`551` total locked packages, `551 / 551` with `sha512` integrity hashes), and `ai-prompts/_state/DEPENDENCY-AUDIT.md` (`npm audit`: `0` vulnerabilities as of `2026-12-06`).
- **Commercial / legal note (`ML-07`):** Provided for studio lead and client counsel review prior to source handover. Not legal advice.

---

## 1. Direct Runtime Dependencies (`dependencies`)

| Package | Exact Version | SPDX Licence | Purpose |
|---|---|---|---|
| `next` | `16.5.0` | `MIT` | Full-stack React UI & App Router server framework (`NEXT_TELEMETRY_DISABLED=1`) |
| `react` | `19.3.1` | `MIT` | UI rendering library |
| `react-dom` | `19.3.1` | `MIT` | DOM rendering companion |
| `pg` | `8.23.1` | `MIT` | Parameterised PostgreSQL client (`postgresql://`) |
| `@electric-sql/pglite` | `0.6.1` | `Apache-2.0` | Embedded PostgreSQL 16 engine for disposable local/test `pglite://` databases |
| `@node-rs/argon2` | `2.2.2` | `MIT` | Prebuilt N-API Argon2id password hashing (zero install hooks) |
| `zod` | `4.6.7` | `MIT` | Strict allow-list request and environment schema validation |

---

## 2. Direct Development & Verification Dependencies (`devDependencies`)

| Package | Exact Version | SPDX Licence | Purpose |
|---|---|---|---|
| `typescript` | `5.9.3` | `Apache-2.0` | Static type checking |
| `@types/node` | `22.20.7` | `MIT` | Node.js 22 LTS type definitions |
| `@types/pg` | `8.23.1` | `MIT` | `pg` type definitions |
| `@types/react` | `19.3.3` | `MIT` | React type definitions |
| `@types/react-dom` | `19.3.0` | `MIT` | React DOM type definitions |
| `eslint` | `10.16.0` | `MIT` | Static code linter |
| `eslint-config-next` | `16.5.0` | `MIT` | Next.js + React + accessibility lint rules |
| `prettier` | `3.10.2` | `MIT` | Code formatter |
| `vitest` | `5.1.2` | `MIT` | Unit, integration, E2E, security & performance test runner |
| `@vitest/coverage-v8` | `5.1.2` | `MIT` | V8 code coverage reporter |
| `happy-dom` | `21.0.4` | `MIT` | Lightweight DOM implementation for UI/E2E tests |
| `@testing-library/dom` | `10.4.2` | `MIT` | Accessible DOM query utilities |
| `@testing-library/react` | `16.3.3` | `MIT` | React component testing utilities |
| `@testing-library/user-event` | `14.6.14` | `MIT` | User keyboard/pointer simulation |
| `@testing-library/jest-dom` | `8.0.0` | `MIT` | Semantic DOM assertions |
| `axe-core` | `4.14.1` | `MPL-2.0` | Automated WCAG 2.2 AA accessibility rule engine (dev-only) |
| `fast-check` | `4.11.0` | `MIT` | Property-based testing library |
| `tsx` | `4.23.15` | `MIT` | CLI TypeScript execution for migration, seed, privacy & backup scripts |

---

## 3. Transitive Tree Licence Summary & Counsel Notices (`551` Locked Packages)

- **Permissive / Public Domain (`524` packages):** `MIT` (`455`), `Apache-2.0` (`36`), `ISC` (`18`), `BSD-2-Clause` (`8`), `BSD-3-Clause` (`2`), `BlueOak-1.0.0` (`2`), `CC-BY-4.0` (`1`, `caniuse-lite`), `CC0-1.0` (`1`), `0BSD` (`1`).
- **Weak Copyleft Notices for Review Under `ML-07` (`27` packages):**
  1. `@img/sharp-libvips-*@1.3.5` (`10` optional platform entries), `@img/sharp-win32-*@0.35.6` (`3`), `@img/sharp-wasm32@0.35.6` (`1`) — `LGPL-3.0-or-later` / `Apache-2.0 AND LGPL-3.0-or-later` (optional unmodified image-processing binaries pulled in transitively by `next@16.5.0`).
  2. `axe-core@4.14.1` (`1` dev-only) & `lightningcss*@1.33.0` (`12` dev/build entries) — `MPL-2.0` (unmodified file-level weak copyleft).
- **Strong Copyleft (`GPL*`, `AGPL*`, `SSPL*`) / `UNLICENSED` / Missing:** **`0` packages**.
