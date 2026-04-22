# 0001 Repo Operating Skeleton

## Status

Accepted

## Date

2026-04-22

## Context

The repository started as three long-form planning documents at the root:

- founder memo
- V1 tech implementation spec
- V1 design system

Implementation has not started yet. The repo needs a clear operating shape for humans and coding agents without prematurely committing to the full monorepo directory tree described in the implementation spec.

## Decision

Adopt a minimal operating skeleton now:

- keep root-level files limited to entrypoint documentation
- move long-form source documents into `docs/`
- normalize source document filenames to lowercase kebab-case
- add `AGENTS.md` at the repo root to define working rules for coding agents
- add `docs/decisions/` for decision records
- defer creation of `apps/`, `packages/`, and `examples/` until implementation begins

## Consequences

- the repo is easier to navigate before code exists
- source material is separated from future implementation files
- decision history has a defined home before the docs begin to drift from each other
- the implementation path remains open without locking the repo into speculative scaffolding
