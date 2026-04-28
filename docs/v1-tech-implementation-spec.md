# V1 Tech Implementation Spec

## Purpose

Build the V1 of a lightweight prompt control layer for builders shipping AI features.

The goal of V1 is to prove one simple release/runtime workflow:

1. record prompts locally
2. test them through a real local endpoint
3. promote explicit prompt versions with release labels
4. execute through the same endpoint shape in development and production

V1 should optimize for:

- prompt records as durable app artifacts
- explicit publish, deploy, and rollback state
- a stable app-facing execution surface
- direct provider keys as the V1 provider model
- local-first usage
- simple architecture
- low operating cost
- OSS-friendliness
- portability
- self-hostability
- bring-your-own-keys
- solo-builder use before team collaboration

This spec intentionally avoids broader platform concerns such as shared editing, hosted auth, evals, tracing, and enterprise workflow features.

---

# Product shape

V1 has three main pieces:

## 1. Local studio

A local authoring tool for prompt creation, editing, versioning, and testing.

## 2. Local runtime

A small server that runs on localhost and exposes a real prompt execution endpoint for development.

## 3. Deployable runtime

The same runtime, or near-identical runtime code, deployed remotely for production use.

The runtime should behave the same way locally and remotely wherever possible.

---

# Architecture principles

## 1. Local-first

The product should work fully for a single user without requiring a cloud account, hosted database, or shared control plane.

## 2. Project files are the source of truth

Prompts and prompt metadata should live in portable project files on disk.

Do not make a hosted database or local SQLite database the canonical system of record.

## 3. Runtime and authoring are separate

The studio should not directly own prompt execution logic. Shared execution logic should live in reusable core packages and the runtime.

## 4. One endpoint shape in dev and prod

The app should be able to call the same basic API contract locally and in production.

## 5. Provider-agnostic architecture

V1 should support direct provider keys through a provider adapter layer.

Do not make OpenRouter or any gateway the core dependency for V1.

## 6. BYOK only

Users should supply their own provider keys.

The product should not subsidize inference usage in V1.

## 7. No required database in V1

V1 should avoid requiring Postgres or another full database for either the studio or the runtime.

---

# Out of scope for V1

The following are explicitly out of scope:

- multiplayer or shared editing
- hosted auth
- remote control plane
- orgs, roles, RBAC
- team approvals
- environments beyond basic local vs deployed
- eval datasets
- tracing and observability suites
- analytics dashboards
- workflow orchestration
- agent tooling
- RAG platforms
- workflow canvases
- complex routing policy engines
- marketplaces or prompt hubs
- broad AI workspace features
- automatic prompt optimization
- secret syncing from local studio to remote runtime
- required gateway support
- required cloud services

Optional adapters such as Vercel AI Gateway or OpenRouter should be treated as future work and not part of V1.

---

# Current V1 priority

After the runtime-first Phase 1 slice and initial Phase 2 studio baseline, the highest-priority path is the prompt control loop:

1. build validated deploy bundles from project files
2. persist and hot-load active bundles in the remote runtime
3. make local published state versus deployed active state obvious in the studio
4. provide copy-paste app integration against the stable runtime endpoint

Provider breadth, editor polish, prompt organization, and heavier testing features should follow this loop rather than precede it unless they directly unblock the release/runtime path.

The core product language for V1 is record -> test -> promote -> execute.

---

# V1 product boundary

V1 should include:

- prompt registry
- immutable versions and computed diffs
- variables
- local test surface
- fixtures
- release labels
- basic local-to-deployed promotion
- rollback
- one clean execution endpoint

V1 should avoid:

- agent builders
- RAG platforms
- workflow canvases
- broad observability dashboards
- complex routing policy engines
- enterprise RBAC
- marketplaces or prompt hubs
- AI workspace features

---

# Recommended stack

## Frontend / Studio

- React
- TypeScript
- Vite
- Tailwind CSS

Rationale:

- fast to build
- easy local development
- avoids desktop packaging complexity in V1
- preserves a local-first experience

## Local backend for studio tasks

- Node.js
- Fastify
- TypeScript

Responsibilities:

- filesystem access
- project loading and saving
- local config management
- optional proxying to runtime for playground actions

## Runtime

- Node.js
- Fastify
- TypeScript

Responsibilities:

- load prompt project or deployed bundle
- expose public prompt execution API
- resolve published versions
- validate inputs
- call provider adapters
- return normalized responses

## Shared packages

- project spec package
- core execution package
- provider adapter package

## Storage

- project files on disk for canonical prompt data
- local config files for local app settings
- optional SQLite only for UI cache or app state, not as source of truth
- bundle JSON file persisted on runtime disk for deployed runtime

## Build baseline choices

- use `pnpm` workspaces at the repo root
- target one current Node.js LTS line in V1
- use ESM-only packages across the workspace
- use JSON Schema as the canonical contract format
- use Ajv for project-file and runtime request validation

---

# Repo structure

```
tembric/
  apps/
    studio/
      src/
        pages/
        components/
        features/
        lib/
      package.json

    studio-server/
      src/
        routes/
        fs/
        config/
      package.json

    runtime/
      src/
        routes/
        loaders/
        execution/
        deploy/
      package.json

  packages/
    project-spec/
      src/
        types.ts
        schemas.ts
        validators.ts
        format.ts

    core/
      src/
        render/
        validation/
        versioning/
        execution/
        normalize/
        publish/

    providers/
      src/
        types.ts
        openai.ts
        anthropic.ts
        google.ts
        xai.ts
        registry.ts

  examples/
    starter-project/

  docs/
    api.md
    project-format.md
    self-hosting.md
    app-integration.md

  package.json
  pnpm-workspace.yaml
```

---

# Source of truth and storage model

## Canonical source of truth

Prompt project files on disk.

These files should contain:

- prompt definitions
- versions
- fixtures
- publish state
- release labels
- project metadata

## Non-canonical local storage

Local SQLite may be used later for:

- recent project list
- UI preferences
- caching
- temporary playground history

However, prompt data itself should remain file-based.

## Remote runtime storage

The deployed runtime should persist the currently active project bundle to disk as JSON.

Example:

```
runtime-data/
  bundle.json
```

On startup, the runtime loads `bundle.json` into memory and serves prompts from that bundle.

On deploy or publish, the runtime replaces the bundle and reloads it.

No database is required for V1 runtime storage.

---

# Project file format

The product should use a portable, human-readable project format.

JSON is acceptable for V1. YAML could be considered later.

## Example project layout

```
my-prompt-project/
  tembric.config.json
  prompts/
    summarize-feedback/
      versions/
        v1.json
        v2.json
      release.json
    classify-ticket/
      versions/
        v1.json
      release.json
```

## `tembric.config.json`

Purpose:

- project-level metadata

Example:

```
{
  "project_name":"My Prompt Project",
  "project_id":"my-prompt-project",
  "format_version":1
}
```

## Prompt version file shape

Each prompt version should be immutable.

Example `prompts/summarize-feedback/versions/v2.json`:

```
{
  "id":"summarize-feedback@v2",
  "slug":"summarize-feedback",
  "version":2,
  "name":"Summarize feedback",
  "system_prompt":"You are a concise product analyst.",
  "user_template":"Summarize the following user feedback:\n\n{{feedback_text}}",
  "variables_schema": {
    "type":"object",
    "properties": {
      "feedback_text": { "type":"string" }
    },
    "required": ["feedback_text"]
  },
  "model_config": {
    "target": {
      "kind":"direct",
      "provider":"openai"
    },
    "model":"gpt-5-mini",
    "temperature":0.4,
    "max_tokens":400
  },
  "output_schema":null
}
```

## Release file shape

Example `prompts/summarize-feedback/release.json`:

```
{
  "slug":"summarize-feedback",
  "published_version":2,
  "labels": {
    "production":2
  }
}
```

This keeps release state separate from version content. `published_version` is the simple V1 production pointer; `labels.production` is the named form of the same release state and leaves room for explicit label-based execution without adding enterprise environment management.

---

# Prompt model

A prompt in V1 consists of:

- slug
- display name
- one or more immutable versions
- one or more release labels
- one published version pointer for the default production release

A prompt version consists of:

- system prompt
- user template
- variables schema
- model config
- optional output schema

---

# Versioning model

## Rules

- versions are immutable once created
- publishing means updating a release label, with `production` as the default V1 label
- rollback means pointing a release label back to an earlier version
- promotion means moving a local release label into the deployed runtime bundle

## No branching in V1

Do not support prompt branches, enterprise environment matrices, or parallel draft trees in V1.

Draft editing can happen in the studio, but persisted versions should be simple numbered snapshots.

---

# Runtime API

Keep the runtime API very small.

## 1. Health check

```
GET /health
```

Response:

```
{
  "ok":true
}
```

## 2. Run published prompt

```
POST /v1/prompts/:slug/run
```

Request:

```
{
  "label": "production",
  "variables": {
    "feedback_text":"Users are confused by onboarding."
  }
}
```

If `label` and `version` are omitted, the runtime uses the prompt's default published production release. V1 should support execution by slug with the default label first; explicit `label` or `version` selection can use the same endpoint shape as the release model matures.

Response for text output:

```
{
  "prompt": {
    "slug":"summarize-feedback",
    "version":2
  },
  "provider":"openai",
  "model":"gpt-5-mini",
  "output": {
    "text":"Users are confused by the onboarding flow."
  },
  "usage": {
    "input_tokens":120,
    "output_tokens":24,
    "total_tokens":144
  },
  "latency_ms":812
}
```

Provider usage fields are provider-reported best-effort telemetry. Each usage value may be `null` when the selected provider does not return a reliable value. Public prompt execution may include a `warnings` array for non-blocking capability-planner issues, such as unknown text-only models that are allowed to execute.

Response for structured output:

```
{
  "prompt": {
    "slug":"classify-ticket",
    "version":1
  },
  "provider":"anthropic",
  "model":"claude-sonnet-4",
  "output": {
    "json": {
      "category":"billing",
      "priority":"high"
    }
  },
  "usage": {
    "input_tokens":160,
    "output_tokens":30,
    "total_tokens":190
  },
  "latency_ms":1011
}
```

## Internal-only endpoints

Internal endpoints may be used by the studio for:

- running unpublished versions in playground
- pushing bundle deploys to the runtime

These should not be positioned as part of the public app-facing runtime API.

Examples:

```
POST /internal/run-version
POST /internal/deploy
```

These can change later without affecting the public contract.

---

# Studio responsibilities

The studio is a local UI for managing prompt projects.

## Required V1 capabilities

- create a new project
- open an existing project folder
- list prompts
- create a prompt
- create a new version
- edit draft content before saving as version
- set the published version
- run prompts in playground
- configure provider credentials locally
- configure remote runtime URL
- deploy project bundle to remote runtime

## Studio should not

- be the only place execution logic lives
- require a hosted account
- directly own remote secrets for production deployment
- attempt to become a collaboration platform in V1

---

# Local runtime responsibilities

The local runtime exists to support development.

## Required V1 capabilities

- load prompt project from local project files
- expose a localhost endpoint
- resolve slug to published version
- validate input variables
- render prompt messages
- call direct model providers using local credentials
- return normalized output

## Dev URL example

```
http://localhost:4310/v1/prompts/summarize-feedback/run
```

A local app should be able to point at this endpoint during development and use the same payload shape as production.

---

# Deployable runtime responsibilities

The deployable runtime is the production-serving version of the same runtime.

## Required V1 capabilities

- run as a small Node server
- accept bundle deploys
- store the active bundle on disk
- load that bundle into memory
- expose the public runtime API
- use environment variables for provider credentials
- require a deploy token for internal deploy operations

## Production deployment targets

The runtime should be self-hostable on any host that provides:

- Docker or compatible container execution
- HTTP ingress
- environment variables for provider keys and runtime tokens
- persistent disk or volume storage for the active bundle

Do not require a specific platform. Host-specific deployment guides are not required for V1; the V1 documentation should provide a clear Docker-first, host-neutral self-hosting path. Platform-specific guides may be added later only after they are tested and clearly helpful.

---

# Provider architecture

## Core principle

Provider support in V1 should be implemented through a provider-agnostic adapter layer. This is internal plumbing, not the main user-facing promise.

The product should not center OpenRouter or any gateway in V1.

## Default support in V1

Support direct provider keys for:

- OpenAI
- Anthropic
- Google/Gemini
- xAI/Grok

These should be the first-class provider targets.

## Future support, not V1

Later versions may add gateway adapters for:

- Vercel AI Gateway
- OpenRouter

But these should not be required in V1.

Tembric should not compete with LiteLLM, OpenRouter, or Portkey on advanced gateway intelligence. Routing should stay basic and understandable in V1: selected provider and model, local versus cloud, and maybe simple fallback later.

## Provider target shape

Example:

```
typeProviderTarget=
| { kind:"direct"; provider:"openai"|"anthropic"|"google"|"xai" }
```

V2 could extend this to include gateway targets, but V1 should keep the target model simple.

## Model config shape

Example:

```
typeModelConfig= {
  target:ProviderTarget;
  model:string;
  temperature?:number;
  max_tokens?:number;
}
```

---

# Provider adapter interface

Each provider adapter should conform to a shared interface.

Example:

```
typeProviderRunInput= {
  apiKey:string;
  model:string;
  messages:Array<{
    role:"system"|"user";
    content:string;
  }>;
  temperature?:number;
  maxTokens?:number;
  responseFormat?:
| { type:"text" }
| { type:"json_schema"; schema:unknown };
};

typeProviderRunResult= {
  outputText?:string;
  outputJson?:unknown;
  usage?: {
    inputTokens?:number|null;
    outputTokens?:number|null;
    totalTokens?:number|null;
  };
  raw?:unknown;
};

interfaceProviderAdapter {
  provider:string;
  run(input:ProviderRunInput):Promise<ProviderRunResult>;
}
```

The runtime should depend on this interface, not on provider-specific clients directly.

# Prompt execution flow

## Public runtime execution flow

1. receive request for `POST /v1/prompts/:slug/run`
2. resolve slug plus optional version or label to a concrete prompt version
3. validate variables against the version schema
4. render prompt messages
5. resolve provider target from the prompt version
6. fetch provider API key from runtime environment or local config
7. invoke provider adapter
8. write minimal local logs without prompt content by default
9. normalize response
10. return response to caller

## Playground execution flow

1. studio selects a version or draft
2. studio sends request to internal runtime execution endpoint
3. runtime validates input and executes prompt
4. runtime returns normalized output for playground display

Playground should use the same underlying execution engine as public runtime calls wherever possible.

---

# Prompt rendering

V1 should use a simple templating system.

## Recommendation

Use mustache-style or handlebars-style variable interpolation:

```
Summarize the following feedback:

{{feedback_text}}
```

## Rules

- keep templating simple
- avoid introducing a complex prompt DSL
- validate required variables before execution
- support system prompt + user prompt as separate fields

---

# Structured output support

V1 should support both:

- plain text output
- optional structured JSON output

If a prompt version defines an `output_schema`, the runtime should request structured output from the provider where supported and normalize the result.

Do not build full validation-heavy schema tooling in V1 beyond basic schema support.

---

# Secrets handling

## Local studio

For V1, local provider keys should be read from environment variables only.

Later, provider keys may be stored in:

- a local encrypted config file
- OS keychain

Deploy tokens are different from provider keys. The deployed runtime URL may be saved in project config, but deploy tokens must never be saved in project files or runtime bundles.

The studio may remember deploy tokens locally on the user's device, scoped by project ID and deployed runtime URL. Remembered deploy tokens should use OS-backed secure storage where available, with session-only fallback when secure storage is unavailable.

## Remote runtime

Remote provider keys should be provided through environment variables.

Example:

- `OPENAI_API_KEY`
- `ANTHROPIC_API_KEY`
- `GOOGLE_API_KEY`
- `XAI_API_KEY`

## Important V1 rule

Do not sync provider secrets from the studio to the remote runtime in V1.

That would add unnecessary complexity and security risk.

Remote deployment should require the user to set env vars on their host.

---

# Deployment model

## Publishing locally

Publishing locally updates the local release file for a prompt.

## Deploying remotely

The studio should build a bundle representing the current project state and push it to the remote runtime.

Example deploy endpoint:

```
POST /internal/deploy
Authorization: Bearer <deploy-token>
```

Payload example:

```
{
  "project": {
    "project_name":"My Prompt Project",
    "project_id":"my-prompt-project",
    "format_version":1
  },
  "prompts": [
    {
      "slug":"summarize-feedback",
      "published_version":2,
      "versions": [
        {
          "id":"summarize-feedback@v1",
          "version":1
        },
        {
          "id":"summarize-feedback@v2",
          "version":2
        }
      ]
    }
  ],
  "bundle_version":1
}
```

The runtime should validate the bundle, persist it to disk, and hot-reload or reload on next start.

## V1 deployment stance

Do not try to make deployment one-click or magical in V1.

Provide:

- a Dockerfile
- deployment instructions
- templates for common hosts if possible

The user handles the server deployment itself.

---

# Runtime bundle model

The deployable runtime should serve prompts from a single validated bundle.

## Bundle requirements

- include all prompts and versions needed by runtime
- include published version pointers
- exclude local-only UI state
- exclude provider secrets and deploy tokens

## Bundle persistence

Store on disk as `bundle.json`.

## Runtime startup behavior

- load `bundle.json`
- validate it
- hydrate in-memory prompt registry
- serve requests

For deployed runtimes, V1 uses explicit bundle mode:

```
TEMBRIC_RUNTIME_MODE=bundle
```

In bundle mode, the runtime may boot without an active bundle. Health checks still pass and token-protected deploy endpoints remain available, but public prompt execution returns a clear `NO_ACTIVE_BUNDLE` error until the first bundle is deployed. Local studio-only internal endpoints for draft execution and project path switching are disabled in bundle mode.

## Runtime deploy behavior

- receive new bundle
- validate it
- write it to disk
- replace in-memory registry

This keeps the runtime architecture extremely simple.

---

# No-database stance for V1

## Studio

No required database for prompt data.

Optional local SQLite is acceptable only for non-canonical UI state.

## Runtime

No required database.

The runtime should load and persist its active bundle from disk.

## Reasoning

This reduces:

- setup complexity
- infra burden
- deployment friction
- OSS adoption friction

A file-and-bundle architecture is enough to prove the product.

---

# App integration

Do not ship a JavaScript SDK in V1.

V1 app integration should use the stable raw HTTP endpoint directly:

```
POST /v1/prompts/:slug/run
```

Provide copy-paste examples for:

- `curl`
- server-side JavaScript / TypeScript `fetch`
- Python HTTP calls

Supabase Edge Function and Swift snippets are not V1 targets. They may be added later as optional examples if user demand makes them worthwhile.

The goal is copy-paste usability through a simple endpoint contract, not an SDK surface.

---

# Error handling

The runtime should return structured errors for:

- prompt not found
- no published version
- invalid variables
- missing provider credentials
- provider execution errors
- malformed bundle
- unauthorized deploy action

Example error response:

```
{
  "error": {
    "code":"INVALID_VARIABLES",
    "message":"Missing required variable: feedback_text"
  }
}
```

Keep errors simple and developer-readable.

---

# Logging

V1 logging should be minimal.

## Local runtime

- request summary
- latency
- provider and model
- error summaries

## Remote runtime

- startup logs
- bundle load logs
- execution success/failure summary
- no verbose content logging by default

Do not build a tracing product in V1.

---

# Security

## V1 security principles

- local-first means low blast radius by default
- remote runtime deploy endpoint must require a deploy token
- public runtime endpoint should not expose prompt internals beyond what is needed
- provider keys should never be included in bundles
- local stored secrets should be isolated from prompt project files
- remote runtime should use env vars for provider keys

## Public runtime auth

V1 supports optional bearer-token protection for public prompt execution.

If `TEMBRIC_EXECUTION_TOKEN` is configured, `POST /v1/prompts/:slug/run` requires:

```
Authorization: Bearer <TEMBRIC_EXECUTION_TOKEN>
```

If it is not configured, public prompt execution remains open. This preserves frictionless local development and private-network deployments while giving internet-facing runtimes a simple abuse-protection guard.

This is not a full app-user authentication system. Do not add user accounts, per-prompt keys, RBAC, or API-key management in V1.

---

# Concrete V1 build order

## Phase 1

- define project spec
- define prompt version schema
- implement local file load/save
- implement provider adapter interface
- implement direct OpenAI adapter first
- implement runtime `POST /v1/prompts/:slug/run`
- do not build `apps/studio-server` in Phase 1
- add one example project fixture and one runtime happy-path integration test

## Phase 2

- implement React studio UI
- create/open project
- list prompts
- edit draft
- save version
- publish version
- run playground against local runtime

## Phase 3

- implement bundle build and validation
- implement remote deploy endpoint
- persist bundle to disk on runtime
- expose deployed active-version state in the runtime and studio
- document self-host deployment

## Phase 4

- add Anthropic, Google, and xAI direct transport adapters
- add and verify copy-paste examples for `curl`, server-side JavaScript / TypeScript `fetch`, and Python HTTP calls
- polish errors and DX

## Phase 5

- improve local credential storage for deploy tokens without syncing secrets to project files or runtimes
- improve the studio editor UX with a simple variable builder while preserving raw JSON Schema for advanced variable schemas

---

# Success criteria for V1

V1 is successful if a solo builder can:

1. create a local prompt project
2. define a prompt with variables and provider/model settings
3. run it through a real local endpoint
4. point their app at that localhost endpoint during development
5. deploy the runtime to a simple host
6. publish the same prompts to that remote runtime
7. point their production app at the deployed endpoint
8. do all of this without needing:
    - a hosted control plane
    - a database
    - a team account
    - a gateway dependency
    - paid inference from the product vendor

That is the bar for V1.

---

# Bottom-line technical stance

V1 should be:

- file-based
- local-first
- provider-agnostic
- direct-provider by default
- runtime-reused across dev and prod
- self-hostable
- no required database
- no multiplayer
- no gateway dependency

More concretely:

**React studio + small Node runtime + project files on disk + direct provider adapters + deployable runtime bundle**

That is the simplest architecture that matches the product thesis and keeps the implementation grounded.
