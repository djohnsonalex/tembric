import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, describe, expect, it } from "vitest";

import { createProviderRegistry, type ProviderAdapter } from "@tembric/providers";
import { buildRuntimeBundle, loadProject } from "@tembric/project-spec";
import { createApp } from "../src/app.js";

const fakeProvider: ProviderAdapter = {
  provider: "openai",
  async execute(input) {
    if (input.responseFormat.type !== "text") {
      return {
        output: {
          kind: "json",
          json: {
            category: "billing",
            priority: "high"
          }
        },
        provider: "openai",
        model: input.model,
        usage: {
          inputTokens: 120,
          outputTokens: 24,
          totalTokens: 144
        },
        raw: null
      };
    }

    return {
      output: {
        kind: "text",
        text: "Users are confused by the onboarding flow."
      },
      provider: "openai",
      model: input.model,
      usage: {
        inputTokens: 120,
        outputTokens: 24,
        totalTokens: 144
      },
      raw: null
    };
  }
};

const starterProjectRoot = fileURLToPath(new URL("../../../examples/starter-project", import.meta.url));
const defaultTestBundlePath = path.join(tmpdir(), `tembric-runtime-test-default-${process.pid}.json`);
const app = createApp({
  projectRoot: starterProjectRoot,
  bundlePath: defaultTestBundlePath,
  providerRegistry: createProviderRegistry([fakeProvider])
});

interface TempProjectOptions {
  provider?: string;
  slug?: string;
  name?: string;
  model: string;
  temperature?: number;
  outputSchema?: Record<string, unknown> | null;
}

async function createTempProject(options: TempProjectOptions): Promise<{ root: string; slug: string; variableName: string }> {
  const root = await mkdtemp(path.join(tmpdir(), "tembric-runtime-test-"));
  const slug = options.slug ?? "temp-prompt";
  const variableName = options.outputSchema ? "ticket_text" : "feedback_text";
  const projectConfig = {
    project_name: "Temp Project",
    project_id: "temp-project",
    format_version: 1
  };
  const promptVersion: Record<string, unknown> = {
    id: `${slug}@v1`,
    slug,
    version: 1,
    name: options.name ?? "Temp Prompt",
    system_prompt: "You are a helpful assistant.",
    user_template: `Handle this input:\n\n{{${variableName}}}`,
    variables_schema: {
      type: "object",
      properties: {
        [variableName]: {
          type: "string"
        }
      },
      required: [variableName]
    },
    model_config: {
      target: {
        kind: "direct",
        provider: options.provider ?? "openai"
      },
      model: options.model,
      max_tokens: 200
    },
    output_schema: options.outputSchema ?? null
  };

  if (typeof options.temperature === "number") {
    (promptVersion.model_config as Record<string, unknown>).temperature = options.temperature;
  }

  const promptDir = path.join(root, "prompts", slug);
  const versionDir = path.join(promptDir, "versions");

  await mkdir(versionDir, { recursive: true });
  await writeFile(path.join(root, "tembric.config.json"), JSON.stringify(projectConfig, null, 2));
  await writeFile(path.join(versionDir, "v1.json"), JSON.stringify(promptVersion, null, 2));
  await writeFile(
    path.join(promptDir, "release.json"),
    JSON.stringify(
      {
        slug,
        published_version: 1
      },
      null,
      2
    )
  );

  return {
    root,
    slug,
    variableName
  };
}

function createTrackingProvider(callState: { count: number }): ProviderAdapter {
  return {
    provider: "openai",
    async execute(input) {
      callState.count += 1;

      return fakeProvider.execute(input);
    }
  };
}

afterAll(async () => {
  await app.close();
});

describe("runtime app", () => {
  it("responds to GET /health", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/health"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true });
  });

  it("executes a published text prompt from the starter project fixture", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/prompts/summarize-feedback/run",
      payload: {
        variables: {
          feedback_text: "Users are confused by onboarding."
        }
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      prompt: {
        slug: "summarize-feedback",
        version: 1
      },
      provider: "openai",
      model: "gpt-5-mini",
      output: {
        text: "Users are confused by the onboarding flow."
      },
      usage: {
        input_tokens: 120,
        output_tokens: 24,
        total_tokens: 144
      }
    });
  });

  it("returns null usage fields when provider usage is unknown", async () => {
    const provider: ProviderAdapter = {
      provider: "openai",
      async execute(input) {
        return {
          output: {
            kind: "text",
            text: "Output without usage."
          },
          provider: "openai",
          model: input.model,
          usage: {
            inputTokens: null,
            outputTokens: null,
            totalTokens: null
          },
          raw: null
        };
      }
    };
    const tempApp = createApp({
      projectRoot: starterProjectRoot,
      providerRegistry: createProviderRegistry([provider])
    });

    try {
      const response = await tempApp.inject({
        method: "POST",
        url: "/v1/prompts/summarize-feedback/run",
        payload: {
          variables: {
            feedback_text: "Users are confused by onboarding."
          }
        }
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        usage: {
          input_tokens: null,
          output_tokens: null,
          total_tokens: null
        }
      });
    } finally {
      await tempApp.close();
    }
  });

  it("requires a bearer token for public execution when configured", async () => {
    const providerCalls = { count: 0 };
    const tempApp = createApp({
      projectRoot: starterProjectRoot,
      executionToken: "execution-secret",
      providerRegistry: createProviderRegistry([createTrackingProvider(providerCalls)])
    });

    try {
      const healthResponse = await tempApp.inject({
        method: "GET",
        url: "/health"
      });

      expect(healthResponse.statusCode).toBe(200);
      expect(healthResponse.json()).toEqual({ ok: true });

      const missingTokenResponse = await tempApp.inject({
        method: "POST",
        url: "/v1/prompts/summarize-feedback/run",
        payload: {
          variables: {
            feedback_text: "Users are confused by onboarding."
          }
        }
      });

      expect(missingTokenResponse.statusCode).toBe(401);
      expect(missingTokenResponse.json()).toEqual({
        error: {
          code: "UNAUTHORIZED_EXECUTION",
          message: "Prompt execution requests must include a valid bearer token."
        }
      });

      const wrongTokenResponse = await tempApp.inject({
        method: "POST",
        url: "/v1/prompts/summarize-feedback/run",
        headers: {
          authorization: "Bearer wrong-secret"
        },
        payload: {
          variables: {
            feedback_text: "Users are confused by onboarding."
          }
        }
      });

      expect(wrongTokenResponse.statusCode).toBe(401);
      expect(wrongTokenResponse.json()).toEqual({
        error: {
          code: "UNAUTHORIZED_EXECUTION",
          message: "Prompt execution requests must include a valid bearer token."
        }
      });

      const malformedBodyResponse = await tempApp.inject({
        method: "POST",
        url: "/v1/prompts/summarize-feedback/run",
        payload: {}
      });

      expect(malformedBodyResponse.statusCode).toBe(401);
      expect(malformedBodyResponse.json()).toEqual({
        error: {
          code: "UNAUTHORIZED_EXECUTION",
          message: "Prompt execution requests must include a valid bearer token."
        }
      });

      expect(providerCalls.count).toBe(0);

      const authorizedResponse = await tempApp.inject({
        method: "POST",
        url: "/v1/prompts/summarize-feedback/run",
        headers: {
          authorization: "Bearer execution-secret"
        },
        payload: {
          variables: {
            feedback_text: "Users are confused by onboarding."
          }
        }
      });

      expect(authorizedResponse.statusCode).toBe(200);
      expect(authorizedResponse.json()).toMatchObject({
        prompt: {
          slug: "summarize-feedback",
          version: 1
        }
      });
      expect(providerCalls.count).toBe(1);
    } finally {
      await tempApp.close();
    }
  });

  it("executes an unpublished prompt draft through the internal playground endpoint", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/internal/run-version",
      payload: {
        prompt_version: {
          slug: "draft-prompt",
          name: "Draft prompt",
          system_prompt: "You are a concise product analyst.",
          user_template: "Summarize this:\n\n{{feedback_text}}",
          variables_schema: {
            type: "object",
            properties: {
              feedback_text: {
                type: "string"
              }
            },
            required: ["feedback_text"]
          },
          model_config: {
            target: {
              kind: "direct",
              provider: "openai"
            },
            model: "gpt-5-mini",
            max_tokens: 400
          },
          output_schema: null
        },
        variables: {
          feedback_text: "Users are confused by onboarding."
        }
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      prompt: {
        slug: "draft-prompt"
      },
      provider: "openai",
      model: "gpt-5-mini",
      output: {
        text: "Users are confused by the onboarding flow."
      },
      issues: []
    });
  });

  it("switches the active project through the internal runtime project endpoint", async () => {
    const tempProject = await createTempProject({
      slug: "runtime-switched-prompt",
      name: "Runtime switched prompt",
      model: "gpt-5-mini"
    });
    const tempApp = createApp({
      projectRoot: starterProjectRoot,
      providerRegistry: createProviderRegistry([fakeProvider])
    });

    try {
      const switchResponse = await tempApp.inject({
        method: "POST",
        url: "/internal/runtime/project",
        payload: {
          project_root: tempProject.root
        }
      });

      expect(switchResponse.statusCode).toBe(200);
      expect(switchResponse.json()).toMatchObject({
        ok: true,
        project_id: "temp-project"
      });

      const runResponse = await tempApp.inject({
        method: "POST",
        url: `/v1/prompts/${tempProject.slug}/run`,
        payload: {
          variables: {
            [tempProject.variableName]: "Users are confused by onboarding."
          }
        }
      });

      expect(runResponse.statusCode).toBe(200);
      expect(runResponse.json()).toMatchObject({
        prompt: {
          slug: "runtime-switched-prompt",
          version: 1
        }
      });
    } finally {
      await tempApp.close();
      await rm(tempProject.root, { recursive: true, force: true });
    }
  });

  it("deploys a bundle, persists it, and loads it on restart", async () => {
    const tempProject = await createTempProject({
      slug: "deployed-prompt",
      name: "Deployed prompt",
      model: "gpt-5-mini"
    });
    const tempRuntimeRoot = await mkdtemp(path.join(tmpdir(), "tembric-runtime-deploy-"));
    const bundlePath = path.join(tempRuntimeRoot, "bundle.json");
    const project = await loadProject(tempProject.root);
    const bundle = buildRuntimeBundle(project, {
      createdAt: new Date("2026-04-26T00:00:00.000Z")
    });
    const tempApp = createApp({
      projectRoot: starterProjectRoot,
      bundlePath,
      deployToken: "deploy-secret",
      providerRegistry: createProviderRegistry([fakeProvider])
    });

    try {
      const unauthorizedResponse = await tempApp.inject({
        method: "POST",
        url: "/internal/deploy",
        payload: bundle
      });

      expect(unauthorizedResponse.statusCode).toBe(401);
      expect(unauthorizedResponse.json()).toEqual({
        error: {
          code: "UNAUTHORIZED_DEPLOY",
          message: "Deploy requests must include a valid bearer token."
        }
      });

      const deployResponse = await tempApp.inject({
        method: "POST",
        url: "/internal/deploy",
        headers: {
          authorization: "Bearer deploy-secret"
        },
        payload: bundle
      });

      expect(deployResponse.statusCode).toBe(200);
      expect(deployResponse.json()).toMatchObject({
        ok: true,
        bundle: {
          bundle_id: bundle.bundle_id,
          project_id: "temp-project",
          prompt_count: 1,
          prompts: [
            {
              slug: "deployed-prompt",
              published_version: 1
            }
          ]
        }
      });

      const persistedBundle = JSON.parse(await readFile(bundlePath, "utf8")) as { bundle_id?: string };
      expect(persistedBundle.bundle_id).toBe(bundle.bundle_id);

      const statusResponse = await tempApp.inject({
        method: "GET",
        url: "/internal/deploy/status",
        headers: {
          authorization: "Bearer deploy-secret"
        }
      });

      expect(statusResponse.statusCode).toBe(200);
      expect(statusResponse.json()).toMatchObject({
        ok: true,
        active_source: "bundle",
        bundle: {
          bundle_id: bundle.bundle_id
        }
      });

      const runResponse = await tempApp.inject({
        method: "POST",
        url: "/v1/prompts/deployed-prompt/run",
        payload: {
          variables: {
            [tempProject.variableName]: "Users are confused by onboarding."
          }
        }
      });

      expect(runResponse.statusCode).toBe(200);
      expect(runResponse.json()).toMatchObject({
        prompt: {
          slug: "deployed-prompt",
          version: 1
        }
      });
    } finally {
      await tempApp.close();
    }

    const restartedApp = createApp({
      projectRoot: starterProjectRoot,
      bundlePath,
      deployToken: "deploy-secret",
      providerRegistry: createProviderRegistry([fakeProvider])
    });

    try {
      const runResponse = await restartedApp.inject({
        method: "POST",
        url: "/v1/prompts/deployed-prompt/run",
        payload: {
          variables: {
            [tempProject.variableName]: "Users are confused by onboarding."
          }
        }
      });

      expect(runResponse.statusCode).toBe(200);
      expect(runResponse.json()).toMatchObject({
        prompt: {
          slug: "deployed-prompt",
          version: 1
        }
      });
    } finally {
      await restartedApp.close();
      await rm(tempProject.root, { recursive: true, force: true });
      await rm(tempRuntimeRoot, { recursive: true, force: true });
    }
  });

  it("boots in empty bundle mode and only serves prompts after deploy", async () => {
    const tempProject = await createTempProject({
      slug: "bundle-mode-prompt",
      name: "Bundle mode prompt",
      model: "gpt-5-mini"
    });
    const tempRuntimeRoot = await mkdtemp(path.join(tmpdir(), "tembric-runtime-empty-bundle-"));
    const bundlePath = path.join(tempRuntimeRoot, "bundle.json");
    const project = await loadProject(tempProject.root);
    const bundle = buildRuntimeBundle(project, {
      createdAt: new Date("2026-04-26T00:00:00.000Z")
    });
    const tempApp = createApp({
      runtimeMode: "bundle",
      bundlePath,
      deployToken: "deploy-secret",
      providerRegistry: createProviderRegistry([fakeProvider])
    });

    try {
      const healthResponse = await tempApp.inject({
        method: "GET",
        url: "/health"
      });

      expect(healthResponse.statusCode).toBe(200);
      expect(healthResponse.json()).toEqual({ ok: true });

      const emptyStatusResponse = await tempApp.inject({
        method: "GET",
        url: "/internal/deploy/status",
        headers: {
          authorization: "Bearer deploy-secret"
        }
      });

      expect(emptyStatusResponse.statusCode).toBe(200);
      expect(emptyStatusResponse.json()).toMatchObject({
        ok: true,
        active_source: "none",
        project_root: null,
        bundle_path: bundlePath,
        bundle: null
      });

      const runBeforeDeployResponse = await tempApp.inject({
        method: "POST",
        url: "/v1/prompts/bundle-mode-prompt/run",
        payload: {
          variables: {
            [tempProject.variableName]: "Users are confused by onboarding."
          }
        }
      });

      expect(runBeforeDeployResponse.statusCode).toBe(503);
      expect(runBeforeDeployResponse.json()).toEqual({
        error: {
          code: "NO_ACTIVE_BUNDLE",
          message: "No active runtime bundle is loaded. Deploy a bundle before running prompts."
        }
      });

      const playgroundResponse = await tempApp.inject({
        method: "POST",
        url: "/internal/run-version",
        payload: {
          prompt_version: {
            slug: "draft-prompt",
            name: "Draft prompt",
            system_prompt: "You are a concise product analyst.",
            user_template: "Summarize this:\n\n{{feedback_text}}",
            variables_schema: {
              type: "object",
              properties: {
                feedback_text: {
                  type: "string"
                }
              },
              required: ["feedback_text"]
            },
            model_config: {
              target: {
                kind: "direct",
                provider: "openai"
              },
              model: "gpt-5-mini",
              max_tokens: 400
            },
            output_schema: null
          },
          variables: {
            feedback_text: "Users are confused by onboarding."
          }
        }
      });

      expect(playgroundResponse.statusCode).toBe(403);
      expect(playgroundResponse.json()).toEqual({
        error: {
          code: "PLAYGROUND_EXECUTION_DISABLED",
          message: "Draft playground execution is disabled when TEMBRIC_RUNTIME_MODE is set to bundle."
        }
      });

      const projectSwitchResponse = await tempApp.inject({
        method: "POST",
        url: "/internal/runtime/project",
        payload: {
          project_root: tempProject.root
        }
      });

      expect(projectSwitchResponse.statusCode).toBe(403);
      expect(projectSwitchResponse.json()).toEqual({
        error: {
          code: "PROJECT_MODE_DISABLED",
          message: "Project path switching is disabled when TEMBRIC_RUNTIME_MODE is set to bundle."
        }
      });

      const deployResponse = await tempApp.inject({
        method: "POST",
        url: "/internal/deploy",
        headers: {
          authorization: "Bearer deploy-secret"
        },
        payload: bundle
      });

      expect(deployResponse.statusCode).toBe(200);
      expect(deployResponse.json()).toMatchObject({
        ok: true,
        bundle: {
          bundle_id: bundle.bundle_id,
          project_id: "temp-project",
          prompt_count: 1
        }
      });

      const runAfterDeployResponse = await tempApp.inject({
        method: "POST",
        url: "/v1/prompts/bundle-mode-prompt/run",
        payload: {
          variables: {
            [tempProject.variableName]: "Users are confused by onboarding."
          }
        }
      });

      expect(runAfterDeployResponse.statusCode).toBe(200);
      expect(runAfterDeployResponse.json()).toMatchObject({
        prompt: {
          slug: "bundle-mode-prompt",
          version: 1
        }
      });
    } finally {
      await tempApp.close();
      await rm(tempProject.root, { recursive: true, force: true });
      await rm(tempRuntimeRoot, { recursive: true, force: true });
    }
  });

  it("returns a validation error when required variables are missing", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/prompts/summarize-feedback/run",
      payload: {
        variables: {}
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: {
        code: "INVALID_VARIABLES",
        message: 'Prompt variables are invalid. / must have required property \'feedback_text\''
      }
    });
  });

  it("executes a published structured-output prompt from the starter project fixture", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/prompts/classify-ticket/run",
      payload: {
        variables: {
          ticket_text: "Customer says they were double charged and needs a refund."
        }
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      prompt: {
        slug: "classify-ticket",
        version: 1
      },
      provider: "openai",
      model: "gpt-5-mini",
      output: {
        json: {
          category: "billing",
          priority: "high"
        }
      }
    });
  });

  it("returns 404 for an unknown prompt slug", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/prompts/missing-prompt/run",
      payload: {
        variables: {}
      }
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: {
        code: "PROMPT_NOT_FOUND",
        message: 'Prompt "missing-prompt" was not found in project "starter-project".'
      }
    });
  });

  it("rejects unsupported model parameters before provider execution", async () => {
    const tempProject = await createTempProject({
      slug: "gpt5-with-temperature",
      model: "gpt-5-mini",
      temperature: 0.4
    });
    const providerCalls = { count: 0 };
    const tempApp = createApp({
      projectRoot: tempProject.root,
      providerRegistry: createProviderRegistry([createTrackingProvider(providerCalls)])
    });

    try {
      const response = await tempApp.inject({
        method: "POST",
        url: `/v1/prompts/${tempProject.slug}/run`,
        payload: {
          variables: {
            [tempProject.variableName]: "Users are confused by onboarding."
          }
        }
      });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        error: {
          code: "UNSUPPORTED_MODEL_PARAMETER",
          message: 'Provider "openai" model "gpt-5-mini" does not support "temperature".'
        }
      });
      expect(providerCalls.count).toBe(0);
    } finally {
      await tempApp.close();
      await rm(tempProject.root, { recursive: true, force: true });
    }
  });

  it("executes published text prompts with unknown models and returns warnings", async () => {
    const tempProject = await createTempProject({
      slug: "unknown-model",
      model: "gpt-custom-preview"
    });
    const providerCalls = { count: 0 };
    const tempApp = createApp({
      projectRoot: tempProject.root,
      providerRegistry: createProviderRegistry([createTrackingProvider(providerCalls)])
    });

    try {
      const response = await tempApp.inject({
        method: "POST",
        url: `/v1/prompts/${tempProject.slug}/run`,
        payload: {
          variables: {
            [tempProject.variableName]: "Users are confused by onboarding."
          }
        }
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        prompt: {
          slug: "unknown-model",
          version: 1
        },
        warnings: [
          {
            code: "UNKNOWN_MODEL",
            message: 'Provider "openai" model "gpt-custom-preview" is not in Tembric\'s capability registry.'
          }
        ]
      });
      expect(providerCalls.count).toBe(1);
    } finally {
      await tempApp.close();
      await rm(tempProject.root, { recursive: true, force: true });
    }
  });

  it("rejects unknown models for published structured-output prompts before provider execution", async () => {
    const tempProject = await createTempProject({
      slug: "unknown-structured-model",
      model: "gpt-custom-preview",
      outputSchema: {
        type: "object",
        properties: {
          category: {
            type: "string"
          }
        },
        required: ["category"],
        additionalProperties: false
      }
    });
    const providerCalls = { count: 0 };
    const tempApp = createApp({
      projectRoot: tempProject.root,
      providerRegistry: createProviderRegistry([createTrackingProvider(providerCalls)])
    });

    try {
      const response = await tempApp.inject({
        method: "POST",
        url: `/v1/prompts/${tempProject.slug}/run`,
        payload: {
          variables: {
            [tempProject.variableName]: "Customer says they were billed twice and needs a refund."
          }
        }
      });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        error: {
          code: "UNKNOWN_MODEL",
          message: 'Provider "openai" model "gpt-custom-preview" is not in Tembric\'s capability registry.'
        }
      });
      expect(providerCalls.count).toBe(0);
    } finally {
      await tempApp.close();
      await rm(tempProject.root, { recursive: true, force: true });
    }
  });

  it("rejects published structured-output prompts when a known model lacks native structured output", async () => {
    const tempProject = await createTempProject({
      provider: "anthropic",
      slug: "structured-output-unsupported",
      model: "claude-3.5-sonnet",
      outputSchema: {
        type: "object",
        properties: {
          category: {
            type: "string"
          }
        },
        required: ["category"],
        additionalProperties: false
      }
    });
    const tempApp = createApp({
      projectRoot: tempProject.root,
      providerRegistry: createProviderRegistry([fakeProvider])
    });

    try {
      const response = await tempApp.inject({
        method: "POST",
        url: `/v1/prompts/${tempProject.slug}/run`,
        payload: {
          variables: {
            [tempProject.variableName]: "Customer says they were billed twice and needs a refund."
          }
        }
      });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        error: {
          code: "STRUCTURED_OUTPUT_NOT_SUPPORTED",
          message:
            'Provider "anthropic" model "claude-3.5-sonnet" does not support native structured output required for published prompts.'
        }
      });
    } finally {
      await tempApp.close();
      await rm(tempProject.root, { recursive: true, force: true });
    }
  });
});
