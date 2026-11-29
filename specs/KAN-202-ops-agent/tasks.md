# KAN-202 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-202
Epic: https://agasocial.atlassian.net/browse/KAN-201

- [x] Jira epic KAN-201 created (Relates to KAN-28); Phase A KAN-202 created as a child Task with labels `cadenza`, `ops-agent`, priority High
- [x] Spec drafted, including UX analysis (flow, navigation placement, text wireframe, empty/loading/error)
- [ ] Migration written (tables, cap column, RLS) and rollback file
- [ ] Migration applied via Supabase MCP `apply_migration` after rollback is committed
- [ ] Gateway helper (OIDC, `provider/model` string, no Groq)
- [ ] Flag, role gate, cap, logging modules
- [ ] `POST /api/ops-agent/chat` (+ status if needed) and five read-only tools on the user JWT
- [ ] Header button + side panel UI (no sidebar or menu changes); en/es copy
- [ ] Unit tests mapped to AC-1…AC-8 and AC-11
- [ ] E2E local (QA tenants, flag on only locally) including AC-10 isolation and AC-11 zero writes; MP4 on e2e-media
- [ ] PR to develop, release to main, Vercel READY, smoke checks
- [ ] As-built section + PR/Jira links updated
- [ ] Status → Built; KAN-202 → Done
