import {
  useEffect,
  useMemo,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode
} from "react";

import {
  createProject,
  deployProject,
  getRemoteDeployStatus,
  getReleaseStatus,
  getProject,
  getPrompt,
  getRuntimeStatus,
  getStatus,
  openProject,
  pickFolder,
  publishPromptVersion,
  runPlayground,
  savePromptVersion
} from "../api";
import type {
  PlaygroundResult,
  PromptDetail,
  PromptDraft,
  PromptSummary,
  PromptVersion,
  ProjectView,
  ProviderName,
  ReleasePromptState,
  ReleaseStateKind,
  ReleaseStatus,
  RemoteDeployStatus,
  RuntimeDeployResponse,
  RuntimeStatus,
  StudioStatus
} from "../types";

type View = "home" | "project" | "editor" | "playground" | "versions" | "runtime" | "settings";
type ModelConfigPatch = Omit<Partial<PromptDraft["model_config"]>, "temperature" | "max_tokens"> & {
  temperature?: number | undefined;
  max_tokens?: number | undefined;
};

const defaultVariablesSchema = {
  type: "object",
  properties: {
    input_text: {
      type: "string"
    }
  },
  required: ["input_text"]
};

const defaultDraft: PromptDraft = {
  slug: "new-prompt",
  name: "New prompt",
  system_prompt: "You are a helpful assistant.",
  user_template: "Handle this input:\n\n{{input_text}}",
  variables_schema: defaultVariablesSchema,
  model_config: {
    target: {
      kind: "direct",
      provider: "openai"
    },
    model: "gpt-5-mini",
    max_tokens: 1000
  },
  output_schema: null
};

const providerModelSuggestions: Record<ProviderName, string[]> = {
  openai: ["gpt-5-mini", "gpt-5", "gpt-4.1-mini"],
  anthropic: ["claude-sonnet-4", "claude-haiku-4.5"],
  google: ["gemini-2.5-flash", "gemini-2.5-pro"],
  xai: ["grok-4"]
};

function cloneDraft(draft: PromptDraft): PromptDraft {
  return structuredClone(draft);
}

function draftFromVersion(version: PromptVersion): PromptDraft {
  return {
    slug: version.slug,
    name: version.name,
    system_prompt: version.system_prompt,
    user_template: version.user_template,
    variables_schema: version.variables_schema,
    model_config: version.model_config,
    output_schema: version.output_schema
  };
}

function formatJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

function parseJsonObject(label: string, value: string): Record<string, unknown> {
  const parsed = JSON.parse(value) as unknown;

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${label} must be a JSON object.`);
  }

  return parsed as Record<string, unknown>;
}

function getPublishedVersion(prompt: PromptDetail | null): PromptVersion | undefined {
  return prompt?.versions.find((version) => version.version === prompt.published_version);
}

function getLatestVersion(prompt: PromptDetail | null): PromptVersion | undefined {
  return prompt?.versions[0];
}

function getSchemaProperties(schema: Record<string, unknown>): string[] {
  const properties = schema.properties;

  if (typeof properties !== "object" || properties === null || Array.isArray(properties)) {
    return [];
  }

  return Object.keys(properties);
}

function buildVariablesFromSchema(schema: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(getSchemaProperties(schema).map((property) => [property, ""]));
}

function getEndpoint(runtimeUrl: string | undefined, slug: string | undefined): string {
  if (!runtimeUrl || !slug) {
    return "Open a project and select a prompt to see the endpoint.";
  }

  return `${runtimeUrl.replace(/\/$/, "")}/v1/prompts/${slug}/run`;
}

function formatVersion(version: number | null | undefined): string {
  return typeof version === "number" && version > 0 ? `v${version}` : "Unknown";
}

function getReleaseStateLabel(state: ReleaseStateKind): string {
  switch (state) {
    case "live":
      return "Live";
    case "draft_newer":
      return "Draft newer";
    case "ready_to_deploy":
      return "Ready to deploy";
    case "not_deployed":
      return "Not deployed";
    case "remote_unknown":
      return "Remote unknown";
    case "wrong_remote_project":
      return "Wrong remote project";
    case "remote_ahead":
      return "Remote ahead";
  }
}

function getReleaseStateTone(state: ReleaseStateKind): "neutral" | "success" | "warning" | "danger" {
  switch (state) {
    case "live":
      return "success";
    case "ready_to_deploy":
    case "draft_newer":
    case "not_deployed":
    case "remote_unknown":
      return "warning";
    case "wrong_remote_project":
    case "remote_ahead":
      return "danger";
  }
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

function joinDisplayPath(parentDirectory: string, childDirectory: string): string {
  const trimmedParentDirectory = parentDirectory.replace(/[\\/]+$/, "");

  if (!trimmedParentDirectory) {
    return childDirectory;
  }

  const separator = trimmedParentDirectory.includes("\\") ? "\\" : "/";
  return `${trimmedParentDirectory}${separator}${childDirectory}`;
}

function isGpt5TemperatureUnsupported(draft: PromptDraft): boolean {
  return draft.model_config.target.provider === "openai"
    && draft.model_config.model.trim().toLowerCase().startsWith("gpt-5");
}

function applyModelConfigPatch(
  current: PromptDraft["model_config"],
  patch: ModelConfigPatch
): PromptDraft["model_config"] {
  const next = {
    ...current
  };

  if (patch.target) {
    next.target = patch.target;
  }

  if (typeof patch.model === "string") {
    next.model = patch.model;
  }

  if ("temperature" in patch) {
    if (typeof patch.temperature === "number") {
      next.temperature = patch.temperature;
    } else {
      delete next.temperature;
    }
  }

  if ("max_tokens" in patch) {
    if (typeof patch.max_tokens === "number") {
      next.max_tokens = patch.max_tokens;
    } else {
      delete next.max_tokens;
    }
  }

  return next;
}

function Badge({ tone = "neutral", children }: { tone?: "neutral" | "success" | "warning" | "danger"; children: ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

function ReleaseStateBadge({ state }: { state: ReleaseStateKind }) {
  return <Badge tone={getReleaseStateTone(state)}>{getReleaseStateLabel(state)}</Badge>;
}

function Button({
  variant = "secondary",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger" }) {
  return <button {...props} className={`button button-${variant} ${props.className ?? ""}`} />;
}

export function App() {
  const [view, setView] = useState<View>("home");
  const [status, setStatus] = useState<StudioStatus | null>(null);
  const [project, setProject] = useState<ProjectView | null>(null);
  const [runtimeStatus, setRuntimeStatus] = useState<RuntimeStatus | null>(null);
  const [remoteRuntimeUrl, setRemoteRuntimeUrl] = useState("");
  const [deployToken, setDeployToken] = useState("");
  const [deployResult, setDeployResult] = useState<RuntimeDeployResponse | null>(null);
  const [remoteDeployStatus, setRemoteDeployStatus] = useState<RemoteDeployStatus | null>(null);
  const [releaseStatus, setReleaseStatus] = useState<ReleaseStatus | null>(null);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<PromptDetail | null>(null);
  const [draft, setDraft] = useState<PromptDraft>(cloneDraft(defaultDraft));
  const [schemaText, setSchemaText] = useState(formatJson(defaultVariablesSchema));
  const [outputSchemaText, setOutputSchemaText] = useState("");
  const [playgroundVariables, setPlaygroundVariables] = useState<Record<string, unknown>>({});
  const [playgroundVariablesText, setPlaygroundVariablesText] = useState("{}");
  const [playgroundResult, setPlaygroundResult] = useState<PlaygroundResult | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    void refreshInitialState();
  }, []);

  useEffect(() => {
    if (!selectedSlug || selectedSlug === "__new__") {
      setPrompt(null);
      return;
    }

    void loadPrompt(selectedSlug);
  }, [selectedSlug]);

  useEffect(() => {
    setRemoteRuntimeUrl(project?.config.remote_runtime_url ?? "");
    setDeployResult(null);
    setRemoteDeployStatus(null);
    setReleaseStatus(null);
    if (project) {
      void refreshReleaseStatus({
        remoteRuntimeUrl: project.config.remote_runtime_url ?? "",
        deployToken,
        allowWithoutProject: true
      });
    }
  }, [project?.root_path, project?.config.remote_runtime_url]);

  useEffect(() => {
    const nextVariables = buildVariablesFromSchema(draft.variables_schema);
    setPlaygroundVariables(nextVariables);
    setPlaygroundVariablesText(formatJson(nextVariables));
  }, [draft.variables_schema]);

  const selectedPromptSummary = useMemo(
    () => project?.prompts.find((summary) => summary.slug === selectedSlug),
    [project, selectedSlug]
  );
  const selectedReleaseState = useMemo(
    () => releaseStatus?.prompts.find((state) => state.slug === (selectedSlug === "__new__" ? draft.slug : selectedSlug ?? draft.slug)),
    [releaseStatus, selectedSlug, draft.slug]
  );
  const endpoint = getEndpoint(
    runtimeStatus?.runtime_url ?? status?.runtime_url,
    project ? draft.slug : undefined
  );
  const hasUnsupportedTemperature = isGpt5TemperatureUnsupported(draft)
    && typeof draft.model_config.temperature === "number";

  async function runAction<T>(action: () => Promise<T>, successMessage?: string): Promise<T | undefined> {
    setIsBusy(true);
    setError(null);
    setMessage(null);

    try {
      const result = await action();

      if (successMessage) {
        setMessage(successMessage);
      }

      return result;
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Unknown error.");
      return undefined;
    } finally {
      setIsBusy(false);
    }
  }

  async function refreshInitialState() {
    const nextStatus = await runAction(() => getStatus());

    if (!nextStatus) {
      return;
    }

    setStatus(nextStatus);

    if (nextStatus.current_project_root) {
      const nextProject = await runAction(() => getProject());

      if (nextProject) {
        setProject(nextProject);
        setSelectedSlug(nextProject.prompts[0]?.slug ?? null);
        setView(nextProject.prompts.length > 0 ? "editor" : "project");
      }
    }

    await refreshRuntimeStatus();
  }

  async function refreshProject() {
    const nextProject = await runAction(() => getProject());

    if (nextProject) {
      setProject(nextProject);
    }
  }

  async function refreshRuntimeStatus() {
    const nextRuntimeStatus = await runAction(() => getRuntimeStatus());

    if (nextRuntimeStatus) {
      setRuntimeStatus(nextRuntimeStatus);
    }
  }

  async function refreshReleaseStatus(input: {
    remoteRuntimeUrl?: string | undefined;
    deployToken?: string | undefined;
    allowWithoutProject?: boolean | undefined;
  } = {}) {
    if (!project && !input.allowWithoutProject) {
      setReleaseStatus(null);
      return;
    }

    try {
      const nextReleaseStatus = await getReleaseStatus({
        remoteRuntimeUrl: input.remoteRuntimeUrl ?? remoteRuntimeUrl,
        deployToken: input.deployToken ?? deployToken
      });
      setReleaseStatus(nextReleaseStatus);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Unknown release status error.");
    }
  }

  async function loadPrompt(slug: string) {
    const nextPrompt = await runAction(() => getPrompt(slug));

    if (!nextPrompt) {
      return;
    }

    setPrompt(nextPrompt);
    seedDraftFromVersion(getPublishedVersion(nextPrompt) ?? getLatestVersion(nextPrompt));
  }

  function seedDraftFromVersion(version: PromptVersion | undefined) {
    const nextDraft = version ? draftFromVersion(version) : cloneDraft(defaultDraft);

    setDraft(nextDraft);
    setSchemaText(formatJson(nextDraft.variables_schema));
    setOutputSchemaText(nextDraft.output_schema ? formatJson(nextDraft.output_schema) : "");
    setPlaygroundResult(null);
  }

  async function handleOpenProject(projectRoot: string) {
    const nextProject = await runAction(() => openProject(projectRoot), "Project opened");

    if (nextProject) {
      setProject(nextProject);
      setSelectedSlug(nextProject.prompts[0]?.slug ?? null);
      setView(nextProject.prompts.length > 0 ? "editor" : "project");
      await refreshRuntimeStatus();
    }
  }

  async function handleCreateProject(input: { parentDirectory: string; projectName: string }) {
    const nextProject = await runAction(() => createProject(input), "Project created");

    if (nextProject) {
      setProject(nextProject);
      setSelectedSlug(null);
      setView("project");
      await refreshRuntimeStatus();
    }
  }

  async function handlePickFolder(input: {
    title: string;
    initialPath?: string | undefined;
  }): Promise<string | null> {
    const selectedPath = await runAction(() => pickFolder(input));
    return selectedPath ?? null;
  }

  function startNewPrompt() {
    const nextDraft = cloneDraft(defaultDraft);
    setSelectedSlug("__new__");
    setPrompt(null);
    setDraft(nextDraft);
    setSchemaText(formatJson(nextDraft.variables_schema));
    setOutputSchemaText("");
    setPlaygroundResult(null);
    setView("editor");
  }

  function buildDraftForSubmit(): PromptDraft {
    const variablesSchema = parseJsonObject("Variables schema", schemaText);
    const outputSchema = outputSchemaText.trim()
      ? parseJsonObject("Output schema", outputSchemaText)
      : null;
    const modelConfig = { ...draft.model_config };

    if (isGpt5TemperatureUnsupported(draft) || typeof modelConfig.temperature === "undefined") {
      delete modelConfig.temperature;
    }

    if (typeof modelConfig.max_tokens === "undefined") {
      delete modelConfig.max_tokens;
    }

    return {
      ...draft,
      slug: draft.slug.trim(),
      name: draft.name.trim(),
      variables_schema: variablesSchema,
      model_config: modelConfig,
      output_schema: outputSchema
    };
  }

  async function handleSaveVersion(publish: boolean) {
    const nextDraft = buildDraftForSubmit();
    const nextPrompt = await runAction(
      () => savePromptVersion(nextDraft.slug, nextDraft, publish),
      publish ? "Saved and published new version" : "Saved new version"
    );

    if (nextPrompt) {
      setPrompt(nextPrompt);
      setSelectedSlug(nextPrompt.slug);
      setDraft(nextDraft);
      await refreshProject();
      await refreshReleaseStatus({ allowWithoutProject: true });
    }
  }

  async function handlePublish(version: number) {
    if (!prompt) {
      return;
    }

    const nextPrompt = await runAction(
      () => publishPromptVersion(prompt.slug, version),
      `Published ${prompt.slug}@v${version}`
    );

    if (nextPrompt) {
      setPrompt(nextPrompt);
      await refreshProject();
      await refreshReleaseStatus({ allowWithoutProject: true });
    }
  }

  async function handleRunPlayground() {
    const nextDraft = buildDraftForSubmit();
    const variables = parseJsonObject("Variables", playgroundVariablesText);
    const result = await runAction(() => runPlayground(nextDraft, variables), "Playground run completed");

    if (result) {
      setPlaygroundResult(result);
    }
  }

  async function handleDeployProject() {
    const result = await runAction(
      () => deployProject({ remoteRuntimeUrl, deployToken }),
      "Deployed runtime bundle"
    );

    if (result) {
      setDeployResult(result);
      setRemoteDeployStatus({
        ok: true,
        active_source: "bundle",
        project_root: null,
        bundle_path: null,
        bundle: result.bundle
      });
      await refreshProject();
      await refreshReleaseStatus({ remoteRuntimeUrl, deployToken, allowWithoutProject: true });
    }
  }

  async function handleCheckRemoteDeployStatus() {
    const nextStatus = await runAction(
      () => getRemoteDeployStatus({ remoteRuntimeUrl, deployToken }),
      "Remote deploy status loaded"
    );

    if (nextStatus) {
      setRemoteDeployStatus(nextStatus);
      await refreshReleaseStatus({ remoteRuntimeUrl, deployToken, allowWithoutProject: true });
    }
  }

  function updateModelConfig(patch: ModelConfigPatch) {
    setDraft((current) => ({
      ...current,
      model_config: applyModelConfigPatch(current.model_config, patch)
    }));
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">T</span>
          <div>
            <strong>Tembric</strong>
            <span>Local prompt studio</span>
          </div>
        </div>
        <nav className="nav-group">
          <button className={view === "home" ? "nav-item active" : "nav-item"} onClick={() => setView("home")}>Project home</button>
          <button className={view === "project" ? "nav-item active" : "nav-item"} onClick={() => setView("project")}>Workspace</button>
          <button className={view === "runtime" ? "nav-item active" : "nav-item"} onClick={() => { setView("runtime"); void refreshRuntimeStatus(); }}>Release & runtime</button>
          <button className={view === "settings" ? "nav-item active" : "nav-item"} onClick={() => { setView("settings"); void refreshRuntimeStatus(); }}>Settings</button>
        </nav>
        <div className="sidebar-section">
          <div className="section-row">
            <span className="section-title">Prompts</span>
            <button className="icon-button" onClick={startNewPrompt} disabled={!project}>+</button>
          </div>
          {project?.prompts.length ? (
            project.prompts.map((summary) => (
              <button
                key={summary.slug}
                className={summary.slug === selectedSlug ? "prompt-row active" : "prompt-row"}
                onClick={() => {
                  setSelectedSlug(summary.slug);
                  setView("editor");
                }}
              >
                <span>{summary.name}</span>
                <small>{summary.slug}</small>
              </button>
            ))
          ) : (
            <p className="muted small">{project ? "No prompts yet." : "Create or open a project first."}</p>
          )}
        </div>
      </aside>

      <main className="workspace">
        <StatusStrip message={message} error={error} busy={isBusy} />
        {view === "home" && (
          <HomeView
            status={status}
            onOpenProject={handleOpenProject}
            onCreateProject={handleCreateProject}
            onPickFolder={handlePickFolder}
          />
        )}
        {view === "project" && (
          <ProjectViewScreen
            project={project}
            runtimeStatus={runtimeStatus}
            onNewPrompt={startNewPrompt}
            onSelectPrompt={(summary) => {
              setSelectedSlug(summary.slug);
              setView("editor");
            }}
          />
        )}
        {view === "editor" && (
          <EditorView
            draft={draft}
            prompt={prompt}
            selectedPromptSummary={selectedPromptSummary}
            selectedReleaseState={selectedReleaseState}
            schemaText={schemaText}
            outputSchemaText={outputSchemaText}
            hasUnsupportedTemperature={hasUnsupportedTemperature}
            onDraftChange={setDraft}
            onSchemaTextChange={setSchemaText}
            onOutputSchemaTextChange={setOutputSchemaText}
            onModelConfigChange={updateModelConfig}
            onSave={() => void handleSaveVersion(false)}
            onSaveAndPublish={() => void handleSaveVersion(true)}
            onRun={() => setView("playground")}
            onLoadVersion={seedDraftFromVersion}
          />
        )}
        {view === "playground" && (
          <PlaygroundView
            draft={draft}
            variablesText={playgroundVariablesText}
            variables={playgroundVariables}
            result={playgroundResult}
            onVariablesTextChange={setPlaygroundVariablesText}
            onVariableChange={(name, value) => {
              const nextVariables = {
                ...playgroundVariables,
                [name]: value
              };
              setPlaygroundVariables(nextVariables);
              setPlaygroundVariablesText(formatJson(nextVariables));
            }}
            onRun={() => void handleRunPlayground()}
          />
        )}
        {view === "versions" && (
          <VersionsView
            prompt={prompt}
            releaseState={selectedReleaseState}
            onLoadVersion={(version) => {
              seedDraftFromVersion(version);
              setView("editor");
            }}
            onPublish={(version) => void handlePublish(version.version)}
          />
        )}
        {view === "runtime" && (
          <RuntimeView
            project={project}
            runtimeStatus={runtimeStatus}
            remoteRuntimeUrl={remoteRuntimeUrl}
            deployToken={deployToken}
            deployResult={deployResult}
            remoteDeployStatus={remoteDeployStatus}
            releaseStatus={releaseStatus}
            selectedSlug={draft.slug}
            endpoint={endpoint}
            onRemoteRuntimeUrlChange={setRemoteRuntimeUrl}
            onDeployTokenChange={setDeployToken}
            onRefresh={() => {
              void refreshRuntimeStatus();
              void refreshReleaseStatus({ remoteRuntimeUrl, deployToken, allowWithoutProject: true });
            }}
            onDeploy={() => void handleDeployProject()}
            onCheckRemote={() => void handleCheckRemoteDeployStatus()}
          />
        )}
        {view === "settings" && (
          <SettingsView
            project={project}
            runtimeStatus={runtimeStatus}
            onRefresh={() => void refreshRuntimeStatus()}
          />
        )}
      </main>

      <aside className="context-rail">
        <h2>Context</h2>
        <div className="rail-card">
          <span className="label">Project</span>
          <strong>{project?.config.project_name ?? "No project open"}</strong>
          <code>{project?.root_path ?? "Open a project folder"}</code>
        </div>
        <div className="rail-card">
          <span className="label">Prompt</span>
          {project ? (
            <>
              <strong>{draft.name}</strong>
              <code>{draft.slug}</code>
              {prompt ? <Badge tone="success">Published {formatVersion(prompt.published_version)}</Badge> : <Badge tone="warning">Draft</Badge>}
            </>
          ) : (
            <>
              <strong>No prompt yet</strong>
              <span className="muted small">Create or open a project to start authoring.</span>
            </>
          )}
        </div>
        <div className="rail-card">
          <span className="label">Release</span>
          {selectedReleaseState ? (
            <>
              <div className="mini-kv"><span>Latest saved</span><strong>{formatVersion(selectedReleaseState.latest_version)}</strong></div>
              <div className="mini-kv"><span>Local production</span><strong>{formatVersion(selectedReleaseState.local_published_version)}</strong></div>
              <div className="mini-kv"><span>Remote active</span><strong>{formatVersion(selectedReleaseState.remote_active_version)}</strong></div>
              <ReleaseStateBadge state={selectedReleaseState.state} />
            </>
          ) : (
            <span className="muted small">Save and publish a prompt to track release state.</span>
          )}
        </div>
        <div className="rail-card">
          <span className="label">Endpoint</span>
          <code>{endpoint}</code>
        </div>
        <div className="rail-card">
          <span className="label">Runtime</span>
          {runtimeStatus?.healthy ? <Badge tone="success">Healthy</Badge> : <Badge tone="warning">Check runtime</Badge>}
          <span className="muted small">{runtimeStatus?.runtime_url ?? status?.runtime_url ?? "http://127.0.0.1:3000"}</span>
        </div>
        {prompt && (
          <div className="rail-actions">
            <Button variant="ghost" onClick={() => setView("versions")}>Versions</Button>
            <Button variant="ghost" onClick={() => setView("playground")}>Playground</Button>
          </div>
        )}
      </aside>
    </div>
  );
}

function StatusStrip({ message, error, busy }: { message: string | null; error: string | null; busy: boolean }) {
  if (!message && !error && !busy) {
    return null;
  }

  return (
    <div className={`status-strip ${error ? "status-error" : ""}`}>
      {busy ? "Working..." : error ?? message}
    </div>
  );
}

function HomeView({
  status,
  onOpenProject,
  onCreateProject,
  onPickFolder
}: {
  status: StudioStatus | null;
  onOpenProject: (projectRoot: string) => void;
  onCreateProject: (input: { parentDirectory: string; projectName: string }) => void;
  onPickFolder: (input: { title: string; initialPath?: string | undefined }) => Promise<string | null>;
}) {
  const [openPath, setOpenPath] = useState("");
  const [parentDirectory, setParentDirectory] = useState("");
  const [projectName, setProjectName] = useState("My Prompt Project");
  const projectId = slugifyProjectName(projectName);
  const projectRootPreview = parentDirectory && projectId
    ? joinDisplayPath(parentDirectory, projectId)
    : "Choose a folder to preview the project location.";

  useEffect(() => {
    if (status?.default_projects_directory && !parentDirectory) {
      setParentDirectory(status.default_projects_directory);
    }
  }, [parentDirectory, status?.default_projects_directory]);

  return (
    <section className="screen">
      <header className="page-header">
        <div>
          <p className="eyebrow">Local-first prompt studio</p>
          <h1>Create your first prompt project</h1>
          <p>Most people should start by creating a project. Tembric keeps prompts in local files and creates the project folder for you.</p>
        </div>
      </header>
      <div className="home-stack">
        <div className="panel home-panel home-panel-primary">
          <div className="panel-heading">
            <div>
              <h2>Create project</h2>
              <p className="muted">Choose where Tembric should store the project, then create it with one click.</p>
            </div>
            <Badge tone="success">Recommended</Badge>
          </div>
          <div className="home-fields">
            <label>
              Project name
              <input value={projectName} onChange={(event) => setProjectName(event.target.value)} />
            </label>
            <div className="folder-picker">
              <div className="folder-picker-copy">
                <span className="label">Store projects in</span>
                <code>{parentDirectory || "Choose a folder"}</code>
              </div>
              <Button
                onClick={async () => {
                  const selectedPath = await onPickFolder({
                    title: "Choose where Tembric should store projects",
                    initialPath: parentDirectory || status?.default_projects_directory
                  });

                  if (selectedPath) {
                    setParentDirectory(selectedPath);
                  }
                }}
              >
                Choose folder
              </Button>
            </div>
            <div className="home-preview">
              <div className="kv">
                <span>Project ID</span>
                <code>{projectId || "Enter a project name"}</code>
              </div>
              <div className="kv">
                <span>Project folder</span>
                <code>{projectRootPreview}</code>
              </div>
            </div>
            <p className="muted small">Tembric creates a new folder named after the project ID inside the folder you choose.</p>
            <div className="button-row">
              <Button
                variant="primary"
                disabled={!parentDirectory || !projectId}
                onClick={() => onCreateProject({ parentDirectory, projectName })}
              >
                Create project
              </Button>
            </div>
          </div>
        </div>
        <div className="panel home-panel">
          <div className="panel-heading">
            <div>
              <h2>Open existing project</h2>
              <p className="muted">Use this only if you already have a Tembric project folder on disk.</p>
            </div>
          </div>
          <div className="home-fields">
            <div className="folder-picker">
              <div className="folder-picker-copy">
                <span className="label">Project folder</span>
                <code>{openPath || "Choose an existing Tembric project"}</code>
              </div>
              <Button
                onClick={async () => {
                  const selectedPath = await onPickFolder({
                    title: "Choose an existing Tembric project",
                    initialPath: openPath || status?.starter_project_root
                  });

                  if (selectedPath) {
                    setOpenPath(selectedPath);
                  }
                }}
              >
                Choose folder
              </Button>
            </div>
            <div className="button-row">
              <Button disabled={!openPath} onClick={() => onOpenProject(openPath)}>Open project</Button>
              {status?.starter_project_root && (
                <Button onClick={() => onOpenProject(status.starter_project_root)}>Open starter project</Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function ProjectViewScreen({
  project,
  runtimeStatus,
  onNewPrompt,
  onSelectPrompt
}: {
  project: ProjectView | null;
  runtimeStatus: RuntimeStatus | null;
  onNewPrompt: () => void;
  onSelectPrompt: (prompt: PromptSummary) => void;
}) {
  return (
    <section className="screen">
      <header className="page-header">
        <div>
          <p className="eyebrow">Project workspace</p>
          <h1>{project?.config.project_name ?? "No project open"}</h1>
          <p>{project?.root_path ?? "Open or create a project to start authoring prompts."}</p>
        </div>
        <Button variant="primary" onClick={onNewPrompt}>New prompt</Button>
      </header>
      <div className="grid three">
        <div className="metric">
          <span>Prompts</span>
          <strong>{project?.prompts.length ?? 0}</strong>
        </div>
        <div className="metric">
          <span>Runtime</span>
          <strong>{runtimeStatus?.healthy ? "Healthy" : "Unknown"}</strong>
        </div>
        <div className="metric">
          <span>Source</span>
          <strong>Local files</strong>
        </div>
      </div>
      <div className="panel">
        <h2>Prompts</h2>
        {project?.prompts.length ? (
          <div className="list">
            {project.prompts.map((prompt) => (
              <button className="list-row" key={prompt.slug} onClick={() => onSelectPrompt(prompt)}>
                <span>
                  <strong>{prompt.name}</strong>
                  <small>{prompt.slug}</small>
                </span>
                <span>{prompt.provider} / {prompt.model}</span>
                <Badge tone="success">v{prompt.published_version}</Badge>
              </button>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <h3>No prompts yet</h3>
            <p>Create the first prompt and publish v1 to make it callable from the local runtime.</p>
            <Button variant="primary" onClick={onNewPrompt}>Create prompt</Button>
          </div>
        )}
      </div>
    </section>
  );
}

function EditorView({
  draft,
  prompt,
  selectedPromptSummary,
  selectedReleaseState,
  schemaText,
  outputSchemaText,
  hasUnsupportedTemperature,
  onDraftChange,
  onSchemaTextChange,
  onOutputSchemaTextChange,
  onModelConfigChange,
  onSave,
  onSaveAndPublish,
  onRun,
  onLoadVersion
}: {
  draft: PromptDraft;
  prompt: PromptDetail | null;
  selectedPromptSummary: PromptSummary | undefined;
  selectedReleaseState: ReleasePromptState | undefined;
  schemaText: string;
  outputSchemaText: string;
  hasUnsupportedTemperature: boolean;
  onDraftChange: (draft: PromptDraft) => void;
  onSchemaTextChange: (value: string) => void;
  onOutputSchemaTextChange: (value: string) => void;
  onModelConfigChange: (patch: ModelConfigPatch) => void;
  onSave: () => void;
  onSaveAndPublish: () => void;
  onRun: () => void;
  onLoadVersion: (version: PromptVersion) => void;
}) {
  const provider = draft.model_config.target.provider;

  return (
    <section className="screen">
      <header className="page-header">
        <div>
          <p className="eyebrow">Prompt editor</p>
          <h1>{draft.name}</h1>
          <p>Save immutable versions, then publish the version your app should call.</p>
        </div>
        <div className="button-row">
          <Button onClick={onRun}>Run in playground</Button>
          <Button onClick={onSave}>Save version</Button>
          <Button variant="primary" onClick={onSaveAndPublish}>Save and publish</Button>
        </div>
      </header>
      <div className="grid editor-grid">
        <div className="editor-stack">
          <div className="panel">
            <h2>Metadata</h2>
            <div className="form-grid">
              <label>
                Name
                <input value={draft.name} onChange={(event) => onDraftChange({ ...draft, name: event.target.value })} />
              </label>
              <label>
                Slug
                <input value={draft.slug} onChange={(event) => onDraftChange({ ...draft, slug: event.target.value })} />
              </label>
            </div>
          </div>
          <div className="panel">
            <h2>System prompt</h2>
            <textarea className="prompt-editor" value={draft.system_prompt} onChange={(event) => onDraftChange({ ...draft, system_prompt: event.target.value })} />
          </div>
          <div className="panel">
            <h2>User template</h2>
            <textarea className="prompt-editor tall" value={draft.user_template} onChange={(event) => onDraftChange({ ...draft, user_template: event.target.value })} />
          </div>
          <div className="panel">
            <h2>Variables schema</h2>
            <textarea className="code-editor" value={schemaText} onChange={(event) => onSchemaTextChange(event.target.value)} />
          </div>
          <div className="panel">
            <h2>Output schema</h2>
            <p className="muted small">Leave blank for text output.</p>
            <textarea className="code-editor" value={outputSchemaText} onChange={(event) => onOutputSchemaTextChange(event.target.value)} />
          </div>
        </div>
        <div className="panel sticky-panel">
          <h2>Model</h2>
          <label>
            Provider
            <select
              value={provider}
              onChange={(event) => {
                const nextProvider = event.target.value as ProviderName;
                onModelConfigChange({
                  target: {
                    kind: "direct",
                    provider: nextProvider
                  },
                  model: providerModelSuggestions[nextProvider][0] ?? draft.model_config.model
                });
              }}
            >
              <option value="openai">OpenAI</option>
              <option value="anthropic">Anthropic</option>
              <option value="google">Google Gemini</option>
              <option value="xai">xAI</option>
            </select>
          </label>
          <label>
            Model
            <input
              list="model-suggestions"
              value={draft.model_config.model}
              onChange={(event) => onModelConfigChange({ model: event.target.value })}
            />
            <datalist id="model-suggestions">
              {providerModelSuggestions[provider].map((model) => (
                <option key={model} value={model} />
              ))}
            </datalist>
          </label>
          <label>
            Temperature
            <input
              type="number"
              min="0"
              max="2"
              step="0.1"
              disabled={isGpt5TemperatureUnsupported(draft)}
              value={draft.model_config.temperature ?? ""}
              onChange={(event) => {
                const nextTemperature = event.target.value ? Number(event.target.value) : undefined;
                onModelConfigChange(
                  typeof nextTemperature === "number"
                    ? { temperature: nextTemperature }
                    : { temperature: undefined }
                );
              }}
            />
          </label>
          {hasUnsupportedTemperature && (
            <div className="notice warning">GPT-5-family models do not support temperature. It will be omitted on save/run.</div>
          )}
          <label>
            Max tokens
            <input
              type="number"
              min="1"
              value={draft.model_config.max_tokens ?? ""}
              onChange={(event) => {
                const nextMaxTokens = event.target.value ? Number(event.target.value) : undefined;
                onModelConfigChange(
                  typeof nextMaxTokens === "number"
                    ? { max_tokens: nextMaxTokens }
                    : { max_tokens: undefined }
                );
              }}
            />
          </label>
          <div className="divider" />
          <h2>Release</h2>
          {selectedReleaseState ? (
            <div className="release-mini">
              <div className="mini-kv"><span>Latest saved</span><strong>{formatVersion(selectedReleaseState.latest_version)}</strong></div>
              <div className="mini-kv"><span>Local production</span><strong>{formatVersion(selectedReleaseState.local_published_version)}</strong></div>
              <div className="mini-kv"><span>Remote active</span><strong>{formatVersion(selectedReleaseState.remote_active_version)}</strong></div>
              <ReleaseStateBadge state={selectedReleaseState.state} />
            </div>
          ) : (
            <p className="muted small">Save the first version to create release state.</p>
          )}
          <div className="divider" />
          <h2>Versions</h2>
          {prompt?.versions.map((version) => (
            <button className="version-row" key={version.id} onClick={() => onLoadVersion(version)}>
              <strong>v{version.version}</strong>
              <span className="version-badges">
                {version.version === prompt.published_version && <Badge tone="success">Local production</Badge>}
                {selectedReleaseState?.remote_active_version === version.version && <Badge tone="neutral">Remote active</Badge>}
              </span>
            </button>
          )) ?? <p className="muted small">Save the first version to publish this prompt.</p>}
          {selectedPromptSummary && (
            <p className="muted small">Latest saved version: v{selectedPromptSummary.latest_version}</p>
          )}
        </div>
      </div>
    </section>
  );
}

function PlaygroundView({
  draft,
  variablesText,
  variables,
  result,
  onVariablesTextChange,
  onVariableChange,
  onRun
}: {
  draft: PromptDraft;
  variablesText: string;
  variables: Record<string, unknown>;
  result: PlaygroundResult | null;
  onVariablesTextChange: (value: string) => void;
  onVariableChange: (name: string, value: string) => void;
  onRun: () => void;
}) {
  const properties = getSchemaProperties(draft.variables_schema);

  return (
    <section className="screen">
      <header className="page-header">
        <div>
          <p className="eyebrow">Playground</p>
          <h1>{draft.name}</h1>
          <p>Runs through the local runtime internal draft endpoint.</p>
        </div>
        <Button variant="primary" onClick={onRun}>Run prompt</Button>
      </header>
      <div className="grid two">
        <div className="panel">
          <h2>Variables</h2>
          {properties.length > 0 && (
            <div className="variable-list">
              {properties.map((property) => (
                <label key={property}>
                  <code>{property}</code>
                  <textarea
                    value={String(variables[property] ?? "")}
                    onChange={(event) => onVariableChange(property, event.target.value)}
                  />
                </label>
              ))}
            </div>
          )}
          <h3>Raw variables JSON</h3>
          <textarea className="code-editor" value={variablesText} onChange={(event) => onVariablesTextChange(event.target.value)} />
        </div>
        <div className="panel">
          <h2>Output</h2>
          {result ? (
            <div className="result">
              <div className="result-meta">
                <Badge tone="neutral">{result.provider}</Badge>
                <Badge tone="neutral">{result.model}</Badge>
                <Badge tone="success">{result.latency_ms}ms</Badge>
              </div>
              <pre>{formatJson("json" in result.output ? result.output.json : result.output.text)}</pre>
              <div className="usage">
                <span>Input {result.usage.input_tokens}</span>
                <span>Output {result.usage.output_tokens}</span>
                <span>Total {result.usage.total_tokens}</span>
              </div>
              {result.issues?.length ? (
                <div className="notice warning">{result.issues.map((issue) => issue.message).join(" ")}</div>
              ) : null}
            </div>
          ) : (
            <div className="empty-state">
              <h3>No run yet</h3>
              <p>Enter variables and run the prompt to inspect normalized output.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function VersionsView({
  prompt,
  releaseState,
  onLoadVersion,
  onPublish
}: {
  prompt: PromptDetail | null;
  releaseState: ReleasePromptState | undefined;
  onLoadVersion: (version: PromptVersion) => void;
  onPublish: (version: PromptVersion) => void;
}) {
  return (
    <section className="screen">
      <header className="page-header">
        <div>
          <p className="eyebrow">Versions</p>
          <h1>{prompt?.slug ?? "No prompt selected"}</h1>
          <p>Versions are immutable. Publishing updates the release pointer.</p>
        </div>
      </header>
      {releaseState && (
        <div className="panel release-overview">
          <div>
            <span className="label">Latest saved</span>
            <strong>{formatVersion(releaseState.latest_version)}</strong>
          </div>
          <div>
            <span className="label">Local production</span>
            <strong>{formatVersion(releaseState.local_published_version)}</strong>
          </div>
          <div>
            <span className="label">Remote active</span>
            <strong>{formatVersion(releaseState.remote_active_version)}</strong>
          </div>
          <ReleaseStateBadge state={releaseState.state} />
        </div>
      )}
      <div className="panel">
        {prompt?.versions.map((version) => (
          <div className="version-card" key={version.id}>
            <div>
              <h2>v{version.version}</h2>
              <p>{version.name}</p>
              <code>{version.id}</code>
            </div>
            <div className="button-row">
              {version.version === prompt.published_version && <Badge tone="success">Local production</Badge>}
              {releaseState?.remote_active_version === version.version && <Badge tone="neutral">Remote active</Badge>}
              <Button onClick={() => onLoadVersion(version)}>Load in editor</Button>
              {version.version !== prompt.published_version && (
                <Button variant="primary" onClick={() => onPublish(version)}>
                  {version.version < prompt.published_version ? `Rollback to v${version.version}` : `Publish v${version.version}`}
                </Button>
              )}
            </div>
          </div>
        )) ?? <p className="muted">Select a prompt to inspect versions.</p>}
      </div>
    </section>
  );
}

function ReleasePromptTable({ releaseStatus }: { releaseStatus: ReleaseStatus | null }) {
  const bundleMatches = Boolean(
    releaseStatus?.remote.bundle
    && releaseStatus.remote.bundle.bundle_id === releaseStatus.local_bundle.bundle_id
  );

  return (
    <div className="panel release-panel">
      <div className="panel-heading">
        <div>
          <h2>Prompt release state</h2>
          <p className="muted">Saved, local production, and deployed active versions.</p>
        </div>
        <div className="button-row">
          {releaseStatus?.remote.checked ? <Badge tone="success">Remote checked</Badge> : <Badge tone="warning">Remote unknown</Badge>}
          {bundleMatches && <Badge tone="success">Bundle live</Badge>}
        </div>
      </div>
      {releaseStatus?.remote.error && <div className="notice warning">{releaseStatus.remote.error}</div>}
      {releaseStatus?.remote.project_matches === false && (
        <div className="notice warning">Remote runtime is serving a different project.</div>
      )}
      {releaseStatus?.prompts.length ? (
        <div className="release-table">
          <div className="release-row release-row-header">
            <span>Prompt</span>
            <span>Latest saved</span>
            <span>Local production</span>
            <span>Remote active</span>
            <span>State</span>
          </div>
          {releaseStatus.prompts.map((prompt) => (
            <div className="release-row" key={prompt.slug}>
              <span className="release-prompt-cell">
                <strong>{prompt.name}</strong>
                <code>{prompt.slug}</code>
              </span>
              <strong>{formatVersion(prompt.latest_version)}</strong>
              <strong>{formatVersion(prompt.local_published_version)}</strong>
              <strong>{formatVersion(prompt.remote_active_version)}</strong>
              <span className="release-state-cell">
                <ReleaseStateBadge state={prompt.state} />
                {prompt.latest_is_unpublished && <Badge tone="warning">Unpublished draft</Badge>}
                {prompt.pending_deploy && <Badge tone="warning">Deploy pending</Badge>}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <h3>No release state yet</h3>
          <p>Create and publish a prompt before deploying a runtime bundle.</p>
        </div>
      )}
    </div>
  );
}

function RuntimeView({
  project,
  runtimeStatus,
  remoteRuntimeUrl,
  deployToken,
  deployResult,
  remoteDeployStatus,
  releaseStatus,
  selectedSlug,
  endpoint,
  onRemoteRuntimeUrlChange,
  onDeployTokenChange,
  onRefresh,
  onDeploy,
  onCheckRemote
}: {
  project: ProjectView | null;
  runtimeStatus: RuntimeStatus | null;
  remoteRuntimeUrl: string;
  deployToken: string;
  deployResult: RuntimeDeployResponse | null;
  remoteDeployStatus: RemoteDeployStatus | null;
  releaseStatus: ReleaseStatus | null;
  selectedSlug: string | null;
  endpoint: string;
  onRemoteRuntimeUrlChange: (value: string) => void;
  onDeployTokenChange: (value: string) => void;
  onRefresh: () => void;
  onDeploy: () => void;
  onCheckRemote: () => void;
}) {
  const remoteEndpoint = remoteRuntimeUrl && selectedSlug
    ? getEndpoint(remoteRuntimeUrl, selectedSlug)
    : "Set a remote runtime URL and select a prompt to see the deployed endpoint.";
  const fetchSnippet = `await fetch("${endpoint}", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ variables: { input_text: "Hello" } })
});`;
  const remoteFetchSnippet = `await fetch("${remoteEndpoint}", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ variables: { input_text: "Hello" } })
});`;
  const canDeploy = Boolean(project && remoteRuntimeUrl.trim() && deployToken.trim());
  const activeRemoteBundle = releaseStatus?.remote.bundle ?? remoteDeployStatus?.bundle ?? deployResult?.bundle ?? null;

  return (
    <section className="screen">
      <header className="page-header">
        <div>
          <p className="eyebrow">Release & runtime</p>
          <h1>Release control</h1>
          <p>Compare saved versions, local production labels, and the remote runtime bundle before deploying.</p>
        </div>
        <Button onClick={onRefresh}>Refresh</Button>
      </header>
      <ReleasePromptTable releaseStatus={releaseStatus} />
      <div className="grid two">
        <div className="panel">
          <h2>Status</h2>
          <div className="kv"><span>Runtime URL</span><code>{runtimeStatus?.runtime_url ?? "Unknown"}</code></div>
          <div className="kv"><span>Health</span>{runtimeStatus?.healthy ? <Badge tone="success">Healthy</Badge> : <Badge tone="warning">Unknown</Badge>}</div>
          <div className="kv"><span>Project sync</span>{runtimeStatus?.synced ? <Badge tone="success">Synced</Badge> : <Badge tone="warning">Not synced</Badge>}</div>
          <div className="kv"><span>Project</span><code>{project?.root_path ?? "No project open"}</code></div>
          {runtimeStatus?.error && <div className="notice warning">{runtimeStatus.error}</div>}
        </div>
        <div className="panel">
          <h2>Endpoint</h2>
          <code className="code-block">{endpoint}</code>
          <h3>Generic fetch</h3>
          <pre>{fetchSnippet}</pre>
          {!selectedSlug && <p className="muted small">Select a prompt to get a concrete endpoint.</p>}
        </div>
        <div className="panel">
          <h2>Deploy bundle</h2>
          <div className="form-stack">
            <label>
              Remote runtime URL
              <input
                placeholder="https://your-runtime.example.com"
                value={remoteRuntimeUrl}
                onChange={(event) => onRemoteRuntimeUrlChange(event.target.value)}
              />
            </label>
            <label>
              Deploy token
              <input
                type="password"
                value={deployToken}
                onChange={(event) => onDeployTokenChange(event.target.value)}
              />
            </label>
            <div className="button-row">
              <Button variant="primary" disabled={!canDeploy} onClick={onDeploy}>Deploy bundle</Button>
              <Button disabled={!remoteRuntimeUrl.trim() || !deployToken.trim()} onClick={onCheckRemote}>Check remote</Button>
            </div>
            <p className="muted small">The deploy token is sent to the remote runtime and is not saved in the project file.</p>
          </div>
        </div>
        <div className="panel">
          <h2>Remote active bundle</h2>
          {activeRemoteBundle ? (
            <div className="deploy-summary">
              <div className="kv"><span>Project</span><strong>{activeRemoteBundle.project_name}</strong></div>
              <div className="kv"><span>Bundle</span><code>{activeRemoteBundle.bundle_id.slice(0, 12)}</code></div>
              <div className="kv"><span>Created</span><span>{activeRemoteBundle.created_at}</span></div>
              <div className="kv"><span>Activated</span><span>{activeRemoteBundle.activated_at ?? "Unknown"}</span></div>
              <div className="kv"><span>Prompts</span><strong>{activeRemoteBundle.prompt_count}</strong></div>
              <div className="bundle-prompt-list">
                {activeRemoteBundle.prompts.map((prompt) => (
                  <div className="kv" key={prompt.slug}>
                    <code>{prompt.slug}</code>
                    <Badge tone="success">v{prompt.published_version}</Badge>
                  </div>
                ))}
              </div>
              <h3>Remote fetch</h3>
              <pre>{remoteFetchSnippet}</pre>
            </div>
          ) : (
            <div className="empty-state">
              <h3>No remote bundle loaded</h3>
              <p>Deploy or check a remote runtime to see its active prompt bundle.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function SettingsView({
  project,
  runtimeStatus,
  onRefresh
}: {
  project: ProjectView | null;
  runtimeStatus: RuntimeStatus | null;
  onRefresh: () => void;
}) {
  return (
    <section className="screen">
      <header className="page-header">
        <div>
          <p className="eyebrow">Settings</p>
          <h1>Local configuration</h1>
          <p>Provider keys stay in environment variables for this slice. The studio only shows status.</p>
        </div>
        <Button onClick={onRefresh}>Refresh</Button>
      </header>
      <div className="grid two">
        <div className="panel">
          <h2>Project</h2>
          <div className="kv"><span>Name</span><strong>{project?.config.project_name ?? "No project"}</strong></div>
          <div className="kv"><span>ID</span><code>{project?.config.project_id ?? "none"}</code></div>
          <div className="kv"><span>Remote runtime</span><code>{project?.config.remote_runtime_url ?? "Not set"}</code></div>
        </div>
        <div className="panel">
          <h2>Provider keys</h2>
          {runtimeStatus?.provider_keys.map((key) => (
            <div className="kv" key={key.env_var}>
              <span>{key.provider}</span>
              <span>
                <code>{key.env_var}</code>{" "}
                {key.configured ? <Badge tone="success">Configured</Badge> : <Badge tone="warning">Missing</Badge>}
              </span>
            </div>
          )) ?? <p className="muted">Runtime status has not been loaded.</p>}
        </div>
      </div>
    </section>
  );
}
