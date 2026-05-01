import {
  useEffect,
  useMemo,
  useState
} from "react";

import {
  clearDeployCredential,
  createProject,
  deployProject,
  getDeployCredentialStatus,
  getRemoteDeployStatus,
  getReleaseStatus,
  getProject,
  getPrompt,
  getRuntimeStatus,
  getStatus,
  openDemoProject,
  openProject,
  pickFolder,
  publishPromptVersion,
  runPlayground,
  savePromptVersion,
  updateProjectConfig
} from "../api";
import type {
  DeployCredentialStatus,
  PlaygroundResult,
  PromptDetail,
  PromptDraft,
  PromptSummary,
  PromptVersion,
  ProjectView,
  ReleasePromptState,
  ReleaseStatus,
  RemoteDeployStatus,
  RuntimeBundleSummary,
  RuntimeDeployResponse,
  RuntimeStatus,
  StudioStatus
} from "../types";
import { formatJson, formatVersion, getEndpoint } from "./format";
import {
  applyModelConfigPatch,
  EditorPane,
  isGpt5TemperatureUnsupported,
  type ModelConfigPatch
} from "./editor-view";
import { PlaygroundPane } from "./playground-view";
import { Badge, Button, EmptyState, StatusStrip } from "./primitives";
import { ReleaseStateBadge, ReleaseStatusChip } from "./release-state";
import { RuntimeView } from "./runtime-view";
import {
  createVariablesFromSchema,
  findTemplateVariables,
  parseJsonObject
} from "./variable-schema";

type View = "welcome" | "prompts" | "deploy" | "settings";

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

function getPublishedVersion(prompt: PromptDetail | null): PromptVersion | undefined {
  return prompt?.versions.find((version) => version.version === prompt.published_version);
}

function getLatestVersion(prompt: PromptDetail | null): PromptVersion | undefined {
  return prompt?.versions[0];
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

function normalizeRuntimeUrl(runtimeUrl: string): string {
  return runtimeUrl.trim().replace(/\/+$/, "");
}

function formatSessionTimestamp(): string {
  return new Date().toLocaleString();
}

interface DeployTargetLocalState {
  last_checked_at: string | null;
  last_deployed_at: string | null;
  active_source: RemoteDeployStatus["active_source"] | null;
  project_root: string | null;
  bundle_path: string | null;
  bundle: RuntimeBundleSummary | null;
}

interface RecentProject {
  name: string;
  root_path: string;
}

const recentProjectsStorageKey = "tembric:recent-projects";

function getDeployTargetLocalStateKey(projectId: string, remoteRuntimeUrl: string): string {
  return `tembric:deploy-target:${projectId}:${normalizeRuntimeUrl(remoteRuntimeUrl)}`;
}

function readDeployTargetLocalState(
  project: ProjectView | null,
  remoteRuntimeUrl: string
): DeployTargetLocalState | null {
  if (!project || !remoteRuntimeUrl.trim()) {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(
      getDeployTargetLocalStateKey(project.config.project_id, remoteRuntimeUrl)
    );

    return raw ? JSON.parse(raw) as DeployTargetLocalState : null;
  } catch {
    return null;
  }
}

function writeDeployTargetLocalState(
  project: ProjectView | null,
  remoteRuntimeUrl: string,
  state: DeployTargetLocalState
) {
  if (!project || !remoteRuntimeUrl.trim()) {
    return;
  }

  try {
    window.localStorage.setItem(
      getDeployTargetLocalStateKey(project.config.project_id, remoteRuntimeUrl),
      JSON.stringify(state)
    );
  } catch {
    // Local deploy status is a convenience cache, not source-of-truth project data.
  }
}

function localStateToRemoteDeployStatus(state: DeployTargetLocalState): RemoteDeployStatus | null {
  if (!state.active_source) {
    return null;
  }

  return {
    ok: true,
    active_source: state.active_source,
    project_root: state.project_root,
    bundle_path: state.bundle_path,
    bundle: state.bundle
  };
}

function readRecentProjects(): RecentProject[] {
  try {
    const raw = window.localStorage.getItem(recentProjectsStorageKey);
    const parsed = raw ? JSON.parse(raw) as unknown : null;

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .filter((item): item is RecentProject => (
        typeof item === "object"
        && item !== null
        && "name" in item
        && "root_path" in item
        && typeof item.name === "string"
        && typeof item.root_path === "string"
      ))
      .slice(0, 5);
  } catch {
    return [];
  }
}

function writeRecentProjects(project: ProjectView) {
  try {
    const nextProjects = [
      {
        name: project.config.project_name,
        root_path: project.root_path
      },
      ...readRecentProjects().filter((recent) => recent.root_path !== project.root_path)
    ].slice(0, 5);

    window.localStorage.setItem(recentProjectsStorageKey, JSON.stringify(nextProjects));
  } catch {
    // Recent projects are UI convenience only.
  }
}

function getDraftSnapshotKey(input: {
  draft: PromptDraft;
  schemaText: string;
  outputSchemaText: string;
}): string {
  return JSON.stringify(input);
}

export function App() {
  const [view, setView] = useState<View>("welcome");
  const [status, setStatus] = useState<StudioStatus | null>(null);
  const [project, setProject] = useState<ProjectView | null>(null);
  const [recentProjects, setRecentProjects] = useState<RecentProject[]>(() => readRecentProjects());
  const [runtimeStatus, setRuntimeStatus] = useState<RuntimeStatus | null>(null);
  const [remoteRuntimeUrl, setRemoteRuntimeUrl] = useState("");
  const [deployToken, setDeployToken] = useState("");
  const [rememberDeployToken, setRememberDeployToken] = useState(true);
  const [deployCredentialStatus, setDeployCredentialStatus] = useState<DeployCredentialStatus | null>(null);
  const [deployResult, setDeployResult] = useState<RuntimeDeployResponse | null>(null);
  const [remoteDeployStatus, setRemoteDeployStatus] = useState<RemoteDeployStatus | null>(null);
  const [releaseStatus, setReleaseStatus] = useState<ReleaseStatus | null>(null);
  const [lastRuntimeCheckedAt, setLastRuntimeCheckedAt] = useState<string | null>(null);
  const [lastRuntimeDeployedAt, setLastRuntimeDeployedAt] = useState<string | null>(null);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<PromptDetail | null>(null);
  const [draft, setDraft] = useState<PromptDraft>(cloneDraft(defaultDraft));
  const [schemaText, setSchemaText] = useState(formatJson(defaultVariablesSchema));
  const [outputSchemaText, setOutputSchemaText] = useState("");
  const [draftBaselineKey, setDraftBaselineKey] = useState(() => getDraftSnapshotKey({
    draft: cloneDraft(defaultDraft),
    schemaText: formatJson(defaultVariablesSchema),
    outputSchemaText: ""
  }));
  const [playgroundVariables, setPlaygroundVariables] = useState<Record<string, unknown>>({});
  const [playgroundVariablesText, setPlaygroundVariablesText] = useState("{}");
  const [playgroundResult, setPlaygroundResult] = useState<PlaygroundResult | null>(null);
  const [outputSchemaExpandedByPrompt, setOutputSchemaExpandedByPrompt] = useState<Record<string, boolean>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    void refreshInitialState();
  }, []);

  useEffect(() => {
    if (!project && view !== "welcome") {
      setView("welcome");
    }
  }, [project, view]);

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
    if (!project || !remoteRuntimeUrl.trim()) {
      setDeployCredentialStatus(null);
      setLastRuntimeCheckedAt(null);
      setLastRuntimeDeployedAt(null);
      return;
    }

    const normalizedRemoteRuntimeUrl = normalizeRuntimeUrl(remoteRuntimeUrl);
    const localState = readDeployTargetLocalState(project, normalizedRemoteRuntimeUrl);

    setLastRuntimeCheckedAt(localState?.last_checked_at ?? null);
    setLastRuntimeDeployedAt(localState?.last_deployed_at ?? null);
    setRemoteDeployStatus(localState ? localStateToRemoteDeployStatus(localState) : null);
    void refreshDeployCredentialStatus(normalizedRemoteRuntimeUrl);
  }, [project?.config.project_id, remoteRuntimeUrl]);

  useEffect(() => {
    const nextVariables = createVariablesFromSchema(draft.variables_schema);
    setPlaygroundVariables(nextVariables);
    setPlaygroundVariablesText(formatJson(nextVariables));
  }, [draft.variables_schema]);

  const currentDraftKey = useMemo(
    () => getDraftSnapshotKey({ draft, schemaText, outputSchemaText }),
    [draft, schemaText, outputSchemaText]
  );
  const isDraftDirty = currentDraftKey !== draftBaselineKey;
  const selectedPromptSummary = useMemo(
    () => project?.prompts.find((summary) => summary.slug === selectedSlug),
    [project, selectedSlug]
  );
  const selectedReleaseState = useMemo(
    () => releaseStatus?.prompts.find((state) => state.slug === (selectedSlug === "__new__" ? draft.slug : selectedSlug ?? draft.slug)),
    [releaseStatus, selectedSlug, draft.slug]
  );
  const releaseStateBySlug = useMemo(
    () => new Map((releaseStatus?.prompts ?? []).map((state) => [state.slug, state])),
    [releaseStatus]
  );
  const showRemoteState = Boolean((project?.config.remote_runtime_url ?? remoteRuntimeUrl).trim());
  const endpoint = getEndpoint(
    runtimeStatus?.runtime_url ?? status?.runtime_url,
    project ? draft.slug : undefined
  );
  const selectedProviderKey = runtimeStatus?.provider_keys.find(
    (key) => key.provider === draft.model_config.target.provider
  );
  const outputSchemaPromptKey = `${project?.config.project_id ?? "no-project"}:${selectedSlug ?? draft.slug}`;
  const outputSchemaExpanded = outputSchemaExpandedByPrompt[outputSchemaPromptKey]
    ?? Boolean(outputSchemaText.trim());
  const hasUnsupportedTemperature = isGpt5TemperatureUnsupported(draft)
    && typeof draft.model_config.temperature === "number";
  const templateVariables = useMemo(
    () => findTemplateVariables(draft.system_prompt, draft.user_template),
    [draft.system_prompt, draft.user_template]
  );

  useEffect(() => {
    if (!isDraftDirty) {
      return;
    }

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [isDraftDirty]);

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

  function setDraftEditorState(nextDraft: PromptDraft, options: {
    schemaText?: string;
    outputSchemaText?: string;
    markClean?: boolean;
  } = {}) {
    const nextSchemaText = options.schemaText ?? formatJson(nextDraft.variables_schema);
    const nextOutputSchemaText = options.outputSchemaText ?? (nextDraft.output_schema ? formatJson(nextDraft.output_schema) : "");

    setDraft(nextDraft);
    setSchemaText(nextSchemaText);
    setOutputSchemaText(nextOutputSchemaText);
    setPlaygroundResult(null);

    if (options.markClean ?? true) {
      setDraftBaselineKey(getDraftSnapshotKey({
        draft: nextDraft,
        schemaText: nextSchemaText,
        outputSchemaText: nextOutputSchemaText
      }));
    }
  }

  function handleVariablesSchemaChange(variablesSchema: Record<string, unknown>) {
    setDraft((current) => ({
      ...current,
      variables_schema: variablesSchema
    }));
    setSchemaText(formatJson(variablesSchema));
  }

  function handleSchemaTextChange(value: string) {
    setSchemaText(value);

    try {
      const variablesSchema = parseJsonObject("Variables schema", value);
      setDraft((current) => ({
        ...current,
        variables_schema: variablesSchema
      }));
    } catch {
      // Keep invalid raw JSON in the editor so save/run can surface the parse error.
    }
  }

  function confirmDiscardDraftChanges(): boolean {
    if (!isDraftDirty) {
      return true;
    }

    return window.confirm(
      "Discard unsaved prompt edits? Draft changes are only kept after you save a new version."
    );
  }

  function confirmPublishWithoutDraftChanges(): boolean {
    if (!isDraftDirty) {
      return true;
    }

    return window.confirm(
      "Publish this saved version without the unsaved editor changes? Save a new version first if those edits should be published."
    );
  }

  function confirmDeployPreflight(): boolean {
    const warnings: string[] = [];

    if (isDraftDirty) {
      warnings.push("Unsaved editor changes will not be deployed.");
    }

    if (releaseStatus?.prompts.some((state) => state.latest_is_unpublished)) {
      warnings.push("Some prompts have newer saved versions that are not published locally.");
    }

    if (releaseStatus?.remote.project_matches === false) {
      const projectName = releaseStatus.remote.bundle?.project_name ?? "another project";
      warnings.push(`This runtime is currently serving "${projectName}" and deploy will replace it.`);
    }

    if (!releaseStatus?.remote.checked) {
      warnings.push("The deployed runtime has not been checked from this studio session.");
    }

    if (warnings.length === 0) {
      return true;
    }

    return window.confirm(`${warnings.join("\n\n")}\n\nDeploy published local versions anyway?`);
  }

  function selectPrompt(slug: string) {
    if (slug === selectedSlug) {
      setView("prompts");
      return;
    }

    if (!confirmDiscardDraftChanges()) {
      return;
    }

    setSelectedSlug(slug);
    setView("prompts");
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
        writeRecentProjects(nextProject);
        setRecentProjects(readRecentProjects());
        setSelectedSlug(nextProject.prompts[0]?.slug ?? null);
        setView("prompts");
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

  async function refreshDeployCredentialStatus(remoteRuntimeUrlInput = remoteRuntimeUrl) {
    if (!project || !remoteRuntimeUrlInput.trim()) {
      setDeployCredentialStatus(null);
      return;
    }

    try {
      const status = await getDeployCredentialStatus({
        remoteRuntimeUrl: normalizeRuntimeUrl(remoteRuntimeUrlInput)
      });
      setDeployCredentialStatus(status);
    } catch (caughtError) {
      setDeployCredentialStatus(null);
      setError(caughtError instanceof Error ? caughtError.message : "Unknown deploy credential status error.");
    }
  }

  async function handleClearDeployCredential() {
    if (!remoteRuntimeUrl.trim()) {
      return;
    }

    const status = await runAction(
      () => clearDeployCredential({ remoteRuntimeUrl: normalizeRuntimeUrl(remoteRuntimeUrl) }),
      "Deploy token cleared from this device"
    );

    if (status) {
      setDeployCredentialStatus(status);
      setDeployToken("");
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

    setDraftEditorState(nextDraft);
  }

  async function handleOpenProject(projectRoot: string) {
    if (!confirmDiscardDraftChanges()) {
      return;
    }

    const nextProject = await runAction(() => openProject(projectRoot), "Project opened");

    if (nextProject) {
      setProject(nextProject);
      writeRecentProjects(nextProject);
      setRecentProjects(readRecentProjects());
      setSelectedSlug(nextProject.prompts[0]?.slug ?? null);
      setView("prompts");
      await refreshRuntimeStatus();
    }
  }

  async function handleOpenDemoProject() {
    if (!confirmDiscardDraftChanges()) {
      return;
    }

    const nextProject = await runAction(() => openDemoProject(), "Demo project opened");

    if (nextProject) {
      setProject(nextProject);
      writeRecentProjects(nextProject);
      setRecentProjects(readRecentProjects());
      setSelectedSlug(nextProject.prompts[0]?.slug ?? null);
      setView("prompts");
      await refreshRuntimeStatus();
    }
  }

  async function handleCreateProject(input: { parentDirectory: string; projectName: string; projectId?: string }) {
    if (!confirmDiscardDraftChanges()) {
      return;
    }

    const nextProject = await runAction(() => createProject(input), "Project created");

    if (nextProject) {
      setProject(nextProject);
      writeRecentProjects(nextProject);
      setRecentProjects(readRecentProjects());
      setSelectedSlug(null);
      setView("prompts");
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
    if (!confirmDiscardDraftChanges()) {
      return;
    }

    const nextDraft = cloneDraft(defaultDraft);
    setSelectedSlug("__new__");
    setPrompt(null);
    setDraftEditorState(nextDraft);
    setView("prompts");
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
      setDraftEditorState(nextDraft);
      await refreshProject();
      await refreshReleaseStatus({ allowWithoutProject: true });
    }
  }

  async function handlePublish(version: number) {
    if (!prompt) {
      return;
    }

    if (!confirmPublishWithoutDraftChanges()) {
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

  function handleLoadVersion(version: PromptVersion) {
    if (!confirmDiscardDraftChanges()) {
      return;
    }

    seedDraftFromVersion(version);
    setView("prompts");
  }

  async function handleRunPlayground() {
    const nextDraft = buildDraftForSubmit();
    const variables = parseJsonObject("Variables", playgroundVariablesText);
    const result = await runAction(() => runPlayground(nextDraft, variables), "Playground run completed");

    if (result) {
      setPlaygroundResult(result);
    }
  }

  function rememberDeployTargetState(input: {
    remoteRuntimeUrl: string;
    checkedAt: string;
    deployedAt?: string | null;
    remoteStatus: RemoteDeployStatus;
  }) {
    const previousState = readDeployTargetLocalState(project, input.remoteRuntimeUrl);
    const nextState: DeployTargetLocalState = {
      last_checked_at: input.checkedAt,
      last_deployed_at: input.deployedAt ?? previousState?.last_deployed_at ?? null,
      active_source: input.remoteStatus.active_source,
      project_root: input.remoteStatus.project_root,
      bundle_path: input.remoteStatus.bundle_path,
      bundle: input.remoteStatus.bundle
    };

    writeDeployTargetLocalState(project, input.remoteRuntimeUrl, nextState);
  }

  async function handleDeployProject() {
    if (!confirmDeployPreflight()) {
      return;
    }

    const normalizedRemoteRuntimeUrl = normalizeRuntimeUrl(remoteRuntimeUrl);
    setRemoteRuntimeUrl(normalizedRemoteRuntimeUrl);
    const result = await runAction(
      () => deployProject({
        remoteRuntimeUrl: normalizedRemoteRuntimeUrl,
        deployToken,
        rememberDeployToken
      }),
      "Deployed runtime bundle"
    );

    if (result) {
      const checkedAt = formatSessionTimestamp();
      setDeployResult(result);
      setLastRuntimeCheckedAt(checkedAt);
      setLastRuntimeDeployedAt(checkedAt);
      const nextRemoteDeployStatus: RemoteDeployStatus = {
        ok: true,
        active_source: "bundle",
        project_root: null,
        bundle_path: null,
        bundle: result.bundle
      };
      setRemoteDeployStatus(nextRemoteDeployStatus);
      rememberDeployTargetState({
        remoteRuntimeUrl: normalizedRemoteRuntimeUrl,
        checkedAt,
        deployedAt: checkedAt,
        remoteStatus: nextRemoteDeployStatus
      });
      await refreshDeployCredentialStatus(normalizedRemoteRuntimeUrl);
      await refreshProject();
      await refreshReleaseStatus({ remoteRuntimeUrl: normalizedRemoteRuntimeUrl, deployToken, allowWithoutProject: true });
    }
  }

  async function handleCheckRemoteDeployStatus() {
    const normalizedRemoteRuntimeUrl = normalizeRuntimeUrl(remoteRuntimeUrl);
    setRemoteRuntimeUrl(normalizedRemoteRuntimeUrl);
    const nextStatus = await runAction(
      () => getRemoteDeployStatus({
        remoteRuntimeUrl: normalizedRemoteRuntimeUrl,
        deployToken,
        rememberDeployToken
      }),
      "Deployed runtime status loaded"
    );

    if (nextStatus) {
      const checkedAt = formatSessionTimestamp();
      setRemoteDeployStatus(nextStatus);
      setLastRuntimeCheckedAt(checkedAt);
      rememberDeployTargetState({
        remoteRuntimeUrl: normalizedRemoteRuntimeUrl,
        checkedAt,
        remoteStatus: nextStatus
      });
      if (project && project.config.remote_runtime_url !== normalizedRemoteRuntimeUrl) {
        try {
          const updatedProject = await updateProjectConfig({
            ...project.config,
            remote_runtime_url: normalizedRemoteRuntimeUrl
          });
          setProject(updatedProject);
        } catch (caughtError) {
          setError(caughtError instanceof Error ? caughtError.message : "Unknown project config error.");
        }
      }
      await refreshDeployCredentialStatus(normalizedRemoteRuntimeUrl);
      await refreshReleaseStatus({ remoteRuntimeUrl: normalizedRemoteRuntimeUrl, deployToken, allowWithoutProject: true });
    }
  }

  function updateModelConfig(patch: ModelConfigPatch) {
    setDraft((current) => ({
      ...current,
      model_config: applyModelConfigPatch(current.model_config, patch)
    }));
  }

  const activeView: View = project ? (view === "welcome" ? "prompts" : view) : "welcome";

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
        <ProjectSwitcher
          status={status}
          project={project}
          recentProjects={recentProjects}
          onOpenProject={handleOpenProject}
          onCreateProject={handleCreateProject}
          onPickFolder={handlePickFolder}
        />
        <nav className="nav-group">
          <button className={activeView === "prompts" ? "nav-item active" : "nav-item"} disabled={!project} onClick={() => setView("prompts")}>Prompts</button>
          <button className={activeView === "deploy" ? "nav-item active" : "nav-item"} disabled={!project} onClick={() => { setView("deploy"); void refreshRuntimeStatus(); }}>Deploy</button>
          <button className={activeView === "settings" ? "nav-item active" : "nav-item"} disabled={!project} onClick={() => { setView("settings"); void refreshRuntimeStatus(); }}>Settings</button>
        </nav>
        <div className="sidebar-footer">
          <Badge tone={runtimeStatus?.healthy ? "success" : "danger"}>{runtimeStatus?.healthy ? "Healthy" : "Down"}</Badge>
          <Badge tone={runtimeStatus?.synced ? "success" : "warning"}>{runtimeStatus?.synced ? "Synced" : "Out of date"}</Badge>
        </div>
      </aside>

      <main className="workspace">
        <StatusStrip message={message} error={error} busy={isBusy} />
        {activeView === "welcome" && (
          <WelcomeView
            status={status}
            runtimeStatus={runtimeStatus}
            onOpenDemoProject={() => void handleOpenDemoProject()}
            onOpenProject={handleOpenProject}
            onCreateProject={handleCreateProject}
            onPickFolder={handlePickFolder}
          />
        )}
        {project && activeView === "prompts" && (
          <PromptsView
            project={project}
            draft={draft}
            prompt={prompt}
            selectedSlug={selectedSlug}
            releaseStateBySlug={releaseStateBySlug}
            selectedReleaseState={selectedReleaseState}
            schemaText={schemaText}
            outputSchemaText={outputSchemaText}
            templateVariables={templateVariables}
            hasUnsupportedTemperature={hasUnsupportedTemperature}
            envFilePath={runtimeStatus?.env_file_path ?? status?.env_file_path}
            providerKeyConfigured={selectedProviderKey?.configured}
            outputSchemaExpanded={outputSchemaExpanded}
            playgroundVariablesText={playgroundVariablesText}
            playgroundVariables={playgroundVariables}
            playgroundResult={playgroundResult}
            endpoint={endpoint}
            showRemoteState={showRemoteState}
            onDraftChange={setDraft}
            onVariablesSchemaChange={handleVariablesSchemaChange}
            onSchemaTextChange={handleSchemaTextChange}
            onOutputSchemaTextChange={setOutputSchemaText}
            onModelConfigChange={updateModelConfig}
            onOutputSchemaExpandedChange={(expanded) => setOutputSchemaExpandedByPrompt((current) => ({
              ...current,
              [outputSchemaPromptKey]: expanded
            }))}
            onSave={() => void handleSaveVersion(false)}
            onSaveAndPublish={() => void handleSaveVersion(true)}
            onRun={() => void handleRunPlayground()}
            onLoadVersion={handleLoadVersion}
            onNewPrompt={startNewPrompt}
            onSelectPrompt={(summary) => selectPrompt(summary.slug)}
            onVariablesTextChange={setPlaygroundVariablesText}
            onVariableChange={(name, value) => {
              const nextVariables = {
                ...playgroundVariables,
                [name]: value
              };
              setPlaygroundVariables(nextVariables);
              setPlaygroundVariablesText(formatJson(nextVariables));
            }}
            onPublish={(version) => void handlePublish(version)}
          />
        )}
        {project && activeView === "deploy" && (
          <RuntimeView
            project={project}
            runtimeStatus={runtimeStatus}
            remoteRuntimeUrl={remoteRuntimeUrl}
            deployToken={deployToken}
            rememberDeployToken={rememberDeployToken}
            deployCredentialStatus={deployCredentialStatus}
            deployResult={deployResult}
            remoteDeployStatus={remoteDeployStatus}
            releaseStatus={releaseStatus}
            selectedSlug={draft.slug}
            endpoint={endpoint}
            lastRuntimeCheckedAt={lastRuntimeCheckedAt}
            lastRuntimeDeployedAt={lastRuntimeDeployedAt}
            isDraftDirty={isDraftDirty}
            onRemoteRuntimeUrlChange={setRemoteRuntimeUrl}
            onDeployTokenChange={setDeployToken}
            onRememberDeployTokenChange={setRememberDeployToken}
            onClearDeployToken={() => void handleClearDeployCredential()}
            onRefresh={() => {
              void refreshRuntimeStatus();
              void refreshReleaseStatus({ remoteRuntimeUrl, deployToken, allowWithoutProject: true });
              void refreshDeployCredentialStatus(remoteRuntimeUrl);
            }}
            onDeploy={() => void handleDeployProject()}
            onCheckRemote={() => void handleCheckRemoteDeployStatus()}
          />
        )}
        {project && activeView === "settings" && (
          <SettingsView
            project={project}
            runtimeStatus={runtimeStatus}
            status={status}
            onRefresh={() => void refreshRuntimeStatus()}
          />
        )}
      </main>
    </div>
  );
}

function ProjectSwitcher({
  status,
  project,
  recentProjects,
  onOpenProject,
  onCreateProject,
  onPickFolder
}: {
  status: StudioStatus | null;
  project: ProjectView | null;
  recentProjects: RecentProject[];
  onOpenProject: (projectRoot: string) => void;
  onCreateProject: (input: { parentDirectory: string; projectName: string; projectId?: string }) => void;
  onPickFolder: (input: { title: string; initialPath?: string | undefined }) => Promise<string | null>;
}) {
  const [projectName, setProjectName] = useState("New prompt project");
  const [parentDirectory, setParentDirectory] = useState("");

  useEffect(() => {
    if (status?.default_projects_directory && !parentDirectory) {
      setParentDirectory(status.default_projects_directory);
    }
  }, [parentDirectory, status?.default_projects_directory]);

  return (
    <details className="project-switcher">
      <summary>
        <span className="label">Project</span>
        <strong>{project?.config.project_name ?? "Choose project"}</strong>
      </summary>
      <div className="project-switcher-menu">
        {recentProjects.length > 0 && (
          <div className="switcher-section">
            <span className="section-title">Recent</span>
            {recentProjects.map((recent) => (
              <button className="switcher-row" key={recent.root_path} onClick={() => onOpenProject(recent.root_path)}>
                <span>{recent.name}</span>
                <code>{recent.root_path}</code>
              </button>
            ))}
          </div>
        )}
        <div className="switcher-section">
          <span className="section-title">Open</span>
          <Button
            onClick={async () => {
              const selectedPath = await onPickFolder({
                title: "Choose an existing Tembric project",
                initialPath: project?.root_path ?? status?.default_projects_directory
              });

              if (selectedPath) {
                onOpenProject(selectedPath);
              }
            }}
          >
            Open existing
          </Button>
        </div>
        <div className="switcher-section">
          <span className="section-title">Create</span>
          <label>
            Name
            <input value={projectName} onChange={(event) => setProjectName(event.target.value)} />
          </label>
          <Button
            variant="primary"
            disabled={!parentDirectory || !slugifyProjectName(projectName)}
            onClick={() => onCreateProject({ parentDirectory, projectName })}
          >
            New project
          </Button>
        </div>
      </div>
    </details>
  );
}

function ProviderKeysStrip({
  keys,
  envFilePath
}: {
  keys: RuntimeStatus["provider_keys"];
  envFilePath: string | undefined;
}) {
  return (
    <div className="panel provider-strip">
      <div className="panel-heading compact">
        <h2>Provider keys</h2>
        {envFilePath && <code>{envFilePath}</code>}
      </div>
      <div className="provider-key-grid">
        {keys.map((key) => (
          <div className="provider-key-row" key={key.env_var}>
            <span>{key.provider}</span>
            <code>{key.env_var}</code>
            {key.configured ? <Badge tone="success">Configured</Badge> : <Badge tone="warning">Missing</Badge>}
          </div>
        ))}
      </div>
    </div>
  );
}

function PromptsView({
  project,
  draft,
  prompt,
  selectedSlug,
  releaseStateBySlug,
  selectedReleaseState,
  schemaText,
  outputSchemaText,
  templateVariables,
  hasUnsupportedTemperature,
  envFilePath,
  providerKeyConfigured,
  outputSchemaExpanded,
  playgroundVariablesText,
  playgroundVariables,
  playgroundResult,
  endpoint,
  showRemoteState,
  onDraftChange,
  onVariablesSchemaChange,
  onSchemaTextChange,
  onOutputSchemaTextChange,
  onModelConfigChange,
  onOutputSchemaExpandedChange,
  onSave,
  onSaveAndPublish,
  onRun,
  onLoadVersion,
  onNewPrompt,
  onSelectPrompt,
  onVariablesTextChange,
  onVariableChange,
  onPublish
}: {
  project: ProjectView;
  draft: PromptDraft;
  prompt: PromptDetail | null;
  selectedSlug: string | null;
  releaseStateBySlug: Map<string, ReleasePromptState>;
  selectedReleaseState: ReleasePromptState | undefined;
  schemaText: string;
  outputSchemaText: string;
  templateVariables: string[];
  hasUnsupportedTemperature: boolean;
  envFilePath: string | undefined;
  providerKeyConfigured: boolean | undefined;
  outputSchemaExpanded: boolean;
  playgroundVariablesText: string;
  playgroundVariables: Record<string, unknown>;
  playgroundResult: PlaygroundResult | null;
  endpoint: string;
  showRemoteState: boolean;
  onDraftChange: (draft: PromptDraft) => void;
  onVariablesSchemaChange: (schema: Record<string, unknown>) => void;
  onSchemaTextChange: (value: string) => void;
  onOutputSchemaTextChange: (value: string) => void;
  onModelConfigChange: (patch: ModelConfigPatch) => void;
  onOutputSchemaExpandedChange: (expanded: boolean) => void;
  onSave: () => void;
  onSaveAndPublish: () => void;
  onRun: () => void;
  onLoadVersion: (version: PromptVersion) => void;
  onNewPrompt: () => void;
  onSelectPrompt: (prompt: PromptSummary) => void;
  onVariablesTextChange: (value: string) => void;
  onVariableChange: (name: string, value: unknown) => void;
  onPublish: (version: number) => void;
}) {
  const canEdit = selectedSlug === "__new__" || Boolean(selectedSlug);

  return (
    <section className="screen prompts-screen">
      <header className="page-header">
        <div>
          <p className="eyebrow">Prompts</p>
          <div className="title-row">
            <h1>{canEdit ? draft.name : project.config.project_name}</h1>
            {canEdit && <ReleaseStatusChip state={selectedReleaseState} showRemote={showRemoteState} />}
          </div>
        </div>
        {canEdit && (
          <div className="button-row">
            <Button onClick={onRun}>Run in playground</Button>
            <Button onClick={onSave}>Save version</Button>
            <Button variant="primary" onClick={onSaveAndPublish}>Save and publish</Button>
          </div>
        )}
      </header>
      <div className="prompts-layout">
        <aside className="prompt-list-pane panel">
          <div className="panel-heading compact">
            <h2>Prompts</h2>
          </div>
          <div className="prompt-list">
            {project.prompts.map((summary) => (
              <button
                key={summary.slug}
                className={summary.slug === selectedSlug ? "prompt-row active" : "prompt-row"}
                onClick={() => onSelectPrompt(summary)}
              >
                <span>{summary.name}</span>
                <small>{summary.slug}</small>
                <ReleaseStatusChip state={releaseStateBySlug.get(summary.slug)} showRemote={showRemoteState} />
              </button>
            ))}
          </div>
          <Button className="new-prompt-button" onClick={onNewPrompt}>+ New prompt</Button>
        </aside>
        {canEdit ? (
          <>
            <EditorPane
              draft={draft}
              prompt={prompt}
              selectedReleaseState={selectedReleaseState}
              schemaText={schemaText}
              outputSchemaText={outputSchemaText}
              templateVariables={templateVariables}
              hasUnsupportedTemperature={hasUnsupportedTemperature}
              envFilePath={envFilePath}
              providerKeyConfigured={providerKeyConfigured}
              outputSchemaExpanded={outputSchemaExpanded}
              onDraftChange={onDraftChange}
              onVariablesSchemaChange={onVariablesSchemaChange}
              onSchemaTextChange={onSchemaTextChange}
              onOutputSchemaTextChange={onOutputSchemaTextChange}
              onModelConfigChange={onModelConfigChange}
              onOutputSchemaExpandedChange={onOutputSchemaExpandedChange}
              onLoadVersion={onLoadVersion}
              onPublish={onPublish}
            />
            <PlaygroundPane
              draft={draft}
              variablesText={playgroundVariablesText}
              variables={playgroundVariables}
              result={playgroundResult}
              endpoint={endpoint}
              onVariablesTextChange={onVariablesTextChange}
              onVariableChange={onVariableChange}
              onRun={onRun}
            />
          </>
        ) : (
          <div className="prompts-empty-area">
            <EmptyState
              message="Create a prompt to start editing and running it locally."
              action={<Button variant="primary" onClick={onNewPrompt}>New prompt</Button>}
            />
          </div>
        )}
      </div>
    </section>
  );
}

function WelcomeView({
  status,
  runtimeStatus,
  onOpenDemoProject,
  onOpenProject,
  onCreateProject,
  onPickFolder
}: {
  status: StudioStatus | null;
  runtimeStatus: RuntimeStatus | null;
  onOpenDemoProject: () => void;
  onOpenProject: (projectRoot: string) => void;
  onCreateProject: (input: { parentDirectory: string; projectName: string; projectId?: string }) => void;
  onPickFolder: (input: { title: string; initialPath?: string | undefined }) => Promise<string | null>;
}) {
  const [openPath, setOpenPath] = useState("");
  const [parentDirectory, setParentDirectory] = useState("");
  const [projectName, setProjectName] = useState("My prompt project");
  const [projectIdOverride, setProjectIdOverride] = useState("");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const projectId = projectIdOverride.trim() || slugifyProjectName(projectName);
  const projectRootPreview = parentDirectory && projectId
    ? joinDisplayPath(parentDirectory, projectId)
    : "Enter a project name to preview the project location.";

  useEffect(() => {
    if (status?.default_projects_directory && !parentDirectory) {
      setParentDirectory(status.default_projects_directory);
    }
  }, [parentDirectory, status?.default_projects_directory]);

  return (
    <section className="screen welcome-screen">
      <header className="page-header">
        <div>
          <p className="eyebrow">Local-first prompt studio</p>
          <h1>Tembric</h1>
          <p>Local prompt studio for solo builders. Author prompts as files. Run them locally. Ship to prod with Docker.</p>
        </div>
      </header>
      <div className="welcome-card-grid">
        <div className="panel home-panel home-panel-primary">
          <div className="panel-heading">
            <div>
              <h2>Try the demo</h2>
              <p className="muted">Open a copied demo project with one structured prompt ready to run.</p>
            </div>
            <Badge tone="success">Recommended</Badge>
          </div>
          <Button variant="primary" onClick={onOpenDemoProject}>Open demo</Button>
        </div>
        <div className="panel home-panel">
          <div className="panel-heading">
            <div>
              <h2>New project</h2>
              <p className="muted">Create a local project folder from a name.</p>
            </div>
          </div>
          <div className="home-fields">
            <label>
              Project name
              <input value={projectName} onChange={(event) => setProjectName(event.target.value)} />
            </label>
            <div className="home-preview">
              <div className="kv">
                <span>Project folder</span>
                <code>{projectRootPreview}</code>
              </div>
            </div>
            <details open={advancedOpen} onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}>
              <summary>Advanced</summary>
              <div className="home-fields">
                <label>
                  Project ID
                  <input value={projectIdOverride} placeholder={slugifyProjectName(projectName)} onChange={(event) => setProjectIdOverride(event.target.value)} />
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
              </div>
            </details>
            <div className="button-row">
              <Button
                variant="primary"
                disabled={!parentDirectory || !projectId}
                onClick={() => onCreateProject({ parentDirectory, projectName, projectId })}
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
            </div>
          </div>
        </div>
      </div>
      <ProviderKeysStrip
        keys={runtimeStatus?.provider_keys ?? []}
        envFilePath={runtimeStatus?.env_file_path ?? status?.env_file_path}
      />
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
          <h1>{project?.config.project_name ?? "Open or create a project"}</h1>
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
            <span className="label">Published locally</span>
            <strong>{formatVersion(releaseState.local_published_version)}</strong>
          </div>
          <div>
            <span className="label">Deployed runtime</span>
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
              {version.version === prompt.published_version && <Badge tone="success">Published locally</Badge>}
              {releaseState?.remote_active_version === version.version && <Badge tone="neutral">Deployed runtime</Badge>}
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

function SettingsView({
  project,
  runtimeStatus,
  status,
  onRefresh
}: {
  project: ProjectView | null;
  runtimeStatus: RuntimeStatus | null;
  status: StudioStatus | null;
  onRefresh: () => void;
}) {
  const envFilePath = runtimeStatus?.env_file_path ?? status?.env_file_path;

  return (
    <section className="screen">
      <header className="page-header">
        <div>
          <p className="eyebrow">Settings</p>
          <h1>Project settings</h1>
          <p>Project metadata and provider key audit for the local runtime.</p>
        </div>
        <Button onClick={onRefresh}>Refresh</Button>
      </header>
      <div className="grid two">
        <div className="panel">
          <h2>Project</h2>
          <div className="kv"><span>Name</span><strong>{project?.config.project_name ?? "No project"}</strong></div>
          <div className="kv"><span>ID</span><code>{project?.config.project_id ?? "none"}</code></div>
          <div className="kv"><span>Root path</span><code>{project?.root_path ?? "none"}</code></div>
          <div className="kv"><span>Default runtime URL</span><code>{runtimeStatus?.runtime_url ?? status?.runtime_url ?? "Unknown"}</code></div>
          <div className="kv"><span>Deployed runtime</span><code>{project?.config.remote_runtime_url ?? "Not set"}</code></div>
        </div>
        <div className="panel">
          <h2>Provider keys</h2>
          {runtimeStatus?.provider_keys.map((key) => (
            <div className="provider-setting-row" key={key.env_var}>
              <div className="kv">
                <span>{key.provider}</span>
                <span>
                  <code>{key.env_var}</code>{" "}
                  {key.configured ? <Badge tone="success">Configured</Badge> : <Badge tone="warning">Missing</Badge>}
                </span>
              </div>
              <details>
                <summary>How to set</summary>
                <div className="provider-how-to">
                  <code>{key.env_var}=your-key-here</code>
                  {envFilePath && <code>{envFilePath}</code>}
                </div>
              </details>
            </div>
          )) ?? <p className="muted">Runtime status has not been loaded.</p>}
        </div>
      </div>
    </section>
  );
}
