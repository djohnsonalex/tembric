import {
  createProject,
  loadProject,
  publishPromptVersion,
  saveProjectConfig,
  savePromptVersion,
  validatePromptDraft,
  validateTembricProjectConfig,
  type PromptDraft,
  type TembricProjectConfig
} from "@tembric/project-spec";
import Fastify, { type FastifyInstance } from "fastify";

import {
  createDefaultStudioServerOptions,
  type StudioServerOptions,
  type StudioServerState
} from "./config.js";
import {
  createVersionFromDraft,
  getNextPromptVersionNumber,
  serializeProject,
  serializePrompt
} from "./project-view.js";

interface RuntimeSyncResult {
  ok: boolean;
  error?: string;
}

interface CreateProjectBody {
  project_root: string;
  project_name: string;
  project_id: string;
}

interface SavePromptVersionBody {
  prompt: unknown;
  publish?: boolean;
}

interface PublishPromptBody {
  version: number;
}

interface PlaygroundRunBody {
  prompt: unknown;
  variables: Record<string, unknown>;
}

interface UpdateProjectConfigBody {
  project_name: string;
  project_id: string;
  format_version: number;
  remote_runtime_url?: string | null;
}

const createProjectBodySchema = {
  type: "object",
  properties: {
    project_root: { type: "string", minLength: 1 },
    project_name: { type: "string", minLength: 1 },
    project_id: { type: "string", minLength: 1 }
  },
  required: ["project_root", "project_name", "project_id"],
  additionalProperties: false
} as const;

const savePromptVersionBodySchema = {
  type: "object",
  properties: {
    prompt: { type: "object" },
    publish: { type: "boolean" }
  },
  required: ["prompt"],
  additionalProperties: false
} as const;

const publishPromptBodySchema = {
  type: "object",
  properties: {
    version: { type: "integer", minimum: 1 }
  },
  required: ["version"],
  additionalProperties: false
} as const;

const playgroundRunBodySchema = {
  type: "object",
  properties: {
    prompt: { type: "object" },
    variables: { type: "object" }
  },
  required: ["prompt", "variables"],
  additionalProperties: false
} as const;

const openProjectBodySchema = {
  type: "object",
  properties: {
    project_root: { type: "string", minLength: 1 }
  },
  required: ["project_root"],
  additionalProperties: false
} as const;

function createProviderKeyStatus() {
  return [
    {
      provider: "openai",
      env_var: "OPENAI_API_KEY",
      configured: Boolean(process.env.OPENAI_API_KEY)
    },
    {
      provider: "anthropic",
      env_var: "ANTHROPIC_API_KEY",
      configured: Boolean(process.env.ANTHROPIC_API_KEY)
    },
    {
      provider: "google",
      env_var: "GOOGLE_API_KEY",
      configured: Boolean(process.env.GOOGLE_API_KEY)
    },
    {
      provider: "xai",
      env_var: "XAI_API_KEY",
      configured: Boolean(process.env.XAI_API_KEY)
    }
  ];
}

async function readCurrentProject(state: StudioServerState) {
  const currentProjectRoot = state.getCurrentProjectRoot();

  if (!currentProjectRoot) {
    throw new Error("No project is currently open.");
  }

  return loadProject(currentProjectRoot);
}

async function syncRuntimeProject(
  projectRoot: string,
  options: Pick<StudioServerOptions, "fetchImplementation" | "runtimeBaseUrl">
): Promise<RuntimeSyncResult> {
  try {
    const response = await options.fetchImplementation(`${options.runtimeBaseUrl}/internal/runtime/project`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        project_root: projectRoot
      })
    });

    if (!response.ok) {
      const responseBody = (await response.json().catch(() => null)) as
        | { error?: { message?: string } }
        | null;

      return {
        ok: false,
        error:
          responseBody?.error?.message
          ?? `Runtime project sync failed with status ${response.status}.`
      };
    }

    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Unknown runtime sync error."
    };
  }
}

async function ensureRuntimeProjectSync(
  state: StudioServerState,
  options: Pick<StudioServerOptions, "fetchImplementation" | "runtimeBaseUrl">
): Promise<void> {
  const currentProjectRoot = state.getCurrentProjectRoot();

  if (!currentProjectRoot) {
    throw new Error("No project is currently open.");
  }

  const sync = await syncRuntimeProject(currentProjectRoot, options);

  if (!sync.ok) {
    throw new Error(sync.error ?? "Runtime project sync failed.");
  }
}

function validateDraftInput(value: unknown): PromptDraft {
  const validation = validatePromptDraft(value);

  if (!validation.ok) {
    throw new Error(`Prompt draft is invalid. ${validation.errors.join("; ")}`);
  }

  return validation.value;
}

export interface CreateStudioServerAppOptions {
  runtimeBaseUrl?: string;
  starterProjectPath?: string;
  state?: StudioServerState;
  fetchImplementation?: typeof fetch;
}

export function createApp(options: CreateStudioServerAppOptions = {}): FastifyInstance {
  const defaults = createDefaultStudioServerOptions();
  const studioOptions: StudioServerOptions = {
    runtimeBaseUrl: options.runtimeBaseUrl ?? defaults.runtimeBaseUrl,
    starterProjectPath: options.starterProjectPath ?? defaults.starterProjectPath,
    state: options.state ?? defaults.state,
    fetchImplementation: options.fetchImplementation ?? defaults.fetchImplementation
  };
  const app = Fastify({
    logger: true
  });

  app.get("/api/status", async () => {
    const currentProjectRoot = studioOptions.state.getCurrentProjectRoot();

    return {
      current_project_root: currentProjectRoot ?? null,
      starter_project_root: studioOptions.starterProjectPath,
      runtime_url: studioOptions.runtimeBaseUrl
    };
  });

  app.post<{ Body: { project_root: string } }>(
    "/api/projects/open",
    {
      schema: {
        body: openProjectBodySchema
      }
    },
    async (request, reply) => {
      const project = await loadProject(request.body.project_root);
      studioOptions.state.setCurrentProjectRoot(project.rootPath);
      const runtimeSync = await syncRuntimeProject(project.rootPath, studioOptions);

      return reply.send({
        project: serializeProject(project),
        runtime_sync: runtimeSync
      });
    }
  );

  app.post<{ Body: CreateProjectBody }>(
    "/api/projects/create",
    {
      schema: {
        body: createProjectBodySchema
      }
    },
    async (request, reply) => {
      const config: TembricProjectConfig = {
        project_name: request.body.project_name,
        project_id: request.body.project_id,
        format_version: 1
      };
      const projectRoot = await createProject(request.body.project_root, config);
      const project = await loadProject(projectRoot);
      studioOptions.state.setCurrentProjectRoot(project.rootPath);
      const runtimeSync = await syncRuntimeProject(project.rootPath, studioOptions);

      return reply.code(201).send({
        project: serializeProject(project),
        runtime_sync: runtimeSync
      });
    }
  );

  app.get("/api/project", async () => {
    const project = await readCurrentProject(studioOptions.state);
    return {
      project: serializeProject(project)
    };
  });

  app.post<{ Body: UpdateProjectConfigBody }>(
    "/api/project/config",
    async (request, reply) => {
      const configCandidate = {
        project_name: request.body.project_name,
        project_id: request.body.project_id,
        format_version: request.body.format_version,
        ...(request.body.remote_runtime_url
          ? { remote_runtime_url: request.body.remote_runtime_url }
          : {})
      };
      const validation = validateTembricProjectConfig(configCandidate);

      if (!validation.ok) {
        return reply.code(400).send({
          error: {
            code: "INVALID_PROJECT_CONFIG",
            message: `Project config is invalid. ${validation.errors.join("; ")}`
          }
        });
      }

      const currentProject = await readCurrentProject(studioOptions.state);
      await saveProjectConfig(currentProject.rootPath, validation.value);
      const updatedProject = await loadProject(currentProject.rootPath);

      return reply.send({
        project: serializeProject(updatedProject)
      });
    }
  );

  app.get<{ Params: { slug: string } }>("/api/prompts/:slug", async (request, reply) => {
    const project = await readCurrentProject(studioOptions.state);
    const prompt = project.prompts.get(request.params.slug);

    if (!prompt) {
      return reply.code(404).send({
        error: {
          code: "PROMPT_NOT_FOUND",
          message: `Prompt "${request.params.slug}" was not found in project "${project.config.project_id}".`
        }
      });
    }

    return reply.send({
      prompt: serializePrompt(prompt)
    });
  });

  app.post<{ Params: { slug: string }; Body: SavePromptVersionBody }>(
    "/api/prompts/:slug/versions",
    {
      schema: {
        body: savePromptVersionBodySchema
      }
    },
    async (request, reply) => {
      const project = await readCurrentProject(studioOptions.state);
      const draft = validateDraftInput(request.body.prompt);

      if (draft.slug !== request.params.slug) {
        return reply.code(400).send({
          error: {
            code: "SLUG_MISMATCH",
            message: `Prompt slug "${draft.slug}" does not match route slug "${request.params.slug}".`
          }
        });
      }

      const existingPrompt = project.prompts.get(draft.slug);
      const nextVersion = getNextPromptVersionNumber(existingPrompt);
      const versionedPrompt = createVersionFromDraft(draft, nextVersion);
      const shouldPublish = request.body.publish ?? !existingPrompt;

      await savePromptVersion(project.rootPath, versionedPrompt);

      if (shouldPublish) {
        await publishPromptVersion(project.rootPath, versionedPrompt.slug, versionedPrompt.version);
      }

      const updatedProject = await loadProject(project.rootPath);
      const updatedPrompt = updatedProject.prompts.get(versionedPrompt.slug);

      if (!updatedPrompt) {
        throw new Error(`Prompt "${versionedPrompt.slug}" was not readable after save.`);
      }

      return reply.code(existingPrompt ? 200 : 201).send({
        prompt: serializePrompt(updatedPrompt),
        saved_version: versionedPrompt.version,
        published_version: updatedPrompt.release.published_version
      });
    }
  );

  app.post<{ Params: { slug: string }; Body: PublishPromptBody }>(
    "/api/prompts/:slug/publish",
    {
      schema: {
        body: publishPromptBodySchema
      }
    },
    async (request, reply) => {
      const project = await readCurrentProject(studioOptions.state);
      const prompt = project.prompts.get(request.params.slug);

      if (!prompt) {
        return reply.code(404).send({
          error: {
            code: "PROMPT_NOT_FOUND",
            message: `Prompt "${request.params.slug}" was not found in project "${project.config.project_id}".`
          }
        });
      }

      await publishPromptVersion(project.rootPath, request.params.slug, request.body.version);
      const updatedProject = await loadProject(project.rootPath);
      const updatedPrompt = updatedProject.prompts.get(request.params.slug);

      if (!updatedPrompt) {
        throw new Error(`Prompt "${request.params.slug}" was not readable after publish.`);
      }

      return reply.send({
        prompt: serializePrompt(updatedPrompt)
      });
    }
  );

  app.post<{ Body: PlaygroundRunBody }>(
    "/api/playground/run",
    {
      schema: {
        body: playgroundRunBodySchema
      }
    },
    async (request, reply) => {
      const prompt = validateDraftInput(request.body.prompt);
      await ensureRuntimeProjectSync(studioOptions.state, studioOptions);

      const response = await studioOptions.fetchImplementation(`${studioOptions.runtimeBaseUrl}/internal/run-version`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          prompt_version: prompt,
          variables: request.body.variables
        })
      });
      const responseBody = (await response.json()) as unknown;

      return reply.code(response.status).send(responseBody);
    }
  );

  app.get("/api/runtime/status", async () => {
    const currentProjectRoot = studioOptions.state.getCurrentProjectRoot();
    const status = {
      runtime_url: studioOptions.runtimeBaseUrl,
      current_project_root: currentProjectRoot ?? null,
      healthy: false,
      synced: false,
      provider_keys: createProviderKeyStatus(),
      error: null as string | null
    };

    try {
      const response = await studioOptions.fetchImplementation(`${studioOptions.runtimeBaseUrl}/health`);

      if (!response.ok) {
        status.error = `Runtime health check failed with status ${response.status}.`;
        return status;
      }

      status.healthy = true;

      if (currentProjectRoot) {
        const sync = await syncRuntimeProject(currentProjectRoot, studioOptions);
        status.synced = sync.ok;
        status.error = sync.ok ? null : (sync.error ?? "Runtime project sync failed.");
      }
    } catch (error) {
      status.error = error instanceof Error ? error.message : "Unknown runtime status error.";
    }

    return status;
  });

  app.setErrorHandler((error, _request, reply) => {
    const message = error instanceof Error ? error.message : "Unknown studio server error.";

    reply.code(500).send({
      error: {
        code: "STUDIO_SERVER_ERROR",
        message
      }
    });
  });

  return app;
}
