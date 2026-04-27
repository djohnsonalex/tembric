# Founder Memo v3

### Working thesis

Build the lightweight prompt control layer for builders shipping AI features - starting local.

A user records and versions prompts in a local studio, tests them through a real local endpoint, promotes a release when ready, and executes that release through a lightweight runtime. Their app calls one stable endpoint, while model and provider choices stay explicit in the prompt config and hidden from app code.

The first user is not an AI infra team. It is the solo founder, PM, designer, indie hacker, or semi-technical builder shipping AI features without wanting to assemble a full LLMOps stack.

This is no longer best framed as a hosted prompt SaaS for small teams, and it should not be led as a local-model platform, gateway, or broad LLMOps suite. The stronger framing is:

- a lightweight prompt system of record and execution runtime for apps
- a lightweight prompt control layer for builders shipping AI features
- record -> test -> promote -> execute
- version, test, and ship prompts with your own provider keys
- Git discipline for prompts, without the redeploy tax
- a local-first prompt studio for apps
- editable prompts for apps, with a deployable runtime
- keep prompts out of your codebase without buying an LLMOps tooling stack

---

### Problem

Small app teams and solo builders are increasingly shipping AI features, but prompt work is still awkward:

- prompts live in code, docs, notes, or random chats
- changing prompts often means editing app code or redeploying
- model and provider switching is messy
- non-engineers cannot safely own prompt iteration
- existing tools often assume heavier infra, more collaboration, or more process than these users actually need

This is especially true for people building with tools like Cursor, Claude Code, Lovable, Replit, Supabase, Vercel, and similar lightweight stacks.

The pain in one sentence:

**"I want prompts out of my codebase, editable and testable in one place, and callable through a stable endpoint - without building my own prompt infrastructure."**

---

### Insight

The opportunity is still not "prompt management" in the abstract.

The opportunity is giving app builders the simplest possible way to treat prompts as durable app infrastructure: record them, test them, publish them, run them through a stable endpoint, and roll back when needed.

More plainly:

**version, test, and ship prompts for apps, starting local and deployable when needed**

The primitives are already validated elsewhere:

- prompt versioning
- playgrounds
- deployment and invocation
- provider adapters
- stable runtime APIs

The opening is not a new primitive. It is a different product shape:

- much simpler UX
- local-first workflow
- OSS-friendly architecture
- bring-your-own-keys economics
- app-builder framing instead of infra framing
- good copy-paste integration into lightweight stacks

The wedge is not technical novelty. It is simplification, packaging, and sequencing.

---

### Why this direction is stronger

This direction fits the real first user better:

- solo founders
- indie hackers
- 1-2 person product teams
- PMs, designers, and semi-technical builders
- people comfortable with local tools and basic deployment
- people who want prompts out of code, but do not need team collaboration on day one

It also removes major early burdens:

- no need to build hosted multi-user auth immediately
- no need to subsidize inference
- no need to run expensive cloud infrastructure
- easier to make the product genuinely useful as open source
- easier to earn trust from technical builders who want control

The product becomes less "collaborative SaaS for prompt ops" and more:

**a prompt system of record and deployable execution runtime for app builders**

Local-first is the workflow and trust model. It should not become the whole product category.

---

### ICP

#### Primary ICP

Technical solo founders, indie hackers, product engineers, and vibe coders shipping AI features into web or mobile apps.

Typical profile:

- solo builder or 1-2 person team, sometimes up to 5
- no dedicated AI engineer
- building with lightweight modern tooling
- wants one place to edit and version prompts
- wants direct provider keys without provider details leaking through app code
- wants a real endpoint during development
- does not want to buy a broad observability or evals platform yet

#### Secondary ICP

PMs, designers, operators, and domain experts who help edit, review, or test prompts for internal tools, prototypes, or early production AI features.

#### Later ICP

Small teams that want:

- shared editing
- approvals
- environments
- auditability
- role-based access
- collaboration workflows

Those are likely real needs, but they are expansion paths, not the wedge.

---

### Product

#### Product shape

The product has three layers.

**1. Local authoring layer**

A local desktop app or local-first tool where users can:

- create prompts
- define variables
- choose model and provider settings
- version prompts
- test in a playground
- publish locally

**2. Local runtime for development**

A local endpoint, such as localhost, that lets the user's app call a real runtime during development.

This matters because the product is not just a prompt editor. It is meant to power app behavior through an endpoint.

**3. Deployable runtime for production**

A lightweight runtime server the user can deploy on any host that supports containers, HTTP ingress, environment variables, and persistent storage:

- Railway
- Fly
- Render
- VPS
- AWS
- similar hosts

That runtime:

- serves published prompts
- handles execution
- uses the user's own provider keys
- exposes a stable API endpoint for the production app

#### Core workflow

- author prompts locally
- version and test them locally
- run them through a real local endpoint during app development
- deploy the runtime
- point the production app at the deployed endpoint

This gives the user one clean path from development to production.

---

### Source of truth

A key product decision:

**local project files should be the source of truth**

The product should not start with a hosted database as the canonical system of record.

That means:

- prompts live as project artifacts on disk
- deploy or publish pushes those prompts to the runtime
- the project is portable
- the project is backup-friendly
- the project is Git-friendly

This is stronger for OSS, stronger for trust, and more natural for the first user.

#### Important implementation note

Do not rely only on local SQLite as the long-term canonical format.

Better model:

- portable project files on disk as the real artifact
- SQLite optionally used as local cache, index, or app storage layer

That preserves portability while still allowing a fast local product experience.

---

### V1 scope

Ship only the minimum primitives needed to prove the job:

**Prompt objects**
- named prompts
- variables
- model and provider settings
- versions
- diffs
- fixtures
- release labels
- publish and rollback

**Playground**
- enter variables
- run prompt
- inspect outputs
- test against fixtures
- optionally compare 2-3 models

**Local runtime**
- stable local endpoint for development
- app can call a real prompt runtime during local build and test

**Deployable runtime**
- publish prompts to a lightweight server
- production app calls a stable endpoint
- promote local published state to a deployed runtime bundle
- roll back by returning a release label or deployed bundle to a known-good version
- routing stays basic and understandable: selected provider and model, local versus cloud, and maybe simple fallback later

**Copy-paste integrations**
- generic HTTP / fetch
- server-side JavaScript / TypeScript
- Python
- "paste this into Cursor / Claude Code / Codex"

That is enough to prove the core job.

#### Explicitly out of scope for V1

- full evals
- tracing
- large dataset testing
- enterprise governance
- advanced RBAC
- approval systems
- advanced agent workflows
- RAG platforms
- workflow canvases
- complex routing policy engines
- marketplace or prompt hub features
- broad AI workspace features
- broad observability
- auto-optimization
- "AI operating system" positioning
- real-time multiplayer collaboration

---

### Collaboration roadmap

Multiplayer does not need to exist on day one.

A likely progression:

**V1**
- single-player, local-first workflow only

**V1.5**
- basic technical collaboration through shared project files and Git

**V2**
- shared remote control plane with auth, project membership, sync, and roles

This sequencing is cleaner than forcing collaboration into the product before the single-player workflow is clearly valuable.

---

### Why now

There is a growing population of semi-technical builders shipping AI features, but the tooling landscape is fragmented across model providers, gateways, playgrounds, prompt registries, and heavier LLMOps platforms.

That fragmentation creates a real opening for a simpler product:

- one place to edit prompts
- one endpoint shape for the app
- one workflow from local development to production
- no need to adopt a full AI platform

The white space is not "nobody supports prompts."

The white space is:

**"nobody is aggressively simplifying prompt editing, testing, and deployment for solo and very small app builders as the main story."**

---

### Competition

The product will still run into existing categories:

- prompt management and observability tools
- prompt and eval workflow tools
- gateway products
- unified model routing products
- provider-native consoles and playgrounds

What these competitors prove:

- prompt versioning matters
- prompt testing matters
- deployment and invocation matter
- model abstraction matters
- runtime APIs matter

What they leave open:

- dramatically simpler UX
- local-first default
- OSS-native credibility
- builder-first packaging
- app-use-case framing rather than infra framing
- better fit for vibe-coded and lightweight app stacks

---

### Positioning

#### Bad positioning

- prompt management platform
- LLMOps for everyone
- AI gateway plus prompt registry
- model-agnostic prompt orchestration layer

These are too broad, too technical, and too close to existing categories.

#### Better positioning

- Local prompt studio for apps
- Edit and test prompts locally, deploy when ready
- Keep prompts out of your codebase
- A prompt backend you can run locally or host yourself
- One stable endpoint for your app's AI behavior

---

### Wedge

The narrow wedge is:

**a prompt release and execution layer for app builders who want prompt versioning, simple testing, direct provider keys, and a stable endpoint - without heavy setup or hosted lock-in**

This wedge is smaller and more concrete than "LLMOps for small teams," which is too broad and invites direct comparison with much larger platforms.

---

### Business model implication

This direction fits an OSS / free-first strategy well:

- open-source core
- local use is free
- users bring their own AI keys
- runtime is self-hostable
- paid layer can come later

Likely paid expansions later:

- hosted sync
- collaboration
- environments
- approvals
- analytics
- release checks
- logs and traces
- rollback safety
- team workflows

This makes the open-source story credible without forcing the company to pay inference costs.

---

### Product principles

**Fast to first value**

A solo builder should be able to download Tembric, run a short setup command, and get a real local workflow running without reading a long manual or assembling extra infrastructure.

**Faster than docs + copy / paste**

If editing a prompt here feels slower than editing a file or note, the product loses.

**Less intimidating than LLMOps tools**

The experience should feel closer to a local CMS for prompts than to configuring an AI infrastructure platform.

**App-first, not research-first**

Optimize for "this powers my feature" rather than "this is my experimentation lab."

**Stable endpoint**

The runtime has to feel trustworthy enough that users will wire production features to it.

**Portable by default**

Projects should be easy to move, back up, inspect, and version in Git.

**Great defaults**

Users should not need to understand routing theory, eval design, or platform architecture to get value.

---

### Bottom-line thesis

The company should no longer be framed primarily as:

**a hosted prompt backend for small app teams**

It should be framed as:

**a lightweight prompt system of record and execution runtime for app builders**

More plainly:

**version, test, and ship prompts for apps, starting local and deployable when needed**

That direction is more differentiated, more OSS-native, cheaper to operate, better matched to the real first user, and better sequenced for how the product can actually earn adoption. :contentReference[oaicite:0]{index=0}
