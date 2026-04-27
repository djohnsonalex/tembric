# 0008 V1 Scope Correction

## Status

Accepted

## Date

2026-04-27

## Context

The core V1 release/runtime loop now exists: local authoring, version publishing, runtime-backed testing, validated bundle deploys, deployed-state visibility, optional public execution token protection, and Docker-first runtime packaging.

The remaining V1 scope needs to stay focused on what proves the product's main job without adding integration surfaces that are not required for the first release.

## Decision

V1 does not include a JavaScript SDK.

Apps should call the stable HTTP endpoint directly:

```txt
POST /v1/prompts/:slug/run
```

V1 app-integration documentation should focus on raw HTTP examples such as `curl`, server-side JavaScript / TypeScript `fetch`, and Python HTTP calls.

Supabase Edge Function and Swift snippets are not V1 targets. They may be added later as optional examples if user demand justifies them.

Host-specific deployment guides are not required for V1. The V1 deployment documentation should remain Docker-first and host-neutral, describing the host capabilities Tembric needs: container execution, HTTP ingress, environment variables, and persistent disk or volume storage. Platform-specific guides may be added later only after they are tested and clearly useful.

Direct Anthropic, Google/Gemini, and xAI/Grok transport adapters remain in V1 scope. The existing provider capability planner is not enough by itself; V1 should support real direct transports for the named providers.

## Consequences

The V1 shipping bar is narrower on SDK and platform-specific documentation, and stricter on provider execution support.

The product remains centered on the stable endpoint contract instead of package-specific client APIs.

The self-hosting story stays portable and honest without committing to untested host walkthroughs.

Provider breadth becomes one of the main remaining implementation tasks before V1.
