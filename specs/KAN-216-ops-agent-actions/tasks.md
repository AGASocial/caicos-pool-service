# KAN-216 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-216
Epic: https://agasocial.atlassian.net/browse/KAN-201
Blocked by: https://agasocial.atlassian.net/browse/KAN-202 and https://agasocial.atlassian.net/browse/KAN-215

- [x] Confirmed no existing Phase B ticket under KAN-201; created child Task KAN-216 (labels `cadenza`, `ops-agent`, priority High) and linked **is blocked by** KAN-202 and KAN-215. Do not create a duplicate.
- [x] Spec drafted, including Análisis UX previo (user and moment, job story, flow, no new menu item, Sheet wireframes for proposal / confirm / executing / success / failure, states, bulk and destructive rules, en/es copy, AC-UX-1..5), first action set, confirm-required rules, KAN-215 contract, proposed migration with rollback (unapplied), open questions, and AC → test table
- [x] plan.md, decisions.md, and this tasks.md written and linked to Jira
- [x] Docs-only branch pushed (no PR to main; no app code; no migration applied)
- [ ] **Gabriel approves this spec** before any application code or shared-database migration
- [ ] After approval: rebase onto `develop` once KAN-202 and KAN-215 are available; follow `cadenza-ux` and web-design-guidelines
- [ ] Migration written with rollback, backup taken, then applied (not before approval)
- [ ] Propose tools (no operational writes) and confirm / cancel / undo APIs
- [ ] Wire the five actions to existing job, route, open-issue review, and price-bulk helpers (user JWT + RLS)
- [ ] Action card in the existing Sheet using the KAN-215 primitive; en/es copy from the spec; no `Navigation.tsx` change
- [ ] Unit tests mapped to AC-1…AC-14 and AC-UX-1..5 (including isolation, confirm-required, and role-without-permission)
- [ ] E2E local (QA tenants, flags on only locally) including AC-10 isolation; MP4 on e2e-media
- [ ] PR to develop, release to main, Vercel READY, smoke checks (actions still off in production)
- [ ] As-built section + PR/Jira links updated; tell Cadenza it reached production and which env vars Gabriel must set
- [ ] Status → Built; KAN-216 → Done
