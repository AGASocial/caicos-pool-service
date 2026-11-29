# KAN-xxx — Short title

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-xxx |
| **Status** | Draft |
| **PR** | _(link when open)_ |

> Privacy: no customer data in this file. Details in Jira.

## UX analysis

<!-- Required before implementation. Cover all four: -->

### User flow

<!-- Step-by-step: who starts where, what they click, what they see, how they finish. -->

### Where it lives in navigation

<!-- Sidebar, header, existing page, global panel, etc. If the ticket forbids a nav item, say so explicitly. -->

### Text wireframe

<!-- ASCII or bullet layout of the primary screen and any panel/dialog. -->

### Empty, loading, and error states

| State | What the user sees |
|-------|--------------------|
| **Empty** | … |
| **Loading** | … |
| **Error** | … |

## Problem

<!-- Who is blocked and why? One short paragraph. -->

## Scope

### In scope

- …

### Non-goals

- …


## Análisis UX previo

<!-- Mandatory for every feature that changes the admin portal or technician app UI. Fill this before coding. Gabriel reviews the wireframe and navigation placement before implementation starts. -->

- **Usuario y momento del día:** …
- **Job story:** Cuando…, quiero…, para…
- **Flujo:** …
- **Dónde vive en la navegación:** …
  - [ ] **No agrega ítem al menú.** If you must add one, justify it here and in `decisions.md`. New menu items are not allowed without that justification.
- **Wireframe (texto):**

```
…
```

- **Estados:** vacío / carga / error / solo lectura
- **Acciones masivas o destructivas:** … (preview → confirm → result, with undo, if it touches money or many rows; modeled on KAN-156 price-bulk)
- **Copy en / es:** …
- **¿Lo puede hacer el agente de operaciones?** yes / no / later, and how

### Criterios UX

- [ ] **AC-UX-1:** Navigation placement matches this section. No new menu item unless justified above.
- [ ] **AC-UX-2:** Empty, loading, error, and read-only states are specified and implemented.
- [ ] **AC-UX-3:** Layout works at 375, 768, and 1280 px.
- [ ] **AC-UX-4:** WCAG AA and full keyboard use (focus visible, labels, no keyboard traps).
- [ ] **AC-UX-5:** en/es copy is defined. Destructive or bulk actions use preview → confirm → result, with undo when they touch money or many rows.

## Requirements

1. …
2. …

## Acceptance criteria

- [ ] **AC-1:** … _(testable)_
- [ ] **AC-2:** …
- [ ] **AC-UX-1 … AC-UX-5:** see Análisis UX previo

## Data model & API

<!-- Tables/columns/RLS; routes and payloads at a high level. -->

## Edge cases

- …

## AC → test traceability

| AC | Test file / name |
|----|------------------|
| AC-1 | `path/to/test` — `describe/it` |

## As built

<!-- Fill on close. -->

- **What shipped:** …
- **PR:** …
- **Jira:** https://agasocial.atlassian.net/browse/KAN-xxx
- **Notes / deltas from this spec:** …
