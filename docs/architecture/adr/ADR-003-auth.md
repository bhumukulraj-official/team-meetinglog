# ADR-003 — Rep, task-owner and team-lead authorization

- **Status:** Accepted
- **Context:** Reps create calls/tasks, task owners may only update assigned work, and a team lead may manage the team. If the client uses one rep, the owner role collapses to that user.
- **Decision:** Use one maintained authentication mechanism with secure sessions and team-scoped authorization. Reps manage own calls and permitted tasks; task owners read/update only assigned tasks under ML-03; team lead manages members/columns/all records if enabled. Worker may compute projections/render exports but cannot approve, reassign or delete. Every query checks team and ownership; anonymous access is denied.
- **Consequences:** No public board or cross-team access is built. The client must own provisioning/offboarding. External client/guest access needs a new ADR and price.
