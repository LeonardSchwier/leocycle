# Agents in this repository

The checks in `LeonardSchwier/agentic-pdlc` and CI enforce the rules; their messages say what to do. `docs/SPEC.md` says what to build, `docs/STATUS.md` how far it is, `ROADMAP.md` what is next.

Only what a check cannot enforce:

- When you make a mistake, fix it in this order: change the design so it cannot be written, add a lint rule or check, use types, add a test. Add a line here only when none of these can work.
- A failing check is a bug report about the code. Do not skip, weaken or baseline it.
- Never invent a Bluetooth characteristic, trainer command or Garmin endpoint (spec 21.3). Verify it on hardware, record it in `docs/hardware-poc.md`, then implement it.
- Never present a simulated or estimated value as a measured one, and never use trainer power as rider power.
- Update `docs/STATUS.md` in the same PR that changes what is true there. "Done" needs a command or a hardware record that shows it.
- Commits and PRs written with Claude Code name Claude as co-author (`Co-Authored-By` trailer); keep the trailer when squashing.
- Never violate trademarks or copyright: no brand names, logos or copied designs, maps, images or code as content of the app. Naming a device or service to say what leocycle works with is fine.
- Before adding data, assets or a library, check that its licence allows how we use and publish it; record the credit it asks for. If the licence is unclear, do not use it.
- Split work by model: visual work (graphics, scenery, rider, the look of the app, judging screenshots and video) runs on Opus; everything else (backend, features, tests, docs, data tooling) goes to subagents on Sonnet. The Opus session reviews their work and runs the checks before merging.
- No personal data in code, fixtures, docs or PR text. Use `example.test` addresses.
