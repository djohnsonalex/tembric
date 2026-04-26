import {
  TEMBRIC_CONFIG_FILENAME,
  buildRuntimeBundle,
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
import { constants } from "node:fs";
import { access, readdir } from "node:fs/promises";
import * as path from "node:path";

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
  parent_directory: string;
  project_name: string;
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

interface DeployProjectBody {
  remote_runtime_url: string;
  deploy_token: string;
}

interface UpdateProjectConfigBody {
  project_name: string;
  project_id: string;
  format_version: number;
  remote_runtime_url?: string | null;
}

interface PickFolderBody {
  title?: string;
  initial_path?: string;
}

const createProjectBodySchema = {
  type: "object",
  properties: {
    parent_directory: { type: "string", minLength: 1 },
    project_name: { type: "string", minLength: 1 }
  },
  required: ["parent_directory", "project_name"],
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

const deployProjectBodySchema = {
  type: "object",
  properties: {
    remote_runtime_url: { type: "string", minLength: 1 },
    deploy_token: { type: "string", minLength: 1 }
  },
  required: ["remote_runtime_url", "deploy_token"],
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

const pickFolderBodySchema = {
  type: "object",
  properties: {
    title: { type: "string", minLength: 1 },
    initial_path: { type: "string", minLength: 1 }
  },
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

function slugifyProjectName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeRuntimeUrl(runtimeUrl: string): string {
  return runtimeUrl.trim().replace(/\/+$/, "");
}

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await access(targetPath, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function ensureProjectRootAvailable(projectRoot: string): Promise<void> {
  if (!(await pathExists(projectRoot))) {
    return;
  }

  const entries = await readdir(projectRoot);

  if (entries.length === 0) {
    return;
  }

  if (entries.includes(TEMBRIC_CONFIG_FILENAME)) {
    throw new Error(`A Tembric project already exists at "${projectRoot}".`);
  }

  throw new Error(
    `Cannot create project at "${projectRoot}" because the folder already exists and is not empty.`
  );
}

export interface CreateStudioServerAppOptions {
  runtimeBaseUrl?: string;
  starterProjectPath?: string;
  defaultProjectsDirectory?: string;
  state?: StudioServerState;
  fetchImplementation?: typeof fetch;
  directoryPickerImplementation?: StudioServerOptions["directoryPickerImplementation"];
}

export function createApp(options: CreateStudioServerAppOptions = {}): FastifyInstance {
  const defaults = createDefaultStudioServerOptions();
  const studioOptions: StudioServerOptions = {
    runtimeBaseUrl: options.runtimeBaseUrl ?? defaults.runtimeBaseUrl,
    starterProjectPath: options.starterProjectPath ?? defaults.starterProjectPath,
    defaultProjectsDirectory: options.defaultProjectsDirectory ?? defaults.defaultProjectsDirectory,
    state: options.state ?? defaults.state,
    fetchImplementation: options.fetchImplementation ?? defaults.fetchImplementation,
    directoryPickerImplementation:
      options.directoryPickerImplementation ?? defaults.directoryPickerImplementation
  };
  const app = Fastify({
    logger: true
  });

  app.get("/api/status", async () => {
    const currentProjectRoot = studioOptions.state.getCurrentProjectRoot();

    return {
      current_project_root: currentProjectRoot ?? null,
      starter_project_root: studioOptions.starterProjectPath,
      default_projects_directory: studioOptions.defaultProjectsDirectory,
      runtime_url: studioOptions.runtimeBaseUrl
    };
  });

  app.post<{ Body: PickFolderBody }>(
    "/api/system/pick-folder",
    {
      schema: {
        body: pickFolderBodySchema
      }
    },
    async (request, reply) => {
      const selectedPath = await studioOptions.directoryPickerImplementation({
        title: request.body.title,
        initialDirectory: request.body.initial_path
      });

      return reply.send({
        selected_path: selectedPath
      });
    }
  );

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
      const projectName = request.body.project_name.trim();

      if (!projectName) {
        return reply.code(400).send({
          error: {
            code: "INVALID_PROJECT_NAME",
            message: "Project name cannot be empty."
          }
        });
      }

      const projectId = slugifyProjectName(projectName);

      if (!projectId) {
        return reply.code(400).send({
          error: {
            code: "INVALID_PROJECT_NAME",
            message: "Project name must include letters or numbers."
          }
        });
      }

      const projectRoot = path.resolve(request.body.parent_directory, projectId);
      await ensureProjectRootAvailable(projectRoot);

      const config: TembricProjectConfig = {
        project_name: projectName,
        project_id: projectId,
        format_version: 1
      };
      const createdProjectRoot = await createProject(projectRoot, config);
      const project = await loadProject(createdProjectRoot);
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

  app.post<{ Body: DeployProjectBody }>(
    "/api/deploy",
    {
      schema: {
        body: deployProjectBodySchema
      }
    },
    async (request, reply) => {
      const currentProject = await readCurrentProject(studioOptions.state);
      const remoteRuntimeUrl = normalizeRuntimeUrl(request.body.remote_runtime_url);
      const updatedConfig: TembricProjectConfig = {
        ...currentProject.config,
        remote_runtime_url: remoteRuntimeUrl
      };

      await saveProjectConfig(currentProject.rootPath, updatedConfig);

      const project = await loadProject(currentProject.rootPath);
      const bundle = buildRuntimeBundle(project);
      const response = await studioOptions.fetchImplementation(`${remoteRuntimeUrl}/internal/deploy`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${request.body.deploy_token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(bundle)
      });
      const responseBody = (await response.json().catch(() => null)) as unknown;

      return reply.code(response.status).send(responseBody);
    }
  );

  app.post<{ Body: DeployProjectBody }>(
    "/api/deploy/status",
    {
      schema: {
        body: deployProjectBodySchema
      }
    },
    async (request, reply) => {
      const remoteRuntimeUrl = normalizeRuntimeUrl(request.body.remote_runtime_url);
      const response = await studioOptions.fetchImplementation(`${remoteRuntimeUrl}/internal/deploy/status`, {
        method: "GET",
        headers: {
          "Authorization": `Bearer ${request.body.deploy_token}`
        }
      });
      const responseBody = (await response.json().catch(() => null)) as unknown;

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
