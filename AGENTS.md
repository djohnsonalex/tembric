# AGENTS.md

This file guides coding agents working in the Tembric repo.

## Read Order

1. [docs/founder-memo.md](docs/founder-memo.md)
2. [docs/v1-tech-implementation-spec.md](docs/v1-tech-implementation-spec.md)
3. [docs/v1-design-system.md](docs/v1-design-system.md)
4. [docs/current-state.md](docs/current-state.md)
5. [docs/decisions/README.md](docs/decisions/README.md)
6. Any active decision records in `docs/decisions/`

## Repo Rules

- Treat the docs in `docs/` as the current source of truth.
- Keep the repo root clean. Only entrypoint docs and workspace-level config should live there.
- Use lowercase kebab-case for general documentation filenames.
- Do not scaffold the full application/package tree until implementation work actually starts.
- Prefer small, reversible repo-organization changes over speculative build scaffolding.
- Treat this repository as public and open source by default.
- Use `pnpm` for workspace dependency and script management.
- The current implementation includes `apps/runtime`, `apps/studio`, `apps/studio-server`, `packages/project-spec`, `packages/core`, `packages/providers`, and `examples/starter-project`.
- Do not add new top-level apps or packages unless the current implementation phase requires them.
- Read `docs/current-state.md` before resuming implementation work so the latest verified status and next steps are visible.

## Product And Architecture Guardrails

- Lead with the product frame: Tembric is a lightweight prompt control layer for builders shipping AI features.
- Use the core workflow frame consistently: record -> test -> promote -> execute.
- Do not describe Tembric primarily as LLM routing, LLMOps, observability, workflow automation, an agent builder, a RAG platform, or an AI workspace.
- Keep V1 scope centered on prompt registry, versions and diffs, variables, local test surface, fixtures, release labels, basic promotion, rollback, and one clean execution endpoint.
- Keep V1 out of agent builders, RAG platforms, workflow canvases, broad observability dashboards, complex routing policy engines, enterprise RBAC, marketplaces, prompt hubs, and AI workspace features.
- Preserve the local-first stance.
- Treat project files on disk as the canonical source of truth.
- Keep authoring/studio concerns separate from runtime concerns.
- Treat direct provider keys as a hard V1 principle. OpenRouter or other gateways may be future optional adapters only, not core architecture.
- Treat provider abstraction as internal plumbing, not the main user-facing promise.
- Treat the single API call as prompt execution by slug, version, or label: compile variables, run the selected provider/model, log locally, and return a normalized response.
- Optimize V1 for technical solo founders, indie hackers, product engineers, and vibe coders shipping AI features into apps.
- Keep PMs, designers, operators, and domain experts in mind as secondary prompt-editing collaborators, not as a reason to build enterprise workflow.
- Do not optimize V1 around enterprise buyers, procurement, governance, RBAC, or large-team admin workflows.
- Do not introduce a required hosted control plane or database for V1 unless the source docs are explicitly changed.
- Respect the V1 scope and out-of-scope sections before adding features.

## Documentation Discipline

- If work changes a durable decision, update the affected canonical docs.
- If the change needs rationale or overrides an earlier direction, add a decision record in `docs/decisions/`.
- Decision records are not a substitute for updating stale docs. They are the history and rationale layer.
- If work materially changes implementation progress or the likely next tasks, update `docs/current-state.md`.
- Keep near-term handoff notes and next steps in `docs/current-state.md`, not in the decision records.

## Public Repo Discipline

- Assume all committed files are public.
- Do not add secrets, credentials, private tokens, or internal-only operational details.
- Keep contributor-facing product and architecture docs in-repo when they help implementation stay aligned.
- If a document is strategically useful but too sensitive for a public repo, keep it outside the repo or replace it with a sanitized public version.
- Current default assumption: the founder memo, V1 implementation spec, design system, and decision records are public project context unless explicitly moved out.
