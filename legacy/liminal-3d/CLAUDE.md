# CLAUDE.md

<!-- handoff:learnings:begin -->
## Session Learnings (auto-updated by handoff)

### Implicit Rules
- Stack: Electron 45, Node 24 node:sqlite, three 0.187, plain JS CommonJS in main/kernel, ESM in src/renderer (nested package.json type module)
- Tests: npm test (node --test test/), 46 tests; renderer modules tested as .mjs
- Smoke: LIMINAL_DATA=<throwaway> LIMINAL_SMOKE=<png> [LIMINAL_SMOKE_JS, LIMINAL_VIEW=x,z,yawDeg] npx electron . — prints SMOKE link/errors
- Build: npm run dist → dist\ NSIS + portable; packaged smoke via dist/win-unpacked/LIMINAL OS.exe
- Claude Code CLI at C:\Users\Amric\.local\bin\claude.exe (not on PATH), signed in with user's Pro plan
- Never approve pending MULTIVERSE write in old scratch smoke data; ask before billed/plan-usage live runs
- Scratchpad: C:\Users\Amric\AppData\Local\Temp\claude\s\175259162375\scratchpad

### Key Decisions
- Decision: plain JS, no React/TS/Vite — Reason: kernel in main process, small console; recorded in BUILD_STATUS
- Decision: all agent tool calls via src/kernel/broker.js — Reason: autonomy levels, approvals, audit apply uniformly to Inspector and Claude
- Decision: Claude default = user's own signed-in Claude Code CLI (provider 'claude-code'), tools off, one JSON decision per step — Reason: user wants Pro plan; Anthropic terms allow unmodified Claude Code binary with own subscription but forbid apps offering claude.ai login or routing plan credentials
- Decision: ANTHROPIC_API_KEY/AUTH_TOKEN/CLAUDECODE stripped from child env — Reason: force subscription, avoid nested-session refusal
- Decision: API key stored safeStorage-encrypted in data/credentials.json, never DB/events/renderer — Reason: secret hygiene
- Decision: goal done only if verify task answers met:true AND made >=1 successful non-model tool call — Reason: spec §7 never complete on agent's word
- Decision: blocked goal = maintenance visual at real stage — Reason: spec §14 no false progress
- Decision: tests.run is shell category, refused below level 3, always approval — Reason: runs project code; policy matrix unchanged
- Decision: close window destroys renderer, kernel stays in tray (runInBackground default true); startWithWindows default false, --hidden arg — Reason: spec §26 explicit startup, OS works without 3D view

<!-- handoff:learnings:end -->
