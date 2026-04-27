# Current State

This document tracks the current implementation status and the most likely next work. It is the handoff document for resuming work in a new thread or after a pause.

Use this file for implementation progress and near-term next steps.

Do not use this file for durable architecture rationale. That belongs in `docs/decisions/`.

## Last Updated

2026-04-27

## Current Implementation Status

Tembric now has a working runtime-first Phase 1 slice, the first Phase 2 local studio baseline, the first Phase 3 deploy-bundle path, and an initial release-control surface for comparing local published state with the deployed active bundle.

Implemented:

- `pnpm` TypeScript monorepo workspace
- `apps/runtime` Fastify service
- `apps/studio-server` Fastify local backend for studio filesystem/project actions
- `apps/studio` React and Vite local UI
- `packages/project-spec` for project types, JSON Schema validation, disk loading, write/save utilities, runtime bundle build/validation, and bundle hydration
- `packages/core` for published-version resolution and prompt template rendering
- `packages/providers` with:
  - an OpenAI Responses API adapter
  - a provider registry
  - a provider/model capability planner
  - a curated capability registry for OpenAI, Anthropic, Google Gemini, and xAI model families
- `examples/starter-project` with:
  - `summarize-feedback` text-output prompt
  - `classify-ticket` structured-output prompt
- root Docker runtime packaging for the deployable runtime
- generic self-hosting and app-integration docs
- optional runtime-wide bearer-token protection for public prompt execution

Runtime behavior currently implemented:

- `GET /health`
- `POST /v1/prompts/:slug/run`
- `POST /internal/run-version` for studio playground execution of unpublished drafts
- `POST /internal/runtime/project` for syncing the local runtime to the currently open studio project
- `POST /internal/deploy` for authenticated remote bundle deploys
- `GET /internal/deploy/status` for authenticated active bundle status
- explicit runtime modes:
  - `project` mode for local project-file development
  - `bundle` mode for deployed runtimes
- load project from disk
- load a persisted runtime bundle from disk on startup when present
- boot in bundle mode without an active bundle and return `NO_ACTIVE_BUNDLE` for public execution until first deploy
- persist deployed bundles to `bundle.json` and hot-activate them in memory
- disable studio-only internal draft execution and project path switching in bundle mode
- require `Authorization: Bearer <TEMBRIC_EXECUTION_TOKEN>` for public prompt execution when `TEMBRIC_EXECUTION_TOKEN` is configured
- resolve published prompt version
- validate input variables against prompt JSON Schema
- render `{{variable}}` templates
- validate provider/model capability constraints before provider execution
- execute OpenAI-backed prompts through the Responses API
- validate structured output against prompt `output_schema`

Project-spec write utilities currently implemented:

- create a project
- save `tembric.config.json`
- save immutable prompt version files
- publish a version by updating `release.json`
- validate prompt drafts for internal playground execution
- build deterministic runtime bundles from loaded project files
- validate runtime bundle structure, release labels, prompt versions, and bundle content hash
- hydrate runtime bundles back into loaded-project shape for shared resolver reuse

Studio-server behavior currently implemented:

- open an existing project folder by path
- create a project folder
- list project prompts
- inspect prompt versions
- save a draft as the next immutable version
- publish or roll back by updating `release.json`
- proxy playground runs to the runtime internal draft endpoint
- build and proxy deploy bundles to a remote runtime
- proxy remote deploy status checks
- compute normalized release status comparing latest saved versions, local production labels, and the remote active bundle
- report local runtime health and provider key env-var status

Studio UI behavior currently implemented:

- project home with create-first onboarding, auto-generated project IDs, and native folder picking for create/open
- project workspace with prompt list
- prompt editor for metadata, system prompt, user template, schemas, and model config
- playground with schema-derived variable inputs and raw JSON fallback
- versions view with load, publish, rollback, local-production, and remote-active release badges
- release/runtime view with local endpoint snippet, deployed runtime URL, deploy token entry, deploy action, runtime status check, active bundle summary, and a release-state table across latest saved, published locally, and deployed runtime versions
- context rail release summary for the selected prompt
- settings view with project and provider-key status
- clearer deployed-runtime language in the release/runtime UI, with user-facing status labels for live, deploy-needed, unpublished-version, not-deployed, runtime-not-checked, runtime-serving-another-project, and deployed-version-not-found-locally states
- dirty-state protection for prompt draft edits when switching prompts, opening/creating projects, loading saved versions, publishing saved versions, deploying, or closing/reloading the browser tab
- workflow-critical studio UI component boundaries for shared primitives, release status labeling, the release/runtime screen, and the context rail

## Verification Status

Verified locally in this repo:

- `pnpm build`
- `pnpm typecheck`
- `pnpm test`

Also verified for the release-control slice:

- `pnpm --filter @tembric/studio-server run typecheck`
- `pnpm --filter @tembric/studio run typecheck`
- `pnpm --filter @tembric/studio-server run test`

Also verified for the public execution token slice:

- `pnpm --filter @tembric/runtime run test`
- `pnpm --filter @tembric/runtime run typecheck`
- `pnpm typecheck`
- `pnpm test`

Also verified for the release/runtime studio UX polish slice:

- `pnpm --filter @tembric/studio run typecheck`
- `pnpm --filter @tembric/studio-server run typecheck`
- `pnpm --filter @tembric/studio-server run test`
- `pnpm --filter @tembric/studio run test` (no studio test files currently)
- `pnpm --filter @tembric/studio run build`

Also verified for the self-host runtime slice:

- `pnpm --filter @tembric/runtime run typecheck`
- `pnpm --filter @tembric/runtime run test`
- `pnpm build`
- `pnpm typecheck`
- `pnpm test`
- `docker build -t tembric-runtime:local .`
- Docker run in bundle mode with a persistent volume on host port `3300`
- empty bundle-mode behavior:
  - `GET /health` returned `{ "ok": true }`
  - `GET /internal/deploy/status` returned `active_source: "none"`
  - public prompt execution returned `NO_ACTIVE_BUNDLE`
- starter-project bundle deploy into the container through `POST /internal/deploy`
- deployed bundle status returned `active_source: "bundle"` with project `starter-project`
- public prompt execution reached prompt variable validation after deploy
- container restart with the same volume reloaded `/data/bundle.json` and preserved the active bundle

Docker verification initially caught a Corepack signature issue in the image build. The Dockerfile now installs `pnpm@10.33.1` explicitly with npm instead of relying on Corepack activation in the Node base image.

Note: `pnpm build` completed under Node.js 22.11.0, but Vite emitted a warning that it prefers Node.js 20.19+ or 22.12+.

Previously verified with a live OpenAI API key on 2026-04-22:

- `pnpm runtime:live`
- `pnpm smoke:starter-project`

The live smoke path completed successfully against the real OpenAI API. After tightening runtime planning, the starter project initially regressed because `gpt-5-mini` returned `status: "incomplete"` with `incomplete_details.reason: "max_output_tokens"` under the fixture's smaller token budgets. That path is now re-verified after:

- rejecting unsupported params like `temperature` on GPT-5-family models before provider request time
- setting an explicit low reasoning-effort default for OpenAI GPT-5-family execution plans
- including OpenAI `incomplete_details.reason` in provider errors
- increasing the starter project's GPT-5 token budgets so the smoke fixture leaves room for reasoning tokens

## Current Tooling And Runtime Conventions

- package manager: `pnpm`
- runtime framework: Fastify
- studio framework: React + Vite
- project format: JSON on disk
- schema validation: JSON Schema + Ajv
- local secrets for V1: environment variables only
- default runtime project path: `examples/starter-project`
- default studio project storage directory: `~/Documents/Tembric`
- local env file support: repo-root `.env`
- default runtime URL for studio-server: `http://127.0.0.1:3000`
- default studio-server URL for studio dev proxy: `http://127.0.0.1:4311`
- default studio dev URL: `http://127.0.0.1:4312`
- default runtime bundle path: `runtime-data/bundle.json`
- runtime mode env var: `TEMBRIC_RUNTIME_MODE` (`project` for local development, `bundle` for deployed runtimes)
- deploy token env var: `TEMBRIC_DEPLOY_TOKEN`
- runtime data dir env var: `TEMBRIC_RUNTIME_DATA_DIR`
- runtime bundle path override env var: `TEMBRIC_BUNDLE_PATH`
- optional public execution token env var: `TEMBRIC_EXECUTION_TOKEN`

## Current Limitations

- studio UI is partially componentized around the release/runtime workflow, but editor, playground, versions, and project-home screens still live in the main app file
- prompt drafts are browser/local request state only and are not persisted until saved as versions
- prompt variables use raw JSON Schema editing with basic generated playground inputs
- no prompt folders or nested organization yet
- only OpenAI is implemented as a real transport adapter
- runtime loads local project files from disk per request when running in local project mode
- deployed runtime bundles are persisted and hot-loaded
- Docker runtime packaging has been verified locally with Docker Desktop
- host-specific Railway/Render/Fly/VPS guides are not required for V1; the V1 path is the generic Docker-first self-hosting guide
- deployed runtime URL is saved in project config after deploy and successful runtime checks; deploy token is manually entered in the studio runtime view and is not stored
- studio-managed local secret storage is not implemented
- V1 app integration uses raw HTTP examples rather than a JavaScript SDK
- public prompt execution bearer-token auth is runtime-wide only; production deployments should still call the runtime from an app server, private network, or gateway/access-control layer rather than exposing tokens to browser or mobile clients

## Recommended Next Steps

The strongest next tasks are:

1. Add Anthropic, Google, and xAI transport adapters on top of the capability planner.
   The capability registry and planner now exist, but only OpenAI can actually execute requests. The remaining direct provider transports are part of the V1 shipping target.

2. Improve the remaining studio editor UX.
   The release/runtime surface now has clearer deployed-runtime language, dirty-state protection, and targeted component boundaries. Next editor work should replace raw variables editing with a simple variable builder, continue extracting editor/playground screens from the main app file, and refine last-deploy status persistence beyond the current in-session/runtime-derived state.

3. Finish V1 release-path documentation and verification.
   The docs should keep the Docker-first self-hosting path host-neutral, cover the full create -> test -> publish -> deploy -> execute -> rollback flow, and use raw HTTP integration examples. Host-specific guides, a JavaScript SDK, Supabase Edge Function snippets, and Swift snippets are outside the V1 target.

4. Expand release labels beyond the default production label only when needed.
   The current release-control surface compares latest saved, local production, and remote active production state. Broader label workflows should wait until a concrete V1 use case needs them.

## Handoff Note

When resuming work in a new thread:

1. read `README.md`
2. read this file
3. read `AGENTS.md`
4. read the core source docs in `docs/`
5. read relevant decision records in `docs/decisions/`
