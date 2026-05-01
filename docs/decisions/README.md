# Decision Records

This folder stores decision records for changes that materially refine, narrow, or override the founder memo, implementation spec, or design system.

## What Goes Here

Create a decision record when a change:

- materially changes the architecture direction
- narrows or expands V1 scope
- changes the repo or workspace structure
- changes the public API or project file format
- changes design-system conventions in a way that other work should follow

## What Does Not Go Here

- routine implementation details that already fit the current source docs
- temporary experiments that do not change the intended direction
- edits that can be fully captured by updating a source document directly
- progress logs, handoff notes, or near-term next-step lists

## Working Rule

Use decision records to preserve rationale and history. Use the canonical docs in `docs/` to preserve the current truth.

Use [docs/current-state.md](../current-state.md) for implementation status and next steps.

When a decision becomes real and durable:

1. add or update the decision record
2. update the affected source documents in the same change when practical
3. make sure a new reader can understand the current state without reconstructing it from history

## Naming

Use sequential, kebab-case filenames:

- `0001-repo-operating-skeleton.md`
- `0002-runtime-api-shape.md`

## Current Records

- [0001 Repo Operating Skeleton](0001-repo-operating-skeleton.md)
- [0002 Public Repo Default](0002-public-repo-default.md)
- [0003 V1 Build Baseline](0003-v1-build-baseline.md)
- [0004 Phase 2 Studio Baseline](0004-phase-2-studio-baseline.md)
- [0005 Positioning And Build Priority Refinement](0005-positioning-and-build-priority-refinement.md)
- [0006 Docker-First Runtime Deployment](0006-docker-first-runtime-deployment.md)
- [0007 Public Execution Token](0007-public-execution-token.md)
- [0008 V1 Scope Correction](0008-v1-scope-correction.md)
- [0009 Direct Provider Transports And Execution Response](0009-direct-provider-transports-and-execution-response.md)
- [0010 Studio UX Refinement](0010-studio-ux-refinement.md)
