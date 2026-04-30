# Studio UX Refinements

Date: 2026-04-30
Status: Proposed
Owners: TBD
Audience: Implementing engineer or agent, founder review

This spec captures the V1 studio UX refinements agreed during the 2026-04-30 review of the current Tembric studio screenshots. It is intended to function as a PRD that a coding agent can implement without needing to re-derive context from chat history.

It is scoped to the local studio (`apps/studio`), with small supporting changes in `apps/studio-server` and `examples/`. It does not change runtime behavior, the on-disk project format, or the public runtime API.

---

## 1. Context

The studio now ships the core authoring → publish → deploy loop. The on-disk model and runtime semantics are correct, but the UX has drifted from the V1 thesis in `docs/founder-memo.md` and the design direction in `docs/v1-design-system.md`:

- A right-hand "Context" rail repeats main-canvas state on every screen.
- Onboarding leads with "Create your first prompt project" and buries the fastest path (`Open starter project`).
- "No project open" appears as a red error banner on Workspace, Editor, and Release pages, which makes the app feel broken before any project exists.
- The Release & runtime screen surfaces five operator-flavored cards simultaneously.
- The three-state release model (saved / live locally / deployed) is correct in data (`apps/studio/src/types.ts:117-127`) but is not consistently surfaced in the UI.
- The current `examples/starter-project/` is documented as a contract fixture, not a user-facing demo, and is currently doubling as both.

The audience is technical solo founders, indie hackers, and product engineers (per founder memo). They know `system prompt`, `temperature`, and `publish`. The work here is not term-dumbing; it is reducing friction, removing empty/error noise, and surfacing the release model.

---

## 2. Goals

1. New user with `OPENAI_API_KEY` already set can author and run a prompt against the local runtime in under 60 seconds.
2. The three-state release model (Saved / Live locally / Deployed) is visible on every screen where it is meaningful.
3. Local runtime and remote deploy get equal, simpler billing on the Deploy screen.
4. "No project open" is never presented as an error.
5. Information architecture and verb language match `record → test → promote → execute` from the founder memo.

## 3. Non-goals (V1)

- Desktop packaging (Tauri/Electron). Studio remains a local Vite web app.
- Hosted control plane, sync, or collaboration.
- Tooltips that explain basic LLM terms.
- Multi-environment release labels beyond `production`.
- Studio-managed provider key storage. V1 keeps provider keys in environment variables only (consistent with `docs/current-state.md`). Inline UX must respect that constraint.

---

## 4. Mental model

### 4.1 Three release states

Treat these three states as canonical product nouns. Use the same labels everywhere.

- **Saved** — an immutable `prompts/<slug>/versions/v{N}.json` exists on disk. Playground can run any saved version through the studio's internal endpoint. The public runtime endpoint will not.
- **Live (local)** — `prompts/<slug>/release.json.published_version` points at this version. The local runtime serves it on `POST /v1/prompts/:slug/run`. This is what an app calling `127.0.0.1:3000` receives.
- **Deployed** — included in the validated bundle currently active on the remote runtime (`bundle.json`).

The studio already computes `latest_version`, `local_published_version`, and `remote_active_version` for every prompt and exposes a `state` discriminator in `ReleasePromptState`. This spec does not add new computed state; it standardizes how that state is rendered.

### 4.2 Verbs

- **Save** — write the next immutable version. Does not change what callers hit.
- **Publish** — set `release.json.published_version` to a saved version. Affects local runtime serving immediately.
- **Deploy** — push a validated bundle of currently-published versions to the remote runtime.

"Save and publish" remains supported as a one-shot, but its copy and surrounding affordances must make clear that publish goes live locally only, and Deploy is a separate step required for production.

---

## 5. Information architecture

### 5.1 Sidebar

Replace today's four-item sidebar with:

- **Project switcher** at top — shows current project name with a dropdown to switch, create, or open. Removes the need for a dedicated "Project home" destination.
- **Prompts** — workspace + editor merged into one screen (see §7.2).
- **Deploy** — rename of "Release & runtime" (see §7.3).
- **Settings**.
- **Status footer** pinned at the bottom of the sidebar with two pills: runtime health (Healthy / Down) and bundle sync (Synced / Out of date).

### 5.2 Removed

- The right-hand "Context" rail (`apps/studio/src/ui/context-rail.tsx`) is removed for V1. Any unique status it surfaces is moved into the sidebar status footer or the relevant screen header.
- The standalone "Project home" screen is removed; its create/open functionality moves into the Welcome screen (§7.1) and the project switcher.

---

## 6. Cross-cutting concerns

### 6.1 Where-does-this-go status chip

A compact status chip appears in the prompt editor header and in each row of the prompt list. It renders the same three-state truth from `ReleasePromptState`:

- `Saved v{latest}` (always shown)
- `Local v{published}` with state color (green if `latest === published`, amber if behind)
- `Remote v{deployed}` (only shown if a remote runtime is configured), with state color (green if matches local published, amber if behind, red if remote is unknown/unreachable)

The chip is the canonical visualization of `ReleasePromptState.state` and must use the same status colors defined in `docs/v1-design-system.md` (success / warning / danger / info soft tints).

### 6.2 Empty states

Replace every "No project open" red banner with a friendly inline empty state in the main canvas. Each empty state has:

- A single short sentence explaining why the page is empty.
- One primary CTA pointing at the action that resolves the empty state ("Open or create a project").
- No status-color (red/amber) chrome; use neutral surface tokens.

The Welcome screen (§7.1) is the only place a user can land when no project is open. Sidebar entries `Prompts`, `Deploy`, `Settings` are disabled (greyed, non-clickable) until a project is opened.

### 6.3 Provider key configuration UX

V1 keeps provider keys in env vars only. The UX change is making the missing-key path discoverable from the screen where it is felt, not only from Settings:

- In the editor's Model panel, when the selected provider's key is missing, show an inline note under the provider picker: "ANTHROPIC_API_KEY is not set. Add it to `.env` at the repo root and restart the runtime."
- Make the env var name copyable. Show the resolved `.env` path (already known to studio-server).
- Settings remains the audit surface, listing all providers and their current configured/missing state with the same copy.

No studio-managed key storage. No "paste your key here" input.

### 6.4 Naming alignment

Adopt the verb model from §4.2 wherever the studio currently says something different:

- Prompt editor primary actions: `Save version`, `Save and publish`, `Run in playground` (no change required, already correct).
- Versions list action: `Publish` (existing version) and `Roll back` (existing version).
- Deploy screen primary action: `Deploy bundle`.
- Status copy uses Saved / Live (local) / Deployed exclusively. Avoid "active bundle", "release state", "production label" in user-facing copy.

---

## 7. Screen specs

### 7.1 Welcome screen

Replaces today's "Create your first prompt project" page. This is the only page that can be visited when no project is open.

Goal: Get a new user from launching the studio to a running prompt within 60 seconds.

Layout (single column, centered):

- Tagline: "Tembric — Local prompt studio for solo builders. Author prompts as files. Run them locally. Ship to prod with Docker."
- Three equal-weight cards:
  1. **Try the demo** — opens the welcome demo project (§9.1) with the runtime already pointing at it. Lands the user on the Prompts screen with one prompt selected and the playground open. Primary CTA on this card.
  2. **New project** — single-step creation. One field: project name. Folder path is shown as a live preview (`{default_projects_directory}/{slug-from-name}`). An "Advanced" disclosure exposes folder picker and project ID override. Replaces the four-field form on today's Project home.
  3. **Open existing** — folder picker only.
- Provider keys strip below the cards: each provider listed with `Configured` or `Missing` chip, plus the env var name. Same data as Settings, presented compactly.

Acceptance criteria:

- Clicking "Try the demo" results in the Prompts screen with the demo's first prompt loaded and the playground populated with default variable values, in a single navigation step.
- "New project" requires only a name to succeed for the default case.
- The Welcome screen is the only route reachable when `current_project_root === null`.

Files affected:

- New screen component, e.g. `apps/studio/src/ui/welcome-view.tsx`.
- `apps/studio/src/ui/App.tsx` routing — gate non-Welcome routes on a project being open.
- `apps/studio-server` may need an endpoint to copy/open the demo project on first use without mutating the source fixture.

### 7.2 Prompts screen (workspace + editor merged)

Replaces today's separate Workspace and Prompt Editor pages.

Goal: Make `edit → run → tweak → publish` happen on one screen.

Layout (three panes):

- **Left pane** — Prompt list. Each row shows prompt name, slug (mono), and the §6.1 status chip. Includes `+ New prompt` at the bottom.
- **Center pane** — Editor. From top to bottom: Metadata (Name, Slug), Model panel (Provider, Model, Temperature, Max tokens — same fields as today), System prompt, User template, Variables (using the existing variable builder, promoted to peer status with the templates), Output schema (collapsed by default; expanded when set).
- **Right pane** — Playground. Variables form (schema-derived), Run button, Output area, last-call latency, the prompt's local endpoint as a copyable line.

Header:

- Prompt name as the screen title.
- §6.1 status chip immediately to the right of the title.
- Action group (right-aligned): `Run in playground` (secondary), `Save version` (secondary), `Save and publish` (primary).

Interactions:

- Selecting a prompt loads its draft into the editor and the playground state.
- Edits are draft-only until Save. Existing dirty-state protection is retained (per `docs/current-state.md`).
- Variables panel and playground variables are a single source of truth. Adding a `{{var}}` to the user template adds it to the variables schema (existing behavior); the playground reads from the variables schema.
- Output schema panel is collapsed by default. The collapse state persists per prompt.

Acceptance criteria:

- One screen exposes editor + playground simultaneously, no modal or page transition required to test a draft.
- §6.1 chip is visible at all times while editing.
- The `Save and publish` button keeps existing semantics; only copy and surrounding chip placement change.

Files affected:

- `apps/studio/src/ui/App.tsx` — collapse Workspace + Editor routes into one.
- `apps/studio/src/ui/editor-view.tsx`, `apps/studio/src/ui/playground-view.tsx` — restructure into a three-pane container.

### 7.3 Deploy screen (was "Release & runtime")

Replaces today's five-card layout with two cards.

Layout:

- **Local runtime** card:
  - URL: `http://127.0.0.1:3000` (or runtime URL from status).
  - Health pill (`Healthy` / `Down`) and Bundle pill (`Synced` / `Out of date`).
  - One generic call snippet (curl or fetch) with a slug placeholder and a copy button.
  - Status reflects the §6.1 model aggregated across prompts (e.g. "All prompts live locally", "2 prompts have unpublished saves").
- **Remote runtime (Docker)** card:
  - One-time configuration: URL field, Deploy token field, "Remember on this device" checkbox (existing behavior).
  - Primary action: `Deploy bundle`.
  - After config: Bundle status (`Up to date` / `Out of date`), last deploy timestamp, last checked timestamp.
  - One short helper line: "Works with Railway, Render, Fly, or any Docker host running tembric-runtime."

Removed from this screen:

- Standalone "Prompt release state" card (its information is replaced by aggregate status on the Local card and the per-prompt §6.1 chips on the Prompts screen).
- "Local endpoint" card duplicating the Local runtime URL.
- The internals-flavored "active_source: project|bundle|none" surface in user copy. Internal state is still computed by studio-server but is not user-facing.

Acceptance criteria:

- A user with a healthy local runtime and no remote configured sees a clear "you're already serving locally" affirmation, plus a clearly secondary remote setup card.
- A user with remote configured sees two parallel status panels, both showing the same `Up to date` / `Out of date` model.
- No red banners when remote is unconfigured.

Files affected:

- `apps/studio/src/ui/runtime-view.tsx` — restructure into two cards.
- `apps/studio/src/ui/release-state.tsx` — keep the existing helper, used by §6.1 chip.

### 7.4 Settings

Goal: Reduce Settings to two purposes — project metadata and provider key audit.

Layout:

- **Project** card — Name, ID, Root path, Default runtime URL. Editable where appropriate (existing behavior).
- **Provider keys** card — One row per provider showing env var name and `Configured` / `Missing` chip. Each row has a "How to set" disclosure with the exact line to add to `.env` and the resolved `.env` path.

Acceptance criteria:

- Settings does not contain any UI for typing in a provider key value (V1 constraint).
- Settings is reachable only when a project is open (gated by §6.2).

---

## 8. Content and fixtures

### 8.1 Welcome demo project (new)

Add a new fixture at `examples/demo-project/`. It is distinct from the contract fixture so the contract fixture can stay minimal and stable.

Requirements:

- One prompt only. Suggested: `tag-feedback` — text input → structured output `{ category, sentiment }`. Demonstrates variables and output schema in one example without being so ambitious that it breaks on small models.
- `gpt-5-mini` as the model. Reason: it is the only provider currently smoke-verified in `docs/current-state.md`.
- A user-facing `README.md` written for a first-run user (not for repo contributors). Explains what the prompt does, where it lives on disk, and how to call it.
- `tembric.config.json` with `project_name: "Tembric Demo"`, project ID `tembric-demo`.

The Welcome screen's `Try the demo` action copies (or opens) this project under the user's default project directory, so the source fixture remains pristine.

### 8.2 Starter project cleanup

Modify `examples/starter-project/` to keep its role as a contract fixture only:

- Delete `examples/starter-project/prompts/new-prompt/` — it is the default scaffold left behind by an earlier studio session and serves no purpose in a fixture.
- Keep `summarize-feedback` and `classify-ticket`.
- Update `examples/starter-project/README.md` to add one line clarifying that for a runnable demo, users should use `examples/demo-project/`.

---

## 9. Bug fixes bundled with this work

### 9.1 Escaped newlines in starter fixtures

`examples/starter-project/prompts/summarize-feedback/versions/v1.json` and `examples/starter-project/prompts/classify-ticket/versions/v1.json` both store double-escaped newlines in `user_template` (`\\n\\n`), which decode to literal `\n\n` text rather than actual line breaks. The placeholder `new-prompt/versions/v1.json` stores `\n\n` correctly.

Fix: replace `\\n\\n` with `\n\n` in both starter fixture version files. Confirm with a runtime smoke that the rendered prompt contains real line breaks.

---

## 10. Out of scope (deferred)

The following are intentionally not part of this work and should not be added by the implementer without a separate decision:

- A studio-managed local secret store for provider keys.
- Hosted multi-user collaboration, auth, or sync.
- Multiple release labels beyond `production`.
- Per-prompt environment matrices.
- Auto-deploy on publish.
- Live-reload of prompt files from disk into the studio (file watchers).
- Tooltips for basic LLM terminology.
- Visual changes outside the studio (runtime, providers, project-spec packages).

---

## 11. Open questions

These should be resolved before implementation begins:

1. Should the Welcome screen's `Try the demo` action **copy** the demo into the default projects directory (so the user can edit it freely without polluting the repo) or **open in place** from `examples/demo-project/`? Copy is cleaner for an OSS install context; open-in-place is simpler in dev. Default recommendation: copy.
2. Should the §6.1 status chip render the Remote state when no remote runtime URL is configured? Default recommendation: omit Remote until configured to keep the chip compact in the local-only happy path.
3. Should the project switcher remember recent projects across sessions? Default recommendation: yes, store last 5 in local browser state, no project files touched.
4. Naming of the Deploy primary verb when bundle is already up to date — `Deploy bundle` (always available) vs `Re-deploy` (when up to date). Default recommendation: always `Deploy bundle`, with the `Up to date` pill providing the no-op-needed signal.

---

## 12. Acceptance summary

Implementation is done when all of the following are true:

- Welcome screen is the only reachable route when no project is open. Other sidebar items are disabled.
- "Try the demo" lands a new user on the Prompts screen with a runnable prompt in fewer than 5 clicks from a fresh studio start.
- The Prompts screen shows editor + playground + prompt list on one screen, with the §6.1 status chip in the header.
- The Deploy screen has exactly two cards (Local, Remote) and no red banners when remote is unconfigured.
- The right-hand Context rail is no longer rendered in any screen.
- "No project open" is never displayed as an error banner.
- `examples/demo-project/` exists, has one runnable prompt, and is the target of the Welcome screen's demo action.
- `examples/starter-project/` no longer contains `new-prompt/`, and its two remaining version files use real newlines.
- All existing tests continue to pass: `pnpm typecheck`, `pnpm test`, `pnpm build`.
- Manual smoke: `pnpm studio:dev` followed by Welcome → Try the demo → Run in playground returns a successful response with a configured `OPENAI_API_KEY`.

---

## 13. References

- `docs/founder-memo.md` — product thesis, ICP, V1 boundary.
- `docs/v1-tech-implementation-spec.md` — on-disk format, runtime API, versioning model.
- `docs/v1-design-system.md` — visual direction, color tokens, typography, spacing.
- `docs/current-state.md` — current implementation status; update this after the work lands.
- `apps/studio/src/types.ts` — `ReleasePromptState`, `ReleaseStateKind`, `PromptDraft`.
- `apps/studio/src/ui/App.tsx` — current routing and screen composition.
- `apps/studio/src/ui/editor-view.tsx`, `playground-view.tsx`, `runtime-view.tsx`, `context-rail.tsx`, `release-state.tsx` — primary UI surfaces touched by this work.
- `examples/starter-project/` — contract fixture; constrained changes only (see §8.2 and §9.1).
