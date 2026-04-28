import {
  AnthropicAdapter,
  GoogleAdapter,
  OpenAIAdapter,
  XaiAdapter
} from "../packages/providers/dist/index.js";

const providers = [
  {
    name: "openai",
    keyEnv: "OPENAI_API_KEY",
    model: process.env.OPENAI_SMOKE_MODEL ?? "gpt-4.1-mini",
    adapter: () => new OpenAIAdapter()
  },
  {
    name: "anthropic",
    keyEnv: "ANTHROPIC_API_KEY",
    model: process.env.ANTHROPIC_SMOKE_MODEL ?? "claude-sonnet-4-20250514",
    adapter: () => new AnthropicAdapter()
  },
  {
    name: "google",
    keyEnv: "GOOGLE_API_KEY",
    model: process.env.GOOGLE_SMOKE_MODEL ?? "gemini-2.5-flash",
    adapter: () => new GoogleAdapter()
  },
  {
    name: "xai",
    keyEnv: "XAI_API_KEY",
    model: process.env.XAI_SMOKE_MODEL ?? "grok-4",
    adapter: () => new XaiAdapter()
  }
];

const structuredSchema = {
  type: "object",
  properties: {
    category: {
      type: "string",
      enum: ["billing", "technical", "general"]
    },
    priority: {
      type: "string",
      enum: ["low", "medium", "high"]
    }
  },
  required: ["category", "priority"],
  additionalProperties: false
};

async function runProviderSmoke(provider) {
  if (!process.env[provider.keyEnv]) {
    console.log(`Skipping ${provider.name}: ${provider.keyEnv} is not configured.`);
    return;
  }

  const adapter = provider.adapter();

  console.log(`\n${provider.name} text smoke (${provider.model})`);
  const textResult = await adapter.execute({
    promptSlug: `${provider.name}-text-smoke`,
    systemPrompt: "You are a concise product analyst.",
    userPrompt: "Summarize this feedback in one sentence: Users are confused by onboarding.",
    model: provider.model,
    maxTokens: 300,
    responseFormat: {
      type: "text"
    }
  });
  console.log(JSON.stringify({
    output: textResult.output,
    usage: textResult.usage
  }, null, 2));

  if (textResult.output.kind !== "text" || textResult.output.text.trim().length === 0) {
    throw new Error(`${provider.name} text smoke did not return text output.`);
  }

  console.log(`\n${provider.name} structured smoke (${provider.model})`);
  const structuredResult = await adapter.execute({
    promptSlug: `${provider.name}-structured-smoke`,
    systemPrompt: "You classify customer support tickets.",
    userPrompt: "Classify this ticket: Customer says they were double charged and needs a refund.",
    model: provider.model,
    maxTokens: 400,
    responseFormat: {
      type: "json_schema",
      schema: structuredSchema
    }
  });
  console.log(JSON.stringify({
    output: structuredResult.output,
    usage: structuredResult.usage
  }, null, 2));

  if (structuredResult.output.kind !== "json") {
    throw new Error(`${provider.name} structured smoke did not return JSON output.`);
  }

  const json = structuredResult.output.json;

  if (
    typeof json !== "object"
    || json === null
    || Array.isArray(json)
    || typeof json.category !== "string"
    || typeof json.priority !== "string"
  ) {
    throw new Error(`${provider.name} structured smoke returned an unexpected JSON shape.`);
  }
}

async function main() {
  console.log("Running optional direct-provider live smokes.");

  for (const provider of providers) {
    await runProviderSmoke(provider);
  }

  console.log("\nProvider smoke tests completed.");
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Provider smoke tests failed: ${message}`);
  process.exitCode = 1;
});
