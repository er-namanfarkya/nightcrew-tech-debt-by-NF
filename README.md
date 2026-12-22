# NightCrew — Tech Debt Night Crew

NightCrew is a small TypeScript team that discovers low-risk SonarQube Cloud issues, asks Tirion to make a minimal patch in a separate Git worktree, and gates that patch with the repository's test and build commands. It never commits or merges a patch: `ready_for_approval` means only that both local gates passed.

## Requirements and setup

- Node.js 20+ and npm
- Git, with this project checked out in a Git worktree/repository
- SonarQube Cloud credentials for discovery
- `tirion` on `PATH` and configured for `tirion --prompt` (or set `TIRION_BIN`)

```sh
npm install
cp .env.example .env
# Fill SONAR_TOKEN, SONAR_ORG and SONAR_PROJECT_KEY in your local .env.
# Startup loads .env without overriding variables already set in the process.
npm run build
npm test
```

Only `@future-agi/omega-core`, `@future-agi/omega-sdk`, and `@future-agi/omega-memory` are used as Omega dependencies. Do not use packages from the `@omega` scope. `src/agents/team.ts` registers Scout, Fixer, and Verifier with Omega's agent and handoff APIs; `src/memory.ts` uses Omega's `InMemoryMemoryStore` and atomically persists/re-hydrates its records in JSON (avoiding platform-specific file-lock symlinks). The atomic checkpoint remains the resume source of truth.

## Run the team

```sh
npm start -- --once       # one discovery/fix/verify cycle
npm start -- --resume     # resume the durable checkpoint, then perform one cycle
npm start -- --night-shift # repeat cycles until SIGINT/SIGTERM
npm start -- --night-shift --resume
```

`CYCLE_INTERVAL_MINUTES` defaults to 15. `--once` takes precedence over the repeating night shift. The Scout queries `/api/issues/search` for OPEN CODE_SMELL/BUG issues at INFO or MINOR severity; security hotspots are never requested or queued. If the resulting queue is empty, it runs `npm run sandbox:check` (strict TypeScript static check plus sandbox tests) and `npm run build` as a local health check.

The Fixer creates a named `nightcrew/<issue>-<timestamp>` branch in a separate worktree under `.nightcrew-worktrees/`, then invokes `tirion --prompt`. It requests no commit/push and makes at most two retries after the initial attempt. A passing worktree is kept for human inspection. Failed build/test worktrees are removed automatically. The verifier runs `npm run test` followed by `npm run build` in that worktree. Do not treat these gates as security review or merge approval.

## Durable state and observability

- `state/checkpoint.json`: atomic snapshot of cycle, queue, current step, gate result, and resume count.
- `state/nightcrew-memory.json`: Omega file-backed memory for run transitions and issue outcomes; completed issue keys are skipped in later Sonar scans.
- `runs/night-shift.log`: append-only `ISO | agent | step | status | detail` event log.
- `reports/morning-report.md`: replaced atomically after workflow transitions, with recorded gate status and outcomes.

A checkpoint is written before starting each external fix and after each agent handoff. Completed issues are not selected again. An in-flight `tirion` command is the unavoidable at-least-once boundary: if the process dies during that command, resume repeats only that unfinished issue in its isolated worktree; completed earlier issues are not repeated. Review the worktree before accepting any result.

SIGINT/SIGTERM stops after the current workflow cycle so the active agent step can finish and persist its checkpoint. If the process is killed abruptly, rerun with `--resume`.

## Tests

`npm test` covers the real `src/sandbox/` utility and checkpoint/report behavior; `npm run lint` statically checks the sandbox utility with strict TypeScript diagnostics. No SonarQube or live Tirion credentials are needed by the tests. A clean `npm run build` and `npm test` are necessary local gates, but neither automatically authorizes changes to a protected branch.

## Omega cookbook references

- [39 · Checkpointed workflow](https://github.com/future-agi/omega/tree/main/examples/cookbook/39-crash-safe-workflow): atomic write-through checkpoints and explicit resume.
- [41 · Nightly scheduled agent](https://github.com/future-agi/omega/tree/main/examples/cookbook/41-nightly-scheduled-agent): scheduled cycles, persisted cadence, and idempotent repeated ticks.
- [52 · Supervise CLI subagents](https://github.com/future-agi/omega/tree/main/examples/cookbook/52-supervise-cli-subagents): sandboxed CLI workers, cancellation/recovery concepts. NightCrew uses the requested `tirion --prompt` headless invocation rather than Omega's subagent CLI.
