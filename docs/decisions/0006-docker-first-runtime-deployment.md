# 0006 Docker-First Runtime Deployment

## Status

Accepted

## Date

2026-04-26

## Context

The runtime can already accept validated bundle deploys, persist them to disk, hot-activate them, and report active bundle status. The next product step is to make the remote runtime credible for self-hosting without pretending to support every host-specific path before testing them.

The V1 product stance remains local-first authoring with a self-hostable runtime. It should not add a hosted control plane, required database, or platform-specific deployment automation.

## Decision

Use a Docker-first, host-neutral production runtime path for V1.

The deployable runtime runs in explicit bundle mode:

- `TEMBRIC_RUNTIME_MODE=bundle`
- active bundle persistence defaults to `/data/bundle.json` in Docker
- provider keys and deploy token are host-managed environment variables
- a fresh runtime may boot with no active bundle
- `GET /health` works before first deploy
- public prompt execution returns `NO_ACTIVE_BUNDLE` until a bundle is deployed
- token-protected `/internal/deploy` and `/internal/deploy/status` remain available
- local studio-only internal endpoints are disabled in bundle mode

Keep host-specific deployment guides out of the initial docs until they are tested. The generic docs should describe required host capabilities instead:

- Docker/container execution
- HTTP ingress
- environment variables
- persistent disk or volume storage

## Consequences

The runtime can be deployed to any compatible host without locking V1 to Railway, Render, Fly, a VPS, or another platform.

The docs remain honest about what has been tested.

Production runtime behavior no longer falls back to the starter project when no deployed bundle exists.

The implementation keeps the V1 no-database stance intact while making the remote runtime safer to expose than the local development runtime.
