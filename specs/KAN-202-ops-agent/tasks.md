# KAN-202 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-202
Epic: https://agasocial.atlassian.net/browse/KAN-201

- [x] Jira epic KAN-201 created (Relates to KAN-28); Phase A KAN-202 reused as the child Task (labels `cadenza`, `ops-agent`, priority High). Do not create a duplicate KAN-202.
- [x] Spec drafted, including Análisis UX previo (user and moment, job story, flow, header button + Cmd/Ctrl-K Sheet, text wireframe, empty/loading/error/cap-reached/disabled, en/es copy, AC-UX-1..5)
- [x] **Gabriel approved this spec** (2026-11-29), with the header label changed to Ask Cadenza / Preguntar a Cadenza (ADR-006)
- [ ] After approval: rebase onto `develop` and follow `.cursor/skills/cadenza-ux` if it has landed
- [ ] Migration already written and applied early (see spec notes); review only if the approved spec requires a change
- [ ] Gateway helper (OIDC, `provider/model` string, no Groq)
- [ ] Flag, role gate, cap, logging modules
- [ ] `POST /api/ops-agent/chat` (+ status if needed) and five read-only tools on the user JWT
- [ ] Header button + Cmd/Ctrl-K + Sheet UI (no sidebar or menu changes); en/es copy from the spec
- [ ] Unit tests mapped to AC-1…AC-8, AC-11, and AC-UX-1..5
- [ ] E2E local (QA tenants, flag on only locally) including AC-10 isolation and AC-11 zero writes; MP4 on e2e-media
- [ ] PR to develop, release to main, Vercel READY, smoke checks
- [ ] As-built section + PR/Jira links updated
- [ ] Status → Built; KAN-202 → Done
