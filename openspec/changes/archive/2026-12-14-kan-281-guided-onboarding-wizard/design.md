# Design: KAN-281

Jira: https://agasocial.atlassian.net/browse/KAN-281

> **No migrations.** Progress derived. City/timezone deferred (ADR-002).

## Open questions — applied

1. City/timezone → defer (phone + name; city on property).
2. Technician done → profile count ≥ 1.
3. Free plan → same wizard.
4. Grandfather → card only if zero techs AND zero properties.
5. URL → repurpose `/wizard`; no menu item.

## Rollback

Revert PR. No schema rollback.

## Archive

Archived after merge of PR #138 / release #141.
