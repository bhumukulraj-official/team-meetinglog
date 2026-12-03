# Cost — MeetingLog

Provisional budget for build. No quote has been issued to a client, and no payment has been recorded.

- Pilot label: bounded pilot MVP
- Total: ₹30,500
- Total in paise for payment APIs: 3050000
- Tax: unconfirmed. Treat the figure as the development amount only.
- Client pays hosting, domains, AI usage, storage, SMS/WhatsApp, telephony, API subscriptions and payment transaction fees directly.

## Line items
Quote line items on the studio API use rupees.

| Work package | Rupees | Paise |
|---|---:|---:|
| Brief, prototype and provider feasibility | ₹6,100 | 610000 |
| Implement the approved pilot workflow | ₹16,775 | 1677500 |
| Acceptance tests and defect corrections | ₹4,575 | 457500 |
| Deployment instructions and handover | ₹3,050 | 305000 |
| **Total** | **₹30,500** | **3050000** |

## Payment schedule
- Advance, on accepted quote: ₹15,250 (1525000 paise)
- Final, on the agreed review gate: ₹15,250 (1525000 paise)
- Payments are separate from the M1–M3 delivery gates.

## Left out of this price
Audio upload, transcription, live CRM sync, multiple CRM connectors. Also excluded: native mobile apps, enterprise multi-tenancy unless explicitly scoped, data migration, 24/7 support, custom hardware, penetration-test certification and full legal/tax compliance certification.

## Still open before a quote is sent

| Item | Owner | Status | Due gate / build impact |
|---|---|---|---|
| ML-01 call fields/required values/time zone/retention | Client team lead | Open — blocker | M1; blocks calls |
| ML-02 task statuses/board columns/transitions/ordering/done approval | Client team lead | Open — blocker | M1; blocks tasks/board |
| ML-03 rep/task-owner/team-lead permissions/assignment/export rights | Client team lead | Open — blocker | M1; blocks access/export |
| ML-04 approved-task filter/CSV columns/formula escaping/retention | Client team lead | Open — blocker | M2; blocks export |
| ML-05 edit/delete/restore audit/soft-delete/history visibility | Client team lead | Open — blocker | M2; blocks audit |
| ML-06 call/task/user fixtures, acceptance signatory and retention | Client owner | Open — blocker | M2/M3; blocks acceptance |
| ML-07 tax inclusive/exclusive, revisions, contract signature, quote validity, warranty, support, cancellation and IP | Studio lead + Client owner | Open — commercial gate | Blocks quote/contract |
