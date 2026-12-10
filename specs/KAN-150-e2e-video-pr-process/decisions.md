# KAN-150 — Decision log

ADR-style entries. ADR-001 and ADR-003 are **Proposed** (engineering) until Gabriel approves `spec.md`; ADR-002 is **superseded**; ADR-004..008 are **PO decisions** (Cadenza, 2026-12-10).

---

## ADR-001: Supersede “MP4 in every PR via bot browser”

**Status:** Proposed

### Context
Original ticket depended on GitHub login in the bot browser to inline-embed MP4s on every feature PR.

### Decision
Abandon that DoD. New rule: large features only; Mac + `PLAYWRIGHT_VIDEO=on`; store on `/Volumes/extension`; publish via the `e2e-media` branch or `gh release upload` and link from the PR (see ADR-006). Small PRs: screenshots + CI comment.

### Consequences
- Positive: less toil, no bot login dependency, safer disk use.
- Negative: fewer videos on small PRs (acceptable).

---

## ADR-002: Prefer close-after-docs OR rescope — Gabriel chooses

**Status:** Superseded by ADR-004 (Gabriel decided to rescope)

### Options
1. Close KAN-150 after documenting the new rule.
2. Rescope KAN-150 and keep it open until docs (+ optional dry-run) land.

### Decision
Superseded: Gabriel chose to rescope (ADR-004).

---

## ADR-003: CI video remains off by default

**Status:** Proposed — hardened by PO to “never”, see ADR-008

### Decision
Do not enable Playwright video in `e2e-qa.yml` by default.

---

## ADR-004: KAN-150 is rescoped, not closed

**Status:** Accepted — PO (Cadenza), 2026-12-10, recording Gabriel’s own decision to rescope (supersedes ADR-002)

### Context
The original DoD (bot GitHub login + inline MP4 on every PR) is obsolete. Gabriel chose to keep a tracked ticket for the new process instead of closing.

### Decision
Rescope KAN-150 to the new media process. The “rescope or close” question is removed from the spec.

### Consequences
- Positive: one tracked place for the rule and its dry-run.
- Negative: the ticket stays open until docs + dry-run land.

---

## ADR-005: Definition of “large feature”; PO decides; default small

**Status:** Accepted — PO (Cadenza), 2026-12-10

### Context
Video is expensive; it must be reserved for changes that need it.

### Decision
“Large” means new user flows across several screens, billing, or navigation. Copy, docs, tests and single-endpoint fixes don’t count. The PO decides when assigning the ticket; if in doubt, it’s small.

### Consequences
- Positive: no per-PR debate; one accountable decider.
- Negative: depends on the PO labeling at assignment time.

---

## ADR-006: Publish video via `e2e-media` branch or `gh release upload`; verify playback; never on code branches

**Status:** Accepted — PO (Cadenza), 2026-12-10 (corrects the earlier assumption that `gh` could upload a video to a PR)

### Context
`gh` cannot attach a video to a PR.

### Options
1. Commit the file to the `e2e-media` branch and link it from the PR.
2. Upload it with `gh release upload` and link the asset from the PR.
3. Commit it to the feature branch (rejected).

### Decision
Option 1 or 2. Verify it plays on github.com. Never videos on code branches.

### Consequences
- Positive: code branches and `develop` stay free of binary media.
- Negative: one manual verify step per large PR; `e2e-media` grows over time.

---

## ADR-007: Old PRs are not retrofitted

**Status:** Accepted — PO (Cadenza), 2026-12-10

### Decision
Historical PRs (including GIF + link stopgaps) stay as they are.

---

## ADR-008: Never video in CI

**Status:** Accepted — PO (Cadenza), 2026-12-10 (hardens ADR-003)

### Context
Size and secret risk (typed values can appear in recordings/traces).

### Decision
`PLAYWRIGHT_VIDEO` is never set in CI. Video is Mac-local, large features only.
