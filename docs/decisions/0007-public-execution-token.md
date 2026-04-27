# 0007 Public Execution Token

## Status

Accepted

## Date

2026-04-27

## Context

The deployable runtime can now serve an active bundle from disk and call provider APIs with host-managed provider keys. If a self-hosted runtime is exposed to the public internet without any guard on public prompt execution, an arbitrary caller could run prompts and spend the host's provider credits.

Tembric V1 should stay out of hosted auth, app-user identity, RBAC, scoped API keys, and team administration. The immediate need is runtime abuse protection for self-hosted deployments, not a full authentication product.

## Decision

Add optional runtime-wide bearer-token protection for public prompt execution.

The token is configured with:

```txt
TEMBRIC_EXECUTION_TOKEN=long_random_secret
```

When configured, `POST /v1/prompts/:slug/run` requires:

```txt
Authorization: Bearer <TEMBRIC_EXECUTION_TOKEN>
```

When not configured, public prompt execution remains open.

`GET /health` remains public. Internal deploy endpoints continue to use `TEMBRIC_DEPLOY_TOKEN`. Studio-only local endpoints are not protected by the execution token.

The execution token is environment-only. It must not be stored in project files, runtime bundles, or committed configuration.

## Consequences

Internet-facing runtimes can be protected from casual unauthorized execution without adding a hosted control plane or database.

Local development remains frictionless by leaving the token unset.

The recommended production integration path is server-side: apps should call Tembric from an app server, route handler, worker, function, private network, or gateway/access-control layer. Browser and mobile clients should not receive the execution token.

This is intentionally coarse for V1. Per-prompt keys, key rotation UI, usage analytics, org auth, and RBAC remain out of scope unless a later product phase explicitly revisits runtime access control.
