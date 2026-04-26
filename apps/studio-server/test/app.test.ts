import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import { createStudioServerState } from "../src/config.js";

function createRuntimeFetch() {
  let syncedProjectRoot: string | undefined;

  const fetchImplementation: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();

    if (url.endsWith("/health")) {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: {
          "Content-Type": "application/json"
        }
      });
    }

    if (url.endsWith("/internal/runtime/project")) {
      const body = JSON.parse(String(init?.body ?? "{}")) as { project_root?: string };
      syncedProjectRoot = body.project_root;

      return new Response(
        JSON.stringify({
          ok: true,
          project_root: body.project_root,
          project_id: "runtime-project"
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json"
          }
        }
      );
    }

    if (url.endsWith("/internal/run-version")) {
      return new Response(
        JSON.stringify({
          prompt: {
            slug: "example-prompt"
          },
          provider: "openai",
          model: "gpt-5-mini",
          output: {
            text: "Playground output"
          },
          usage: {
            input_tokens: 10,
            output_tokens: 5,
            total_tokens: 15
          },
          latency_ms: 12,
          issues: []
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json"
          }
        }
      );
    }

    return new Response("Not found", { status: 404 });
  };

  return {
    fetchImplementation,
    getSyncedProjectRoot: () => syncedProjectRoot
  };
}

describe("studio server app", () => {
  const tempRoots: string[] = [];

  afterEach(async () => {
    await Promise.all(tempRoots.map((root) => rm(root, { recursive: true, force: true })));
    tempRoots.length = 0;
  });

  it("creates a project, saves v1, auto-publishes it, and proxies playground runs", async () => {
    const runtimeFetch = createRuntimeFetch();
    const initialRoot = await mkdtemp(path.join(tmpdir(), "tembric-studio-server-"));
    const projectRoot = path.join(initialRoot, "test-project");
    tempRoots.push(initialRoot);

    const app = createApp({
      state: createStudioServerState(),
      starterProjectPath: projectRoot,
      fetchImplementation: runtimeFetch.fetchImplementation,
      runtimeBaseUrl: "http://127.0.0.1:3000"
    });

    try {
      const createResponse = await app.inject({
        method: "POST",
        url: "/api/projects/create",
        payload: {
          parent_directory: initialRoot,
          project_name: "Test Project"
        }
      });

      expect(createResponse.statusCode).toBe(201);
      expect(createResponse.json()).toMatchObject({
        project: {
          config: {
            project_name: "Test Project",
            project_id: "test-project",
            format_version: 1
          }
        },
        runtime_sync: {
          ok: true
        }
      });

      const saveResponse = await app.inject({
        method: "POST",
        url: "/api/prompts/example-prompt/versions",
        payload: {
          prompt: {
            slug: "example-prompt",
            name: "Example prompt",
            system_prompt: "You are a concise assistant.",
            user_template: "Summarize this:\n\n{{input_text}}",
            variables_schema: {
              type: "object",
              properties: {
                input_text: {
                  type: "string"
                }
              },
              required: ["input_text"]
            },
            model_config: {
              target: {
                kind: "direct",
                provider: "openai"
              },
              model: "gpt-5-mini"
            },
            output_schema: null
          }
        }
      });

      expect(saveResponse.statusCode).toBe(201);
      expect(saveResponse.json()).toMatchObject({
        saved_version: 1,
        published_version: 1
      });

      const projectResponse = await app.inject({
        method: "GET",
        url: "/api/project"
      });

      expect(projectResponse.statusCode).toBe(200);
      expect(projectResponse.json()).toMatchObject({
        project: {
          prompts: [
            {
              slug: "example-prompt",
              published_version: 1
            }
          ]
        }
      });

      const playgroundResponse = await app.inject({
        method: "POST",
        url: "/api/playground/run",
        payload: {
          prompt: {
            slug: "example-prompt",
            name: "Example prompt",
            system_prompt: "You are a concise assistant.",
            user_template: "Summarize this:\n\n{{input_text}}",
            variables_schema: {
              type: "object",
              properties: {
                input_text: {
                  type: "string"
                }
              },
              required: ["input_text"]
            },
            model_config: {
              target: {
                kind: "direct",
                provider: "openai"
              },
              model: "gpt-5-mini"
            },
            output_schema: null
          },
          variables: {
            input_text: "Users are confused by onboarding."
          }
        }
      });

      expect(playgroundResponse.statusCode).toBe(200);
      expect(playgroundResponse.json()).toMatchObject({
        output: {
          text: "Playground output"
        }
      });
      expect(runtimeFetch.getSyncedProjectRoot()).toBe(projectRoot);
    } finally {
      await app.close();
    }
  });

  it("returns folder picks through the local picker endpoint", async () => {
    const initialRoot = await mkdtemp(path.join(tmpdir(), "tembric-studio-picker-"));
    tempRoots.push(initialRoot);

    const app = createApp({
      state: createStudioServerState(),
      directoryPickerImplementation: async () => initialRoot
    });

    try {
      const response = await app.inject({
        method: "POST",
        url: "/api/system/pick-folder",
        payload: {
          title: "Select project folder"
        }
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        selected_path: initialRoot
      });
    } finally {
      await app.close();
    }
  });
});
