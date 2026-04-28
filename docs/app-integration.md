# App Integration

Tembric exposes one public prompt execution endpoint:

```txt
POST /v1/prompts/:slug/run
```

The same endpoint shape is used locally and remotely.

Local example:

```txt
http://127.0.0.1:3000/v1/prompts/summarize-feedback/run
```

Remote example:

```txt
https://your-runtime.example.com/v1/prompts/summarize-feedback/run
```

Request body:

```json
{
  "variables": {
    "feedback_text": "Users are confused by onboarding."
  }
}
```

Response shape:

```json
{
  "prompt": {
    "slug": "summarize-feedback",
    "version": 1
  },
  "provider": "openai",
  "model": "gpt-5-mini",
  "output": {
    "text": "Users are confused by the onboarding flow."
  },
  "usage": {
    "input_tokens": 120,
    "output_tokens": 24,
    "total_tokens": 144
  },
  "latency_ms": 812
}
```

`usage` is provider-reported, best-effort telemetry. If a provider does not return a reliable value, Tembric returns `null` for that field instead of `0`.

The response may include non-blocking warnings, usually for capability-planner issues that did not prevent text-only execution:

```json
{
  "warnings": [
    {
      "code": "UNKNOWN_MODEL",
      "message": "Provider \"xai\" model \"grok-new-preview\" is not in Tembric's capability registry."
    }
  ]
}
```

These examples are intentionally raw. V1 does not include a JavaScript SDK; apps should call the stable HTTP endpoint directly.

## Security Note

If the runtime has `TEMBRIC_EXECUTION_TOKEN` set, include:

```txt
Authorization: Bearer <TEMBRIC_EXECUTION_TOKEN>
```

This is a runtime guard, not app-user authentication. For production, prefer calling Tembric from a server-side route, worker, function, or private network boundary instead of directly from an untrusted browser or mobile client. Do not expose the execution token in browser or mobile apps.

## curl

```sh
curl -X POST "http://127.0.0.1:3000/v1/prompts/summarize-feedback/run" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TEMBRIC_EXECUTION_TOKEN" \
  -d '{
    "variables": {
      "feedback_text": "Users are confused by onboarding."
    }
  }'
```

## JavaScript / TypeScript Fetch

Use this from server-side JavaScript or TypeScript, such as a Node server, Next.js route handler, server action, worker, or function.

```ts
const tembricBaseUrl = process.env.TEMBRIC_RUNTIME_URL ?? "http://127.0.0.1:3000";
const tembricExecutionToken = process.env.TEMBRIC_EXECUTION_TOKEN;

const response = await fetch(`${tembricBaseUrl}/v1/prompts/summarize-feedback/run`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    ...(tembricExecutionToken ? { Authorization: `Bearer ${tembricExecutionToken}` } : {})
  },
  body: JSON.stringify({
    variables: {
      feedback_text: "Users are confused by onboarding."
    }
  })
});

if (!response.ok) {
  const errorBody = await response.json().catch(() => null);
  throw new Error(errorBody?.error?.message ?? `Tembric request failed with ${response.status}`);
}

const result = await response.json();

console.log(result.output.text);
```

## Python With requests

```py
import os
import requests

tembric_base_url = os.environ.get("TEMBRIC_RUNTIME_URL", "http://127.0.0.1:3000")
tembric_execution_token = os.environ.get("TEMBRIC_EXECUTION_TOKEN")
headers = {"Content-Type": "application/json"}

if tembric_execution_token:
    headers["Authorization"] = f"Bearer {tembric_execution_token}"

response = requests.post(
    f"{tembric_base_url}/v1/prompts/summarize-feedback/run",
    headers=headers,
    json={
        "variables": {
            "feedback_text": "Users are confused by onboarding."
        }
    },
    timeout=60,
)

if not response.ok:
    try:
        message = response.json().get("error", {}).get("message")
    except ValueError:
        message = None
    raise RuntimeError(message or f"Tembric request failed with {response.status_code}")

result = response.json()

print(result["output"]["text"])
```

## Python Without Dependencies

```py
import json
import os
import urllib.error
import urllib.request

tembric_base_url = os.environ.get("TEMBRIC_RUNTIME_URL", "http://127.0.0.1:3000")
tembric_execution_token = os.environ.get("TEMBRIC_EXECUTION_TOKEN")
payload = json.dumps({
    "variables": {
        "feedback_text": "Users are confused by onboarding."
    }
}).encode("utf-8")
headers = {"Content-Type": "application/json"}

if tembric_execution_token:
    headers["Authorization"] = f"Bearer {tembric_execution_token}"

request = urllib.request.Request(
    f"{tembric_base_url}/v1/prompts/summarize-feedback/run",
    data=payload,
    headers=headers,
    method="POST",
)

try:
    with urllib.request.urlopen(request, timeout=60) as response:
        result = json.loads(response.read().decode("utf-8"))
except urllib.error.HTTPError as error:
    body = error.read().decode("utf-8")
    try:
        message = json.loads(body).get("error", {}).get("message")
    except json.JSONDecodeError:
        message = None
    raise RuntimeError(message or f"Tembric request failed with {error.code}") from error

print(result["output"]["text"])
```

## Error Shape

Runtime errors use a simple JSON shape:

```json
{
  "error": {
    "code": "INVALID_VARIABLES",
    "message": "Prompt variables are invalid. / must have required property 'feedback_text'"
  }
}
```

Common codes include:

- `NO_ACTIVE_BUNDLE`
- `PROMPT_NOT_FOUND`
- `UNAUTHORIZED_EXECUTION`
- `INVALID_VARIABLES`
- `PROVIDER_CONFIGURATION_ERROR`
- `PROVIDER_EXECUTION_ERROR`
