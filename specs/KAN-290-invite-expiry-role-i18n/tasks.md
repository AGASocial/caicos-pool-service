# KAN-290 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-290

## Planning

- [x] 1.1 SDD `specs/KAN-290-invite-expiry-role-i18n/{spec,plan,decisions,tasks}.md`
- [x] 1.2 OpenSpec change `openspec/changes/kan-290-invite-expiry-role-i18n/`
- [x] 1.3 Gabriel approves (display/i18n first; no default data migration) — Dec 15 2026 8:33 AM CT

## Implementation

- [x] 2.1 Shared role label helper; wire invite success card (AC-1, AC-UX-5)
- [x] 2.2 Locale-aware expiry formatting on invite success + pending list (AC-3, AC-UX-3)
- [x] 2.3 API unit test: `expires_in_days: 7` → ~7-day `expires_at` (AC-4)
- [x] 2.4 Component/unit tests en/es for role + date (AC-1, AC-2, AC-3)
- [x] 2.5 Screenshots 1280 / 375 (en + es success card)
- [x] 2.6 Optional storage audit deferred — no evidence of wrong writer; no UPDATE (AC-6)
- [x] 2.7 As-built + PR → develop; OpenSpec archive after merge
