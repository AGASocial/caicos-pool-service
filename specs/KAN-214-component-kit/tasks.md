# KAN-214 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-214

- [x] Spec drafted (this folder), consistent with approved KAN-213, cadenza-ux, and web-design-guidelines
- [ ] Spec approved by Gabriel (open questions in `spec.md`)
- [ ] No migration
- [ ] shadcn Sheet (KAN-202-compatible API) + tests
- [ ] Tabs + tests
- [ ] Command / Cmd/Ctrl-K helper + tests (no new menu item)
- [ ] Skeleton (generic + list/nav helpers); do not replace LoadingState
- [ ] EmptyState + tests
- [ ] DataTable (table at 768+, cards at 375) + empty/loading slots + tests
- [ ] en/es fallback keys
- [ ] Optional first list adoption, only if question 1 is approved
- [ ] Run web-design-guidelines on the new UI files
- [ ] Unit: lint, tsc, jest
- [ ] Product-code PR (after approval): Playwright on Development, QA tenants only; 375 and 1280 screenshots; MP4 on e2e-media
- [ ] As-built section + PR/Jira links updated
- [ ] develop then main; Vercel READY; smoke `/login` and `/api/billing/plans`
- [ ] Status → Built; Jira Done

Out of this ticket's task list (siblings / later):

- KAN-213 navigation regroup and Trabajos / Rutas / property tabs
- KAN-202 / KAN-216 ops-agent chat and actions
- KAN-215 preview / confirm / result flow
- Migrating every remaining list to DataTable
- A jump-to-route command palette, if Gabriel wants one later
- Correcting the cadenza-ux skill's Trabajos tab label to "Con problemas" / "With problems" (do that in the KAN-213 product-code PR)
