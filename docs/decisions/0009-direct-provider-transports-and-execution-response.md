# 0009 Direct Provider Transports And Execution Response

## Status

Accepted

## Date

2026-04-27

## Context

Tembric's V1 provider layer already had an internal capability planner, but only the OpenAI transport adapter could execute real provider requests. Adding Anthropic, Google Gemini, and xAI required deciding whether Tembric should adopt OpenAI's request shape as the common internal contract or keep a provider-neutral Tembric execution contract and translate per adapter.

The runtime response also previously treated provider token usage as always present numeric data. That is too strong for direct multi-provider support because usage fields are provider-reported, not measured by Tembric, and providers may omit or count token categories differently.

## Decision

Keep Tembric's internal execution contract provider-neutral. Provider adapters translate that contract into native direct provider APIs:

- OpenAI: Responses API
- Anthropic: Messages API, with forced tool use used internally for structured output
- Google: Gemini `generateContent`
- xAI: xAI Responses API

This does not make tools, agents, streaming, multimodal input, web search, files, or provider-specific advanced controls part of V1. Anthropic tool use is only an adapter mechanism for returning structured JSON.

For model capability handling:

- known unsupported model parameters remain blocked before provider execution
- unknown text-only models are allowed with warnings
- unknown structured-output models are blocked for published execution
- playground structured-output fallbacks may still use best-effort JSON where appropriate

For runtime responses:

- provider usage fields are nullable because usage is provider-reported best-effort telemetry
- public prompt execution may include `warnings` for non-blocking capability issues

Example:

```json
{
  "usage": {
    "input_tokens": null,
    "output_tokens": null,
    "total_tokens": null
  },
  "warnings": [
    {
      "code": "UNKNOWN_MODEL",
      "message": "Provider \"xai\" model \"grok-new-preview\" is not in Tembric's capability registry."
    }
  ]
}
```

## Consequences

Tembric's public promise remains one stable runtime endpoint, not identical provider behavior or an OpenAI-shaped gateway.

Adapters absorb provider-specific request and response details. The capability planner remains the place to decide what is allowed, warned, transformed, or blocked before transport execution.

Docs and UI should describe usage as provider-reported telemetry, not billing-grade accounting.

Provider support should not be claimed as verified until optional live smoke tests pass against real provider APIs for both text and structured-output prompts.
