# Self-Hosting The Runtime

This guide covers the V1 deployable Tembric runtime.

The runtime is intentionally small:

- one Node.js HTTP service
- one persisted active bundle file
- direct provider keys from environment variables
- no database
- no hosted control plane

The production path is Docker-first and host-neutral. Host-specific guides are not required for V1; they should be added later only if they are tested and clearly helpful.

## Host Requirements

Use any host that can provide:

- Docker container execution
- an HTTP port exposed to your app
- runtime environment variables
- persistent disk or volume storage

The persistent disk is required because the remote runtime stores the active deployed bundle at `bundle.json`.

Railway, Render, Fly, and a VPS are plausible targets because they support containers and persistent storage, but the V1 product does not depend on step-by-step guides for any one host.

## Runtime Modes

Tembric has two runtime modes.

`project` mode is for local development. The runtime loads project files from disk and allows the studio to switch the active local project.

`bundle` mode is for deployed runtimes. The runtime loads a persisted bundle from disk, accepts token-protected bundle deploys, and disables local studio-only endpoints.

The Docker image defaults to:

```txt
TEMBRIC_RUNTIME_MODE=bundle
TEMBRIC_RUNTIME_DATA_DIR=/data
HOST=0.0.0.0
PORT=3000
```

In bundle mode, a fresh runtime may start with no active bundle. `GET /health` still works, and `/internal/deploy` can receive the first bundle. Public prompt execution returns `NO_ACTIVE_BUNDLE` until a bundle is deployed.

## Environment Variables

Required for remote deploys:

```txt
TEMBRIC_DEPLOY_TOKEN=use_a_long_random_secret
```

Recommended for internet-facing prompt execution:

```txt
TEMBRIC_EXECUTION_TOKEN=use_a_different_long_random_secret
```

Required for prompts that use each direct provider:

```txt
OPENAI_API_KEY=your_openai_key
ANTHROPIC_API_KEY=your_anthropic_key
GOOGLE_API_KEY=your_google_key
XAI_API_KEY=your_xai_key
```

Runtime configuration:

```txt
HOST=0.0.0.0
PORT=3000
TEMBRIC_RUNTIME_MODE=bundle
TEMBRIC_RUNTIME_DATA_DIR=/data
```

Optional bundle path override:

```txt
TEMBRIC_BUNDLE_PATH=/data/bundle.json
```

Use host-managed secrets for these values. Do not bake provider keys or deploy tokens into the Docker image.

Set only the provider keys your deployed prompts need. Runtime bundles never include provider secrets.

## Build And Run With Docker

Build the image from the repo root:

```sh
docker build -t tembric-runtime .
```

Create a persistent Docker volume:

```sh
docker volume create tembric-runtime-data
```

Run the runtime:

```sh
docker run --rm \
  --name tembric-runtime \
  -p 3000:3000 \
  -v tembric-runtime-data:/data \
  -e TEMBRIC_DEPLOY_TOKEN=replace_with_a_long_random_secret \
  -e TEMBRIC_EXECUTION_TOKEN=replace_with_a_different_long_random_secret \
  -e OPENAI_API_KEY=replace_with_your_openai_key \
  -e ANTHROPIC_API_KEY=replace_with_your_anthropic_key \
  -e GOOGLE_API_KEY=replace_with_your_google_key \
  -e XAI_API_KEY=replace_with_your_xai_key \
  tembric-runtime
```

On Windows PowerShell:

```powershell
docker run --rm `
  --name tembric-runtime `
  -p 3000:3000 `
  -v tembric-runtime-data:/data `
  -e TEMBRIC_DEPLOY_TOKEN=replace_with_a_long_random_secret `
  -e TEMBRIC_EXECUTION_TOKEN=replace_with_a_different_long_random_secret `
  -e OPENAI_API_KEY=replace_with_your_openai_key `
  -e ANTHROPIC_API_KEY=replace_with_your_anthropic_key `
  -e GOOGLE_API_KEY=replace_with_your_google_key `
  -e XAI_API_KEY=replace_with_your_xai_key `
  tembric-runtime
```

Verify health:

```sh
curl http://127.0.0.1:3000/health
```

Expected response:

```json
{
  "ok": true
}
```

Check deploy status before the first bundle is deployed:

```sh
curl \
  -H "Authorization: Bearer replace_with_a_long_random_secret" \
  http://127.0.0.1:3000/internal/deploy/status
```

Expected shape:

```json
{
  "ok": true,
  "active_source": "none",
  "project_root": null,
  "bundle_path": "/data/bundle.json",
  "bundle": null
}
```

## Deploy A Bundle From The Studio

1. Run the local studio with a project open.
2. Open `Release & runtime`.
3. Set the remote runtime URL, for example `https://your-runtime.example.com`.
4. Enter the same value configured as `TEMBRIC_DEPLOY_TOKEN` on the remote host.
5. Deploy the bundle.
6. Check remote status.

The studio builds a runtime bundle from local project files and sends it to:

```txt
POST /internal/deploy
Authorization: Bearer <TEMBRIC_DEPLOY_TOKEN>
```

The remote runtime validates the bundle, writes it to `bundle.json`, and activates it in memory.

## Persistence Model

The runtime persists only the active deployed bundle:

```txt
/data/bundle.json
```

This file excludes provider secrets. Provider keys stay in the remote host's environment variables.

If the container restarts with the same persistent volume attached, the runtime loads `bundle.json` on startup and serves that bundle.

If the persistent volume is missing or empty, the runtime starts with no active bundle.

## Rollback Model

Rollback remains local-project-driven in V1:

1. In the studio, publish an earlier version for the prompt.
2. Deploy a new bundle to the remote runtime.
3. The remote runtime replaces the active bundle.

The remote runtime does not keep bundle history in V1.

## Security Notes

`/internal/deploy` and `/internal/deploy/status` require `TEMBRIC_DEPLOY_TOKEN`.

If `TEMBRIC_EXECUTION_TOKEN` is set, `POST /v1/prompts/:slug/run` requires:

```txt
Authorization: Bearer <TEMBRIC_EXECUTION_TOKEN>
```

Set this token for internet-facing runtimes unless the runtime is already protected by a private network, app server, or gateway/access-control layer. Do not expose the execution token in browser or mobile clients.

In bundle mode, local studio-only endpoints are disabled:

- `POST /internal/run-version`
- `POST /internal/runtime/project`

The execution token is a simple runtime guard, not app-user authentication. For internet-facing deployments, prefer calling Tembric from your app server or put the runtime behind a private network, gateway, or app-layer access control.

## Production Constraints

For V1, keep the remote runtime simple:

- run one runtime instance per active persistent bundle
- attach one persistent volume
- avoid multi-instance scaling unless bundle storage and deployment behavior are deliberately revisited
- set provider keys and deploy token as host secrets

This keeps the deployment model aligned with the V1 goal: a lightweight prompt execution runtime that a builder can self-host without adopting a database or hosted control plane.
