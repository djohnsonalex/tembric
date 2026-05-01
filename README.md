# Tembric

Tembric is a lightweight prompt control layer for builders shipping AI features.

![Prompts tab — author and test prompts with variables and a live playground](docs/screenshots/studio-prompts.png)

![Deploy tab — promote a bundle from local to a Docker-hosted remote runtime](docs/screenshots/studio-deploy.png)

It helps small teams record, test, promote, and execute prompts without adopting an LLMOps platform, gateway business, observability suite, or workflow automation tool.

It starts local: prompts live in portable project files, use direct provider keys, can be tested through a real runtime, and can be promoted to a lightweight self-hosted runtime when ready. The source material remains in `docs/`, and implementation stays centered on local project files plus one clean app-facing execution endpoint.

## Current Source Documents

- [Founder Memo](docs/founder-memo.md)
- [V1 Tech Implementation Spec](docs/v1-tech-implementation-spec.md)
- [V1 Design System](docs/v1-design-system.md)
- [Current State](docs/current-state.md)
- [Self-Hosting The Runtime](docs/self-hosting.md)
- [App Integration](docs/app-integration.md)
- [Decision Records](docs/decisions/README.md)

## Current Repo Shape

- `docs/` contains the product, technical, and design source-of-truth documents.
- `docs/current-state.md` captures implementation status, verification status, and the next likely work.
- `docs/decisions/` contains decision records and the process for keeping repo knowledge current.
- `apps/runtime/` is the initial Fastify runtime shell for Phase 1.
- `apps/studio-server/` is the local Fastify backend for studio filesystem and project actions.
- `apps/studio/` is the React and Vite local studio UI.
- `packages/` contains the first shared packages for project format, core logic, and providers.
- `examples/starter-project/` contains the initial example prompt project fixture.
- Root-level files stay limited to entrypoint docs and workspace-level configuration.

## Product Boundaries

The initial ICP is narrow: technical solo founders, indie hackers, product engineers, and vibe coders shipping AI features into apps. PMs, designers, operators, and domain experts are secondary collaborators who help edit and test prompts, not the reason to build enterprise workflow in V1.

V1 includes prompt registry, versions and diffs, variables, local testing, fixtures, release labels, basic local-to-deployed promotion, rollback, and one clean execution endpoint.

V1 avoids agent builders, RAG platforms, workflow canvases, broad observability dashboards, complex routing policy engines, enterprise RBAC, marketplaces, prompt hubs, and AI workspace features.

The single API call means an app calls Tembric by prompt slug, version, or label; Tembric compiles variables, runs the selected provider and model with the user's direct provider key, logs locally, and returns a normalized response.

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
- `pnpm studio:dev`
- `pnpm runtime:live`
- `pnpm smoke:starter-project`
- `pnpm smoke:providers`

## Handoff

If you need to resume work later or in a new thread, start with [docs/current-state.md](docs/current-state.md). That file is the implementation-status and next-steps checkpoint.

## Local Smoke Path

To run the real runtime against `examples/starter-project` with OpenAI:

1. Create `.env` at the repo root from `.env.example`.
2. Set `OPENAI_API_KEY` in that file.
3. In one terminal, run `pnpm runtime:live`.
4. In another terminal, run `pnpm smoke:starter-project`.

The runtime defaults to `examples/starter-project`, so no extra project-path config is needed for the starter smoke path.

## Local Studio Path

To run the initial studio workflow locally:

1. Create `.env` at the repo root from `.env.example`.
2. Set `OPENAI_API_KEY` if you want real playground execution.
3. Run `pnpm build`.
4. Run `pnpm studio:dev`.
5. Open the Vite URL, usually `http://127.0.0.1:4312`.

The studio UI proxies `/api` requests to `apps/studio-server`, and studio-server proxies playground runs to `apps/runtime`.

## Self-Hosted Runtime Path

The deployable runtime is Docker-first for V1. See [Self-Hosting The Runtime](docs/self-hosting.md) for the generic Docker path, required env vars, bundle persistence model, and deploy-token behavior.

Apps call the runtime through the stable prompt execution endpoint. See [App Integration](docs/app-integration.md) for `curl`, JavaScript/TypeScript `fetch`, and Python examples.

## Current Implementation Direction

The repo now has the core release/runtime loop in place: local prompt authoring, version publishing, runtime-backed testing, validated bundle deploys, deployed-state visibility, and Docker-first runtime packaging.

The remaining V1 priorities are live direct-provider smoke verification, remaining studio editor UX work, and final release-path verification. V1 uses raw HTTP integration examples instead of a JavaScript SDK, and it does not require host-specific deployment guides. Prompt folders, hosted collaboration, broader workflow features, Supabase Edge Function snippets, and Swift snippets remain outside the V1 target.
