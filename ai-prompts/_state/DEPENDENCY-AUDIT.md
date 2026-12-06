# Supply-Chain and Licence Audit — MeetingLog (Prompt 63)

- **Audit timestamp (UTC):** `2026-12-06T16:17:00Z`
- **Evaluated commit:** `6e1af71`
- **Manifest & lockfile:** `package.json` (`25` direct packages: `7` runtime, `18` dev, all exact-version pinned with zero `^`/`~` ranges) + `package-lock.json` (`551` total packages, `551 / 551` carrying `sha512-...` integrity hashes).
- **Legal disclaimer (`02-STANDARDS.md §S13`, `ML-07`):** This document records factual SPDX licence identifiers and supply-chain metadata for review by the studio lead and the client's legal counsel under commercial gate `ML-07` (`docs/handover/HANDOVER.md`). It is not legal advice.

---

## 1. Direct Runtime & Dev Dependencies (`registry.npmjs.org` Verified)

> Note: First-publish date, version publish date, maintainers, and SPDX licence were queried live from `https://registry.npmjs.org/<pkg>`. Weekly download API (`api.npmjs.org`) is outside the sandbox network allow-list and is recorded as `N/A (sandbox offline to api.npmjs.org)` rather than estimated. Zero direct packages are under 30 days old (newest package lineage is `@electric-sql/pglite`, first published `2024-02-22`).

| Package | Pinned Version | Kind | Registry URL | First Published | Version Published | Maintainers (top 3) | SPDX Licence | In `PLAN.md`? | Role in MeetingLog |
|---|---|---|---|---|---|---|---|---|---|
| `@electric-sql/pglite` | `0.6.1` | Runtime | `https://www.npmjs.com/package/@electric-sql/pglite` | `2024-02-22` | `2026-11-27` | `thruflo, icehaunter, kylemathews` | `Apache-2.0` | Yes | Embedded PostgreSQL 16 engine for disposable local/test `pglite://` runs |
| `@node-rs/argon2` | `2.2.2` | Runtime | `https://www.npmjs.com/package/@node-rs/argon2` | `2021-12-29` | `2026-10-06` | `broooooklyn` | `MIT` | Yes | Prebuilt N-API Argon2id password hashing (zero `postinstall` script) |
| `next` | `16.5.0` | Runtime | `https://www.npmjs.com/package/next` | `2011-07-11` | `2026-12-02` | `vercel-release-bot, matt.straka, matheuss` | `MIT` | Yes | Full-stack React UI & App Router `/api/*` framework (`ADR-001`) |
| `pg` | `8.23.1` | Runtime | `https://www.npmjs.com/package/pg` | `2010-12-19` | `2026-09-30` | `brianc` | `MIT` | Yes | Parameterised PostgreSQL driver (`ADR-002`) |
| `react` | `19.3.1` | Runtime | `https://www.npmjs.com/package/react` | `2011-10-26` | `2026-10-14` | `fb, react-bot` | `MIT` | Yes | Core UI component library |
| `react-dom` | `19.3.1` | Runtime | `https://www.npmjs.com/package/react-dom` | `2014-05-06` | `2026-10-14` | `fb, react-bot` | `MIT` | Yes | DOM renderer paired with `react` |
| `zod` | `4.6.7` | Runtime | `https://www.npmjs.com/package/zod` | `2020-03-07` | `2026-10-12` | `colinhacks` | `MIT` | Yes | Strict allow-list request and environment validation |
| `@testing-library/dom` | `10.4.2` | Dev | `https://www.npmjs.com/package/@testing-library/dom` | `2019-05-30` | `2026-09-13` | `testing-library-bot, kentcdodds, timdeschryver` | `MIT` | Yes | Accessible DOM query primitives |
| `@testing-library/jest-dom` | `8.0.0` | Dev | `https://www.npmjs.com/package/@testing-library/jest-dom` | `2019-07-08` | `2026-11-19` | `testing-library-bot, kentcdodds, timdeschryver` | `MIT` | Yes | Semantic DOM assertions for Vitest |
| `@testing-library/react` | `16.3.3` | Dev | `https://www.npmjs.com/package/@testing-library/react` | `2019-05-30` | `2026-08-27` | `testing-library-bot, kentcdodds, timdeschryver` | `MIT` | Yes | React screen testing harness |
| `@testing-library/user-event` | `14.6.14` | Dev | `https://www.npmjs.com/package/@testing-library/user-event` | `2019-06-06` | `2026-12-02` | `testing-library-bot, kentcdodds, timdeschryver` | `MIT` | Yes | Keyboard and user interaction simulation |
| `@types/node` | `22.20.7` | Dev | `https://www.npmjs.com/package/@types/node` | `2016-05-17` | `2026-11-25` | `types` | `MIT` | Yes | Node.js 22 LTS TypeScript definitions |
| `@types/pg` | `8.23.1` | Dev | `https://www.npmjs.com/package/@types/pg` | `2016-05-17` | `2026-08-17` | `types` | `MIT` | Yes | `pg` TypeScript definitions |
| `@types/react` | `19.3.3` | Dev | `https://www.npmjs.com/package/@types/react` | `2016-05-17` | `2026-11-25` | `types` | `MIT` | Yes | React TypeScript definitions |
| `@types/react-dom` | `19.3.0` | Dev | `https://www.npmjs.com/package/@types/react-dom` | `2016-05-17` | `2026-09-09` | `types` | `MIT` | Yes | React DOM TypeScript definitions |
| `@vitest/coverage-v8` | `5.1.2` | Dev | `https://www.npmjs.com/package/@vitest/coverage-v8` | `2023-06-06` | `2026-11-25` | `ariperkkio, antfu, hiogawa` | `MIT` | Yes | V8 statement/branch coverage reporter |
| `axe-core` | `4.14.1` | Dev | `https://www.npmjs.com/package/axe-core` | `2015-06-08` | `2026-11-16` | `dylanb, wilcofiers, dqlabs` | `MPL-2.0` | Yes | Automated WCAG 2.2 AA rule engine (dev-only) |
| `eslint` | `10.16.0` | Dev | `https://www.npmjs.com/package/eslint` | `2013-07-04` | `2026-11-27` | `openjsfoundation, eslintbot` | `MIT` | Yes | Static JavaScript/TypeScript linter |
| `eslint-config-next` | `16.5.0` | Dev | `https://www.npmjs.com/package/eslint-config-next` | `2015-09-21` | `2026-12-02` | `timneutkens, timer, vercel-release-bot` | `MIT` | Yes | Next.js + React + jsx-a11y lint rules |
| `fast-check` | `4.11.0` | Dev | `https://www.npmjs.com/package/fast-check` | `2017-12-28` | `2026-11-21` | `ndubien` | `MIT` | Yes | Property-based test generator |
| `happy-dom` | `21.0.4` | Dev | `https://www.npmjs.com/package/happy-dom` | `2019-09-15` | `2026-10-20` | `davidortner` | `MIT` | Yes | Lightweight DOM implementation for UI/E2E tests |
| `prettier` | `3.10.2` | Dev | `https://www.npmjs.com/package/prettier` | `2017-01-10` | `2026-12-03` | `jlongster, lydell, thorn0` | `MIT` | Yes | Code formatter enforced in CI |
| `tsx` | `4.23.15` | Dev | `https://www.npmjs.com/package/tsx` | `2015-08-20` | `2026-09-20` | `hirokiosame` | `MIT` | Yes | CLI TypeScript runner for operational scripts |
| `typescript` | `5.9.3` | Dev | `https://www.npmjs.com/package/typescript` | `2012-10-01` | `2025-09-30` | `microsoft1es, typescript-bot, weswigham` | `Apache-2.0` | Yes | Strict TypeScript compiler |
| `vitest` | `5.1.2` | Dev | `https://www.npmjs.com/package/vitest` | `2021-12-03` | `2026-11-25` | `ariperkkio, antfu, hiogawa` | `MIT` | Yes | Test runner for unit, integration, E2E, security & perf suites |

---

## 2. Full Lockfile Licence Summary (`551` Packages)

| SPDX Licence | Package Count | Classification |
|---|---:|---|
| `MIT` | `455` | Permissive |
| `Apache-2.0` | `36` | Permissive |
| `ISC` | `18` | Permissive |
| `MPL-2.0` | `13` | Weak file-level copyleft (`dev: true` only — flagged below) |
| `LGPL-3.0-or-later` | `10` | Weak library copyleft (optional `@img/sharp-libvips-*` binaries via `next` — flagged below) |
| `BSD-2-Clause` | `8` | Permissive |
| `Apache-2.0 AND LGPL-3.0-or-later` | `3` | Compound weak copyleft (`@img/sharp-win32-*` optional binaries via `next` — flagged below) |
| `BSD-3-Clause` | `2` | Permissive |
| `BlueOak-1.0.0` | `2` | Permissive |
| `Apache-2.0 AND LGPL-3.0-or-later AND MIT` | `1` | Compound weak copyleft (`@img/sharp-wasm32` optional via `next` — flagged below) |
| `CC-BY-4.0` | `1` | Attribution (`caniuse-lite` browser table) |
| `CC0-1.0` | `1` | Public-domain dedication |
| `0BSD` | `1` | Permissive |
| **Strong copyleft (`GPL*`, `AGPL*`, `SSPL*`) / `UNLICENSED` / `MISSING`** | **`0`** | **None present** |

### Flagged Weak-Copyleft Packages for Studio Lead & Client Counsel (`ML-07`)

1. **`@img/sharp-libvips-*@1.3.5` (`10` optional platform entries), `@img/sharp-win32-*@0.35.6` (`3`), `@img/sharp-wasm32@0.35.6` (`1`) — `LGPL-3.0-or-later`:** Pulled in transitively as optional prebuilt image-processing binaries by `next@16.5.0` (`sharp` itself is `Apache-2.0`; MeetingLog does not modify `libvips` or perform image uploads). Studio lead and client counsel should confirm `LGPL-3.0-or-later` dynamic-library terms are acceptable for source/container handover under `ML-07`.
2. **`axe-core@4.14.1` (`1` dev package) & `lightningcss*@1.33.0` (`12` dev/build entries) — `MPL-2.0`:** Dev/test-only (`axe-core`) and CSS build-time compiler (`lightningcss`), unmodified. Not linked into runtime server logic, but noted for completeness in handover notices.

---

## 3. Vulnerability Scan (`npm audit`)

Command executed:
```bash
npm audit --json
```
Result: **`0` vulnerabilities** (`info: 0, low: 0, moderate: 0, high: 0, critical: 0` across `33` prod, `455` dev, `140` optional, `35` peer; `551` total).

---

## 4. Supply-Chain, Lifecycle Script, Telemetry & CI Workflow Checks

| Control (`02-STANDARDS.md §S2, §S13`) | Result | Evidence |
|---|---|---|
| `package-lock.json` committed, consistent with `package.json`, `sha512` integrity hashes | `PASS` | `551 / 551` locked packages carry `sha512-...` integrity digests; `npm ci` verified clean. |
| Root `package.json` lifecycle hooks (`preinstall`, `install`, `postinstall`, `prepare`) | `PASS` | None present in `package.json`. |
| Dependency `install`/`postinstall` scripts in `package-lock.json` | `REVIEWED` | `0` runtime dependencies declare install scripts. Only `2` dev-only packages declare `hasInstallScript: true`: `esbuild@0.28.2` (required by `tsx`/`vitest`) and macOS-optional `fsevents@2.3.3`. |
| Telemetry / phone-home libraries | `MITIGATED` | `next@16.5.0` includes CLI telemetry by default; disabled in `package.json` (`NEXT_TELEMETRY_DISABLED=1` on `dev`, `build`, `start`) and required in `DEPLOYMENT.md` (`NEXT_TELEMETRY_DISABLED=1` in production env). Zero other dependencies phone home. |
| GitHub Actions pinned to full 40-char commit SHA & least-privilege `permissions` | `PASS` | `.github/workflows/ci.yml` sets `permissions: contents: read` and pins `actions/checkout@11d5960a326750d5838078e36cf38b85af677262` and `actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020`. Zero remote script execution (`curl | sh`). |
