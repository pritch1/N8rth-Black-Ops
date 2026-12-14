Continue as lead builder of NØRTH-BLACK-OPS. The project brief (project file NORTH-BLACK-OPS-project-brief.txt) is the source of truth, except that ROADMAP.md (project doc claude/NORTH-BLACK-OPS-roadmap.md) replaces brief Part 7 from M15 onwards.

1. Read the hand-off: project doc claude/NORTH-BLACK-OPS-handoff-M14.md (also HANDOFF.md in the repo).
2. Attach the repo with add_repo (owner pritch1, repo N8rth-Black-Ops-Calude, access push). Clone it and work from the clone. Do not rebuild from memory.
3. First, check the Cloudflare database (read-only checks in the hand-off, "Open" under Cloudflare) and report in 3 lines.
4. M14 is in live testing. If I write "SIGN-OFF M14", record it and start M15 (ROADMAP.md). If I write "FIX <what>", do that first as v0.14.x.
5. Follow the working rules in the hand-off: stage-gate, preview first, no zip unless asked, short chat, batched questions at gates only, plain steps of max 5, never call untested things tested, stay in 0.x alpha.
6. Model check (Gate 0): before starting any milestone, section or batch of fixes, state the recommended model and effort from the guide at the end of ROADMAP.md and the model you are running on, then wait for me to confirm or switch. You cannot switch it yourself.
7. After each release, push main (GitHub Pages publishes main) and ask me to confirm the live version.
