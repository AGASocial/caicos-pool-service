# KAN-150 — Decision log

ADR-style entries. All **Proposed** until Gabriel approves `spec.md`.

---

## ADR-001: Supersede “MP4 in every PR via bot browser”

**Status:** Proposed

### Context
Original ticket depended on GitHub login in the bot browser to inline-embed MP4s on every feature PR.

### Decision
Abandon that DoD. New rule: large features only; Mac + `PLAYWRIGHT_VIDEO=on`; store on `/Volumes/extension`; upload with `gh`. Small PRs: screenshots + CI comment.

### Consequences
- Positive: less toil, no bot login dependency, safer disk use.
- Negative: fewer videos on small PRs (acceptable).

---

## ADR-002: Prefer close-after-docs OR rescope — Gabriel chooses

**Status:** Proposed

### Options
1. Close KAN-150 after documenting the new rule.
2. Rescope KAN-150 and keep it open until docs (+ optional dry-run) land.

### Decision
Pending Gabriel question 1. Recommendation: close after docs, or rescope briefly until docs merge.

---

## ADR-003: CI video remains off by default

**Status:** Proposed

### Decision
Do not enable Playwright video in `e2e-qa.yml` by default.
