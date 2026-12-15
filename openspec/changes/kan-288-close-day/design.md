# Design: KAN-288

Jira: https://agasocial.atlassian.net/browse/KAN-288

> Privacy: no customer data. Specs only on this branch.
> **No migrations** in the recommended design.

## UX analysis

See `specs/KAN-288-close-day/spec.md` Análisis UX previo (AC-UX-1..5). Summary: when all today’s jobs are completed or skipped, Jobs tab offers Close day → summary sheet → confirm → local success; admin keeps using Live Status Board / Jobs with no new menu item.

## ADR-001 — Local confirmation, no day_closures table in v1

See `specs/KAN-288-close-day/decisions.md`. Optional SQL deferred in plan.md with **REQUIERE APROBACIÓN DE GABRIEL (BD compartida)**.

## ADR-002 — Enable on `isJobClosedForDay`; align progress count

Close day must not key only off `status === 'completed'` if skipped visits are valid day endings.

## ADR-003 — No admin Navigation item

Office visibility stays on existing Dashboard / Jobs surfaces.

## Rollback

Revert the technician-app PR. No schema rollback if none applied.

## As shipped

_(fill after implementation PR)_
