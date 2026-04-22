# Current State

This document tracks the current implementation status and the most likely next work. It is the handoff document for resuming work in a new thread or after a pause.

Use this file for implementation progress and near-term next steps.

Do not use this file for durable architecture rationale. That belongs in `docs/decisions/`.

## Last Updated

2026-04-22

## Current Implementation Status

Tembric now has a working runtime-first Phase 1 slice.

Implemented:

- `pnpm` TypeScript monorepo workspace
- `apps/runtime` Fastify service
- `packages/project-spec` for project types, JSON Schema validation, disk loading, and write/save utilities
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
- load project from disk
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

## Verification Status

Verified locally in this repo:

- `pnpm build`
- `pnpm typecheck`
- `pnpm test`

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
- project format: JSON on disk
- schema validation: JSON Schema + Ajv
- local secrets for Phase 1: environment variables only
- default runtime project path: `examples/starter-project`
- local env file support: repo-root `.env`

## Current Limitations

- no UI or `apps/studio` yet
- no `apps/studio-server` yet
- only OpenAI is implemented as a real transport adapter
- runtime loads the prompt project from disk per request
- there is no publish/save semantic validation path yet outside runtime execution
- there is no CLI yet for creating/editing/publishing prompt projects outside library usage

## Recommended Next Steps

If continuing Phase 1 before starting UI work, the strongest next tasks are:

1. Improve runtime execution robustness.
   Add clearer provider error mapping, optional project caching/reload behavior, and more provider-focused integration coverage.

2. Add Anthropic, Google, and xAI transport adapters on top of the capability planner.
   The capability registry and planner now exist, but only OpenAI can actually execute requests.

3. Add a small CLI or script layer over `project-spec`.
   Reuse the capability planner there so invalid save/publish combinations are caught before runtime.

4. Decide when to start Phase 2.
   Once Phase 1 feels stable enough, begin `apps/studio` with a minimal shell and prompt-management workflow.

## Handoff Note

When resuming work in a new thread:

1. read `README.md`
2. read this file
3. read `AGENTS.md`
4. read the core source docs in `docs/`
5. read relevant decision records in `docs/decisions/`
