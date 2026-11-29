# KAN-213 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-213

- [x] Existing keys checked (KAN-64, 158–160, 202, 205–211 exist; KAN-212 is the quick-fixes ticket; no duplicate nav/kit/flow tickets)
- [x] Tickets created: KAN-213 (this IA), KAN-214 (component kit), KAN-215 (preview/confirm/result); parent KAN-28; label `cadenza` (+ `cadenza-ux`); KAN-212 and KAN-214 block KAN-213
- [x] Spec drafted on the box (this folder)
- [x] Spec approved by Gabriel (29 Nov 2026, via Cadenza; answers in `spec.md` Approval and in `decisions.md`)
- [x] Copy this folder into `specs/KAN-213-navigation/` (docs-only PR to develop)
- [ ] Wait for KAN-212 merge (renames, gap, owner billing, AlertDialog, PageHeader, skills)
- [ ] Wait for KAN-214 merge (Tabs, Sheet, Command, Skeleton, EmptyState, DataTable)
- [ ] Product-code branch from `develop` after KAN-212 and KAN-214
- [ ] No migration
- [ ] Navigation + LayoutWrapper + Navbar chrome
- [ ] Jobs and routes `?tab=` wiring (Trabajos tab label: Con problemas / With problems); map-tab redirect until KAN-210
- [ ] Property-detail tab shell; list actions stay off the sidebar
- [ ] `/settings/company` hub; split personal vs company settings nav
- [ ] Footer dropdown: drop Settings and Billing links
- [ ] Role visibility + hidden-until-shipped map
- [ ] Header slot for the ops agent, label "Preguntar a Cadenza" / "Ask Cadenza" (do not render the button until KAN-202 allows it)
- [ ] en/es keys
- [ ] Unit tests mapped to ACs (roles, hidden items, tabs, redirect)
- [ ] E2E: Development, QA tenants only; 375 and 1280 screenshots; MP4 on e2e-media in the PR
- [ ] As-built section + PR/Jira links updated
- [ ] develop then main; Vercel READY; smoke `/login` and `/api/billing/plans`
- [ ] Status → Built; Jira Done

Out of this ticket's task list (siblings / later):

- KAN-214 kit implementation
- KAN-215 shared confirm flow + price-bulk adoption
- Un-hiding Cotizaciones, Nómina, Facturación, map, chemistry, equipment, invite, import, SMS as those tickets ship
- Creating a Catálogo ticket later, together with KAN-205 (explicitly not now)
