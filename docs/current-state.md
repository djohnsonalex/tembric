# Current State

This document tracks the current implementation status and the most likely next work. It is the handoff document for resuming work in a new thread or after a pause.

Use this file for implementation progress and near-term next steps.

Do not use this file for durable architecture rationale. That belongs in `docs/decisions/`.

## Last Updated

2026-04-26

## Current Implementation Status

Tembric now has a working runtime-first Phase 1 slice, the first Phase 2 local studio baseline, and the first Phase 3 deploy-bundle path.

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

Runtime behavior currently implemented:

- `GET /health`
- `POST /v1/prompts/:slug/run`
- `POST /internal/run-version` for studio playground execution of unpublished drafts
- `POST /internal/runtime/project` for syncing the local runtime to the currently open studio project
- `POST /internal/deploy` for authenticated remote bundle deploys
- `GET /internal/deploy/status` for authenticated active bundle status
- load project from disk
- load a persisted runtime bundle from disk on startup when present
- persist deployed bundles to `bundle.json` and hot-activate them in memory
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
- report local runtime health and provider key env-var status

Studio UI behavior currently implemented:

- project home with create-first onboarding, auto-generated project IDs, and native folder picking for create/open
- project workspace with prompt list
- prompt editor for metadata, system prompt, user template, schemas, and model config
- playground with schema-derived variable inputs and raw JSON fallback
- versions view with load and publish actions
- runtime view with local endpoint snippet, remote runtime URL, deploy token entry, deploy action, remote status check, and active bundle summary
- settings view with project and provider-key status

## Verification Status

Verified locally in this repo:

- `pnpm build`
- `pnpm typecheck`
- `pnpm test`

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
- deploy token env var: `TEMBRIC_DEPLOY_TOKEN`
- runtime data dir env var: `TEMBRIC_RUNTIME_DATA_DIR`
- runtime bundle path override env var: `TEMBRIC_BUNDLE_PATH`

## Current Limitations

- studio UI is an initial workflow slice, not a polished componentized app
- prompt drafts are browser/local request state only and are not persisted until saved as versions
- prompt variables use raw JSON Schema editing with basic generated playground inputs
- no prompt folders or nested organization yet
- only OpenAI is implemented as a real transport adapter
- runtime loads local project files from disk per request when running in local project mode
- deployed runtime bundles are persisted and hot-loaded, but self-hosting docs and platform templates are not implemented yet
- deploy token is manually entered in the studio runtime view and is not stored
- studio-managed local secret storage is not implemented

## Recommended Next Steps

The strongest next tasks are:

1. Make prompt release state more obvious.
   Show saved version, release labels, locally published version, deployed active version, last deploy status, and rollback path so Tembric feels like a prompt control surface rather than only an editor.

2. Document self-host runtime deployment.
   Add the expected env vars, bundle persistence path, deploy token behavior, and basic Railway/Fly/Render/VPS guidance.

3. Improve app integration.
   Add copy-paste examples for generic fetch, Supabase Edge Functions, and Swift against the stable runtime endpoint. Add the JS SDK after the endpoint/deploy story is stable.

4. Improve the studio editor UX.
   Split the current single-file React UI into focused components, add dirty-state navigation protection, and replace raw variables editing with a simple variable builder.

5. Add Anthropic, Google, and xAI transport adapters on top of the capability planner.
   The capability registry and planner now exist, but only OpenAI can actually execute requests. Provider breadth should follow the release/runtime loop unless a specific integration demo requires it.

## Handoff Note

When resuming work in a new thread:

1. read `README.md`
2. read this file
3. read `AGENTS.md`
4. read the core source docs in `docs/`
5. read relevant decision records in `docs/decisions/`
