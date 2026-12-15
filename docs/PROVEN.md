# Proven

What has actually been run, with the command, red and green evidence, mock boundaries and open risks. Nothing here records keys, personal data or raw prompts.

Environment for every entry unless noted: Windows 11, Node 22.23.1, pnpm 10.34.9, `APP_MODE=demo`, `GENERATION_MODE=replay`, no model key present.

## M00 · Foundation (R11, R12)

| Step | Command | Result |
|---|---|---|
| Red | Implementations of `src/server/env.ts` and `src/ui/library.tsx` replaced with empty stubs, `pnpm test` | 10 of 11 tests failed for the intended reasons (missing env validation, missing demo guard, no renderer output, no action) |
| Green | `pnpm test` | 2 files, 11 tests passed |
| Lint | `pnpm lint` | clean |
| Types | `pnpm typecheck` | clean |
| Build | `pnpm build` | Next 16.4.6 production build, routes `/`, `/lab`, `/api/health` |
| Browser | `E2E_SKIP_BUILD=1 pnpm test:e2e` | 2 passed: health reports demo mode without settings; clicking the generated Review button in `/lab` delivered exactly one `Review {"optionId":"SPLIT"}` action to the host |
| Audit | `pnpm audit` | no known vulnerabilities |

**What this proves.** A clean install renders an OpenUI Lang program through `@openuidev/react-lang` 1.3.0 with a registered component library, and a generated button reaches the host through `onAction` exactly once. A secret with a `NEXT_PUBLIC_` prefix fails validation, the env module refuses to load in a browser, and demo-only features throw outside demo mode.

**Mock boundaries.** The `/lab` program is a fixed fixture, not model output. Figures come from a hard-coded host object.

**Open.** S1 (live model access): no key on the build machine, not exercised. S3 (real-time host): exercised in M06.
