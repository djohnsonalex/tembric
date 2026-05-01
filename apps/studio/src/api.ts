import type {
  ApiErrorBody,
  DeployCredentialStatus,
  PlaygroundResult,
  PromptDetail,
  PromptDraft,
  ProjectView,
  ReleaseStatus,
  RemoteDeployStatus,
  RuntimeDeployResponse,
  RuntimeStatus,
  StudioStatus
} from "./types";

async function parseJson<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => null)) as T | ApiErrorBody | null;

  if (!response.ok) {
    const message =
      typeof body === "object" && body !== null && "error" in body && body.error?.message
        ? body.error.message
        : `Request failed with status ${response.status}.`;
    throw new Error(message);
  }

  return body as T;
}

export async function getStatus(): Promise<StudioStatus> {
  return parseJson(await fetch("/api/status"));
}

export async function pickFolder(input: {
  title?: string | undefined;
  initialPath?: string | undefined;
}): Promise<string | null> {
  const response = await parseJson<{ selected_path: string | null }>(
    await fetch("/api/system/pick-folder", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        title: input.title,
        initial_path: input.initialPath
      })
    })
  );

  return response.selected_path;
}

export async function getProject(): Promise<ProjectView> {
  const response = await parseJson<{ project: ProjectView }>(await fetch("/api/project"));
  return response.project;
}

export async function openProject(projectRoot: string): Promise<ProjectView> {
  const response = await parseJson<{ project: ProjectView }>(
    await fetch("/api/projects/open", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        project_root: projectRoot
      })
    })
  );

  return response.project;
}

export async function openDemoProject(): Promise<ProjectView> {
  const response = await parseJson<{ project: ProjectView }>(
    await fetch("/api/projects/open-demo", {
      method: "POST"
    })
  );

  return response.project;
}

export async function createProject(input: {
  parentDirectory: string;
  projectName: string;
  projectId?: string | undefined;
}): Promise<ProjectView> {
  const response = await parseJson<{ project: ProjectView }>(
    await fetch("/api/projects/create", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        parent_directory: input.parentDirectory,
        project_name: input.projectName,
        ...(input.projectId?.trim() ? { project_id: input.projectId.trim() } : {})
      })
    })
  );

  return response.project;
}

export async function updateProjectConfig(config: ProjectView["config"]): Promise<ProjectView> {
  const response = await parseJson<{ project: ProjectView }>(
    await fetch("/api/project/config", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(config)
    })
  );

  return response.project;
}

export async function getPrompt(slug: string): Promise<PromptDetail> {
  const response = await parseJson<{ prompt: PromptDetail }>(await fetch(`/api/prompts/${slug}`));
  return response.prompt;
}

export async function savePromptVersion(
  slug: string,
  prompt: PromptDraft,
  publish: boolean
): Promise<PromptDetail> {
  const response = await parseJson<{ prompt: PromptDetail }>(
    await fetch(`/api/prompts/${slug}/versions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        prompt,
        publish
      })
    })
  );

  return response.prompt;
}

export async function publishPromptVersion(slug: string, version: number): Promise<PromptDetail> {
  const response = await parseJson<{ prompt: PromptDetail }>(
    await fetch(`/api/prompts/${slug}/publish`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        version
      })
    })
  );

  return response.prompt;
}

export async function runPlayground(
  prompt: PromptDraft,
  variables: Record<string, unknown>
): Promise<PlaygroundResult> {
  return parseJson(
    await fetch("/api/playground/run", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        prompt,
        variables
      })
    })
  );
}

export async function getRuntimeStatus(): Promise<RuntimeStatus> {
  return parseJson(await fetch("/api/runtime/status"));
}

export async function deployProject(input: {
  remoteRuntimeUrl: string;
  deployToken?: string | undefined;
  rememberDeployToken?: boolean | undefined;
}): Promise<RuntimeDeployResponse> {
  return parseJson(
    await fetch("/api/deploy", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        remote_runtime_url: input.remoteRuntimeUrl,
        ...(input.deployToken?.trim() ? { deploy_token: input.deployToken } : {}),
        remember_deploy_token: input.rememberDeployToken
      })
    })
  );
}

export async function getRemoteDeployStatus(input: {
  remoteRuntimeUrl: string;
  deployToken?: string | undefined;
  rememberDeployToken?: boolean | undefined;
}): Promise<RemoteDeployStatus> {
  return parseJson(
    await fetch("/api/deploy/status", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        remote_runtime_url: input.remoteRuntimeUrl,
        ...(input.deployToken?.trim() ? { deploy_token: input.deployToken } : {}),
        remember_deploy_token: input.rememberDeployToken
      })
    })
  );
}

export async function getDeployCredentialStatus(input: {
  remoteRuntimeUrl: string;
}): Promise<DeployCredentialStatus> {
  return parseJson(
    await fetch("/api/deploy/credential/status", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        remote_runtime_url: input.remoteRuntimeUrl
      })
    })
  );
}

export async function clearDeployCredential(input: {
  remoteRuntimeUrl: string;
}): Promise<DeployCredentialStatus> {
  return parseJson(
    await fetch("/api/deploy/credential/clear", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        remote_runtime_url: input.remoteRuntimeUrl
      })
    })
  );
}

export async function getReleaseStatus(input: {
  remoteRuntimeUrl?: string | undefined;
  deployToken?: string | undefined;
} = {}): Promise<ReleaseStatus> {
  return parseJson(
    await fetch("/api/release/status", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        ...(input.remoteRuntimeUrl?.trim()
          ? { remote_runtime_url: input.remoteRuntimeUrl }
          : {}),
        ...(input.deployToken?.trim()
          ? { deploy_token: input.deployToken }
          : {})
      })
    })
  );
}
