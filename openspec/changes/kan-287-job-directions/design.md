# Design: KAN-287

Jira: https://agasocial.atlassian.net/browse/KAN-287

> Privacy: no customer data. Specs only on this branch.
> **No migrations.**

## UX analysis

See `specs/KAN-287-job-directions/spec.md` Análisis UX previo (AC-UX-1..5). Summary: tech taps DIRECTIONS on job detail → OS maps opens to coords or address; alerts when unavailable or open fails.

## ADR-001 — Platform maps via Linking on existing control

See `specs/KAN-287-job-directions/decisions.md`. Root cause: cosmetic `View` at ~L1063. Fix: Pressable + URL helper; prefer coords then address.

## ADR-002 — Prefer openURL without canOpenURL

Add `LSApplicationQueriesSchemes` only if implementation needs `canOpenURL` for custom schemes.

## Rollback

Revert the technician-app PR.

## As shipped

_(fill after implementation PR)_
