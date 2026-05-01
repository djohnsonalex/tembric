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
  type LoadedProject,
  type PromptDraft,
  type RuntimeBundle,
  type TembricProjectConfig
} from "@tembric/project-spec";
import Fastify, { type FastifyInstance } from "fastify";
import { constants } from "node:fs";
import { access, cp, mkdir, readdir } from "node:fs/promises";
import * as path from "node:path";

import {
  createDefaultStudioServerOptions,
  type StudioServerOptions,
  type StudioServerState
} from "./config.js";
import type { DeployCredentialKey } from "./deploy-credentials.js";
import {
  createVersionFromDraft,
  getNextPromptVersionNumber,
  getPromptReleaseLabels,
  getPromptVersions,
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
  project_id?: string;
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
  deploy_token?: string;
  remember_deploy_token?: boolean;
}

interface ReleaseStatusBody {
  remote_runtime_url?: string;
  deploy_token?: string;
}

interface DeployCredentialBody {
  remote_runtime_url: string;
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
    project_name: { type: "string", minLength: 1 },
    project_id: { type: "string", minLength: 1 }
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
    deploy_token: { type: "string", minLength: 1 },
    remember_deploy_token: { type: "boolean" }
  },
  required: ["remote_runtime_url"],
  additionalProperties: false
} as const;

const releaseStatusBodySchema = {
  type: "object",
  properties: {
    remote_runtime_url: { type: "string", minLength: 1 },
    deploy_token: { type: "string", minLength: 1 }
  },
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

const deployCredentialBodySchema = {
  type: "object",
  properties: {
    remote_runtime_url: { type: "string", minLength: 1 }
  },
  required: ["remote_runtime_url"],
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

async function resolveDemoProjectCopyPath(input: {
  sourceProjectRoot: string;
  defaultProjectsDirectory: string;
}): Promise<string> {
  const sourceProject = await loadProject(input.sourceProjectRoot);
  const baseProjectRoot = path.resolve(
    input.defaultProjectsDirectory,
    sourceProject.config.project_id
  );

  if (!(await pathExists(baseProjectRoot))) {
    return baseProjectRoot;
  }

  try {
    await loadProject(baseProjectRoot);
    return baseProjectRoot;
  } catch {
    for (let index = 2; index < 100; index += 1) {
      const candidate = `${baseProjectRoot}-${index}`;

      if (!(await pathExists(candidate))) {
        return candidate;
      }
    }
  }

  throw new Error(`Could not find an available demo project folder near "${baseProjectRoot}".`);
}

async function copyDemoProjectIfNeeded(input: {
  sourceProjectRoot: string;
  defaultProjectsDirectory: string;
}): Promise<string> {
  const targetProjectRoot = await resolveDemoProjectCopyPath(input);

  if (await pathExists(targetProjectRoot)) {
    return targetProjectRoot;
  }

  await mkdir(input.defaultProjectsDirectory, { recursive: true });
  await cp(input.sourceProjectRoot, targetProjectRoot, {
    recursive: true,
    errorOnExist: true
  });

  return targetProjectRoot;
}

interface RuntimeBundleSummaryView {
  bundle_id: string;
  created_at: string;
  activated_at: string | null;
  project_id: string;
  project_name: string;
  prompt_count: number;
  prompts: Array<{
    slug: string;
    published_version: number;
    labels: Record<string, number>;
  }>;
}

interface RemoteDeployStatusView {
  ok: boolean;
  active_source: "project" | "bundle" | "none";
  project_root: string | null;
  bundle_path: string | null;
  bundle: RuntimeBundleSummaryView | null;
}

interface ReleaseRemoteState {
  checked: boolean;
  error: string | null;
  active_source: "project" | "bundle" | "none" | null;
  project_root: string | null;
  bundle_path: string | null;
  bundle: RuntimeBundleSummaryView | null;
  project_matches: boolean | null;
}

type ReleaseStateKind =
  | "live"
  | "draft_newer"
  | "ready_to_deploy"
  | "not_deployed"
  | "remote_unknown"
  | "wrong_remote_project"
  | "remote_ahead";

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readRemoteStatusMessage(value: unknown, fallback: string): string {
  if (!isObjectRecord(value)) {
    return fallback;
  }

  const error = value.error;

  if (isObjectRecord(error) && typeof error.message === "string") {
    return error.message;
  }

  return fallback;
}

function normalizeRemoteDeployStatus(value: unknown): RemoteDeployStatusView | null {
  if (!isObjectRecord(value) || value.ok !== true) {
    return null;
  }

  const activeSource = value.active_source === "bundle"
    ? "bundle"
    : value.active_source === "none"
      ? "none"
      : "project";
  const bundle = isObjectRecord(value.bundle) ? value.bundle : null;

  return {
    ok: true,
    active_source: activeSource,
    project_root: typeof value.project_root === "string" ? value.project_root : null,
    bundle_path: typeof value.bundle_path === "string" ? value.bundle_path : null,
    bundle: bundle
      ? {
          bundle_id: typeof bundle.bundle_id === "string" ? bundle.bundle_id : "",
          created_at: typeof bundle.created_at === "string" ? bundle.created_at : "",
          activated_at: typeof bundle.activated_at === "string" ? bundle.activated_at : null,
          project_id: typeof bundle.project_id === "string" ? bundle.project_id : "",
          project_name: typeof bundle.project_name === "string" ? bundle.project_name : "",
          prompt_count: typeof bundle.prompt_count === "number" ? bundle.prompt_count : 0,
          prompts: Array.isArray(bundle.prompts)
            ? bundle.prompts
                .filter(isObjectRecord)
                .map((prompt) => ({
                  slug: typeof prompt.slug === "string" ? prompt.slug : "",
                  published_version:
                    typeof prompt.published_version === "number" ? prompt.published_version : 0,
                  labels: isObjectRecord(prompt.labels)
                    ? Object.fromEntries(
                        Object.entries(prompt.labels).filter((entry): entry is [string, number] => typeof entry[1] === "number")
                      )
                    : {}
                }))
                .filter((prompt) => prompt.slug)
            : []
        }
      : null
  };
}

function createDeployCredentialKey(
  project: LoadedProject,
  remoteRuntimeUrl: string
): DeployCredentialKey {
  return {
    projectId: project.config.project_id,
    remoteRuntimeUrl: normalizeRuntimeUrl(remoteRuntimeUrl)
  };
}

async function resolveDeployToken(input: {
  project: LoadedProject;
  remoteRuntimeUrl: string;
  explicitDeployToken?: string | undefined;
  options: Pick<StudioServerOptions, "deployCredentialStore">;
}): Promise<string | undefined> {
  const explicitDeployToken = input.explicitDeployToken?.trim();

  if (explicitDeployToken) {
    return explicitDeployToken;
  }

  return input.options.deployCredentialStore.get(
    createDeployCredentialKey(input.project, input.remoteRuntimeUrl)
  );
}

async function loadRemoteDeployState(
  body: ReleaseStatusBody | undefined,
  project: LoadedProject,
  options: Pick<StudioServerOptions, "fetchImplementation" | "deployCredentialStore">
): Promise<Omit<ReleaseRemoteState, "project_matches">> {
  const remoteRuntimeUrl = body?.remote_runtime_url?.trim();

  if (!remoteRuntimeUrl) {
    return {
      checked: false,
      error: null,
      active_source: null,
      project_root: null,
      bundle_path: null,
      bundle: null
    };
  }

  const deployToken = await resolveDeployToken({
    project,
    remoteRuntimeUrl,
    explicitDeployToken: body?.deploy_token,
    options
  });

  if (!deployToken) {
    return {
      checked: false,
      error: null,
      active_source: null,
      project_root: null,
      bundle_path: null,
      bundle: null
    };
  }

  try {
    const normalizedRemoteRuntimeUrl = normalizeRuntimeUrl(remoteRuntimeUrl);
    const response = await options.fetchImplementation(`${normalizedRemoteRuntimeUrl}/internal/deploy/status`, {
      method: "GET",
      headers: {
        "Authorization": `Bearer ${deployToken}`
      }
    });
    const responseBody = (await response.json().catch(() => null)) as unknown;

    if (!response.ok) {
      return {
        checked: true,
        error: readRemoteStatusMessage(
          responseBody,
          `Remote deploy status failed with status ${response.status}.`
        ),
        active_source: null,
        project_root: null,
        bundle_path: null,
        bundle: null
      };
    }

    const remoteStatus = normalizeRemoteDeployStatus(responseBody);

    if (!remoteStatus) {
      return {
        checked: true,
        error: "Remote deploy status response was not recognized.",
        active_source: null,
        project_root: null,
        bundle_path: null,
        bundle: null
      };
    }

    return {
      checked: true,
      error: null,
      active_source: remoteStatus.active_source,
      project_root: remoteStatus.project_root,
      bundle_path: remoteStatus.bundle_path,
      bundle: remoteStatus.bundle
    };
  } catch (error) {
    return {
      checked: true,
      error: error instanceof Error ? error.message : "Unknown remote deploy status error.",
      active_source: null,
      project_root: null,
      bundle_path: null,
      bundle: null
    };
  }
}

function getRemotePromptVersion(
  bundle: RuntimeBundleSummaryView | null,
  slug: string
): number | null {
  const remotePrompt = bundle?.prompts.find((prompt) => prompt.slug === slug);

  if (!remotePrompt) {
    return null;
  }

  return remotePrompt.labels.production ?? remotePrompt.published_version;
}

function getPromptReleaseState(input: {
  latestVersion: number;
  localPublishedVersion: number;
  remote: ReleaseRemoteState;
  remoteActiveVersion: number | null;
  localVersionNumbers: Set<number>;
}): ReleaseStateKind {
  if (!input.remote.checked || input.remote.error) {
    return "remote_unknown";
  }

  if (!input.remote.bundle) {
    return "not_deployed";
  }

  if (input.remote.project_matches === false) {
    return "wrong_remote_project";
  }

  if (input.remoteActiveVersion === null) {
    return "ready_to_deploy";
  }

  if (!input.localVersionNumbers.has(input.remoteActiveVersion)) {
    return "remote_ahead";
  }

  if (input.localPublishedVersion !== input.remoteActiveVersion) {
    return "ready_to_deploy";
  }

  if (input.latestVersion > input.localPublishedVersion) {
    return "draft_newer";
  }

  return "live";
}

function createLocalBundleSummary(bundle: RuntimeBundle) {
  return {
    bundle_id: bundle.bundle_id,
    created_at: bundle.created_at,
    project_id: bundle.project.project_id,
    project_name: bundle.project.project_name,
    prompt_count: bundle.prompts.length
  };
}

async function createReleaseStatusView(
  project: LoadedProject,
  remoteStateInput: Omit<ReleaseRemoteState, "project_matches">
) {
  const localBundle = buildRuntimeBundle(project);
  const remoteState: ReleaseRemoteState = {
    ...remoteStateInput,
    project_matches: remoteStateInput.bundle
      ? remoteStateInput.bundle.project_id === project.config.project_id
      : null
  };

  return {
    ok: true,
    project: {
      project_id: project.config.project_id,
      project_name: project.config.project_name,
      root_path: project.rootPath
    },
    local_bundle: createLocalBundleSummary(localBundle),
    remote: remoteState,
    prompts: [...project.prompts.values()]
      .sort((left, right) => left.slug.localeCompare(right.slug))
      .map((prompt) => {
        const versions = getPromptVersions(prompt);
        const latestVersion = versions[0]?.version ?? prompt.release.published_version;
        const localPublishedVersion = prompt.release.published_version;
        const remoteActiveVersion = remoteState.project_matches === false
          ? null
          : getRemotePromptVersion(remoteState.bundle, prompt.slug);
        const localVersionNumbers = new Set(versions.map((version) => version.version));
        const state = getPromptReleaseState({
          latestVersion,
          localPublishedVersion,
          remote: remoteState,
          remoteActiveVersion,
          localVersionNumbers
        });
        const publishedPromptVersion = prompt.versions.get(localPublishedVersion);

        return {
          slug: prompt.slug,
          name: publishedPromptVersion?.name ?? versions[0]?.name ?? prompt.slug,
          latest_version: latestVersion,
          local_published_version: localPublishedVersion,
          labels: getPromptReleaseLabels(prompt),
          remote_active_version: remoteActiveVersion,
          state,
          latest_is_unpublished: latestVersion > localPublishedVersion,
          pending_deploy:
            remoteState.checked
            && !remoteState.error
            && remoteState.project_matches !== false
            && remoteActiveVersion !== localPublishedVersion
        };
      })
  };
}

export interface CreateStudioServerAppOptions {
  runtimeBaseUrl?: string;
  starterProjectPath?: string;
  demoProjectPath?: string;
  defaultProjectsDirectory?: string;
  repoEnvPath?: string;
  state?: StudioServerState;
  fetchImplementation?: typeof fetch;
  directoryPickerImplementation?: StudioServerOptions["directoryPickerImplementation"];
  deployCredentialStore?: StudioServerOptions["deployCredentialStore"];
}

export function createApp(options: CreateStudioServerAppOptions = {}): FastifyInstance {
  const defaults = createDefaultStudioServerOptions();
  const studioOptions: StudioServerOptions = {
    runtimeBaseUrl: options.runtimeBaseUrl ?? defaults.runtimeBaseUrl,
    starterProjectPath: options.starterProjectPath ?? defaults.starterProjectPath,
    demoProjectPath: options.demoProjectPath ?? defaults.demoProjectPath,
    defaultProjectsDirectory: options.defaultProjectsDirectory ?? defaults.defaultProjectsDirectory,
    repoEnvPath: options.repoEnvPath ?? defaults.repoEnvPath,
    state: options.state ?? defaults.state,
    fetchImplementation: options.fetchImplementation ?? defaults.fetchImplementation,
    directoryPickerImplementation:
      options.directoryPickerImplementation ?? defaults.directoryPickerImplementation,
    deployCredentialStore: options.deployCredentialStore ?? defaults.deployCredentialStore
  };
  const app = Fastify({
    logger: true
  });

  app.get("/api/status", async () => {
    const currentProjectRoot = studioOptions.state.getCurrentProjectRoot();

    return {
      current_project_root: currentProjectRoot ?? null,
      starter_project_root: studioOptions.starterProjectPath,
      demo_project_root: studioOptions.demoProjectPath,
      default_projects_directory: studioOptions.defaultProjectsDirectory,
      runtime_url: studioOptions.runtimeBaseUrl,
      env_file_path: studioOptions.repoEnvPath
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

  app.post(
    "/api/projects/open-demo",
    async (_request, reply) => {
      const projectRoot = await copyDemoProjectIfNeeded({
        sourceProjectRoot: studioOptions.demoProjectPath,
        defaultProjectsDirectory: studioOptions.defaultProjectsDirectory
      });
      const project = await loadProject(projectRoot);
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

      const projectId = request.body.project_id?.trim() || slugifyProjectName(projectName);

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

  app.post<{ Body: DeployCredentialBody }>(
    "/api/deploy/credential/status",
    {
      schema: {
        body: deployCredentialBodySchema
      }
    },
    async (request, reply) => {
      const project = await readCurrentProject(studioOptions.state);
      const remoteRuntimeUrl = normalizeRuntimeUrl(request.body.remote_runtime_url);
      const deployToken = await studioOptions.deployCredentialStore.get(
        createDeployCredentialKey(project, remoteRuntimeUrl)
      );

      return reply.send({
        configured: Boolean(deployToken),
        storage_kind: studioOptions.deployCredentialStore.storageKind,
        can_persist: studioOptions.deployCredentialStore.canPersist
      });
    }
  );

  app.post<{ Body: DeployCredentialBody }>(
    "/api/deploy/credential/clear",
    {
      schema: {
        body: deployCredentialBodySchema
      }
    },
    async (request, reply) => {
      const project = await readCurrentProject(studioOptions.state);
      const remoteRuntimeUrl = normalizeRuntimeUrl(request.body.remote_runtime_url);
      await studioOptions.deployCredentialStore.delete(
        createDeployCredentialKey(project, remoteRuntimeUrl)
      );

      return reply.send({
        ok: true,
        configured: false,
        storage_kind: studioOptions.deployCredentialStore.storageKind,
        can_persist: studioOptions.deployCredentialStore.canPersist
      });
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
      const deployToken = await resolveDeployToken({
        project: currentProject,
        remoteRuntimeUrl,
        explicitDeployToken: request.body.deploy_token,
        options: studioOptions
      });

      if (!deployToken) {
        return reply.code(400).send({
          error: {
            code: "DEPLOY_TOKEN_REQUIRED",
            message: "Enter a deploy token or remember one on this device before deploying."
          }
        });
      }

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
          "Authorization": `Bearer ${deployToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(bundle)
      });
      const responseBody = (await response.json().catch(() => null)) as unknown;

      if (response.ok && request.body.remember_deploy_token && request.body.deploy_token?.trim()) {
        await studioOptions.deployCredentialStore.set(
          createDeployCredentialKey(project, remoteRuntimeUrl),
          request.body.deploy_token.trim()
        );
      }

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
      const currentProject = await readCurrentProject(studioOptions.state);
      const remoteRuntimeUrl = normalizeRuntimeUrl(request.body.remote_runtime_url);
      const deployToken = await resolveDeployToken({
        project: currentProject,
        remoteRuntimeUrl,
        explicitDeployToken: request.body.deploy_token,
        options: studioOptions
      });

      if (!deployToken) {
        return reply.code(400).send({
          error: {
            code: "DEPLOY_TOKEN_REQUIRED",
            message: "Enter a deploy token or remember one on this device before checking the deployed runtime."
          }
        });
      }

      const response = await studioOptions.fetchImplementation(`${remoteRuntimeUrl}/internal/deploy/status`, {
        method: "GET",
        headers: {
          "Authorization": `Bearer ${deployToken}`
        }
      });
      const responseBody = (await response.json().catch(() => null)) as unknown;

      if (response.ok && request.body.remember_deploy_token && request.body.deploy_token?.trim()) {
        await studioOptions.deployCredentialStore.set(
          createDeployCredentialKey(currentProject, remoteRuntimeUrl),
          request.body.deploy_token.trim()
        );
      }

      return reply.code(response.status).send(responseBody);
    }
  );

  app.post<{ Body: ReleaseStatusBody | undefined }>(
    "/api/release/status",
    {
      schema: {
        body: releaseStatusBodySchema
      }
    },
    async (request, reply) => {
      const project = await readCurrentProject(studioOptions.state);
      const remoteState = await loadRemoteDeployState(request.body, project, studioOptions);

      return reply.send(await createReleaseStatusView(project, remoteState));
    }
  );

  app.get("/api/runtime/status", async () => {
    const currentProjectRoot = studioOptions.state.getCurrentProjectRoot();
    const status = {
      runtime_url: studioOptions.runtimeBaseUrl,
      current_project_root: currentProjectRoot ?? null,
      healthy: false,
      synced: false,
      env_file_path: studioOptions.repoEnvPath,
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
