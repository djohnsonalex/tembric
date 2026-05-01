import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import { createStudioServerState } from "../src/config.js";
import { createMemoryDeployCredentialStore } from "../src/deploy-credentials.js";

function createRuntimeFetch() {
  let syncedProjectRoot: string | undefined;
  let deployAuthorization: string | undefined;
  let statusAuthorization: string | undefined;
  let deployedBundle: { bundle_id?: string; project?: { project_id?: string; project_name?: string }; prompts?: Array<{ slug: string; published_version: number; labels: Record<string, number> }> } | undefined;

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

    if (url.endsWith("/internal/deploy")) {
      deployAuthorization = init?.headers instanceof Headers
        ? init.headers.get("Authorization") ?? undefined
        : (init?.headers as Record<string, string> | undefined)?.Authorization;
      deployedBundle = JSON.parse(String(init?.body ?? "{}")) as typeof deployedBundle;

      return new Response(
        JSON.stringify({
          ok: true,
          bundle: {
            bundle_id: deployedBundle?.bundle_id,
            created_at: "2026-04-26T00:00:00.000Z",
            activated_at: "2026-04-26T00:00:01.000Z",
            project_id: deployedBundle?.project?.project_id,
            project_name: deployedBundle?.project?.project_name,
            prompt_count: deployedBundle?.prompts?.length ?? 0,
            prompts: deployedBundle?.prompts ?? []
          }
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json"
          }
        }
      );
    }

    if (url.endsWith("/internal/deploy/status")) {
      statusAuthorization = init?.headers instanceof Headers
        ? init.headers.get("Authorization") ?? undefined
        : (init?.headers as Record<string, string> | undefined)?.Authorization;

      return new Response(
        JSON.stringify({
          ok: true,
          active_source: deployedBundle ? "bundle" : "project",
          project_root: null,
          bundle_path: "runtime-data/bundle.json",
          bundle: deployedBundle
            ? {
                bundle_id: deployedBundle.bundle_id,
                created_at: "2026-04-26T00:00:00.000Z",
                activated_at: "2026-04-26T00:00:01.000Z",
                project_id: deployedBundle.project?.project_id,
                project_name: deployedBundle.project?.project_name,
                prompt_count: deployedBundle.prompts?.length ?? 0,
                prompts: deployedBundle.prompts ?? []
              }
            : null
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
    getSyncedProjectRoot: () => syncedProjectRoot,
    getDeployAuthorization: () => deployAuthorization,
    getStatusAuthorization: () => statusAuthorization,
    getDeployedBundle: () => deployedBundle
  };
}

function createPromptDraft(input: { name?: string; userTemplate?: string } = {}) {
  return {
    slug: "example-prompt",
    name: input.name ?? "Example prompt",
    system_prompt: "You are a concise assistant.",
    user_template: input.userTemplate ?? "Summarize this:\n\n{{input_text}}",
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
          prompt: createPromptDraft()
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
          prompt: createPromptDraft(),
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

      const deployResponse = await app.inject({
        method: "POST",
        url: "/api/deploy",
        payload: {
          remote_runtime_url: "http://runtime.example.test/",
          deploy_token: "deploy-secret"
        }
      });

      expect(deployResponse.statusCode).toBe(200);
      expect(deployResponse.json()).toMatchObject({
        ok: true,
        bundle: {
          project_id: "test-project",
          prompt_count: 1,
          prompts: [
            {
              slug: "example-prompt",
              published_version: 1
            }
          ]
        }
      });
      expect(runtimeFetch.getDeployAuthorization()).toBe("Bearer deploy-secret");
      expect(runtimeFetch.getDeployedBundle()?.project?.project_id).toBe("test-project");

      const deployStatusResponse = await app.inject({
        method: "POST",
        url: "/api/deploy/status",
        payload: {
          remote_runtime_url: "http://runtime.example.test",
          deploy_token: "deploy-secret"
        }
      });

      expect(deployStatusResponse.statusCode).toBe(200);
      expect(deployStatusResponse.json()).toMatchObject({
        ok: true,
        active_source: "bundle",
        bundle: {
          project_id: "test-project"
        }
      });
      expect(runtimeFetch.getStatusAuthorization()).toBe("Bearer deploy-secret");
    } finally {
      await app.close();
    }
  });

  it("compares latest, local published, and remote active release state", async () => {
    const runtimeFetch = createRuntimeFetch();
    const initialRoot = await mkdtemp(path.join(tmpdir(), "tembric-release-state-"));
    tempRoots.push(initialRoot);

    const app = createApp({
      state: createStudioServerState(),
      fetchImplementation: runtimeFetch.fetchImplementation,
      runtimeBaseUrl: "http://127.0.0.1:3000"
    });

    try {
      await app.inject({
        method: "POST",
        url: "/api/projects/create",
        payload: {
          parent_directory: initialRoot,
          project_name: "Release State"
        }
      });

      await app.inject({
        method: "POST",
        url: "/api/prompts/example-prompt/versions",
        payload: {
          prompt: createPromptDraft()
        }
      });

      await app.inject({
        method: "POST",
        url: "/api/deploy",
        payload: {
          remote_runtime_url: "http://runtime.example.test",
          deploy_token: "deploy-secret"
        }
      });

      const liveStatusResponse = await app.inject({
        method: "POST",
        url: "/api/release/status",
        payload: {
          remote_runtime_url: "http://runtime.example.test",
          deploy_token: "deploy-secret"
        }
      });

      expect(liveStatusResponse.statusCode).toBe(200);
      expect(liveStatusResponse.json()).toMatchObject({
        project: {
          project_id: "release-state"
        },
        remote: {
          checked: true,
          project_matches: true
        },
        prompts: [
          {
            slug: "example-prompt",
            latest_version: 1,
            local_published_version: 1,
            remote_active_version: 1,
            state: "live",
            pending_deploy: false
          }
        ]
      });

      await app.inject({
        method: "POST",
        url: "/api/prompts/example-prompt/versions",
        payload: {
          prompt: createPromptDraft({
            name: "Example prompt v2",
            userTemplate: "Summarize and extract risks:\n\n{{input_text}}"
          }),
          publish: false
        }
      });

      const draftNewerStatusResponse = await app.inject({
        method: "POST",
        url: "/api/release/status",
        payload: {
          remote_runtime_url: "http://runtime.example.test",
          deploy_token: "deploy-secret"
        }
      });

      expect(draftNewerStatusResponse.json()).toMatchObject({
        prompts: [
          {
            latest_version: 2,
            local_published_version: 1,
            remote_active_version: 1,
            state: "draft_newer",
            latest_is_unpublished: true,
            pending_deploy: false
          }
        ]
      });

      await app.inject({
        method: "POST",
        url: "/api/prompts/example-prompt/publish",
        payload: {
          version: 2
        }
      });

      const pendingDeployStatusResponse = await app.inject({
        method: "POST",
        url: "/api/release/status",
        payload: {
          remote_runtime_url: "http://runtime.example.test",
          deploy_token: "deploy-secret"
        }
      });

      expect(pendingDeployStatusResponse.json()).toMatchObject({
        prompts: [
          {
            latest_version: 2,
            local_published_version: 2,
            remote_active_version: 1,
            state: "ready_to_deploy",
            pending_deploy: true
          }
        ]
      });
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

  it("copies and opens the demo project without mutating the source fixture", async () => {
    const runtimeFetch = createRuntimeFetch();
    const defaultProjectsDirectory = await mkdtemp(path.join(tmpdir(), "tembric-demo-target-"));
    const demoProjectPath = fileURLToPath(new URL("../../../examples/demo-project", import.meta.url));
    tempRoots.push(defaultProjectsDirectory);

    const app = createApp({
      state: createStudioServerState(),
      fetchImplementation: runtimeFetch.fetchImplementation,
      defaultProjectsDirectory,
      demoProjectPath
    });

    try {
      const response = await app.inject({
        method: "POST",
        url: "/api/projects/open-demo"
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        project: {
          root_path: path.join(defaultProjectsDirectory, "tembric-demo"),
          config: {
            project_name: "Tembric Demo",
            project_id: "tembric-demo"
          },
          prompts: [
            {
              slug: "tag-feedback",
              published_version: 1
            }
          ]
        },
        runtime_sync: {
          ok: true
        }
      });
      expect(response.json().project.root_path).not.toBe(demoProjectPath);
      expect(runtimeFetch.getSyncedProjectRoot()).toBe(path.join(defaultProjectsDirectory, "tembric-demo"));
    } finally {
      await app.close();
    }
  });

  it("can remember deploy tokens outside project files", async () => {
    const runtimeFetch = createRuntimeFetch();
    const credentialStore = createMemoryDeployCredentialStore();
    const initialRoot = await mkdtemp(path.join(tmpdir(), "tembric-credential-state-"));
    tempRoots.push(initialRoot);

    const app = createApp({
      state: createStudioServerState(),
      fetchImplementation: runtimeFetch.fetchImplementation,
      runtimeBaseUrl: "http://127.0.0.1:3000",
      deployCredentialStore: credentialStore
    });

    try {
      await app.inject({
        method: "POST",
        url: "/api/projects/create",
        payload: {
          parent_directory: initialRoot,
          project_name: "Credential State"
        }
      });

      await app.inject({
        method: "POST",
        url: "/api/prompts/example-prompt/versions",
        payload: {
          prompt: createPromptDraft()
        }
      });

      const deployResponse = await app.inject({
        method: "POST",
        url: "/api/deploy",
        payload: {
          remote_runtime_url: "http://runtime.example.test",
          deploy_token: "deploy-secret",
          remember_deploy_token: true
        }
      });

      expect(deployResponse.statusCode).toBe(200);

      const credentialStatusResponse = await app.inject({
        method: "POST",
        url: "/api/deploy/credential/status",
        payload: {
          remote_runtime_url: "http://runtime.example.test"
        }
      });

      expect(credentialStatusResponse.statusCode).toBe(200);
      expect(credentialStatusResponse.json()).toMatchObject({
        configured: true,
        storage_kind: "session",
        can_persist: false
      });

      const statusWithoutTokenResponse = await app.inject({
        method: "POST",
        url: "/api/deploy/status",
        payload: {
          remote_runtime_url: "http://runtime.example.test"
        }
      });

      expect(statusWithoutTokenResponse.statusCode).toBe(200);
      expect(runtimeFetch.getStatusAuthorization()).toBe("Bearer deploy-secret");

      const clearResponse = await app.inject({
        method: "POST",
        url: "/api/deploy/credential/clear",
        payload: {
          remote_runtime_url: "http://runtime.example.test"
        }
      });

      expect(clearResponse.statusCode).toBe(200);
      expect(clearResponse.json()).toMatchObject({
        configured: false
      });
    } finally {
      await app.close();
    }
  });
});
