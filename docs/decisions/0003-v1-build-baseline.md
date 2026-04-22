# 0003 V1 Build Baseline

## Status

Accepted

## Date

2026-04-22

## Context

Tembric is ready to move from planning documents into initial implementation. The repo now has a clean operating skeleton, but it does not yet have a build baseline for the first implementation slice.

The implementation spec already defines the long-term V1 direction:

- local-first studio plus deployable runtime
- project files on disk as the source of truth
- a monorepo with `apps/`, `packages/`, and `examples/`
- a concrete build order that starts with project spec, local file load/save, provider adapters, and runtime execution before studio UI work

The immediate need is to define a practical baseline for the first build pass without prematurely scaffolding every future part of the system.

## Decision

Adopt a Phase 1 build baseline that is intentionally narrower than the eventual repo shape in the implementation spec.

Start with the minimum workspace needed to validate the product thesis:

- one example prompt project on disk
- one runtime service
- one provider adapter
- shared packages for file format, prompt execution, and provider integration

Defer the studio UI, studio-specific backend, deploy flow, and SDK until the first end-to-end local execution path is working.

## Baseline

### Workspace baseline

- use a Node.js and TypeScript monorepo
- use `pnpm` workspaces at the repo root
- target one current Node.js LTS line in V1
- use ESM-only packages across the workspace
- keep root configuration limited to workspace-level tooling

### Initial directories to scaffold

- `apps/runtime`
- `packages/project-spec`
- `packages/core`
- `packages/providers`
- `examples/starter-project`

### Directories to defer

- `apps/studio`
- `apps/studio-server`
- `packages/sdk-js`

### Phase 1 implementation target

The first build milestone should prove this end-to-end flow:

1. load a prompt project from disk
2. validate the project structure and prompt version files
3. resolve a prompt's published version
4. execute the prompt through a direct OpenAI adapter
5. expose `GET /health`
6. expose `POST /v1/prompts/:slug/run`

### Documentation and examples

- keep the implementation spec and design system as the source of truth for direction
- add one minimal example project that matches the chosen on-disk format
- treat the example project as a contract fixture for loader and runtime work

## Accepted Defaults

### File format and branding

- use `tembric.config.json` as the project config filename

### Runtime framework

- use Fastify for the V1 runtime
- if `apps/studio-server` is added later, keep the same server framework unless there is a strong reason to diverge

### Schema and validation

- use JSON Schema as the canonical contract format for persisted project files
- use Ajv for project-file and runtime request validation

### Package and module baseline

- use `pnpm` as the workspace package manager
- use strict TypeScript across the workspace
- use ESM-only packages in V1

### Secrets handling in Phase 1

- read provider API keys from environment variables only
- defer studio-managed local secret storage until later

### Service boundary in Phase 1

- do not build `apps/studio-server` in Phase 1
- keep the first implementation slice centered on `apps/runtime` and shared packages

### Test baseline in Phase 1

- add one example project fixture that exercises the canonical on-disk format
- add one integration test for the runtime happy path around `POST /v1/prompts/:slug/run`

## Deferred By Design

The following should not be part of the initial build baseline:

- React studio implementation
- local studio backend for filesystem operations
- remote deploy endpoint
- runtime bundle persistence
- multi-provider support beyond OpenAI
- SDK work
- visual system implementation beyond what is needed later for studio work

## Consequences

- implementation starts with the highest-risk product path instead of UI surface area
- the repo stays aligned with the spec while avoiding speculative scaffolding
- foundational choices are forced early, where changing them later would be costly
