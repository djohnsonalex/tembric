# Tembric

Tembric is a local-first prompt studio with a deployable runtime for app builders.

This repository now has an initial Phase 1 workspace scaffold. The source material remains in `docs/`, and the first implementation slice is intentionally focused on runtime, shared packages, and an example project fixture.

## Current Source Documents

- [Founder Memo](docs/founder-memo.md)
- [V1 Tech Implementation Spec](docs/v1-tech-implementation-spec.md)
- [V1 Design System](docs/v1-design-system.md)
- [Current State](docs/current-state.md)
- [Decision Records](docs/decisions/README.md)

## Current Repo Shape

- `docs/` contains the product, technical, and design source-of-truth documents.
- `docs/current-state.md` captures implementation status, verification status, and the next likely work.
- `docs/decisions/` contains decision records and the process for keeping repo knowledge current.
- `apps/runtime/` is the initial Fastify runtime shell for Phase 1.
- `packages/` contains the first shared packages for project format, core logic, and providers.
- `examples/starter-project/` contains the initial example prompt project fixture.
- Root-level files stay limited to entrypoint docs and workspace-level configuration.

## Workspace Tooling

- Node.js 22
- `pnpm` workspace
- TypeScript
- Vitest

Common commands:

- `pnpm install`
- `pnpm build`
- `pnpm typecheck`
- `pnpm test`
- `pnpm runtime:live`
- `pnpm smoke:starter-project`

## Handoff

If you need to resume work later or in a new thread, start with [docs/current-state.md](docs/current-state.md). That file is the implementation-status and next-steps checkpoint.

## Local Smoke Path

To run the real runtime against `examples/starter-project` with OpenAI:

1. Create `.env` at the repo root from `.env.example`.
2. Set `OPENAI_API_KEY` in that file.
3. In one terminal, run `pnpm runtime:live`.
4. In another terminal, run `pnpm smoke:starter-project`.

The runtime defaults to `examples/starter-project`, so no extra project-path config is needed for the starter smoke path.

## Current Implementation Direction

The repo is currently executing the accepted Phase 1 runtime-first baseline. `apps/studio`, `apps/studio-server`, and `packages/sdk-js` are still intentionally deferred.
