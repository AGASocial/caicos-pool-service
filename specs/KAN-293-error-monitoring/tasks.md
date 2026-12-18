# KAN-293 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-293

## Planning (esta rama)

- [x] 1.1 SDD `specs/KAN-293-error-monitoring/{spec,plan,decisions,tasks}.md`
- [x] 1.2 OpenSpec change `openspec/changes/kan-293-error-monitoring/`
- [x] 1.3 Borrador runbook `docs/runbooks/incident-response.md`
- [ ] 1.4 Gabriel aprueba SDD + SQL banner + crea org Sentry free y secrets (manual)

## Gabriel — manual (antes o en paralelo al código)

- [ ] G.1 Crear org Sentry Developer con byagasocial@gmail.com; projects admin + mobile
- [ ] G.2 Poner `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` / `SENTRY_AUTH_TOKEN` / org/project en Vercel (Production + Preview) — **nunca en chat**
- [ ] G.3 Equivalentes en EAS secrets para technician-app
- [ ] G.4 Alert rules: new issue, regression, spike, weekly digest → email Gabriel
- [ ] G.5 Aprobar y aplicar SQL `cadenza_system_status` en BD `ejhrfnauifgvopshnnuv`
- [ ] G.6 (Opcional) UptimeRobot free → `https://<prod>/api/health`

## Implementation (después de aprobación — no esta rama)

- [x] 2.1 Admin: `@sentry/nextjs` + configs client/server/edge + `instrumentation.ts` (AC-1)
- [x] 2.2 Source maps upload en build; release=SHA; environment (AC-1)
- [x] 2.3 Scrubber `beforeSend` + tests (AC-2, AC-3)
- [x] 2.4 Mobile: `@sentry/react-native` + EAS source maps (AC-1)
- [x] 2.5 Logger helper + wire paths críticos (AC-6)
- [x] 2.6 `global-error.tsx` + `error.tsx` + i18n (AC-4, AC-UX)
- [x] 2.7 Mobile ErrorBoundary (AC-5)
- [x] 2.8 Migración system_status file + rollback (AC-11) — **no aplicada** en BD compartida
- [x] 2.9 Banner UI admin + mobile + a11y roles (AC-7…AC-10, AC-UX)
- [x] 2.10 Script CLI `system-status.ts` (ADR-004)
- [x] 2.11 `GET /api/health` (AC-12)
- [x] 2.12 Screenshots 1280/375 banner + error screen; mobile shot
- [x] 2.13 As-built + PR → develop; OpenSpec archive tras merge
- [x] 2.14 Verificar AC-13 (no menú) y AC-14/15 (runbook + alerts)

## Tests map

| AC | Task |
|----|------|
| AC-1 | 2.1–2.2, 2.4, G.* |
| AC-2, AC-3 | 2.3 |
| AC-4, AC-UX | 2.6, 2.12 |
| AC-5 | 2.7 |
| AC-6 | 2.5 |
| AC-7…10 | 2.9 |
| AC-11 | 2.8, G.5 |
| AC-12 | 2.11 |
| AC-13 | 2.14 |
| AC-14 | 1.3, 2.14 |
| AC-15 | G.4 |
