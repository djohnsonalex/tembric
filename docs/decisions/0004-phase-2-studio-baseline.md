# 0004 Phase 2 Studio Baseline

## Status

Accepted

## Date

2026-04-23

## Context

The runtime-first Phase 1 slice is working. The next implementation step is to begin the local studio while preserving the V1 architecture principles:

- project files on disk remain canonical
- runtime and authoring stay separate
- playground runs use the real runtime execution path
- local secrets stay environment-driven
- V1 remains single-player and local-first

## Decision

Add the first Phase 2 studio baseline:

- `apps/studio` as a React and Vite local UI
- `apps/studio-server` as a small Fastify local backend for filesystem and project actions
- internal runtime endpoints for running unpublished prompt drafts and switching the active local project

The studio UI may edit drafts in browser state, but persisted prompt content remains immutable version files under the local project. Publishing remains an update to `release.json`.

## Baseline

The first studio slice supports:

- opening and creating prompt projects by path
- listing prompts
- editing prompt drafts
- saving new immutable prompt versions
- publishing and rolling back versions
- running drafts through the runtime-backed playground
- viewing local runtime status, endpoint snippets, and provider key status

## Deferred By Design

The following remain deferred:

- prompt folders or nested organization
- hosted accounts, auth, sync, or multiplayer
- in-app secret storage
- remote deploy flow
- full UI component decomposition
- SDK work

## Consequences

- the repo now includes the studio package shape previously deferred by the Phase 1 baseline
- the runtime has internal-only endpoints that the studio can rely on without changing the public app-facing API
- the public runtime endpoint remains `POST /v1/prompts/:slug/run`
- future deploy work can build on the runtime/status/settings surfaces without changing the core local authoring workflow
