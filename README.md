# MeetingLog - Call Notes and Tasks

- Provisional development budget: **₹30,500** (bounded pilot MVP); within the ₹25,000–₹35,000 project range. Tax treatment is unconfirmed.
- Intended buyer: B2B Sales Team. This describes a target persona, not a verified customer.
- Build concept: A rep types call notes and tasks, reviews them on a board, and exports CSV. No recording and no transcript.
- Client preview: seeded screens cover the pilot. No model API and no live provider account.
- This pack narrows the original promise to an affordable pilot. Original stack suggestions are not mandatory architecture decisions.

## Read in order
1. [product/PILOT_SPEC.md](docs/product/PILOT_SPEC.md) — BRD, per-feature FRD behavior and owned open decisions.
2. [product/PRD.md](docs/product/PRD.md) — Users, pilot features, journey and success evidence.
3. [product/SCOPE.md](docs/product/SCOPE.md) — Included/excluded work, budget, milestones and change control.
4. [architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md) and the ADR records in [architecture/](docs/architecture/) — Modules, data, state, security and accepted decisions.
5. [engineering/TESTING_STRATEGY.md](docs/engineering/TESTING_STRATEGY.md) — Pass/fail acceptance cases and release gate.
6. [operations/DEPLOYMENT.md](docs/operations/DEPLOYMENT.md) — Environment, integration onboarding, deployment, backups and incident response.
7. [handover/HANDOVER.md](docs/handover/HANDOVER.md) — Delivery evidence, ownership transfer and unresolved decisions.

## Development commands

- `npm ci --ignore-scripts` — install pinned dependencies from `package-lock.json`
- `npm run format` / `npm run format:check` — format and check formatting with Prettier
- `npm run lint` — run ESLint rules
- `npm run typecheck` — run strict TypeScript checks (`tsc --noEmit`)
- `npm test` — run full Vitest test suite (`test:unit`, `test:integration`, `test:e2e`, `test:security`, `test:concurrency`, `test:a11y`, `test:coverage`)
- `npm run audit` — check dependencies for high/critical advisories (`npm audit --audit-level=high`)
- `npm run build` — build production Next.js bundle
- `npm run start` — run production Next.js server
- `npm run dev` — run local development server
- `npm run db:migrate` / `npm run db:migrate:down` — apply or roll back database migrations
- `npm run db:seed` — seed two synthetic teams for development and verification
