# 0005 Positioning And Build Priority Refinement

## Status

Accepted

## Date

2026-04-26

## Context

Tembric's original V1 direction is still valid: local-first authoring, project files as source of truth, direct provider keys, and a deployable runtime. Competitive review clarified that the stronger market slot is not "local AI tool," "gateway," "prompt management platform," or "LLMOps for small teams."

The clearer slot is the missing middle between hardcoded prompts and heavyweight AI platforms: a lightweight prompt control layer for builders shipping AI features.

## Decision

Reframe Tembric externally and internally as:

**a lightweight prompt control layer for builders shipping AI features**

Use local-first as the workflow and trust model, not the whole category.

Prioritize the release/runtime loop after the initial studio baseline:

- record prompts as durable project artifacts
- test prompts through the real runtime path
- promote release labels and roll back explicit versions
- deploy a validated bundle to a remote runtime
- let apps call one stable endpoint in development and production

Treat direct provider keys as a hard V1 principle. Provider abstraction is internal plumbing; gateway adapters such as OpenRouter can be future optional adapters only.

## Build Priority Consequences

Remote deploy bundles, release labels, active deployed-version state, rollback clarity, and app integration examples should come before broader provider coverage, advanced editor polish, eval datasets, routing optimization, or observability.

The product should keep avoiding:

- gateway-first positioning
- local-model-platform positioning
- broad workflow or agent builder scope
- RAG platform scope
- marketplace or prompt hub scope
- AI workspace scope
- enterprise LLMOps/evals/observability scope

## Consequences

- the current architecture remains intact
- the founder memo, implementation spec, design system, README, and current-state next steps should emphasize the prompt release/runtime loop
- local-first remains important, but as a trust and workflow property
- Phase 3 deploy work becomes the next strategic implementation priority
