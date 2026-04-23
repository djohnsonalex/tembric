import type {
  ApiErrorBody,
  PlaygroundResult,
  PromptDetail,
  PromptDraft,
  ProjectView,
  RuntimeStatus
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

export async function getStatus(): Promise<{
  current_project_root: string | null;
  starter_project_root: string;
  runtime_url: string;
}> {
  return parseJson(await fetch("/api/status"));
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

export async function createProject(input: {
  projectRoot: string;
  projectName: string;
  projectId: string;
}): Promise<ProjectView> {
  const response = await parseJson<{ project: ProjectView }>(
    await fetch("/api/projects/create", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        project_root: input.projectRoot,
        project_name: input.projectName,
        project_id: input.projectId
      })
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
