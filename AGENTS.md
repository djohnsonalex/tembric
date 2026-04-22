# AGENTS.md

This file guides coding agents working in the Tembric repo before and during early implementation.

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
- The current implementation scaffold is intentionally limited to `apps/runtime`, `packages/project-spec`, `packages/core`, `packages/providers`, and `examples/starter-project`.
- Do not add `apps/studio`, `apps/studio-server`, or `packages/sdk-js` until the work actually reaches those phases.
- Read `docs/current-state.md` before resuming implementation work so the latest verified status and next steps are visible.

## Product And Architecture Guardrails

- Preserve the local-first stance.
- Treat project files on disk as the canonical source of truth.
- Keep authoring/studio concerns separate from runtime concerns.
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
