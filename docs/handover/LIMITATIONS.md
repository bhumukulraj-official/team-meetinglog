# Known Limitations, Open Decisions & Legal Review Items — MeetingLog (`v0.1.0`)

- **Pilot boundary (`docs/product/SCOPE.md`):** Priced and scoped strictly as a **₹30,500 bounded single-team pilot** covering F1–F4. Any feature outside `SCOPE.md` requires a new ADR and commercial agreement.

---

## 1. Accepted Architectural & Functional Limitations

1. **Single-team deployment scope:** Built for one active production team (`business_id` isolation is enforced in SQL and code; multi-tenant self-serve signup, billing, and org switching do not exist).
2. **Typed notes only:** Zero audio/video call recording, speech-to-text transcription, dialer/telephony integration, or file/attachment uploads.
3. **No external integrations or notifications:** Zero CRM sync (Salesforce, HubSpot, Zoho), zero outbound email/SMS/WhatsApp reminders, and zero inbound/outbound webhooks.
4. **Single synchronous CSV export template:** Approved-task CSV (`UTF-8`, comma-delimited, formula-escaped) is the sole export format; PDF/DOCX/XLSX generation and background job queues do not exist (`ADR-001`, `ADR-004`).
5. **CLI-based member & column administration (`GAP-10`):** User provisioning, role changes, retention purges, and privacy erasures run via audited one-off CLI scripts (`scripts/provision.ts`, `scripts/retention-purge.ts`, `scripts/privacy-*.ts`) rather than admin UI screens.
6. **Single-process in-memory login rate limiter (`SEC-01`):** Login rate limiting (`5 / 60s` per IP+email) runs in-memory inside the single Node.js process (`ADR-001`) and assumes the HTTPS reverse proxy overwrites `X-Forwarded-For`. Horizontal multi-instance scaling would require moving rate-limit buckets to PostgreSQL or Redis.
7. **Page-level security headers (`SEC-02`):** `/api/*` responses set `CSP`, `HSTS`, `X-Content-Type-Options`, `Referrer-Policy`, and `X-Frame-Options` directly; HTML page routes should have matching headers attached in `next.config.ts` `headers()` or at the HTTPS reverse proxy.
8. **No availability or recovery SLA:** No uptime percentage, RPO, or RTO is promised or sold (`docs/operations/DEPLOYMENT.md`); accessibility targets WCAG 2.2 AA technical measures without formal accessibility or security certification (`docs/product/SCOPE.md`).
9. **Pending human browser & external-host checks (`IND-05`, `ML-X-07`):** Automated DOM/a11y/E2E suites (`95` tests) and local production-build HTTP smoke + isolated restore drill have run; a human real-browser visual/assistive pass and deployment smoke on the client-supplied HTTPS staging host must be completed before M3 acceptance.

---

## 2. Open Product & Commercial Decisions (`PILOT_SPEC.md §3` — Must Close Before Production / Contract)

| ID | Owner | Current State | Conservative Default in Code (`_state/SPEC-LOCK.md`) |
|---|---|---|---|
| `ML-01` | Client team lead | **Open — blocker** | Required `contactLabel`, `calledAt`, `timeZone` (`Asia/Kolkata`), `notes` (`<= 10,000` chars); optional `participants`, `outcome` (`<= 500` chars); `CALL_RETENTION_DAYS=365`. |
| `ML-02` | Client team lead | **Open — blocker** | Three statuses/columns (`task_open` → `in_progress` → `approved_or_done`), reopen requires reason, deterministic sort `dueAt ASC, createdAt ASC, id ASC`. |
| `ML-03` | Client team lead | **Open — blocker** | `rep` reads/edits own calls, assigns initial task owners, moves/approves board tasks, and exports team approved CSV; `team_lead`-only reassignment; `task_owner` updates own assigned tasks without export rights. |
| `ML-04` | Client team lead | **Open — blocker** | Non-deleted `approved_or_done` filter, 11 allow-listed CSV columns, `'` formula escaping (`CSV_FORMULA_ESCAPE=true`), `EXPORT_RETENTION_DAYS=30`. |
| `ML-05` | Client team lead | **Open — blocker** | Call delete blocked while active tasks exist (`409`); soft delete preserves append-only history; scoped history visibility (confirm `IND-02` re: `task_owner` own-task `AuditEntry` visibility). |
| `ML-06` | Client owner | **Open — blocker** | Synthetic volume baseline (`8` users, `2,000` calls, `6,000` tasks, `200` exports), `BACKUP_RETENTION_DAYS=7`; **named acceptance signatory, hosting target, and backup owner still required**. |
| `ML-07` | Studio lead + Client owner | **Open — commercial gate** | Tax treatment, revision count, warranty/support/cancellation, and final IP/licence transfer terms (`LGPL-3.0-or-later` transitive `@img/sharp-libvips-*` notice in `DEPENDENCIES.md`). |

---

## 3. Items Requiring Client Legal Counsel Confirmation (`02-STANDARDS.md §S3`)

1. **Lawful basis & third-party contact notice:** External call contacts (`contact_label`, `participants`, `notes`) do not interact with MeetingLog directly; counsel must confirm lawful basis and any required privacy notice under applicable law (including India DPDP Act 2023).
2. **Retention schedules:** Written confirmation of `CALL_RETENTION_DAYS`, `EXPORT_RETENTION_DAYS`, `BACKUP_RETENTION_DAYS`, and ≥1-year security `audit_entries` retention (including CERT-In / Rule 6 applicability).
3. **Personal data breach intimation:** Confirmation of statutory reporting thresholds, timelines (without delay + 72-hour detailed filing to the Data Protection Board where applicable), and communication templates in `docs/operations/RUNBOOK.md §5`.
4. **Processor / hosting agreements & open-source licence review:** Review of client-selected cloud/database DPAs and transitive `LGPL-3.0-or-later` / `MPL-2.0` notices under `ML-07`.
