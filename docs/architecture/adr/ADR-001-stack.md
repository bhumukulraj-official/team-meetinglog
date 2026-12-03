# ADR-001 — Next.js full-stack application without telephony/CRM

- **Status:** Accepted
- **Context:** MeetingLog needs typed call records, tasks, an internal board and CSV export for one team. CRM sync, recording and transcription are excluded.
- **Decision:** Use one maintained Next.js full-stack application with server-side domain modules for calls, tasks, board and export. Compute due/overdue projections from saved dates. Do not add telephony, audio storage, transcription or a CRM connector.
- **Consequences:** One deployment fits ₹30,500. The client must approve hosting and team workflows. CRM sync, recording or external notifications require a new ADR and scope/price review.
