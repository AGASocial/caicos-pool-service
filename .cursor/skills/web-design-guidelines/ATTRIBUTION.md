# Attribution

This folder is a snapshot of Vercel's `web-design-guidelines` agent skill, copied into this repository so Cadenza UI PRs can run the review locally.

## Sources

- Skill wrapper (`SKILL.md`): https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines
  - Upstream commit at copy time: `5a37a6329fbad3666c3207392a6a7c0110e92efb`
  - The `vercel-labs/agent-skills` repository did not publish a license file at the time of this copy. Author metadata in `SKILL.md` is retained (`author: vercel`).
- Bundled guidelines (`references/command.md`): pinned snapshot of https://github.com/vercel-labs/web-interface-guidelines (`command.md` at commit `434b7f91364665f2f733b310ec54809bf8f37937`)
  - License: MIT (see `LICENSE` in this folder, copied from that repository)
  - SHA-256 of `references/command.md`: `d246b026f4f29b5823a9cc857f9edf3d2507002e055e32040cadeaf3b38e0234`

Do not fetch a different `command.md` from the network during a review. To refresh the snapshot, follow the update steps in `SKILL.md`.
