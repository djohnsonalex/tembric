# 0002 Public Repo Default

## Status

Accepted

## Date

2026-04-22

## Context

Tembric is intended to be developed in an open-source repository. The repo already contains strategy, technical, and design documents that guide implementation. Without an explicit rule, agents and contributors may treat those files inconsistently or add material that is not appropriate for a public codebase.

## Decision

Treat the repository as public by default.

Keep contributor-useful product, technical, design, and decision documents in the repo when they help the implementation stay aligned.

Do not commit:

- secrets or credentials
- internal-only operational details
- documents that are strategically useful but too sensitive for a public repository

If a document is valuable for internal thinking but not appropriate for the public repo, keep it outside the repo or publish a sanitized version instead.

## Consequences

- contributors and coding agents can rely on in-repo docs as public project context
- strategy and rationale remain visible to the open-source community when appropriate
- any future sensitive planning material needs a separate private home rather than being mixed into the public repo
