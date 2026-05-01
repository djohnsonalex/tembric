import type {
  DeployCredentialStatus,
  ProjectView,
  ReleaseStatus,
  RemoteDeployStatus,
  RuntimeDeployResponse,
  RuntimeStatus
} from "../types";
import { formatVersion, getEndpoint } from "./format";
import { Badge, Button, CopyableLine, EmptyState } from "./primitives";
import { ReleaseStateBadge } from "./release-state";

function ReleasePromptTable({ releaseStatus }: { releaseStatus: ReleaseStatus | null }) {
  const bundleMatches = Boolean(
    releaseStatus?.remote.bundle
    && releaseStatus.remote.bundle.bundle_id === releaseStatus.local_bundle.bundle_id
  );
  const runtimeChecked = releaseStatus?.remote.checked ?? false;
  const runtimeCheckLabel = runtimeChecked
    ? releaseStatus?.remote.error
      ? "Runtime check failed"
      : "Runtime checked"
    : "Runtime not checked";

  return (
    <div className="panel release-panel">
      <div className="panel-heading">
        <div>
          <h2>Prompt release state</h2>
          <p className="muted">Compare latest saved, published locally, and deployed runtime versions.</p>
        </div>
        <div className="button-row">
          <Badge tone={runtimeChecked && !releaseStatus?.remote.error ? "success" : "warning"}>{runtimeCheckLabel}</Badge>
          {bundleMatches && <Badge tone="success">Runtime live</Badge>}
        </div>
      </div>
      {releaseStatus?.remote.error && <div className="notice warning">{releaseStatus.remote.error}</div>}
      {releaseStatus?.remote.project_matches === false && (
        <div className="notice warning">
          This deployed runtime is serving another project. Deploying will replace its active project bundle.
        </div>
      )}
      {releaseStatus?.prompts.length ? (
        <div className="release-table">
          <div className="release-row release-row-header">
            <span>Prompt</span>
            <span>Latest saved</span>
            <span>Published locally</span>
            <span>Deployed runtime</span>
            <span>Status</span>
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
                {prompt.latest_is_unpublished && <Badge tone="warning">Unpublished version</Badge>}
                {prompt.pending_deploy && <Badge tone="warning">Deploy needed</Badge>}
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

function RuntimePreflightNotices({
  releaseStatus,
  isDraftDirty
}: {
  releaseStatus: ReleaseStatus | null;
  isDraftDirty: boolean;
}) {
  const hasUnpublishedVersions = releaseStatus?.prompts.some((prompt) => prompt.latest_is_unpublished) ?? false;
  const deployNeeded = releaseStatus?.prompts.some((prompt) => prompt.pending_deploy) ?? false;

  if (!isDraftDirty && !hasUnpublishedVersions && !deployNeeded && releaseStatus?.remote.project_matches !== false) {
    return null;
  }

  return (
    <div className="deploy-preflight">
      {isDraftDirty && (
        <div className="notice warning">
          Unsaved editor changes will not be deployed. Save a new version first if these changes should ship.
        </div>
      )}
      {hasUnpublishedVersions && (
        <div className="notice warning">
          Some prompts have newer saved versions that are not published locally, so deploy will keep serving the currently published versions.
        </div>
      )}
      {deployNeeded && (
        <div className="notice warning">
          Published local versions differ from the deployed runtime. Deploy to update what your app calls.
        </div>
      )}
      {releaseStatus?.remote.project_matches === false && (
        <div className="notice warning">
          This runtime is serving another project. Deploying will replace it with the current project.
        </div>
      )}
    </div>
  );
}

export function RuntimeView({
  project,
  runtimeStatus,
  remoteRuntimeUrl,
  deployToken,
  rememberDeployToken,
  deployCredentialStatus,
  deployResult,
  remoteDeployStatus,
  releaseStatus,
  selectedSlug,
  endpoint,
  lastRuntimeCheckedAt,
  lastRuntimeDeployedAt,
  isDraftDirty,
  onRemoteRuntimeUrlChange,
  onDeployTokenChange,
  onRememberDeployTokenChange,
  onClearDeployToken,
  onRefresh,
  onDeploy,
  onCheckRemote
}: {
  project: ProjectView | null;
  runtimeStatus: RuntimeStatus | null;
  remoteRuntimeUrl: string;
  deployToken: string;
  rememberDeployToken: boolean;
  deployCredentialStatus: DeployCredentialStatus | null;
  deployResult: RuntimeDeployResponse | null;
  remoteDeployStatus: RemoteDeployStatus | null;
  releaseStatus: ReleaseStatus | null;
  selectedSlug: string | null;
  endpoint: string;
  lastRuntimeCheckedAt: string | null;
  lastRuntimeDeployedAt: string | null;
  isDraftDirty: boolean;
  onRemoteRuntimeUrlChange: (value: string) => void;
  onDeployTokenChange: (value: string) => void;
  onRememberDeployTokenChange: (value: boolean) => void;
  onClearDeployToken: () => void;
  onRefresh: () => void;
  onDeploy: () => void;
  onCheckRemote: () => void;
}) {
  const localRuntimeUrl = runtimeStatus?.runtime_url ?? "http://127.0.0.1:3000";
  const genericEndpoint = `${localRuntimeUrl.replace(/\/$/, "")}/v1/prompts/{slug}/run`;
  const remoteEndpoint = remoteRuntimeUrl.trim()
    ? `${remoteRuntimeUrl.replace(/\/$/, "")}/v1/prompts/{slug}/run`
    : "Set a remote runtime URL to see the production endpoint.";
  const fetchSnippet = `await fetch("${genericEndpoint}", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ variables: { input_text: "Hello" } })
});`;
  const deployedFetchSnippet = `await fetch("${remoteEndpoint}", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ variables: { input_text: "Hello" } })
});`;
  const hasDeployToken = Boolean(deployToken.trim() || deployCredentialStatus?.configured);
  const canDeploy = Boolean(project && remoteRuntimeUrl.trim() && hasDeployToken);
  const activeDeployedBundle = releaseStatus?.remote.bundle ?? remoteDeployStatus?.bundle ?? deployResult?.bundle ?? null;
  const runtimeProjectName = releaseStatus?.remote.bundle?.project_name
    ?? remoteDeployStatus?.bundle?.project_name
    ?? deployResult?.bundle.project_name
    ?? "Unknown";
  const unpublishedCount = releaseStatus?.prompts.filter((prompt) => prompt.latest_is_unpublished).length ?? 0;
  const pendingDeployCount = releaseStatus?.prompts.filter((prompt) => prompt.pending_deploy).length ?? 0;
  const localStatusCopy = unpublishedCount > 0
    ? `${unpublishedCount} prompt${unpublishedCount === 1 ? " has" : "s have"} unpublished saves.`
    : releaseStatus?.prompts.length
      ? "All prompts live locally."
      : "Publish a prompt to serve it locally.";
  const remoteBundleMatches = Boolean(
    releaseStatus?.remote.bundle
    && releaseStatus.remote.bundle.bundle_id === releaseStatus.local_bundle.bundle_id
  );
  const remoteBundleTone: "neutral" | "success" | "warning" = !remoteRuntimeUrl.trim()
    ? "neutral"
    : remoteBundleMatches
      ? "success"
      : "warning";
  const remoteBundleLabel = !remoteRuntimeUrl.trim()
    ? "Not configured"
    : remoteBundleMatches
      ? "Up to date"
      : "Out of date";

  return (
    <section className="screen">
      <header className="page-header">
        <div>
          <p className="eyebrow">Deploy</p>
          <h1>Runtime delivery</h1>
          <p>Serve published versions locally, then deploy the same bundle to a Docker runtime.</p>
        </div>
        <Button onClick={onRefresh}>Refresh</Button>
      </header>
      <div className="grid two">
        <div className="panel">
          <div className="panel-heading">
            <div>
              <h2>Local runtime</h2>
              <p className="muted">Your app can already call published prompts on localhost.</p>
            </div>
            <div className="button-row">
              <Badge tone={runtimeStatus?.healthy ? "success" : "danger"}>{runtimeStatus?.healthy ? "Healthy" : "Down"}</Badge>
              <Badge tone={runtimeStatus?.synced ? "success" : "warning"}>{runtimeStatus?.synced ? "Synced" : "Out of date"}</Badge>
            </div>
          </div>
          <CopyableLine label="URL" value={localRuntimeUrl} />
          <div className="kv"><span>Bundle</span><strong>{localStatusCopy}</strong></div>
          <div className="kv"><span>Selected prompt</span><code>{selectedSlug ?? "None selected"}</code></div>
          {runtimeStatus?.error && <div className="notice warning">{runtimeStatus.error}</div>}
          <h3>Generic fetch</h3>
          <pre>{fetchSnippet}</pre>
          <CopyableLine label="Selected endpoint" value={endpoint} />
        </div>
        <div className="panel">
          <div className="panel-heading">
            <div>
              <h2>Remote runtime (Docker)</h2>
              <p className="muted">Works with Railway, Render, Fly, or any Docker host running tembric-runtime.</p>
            </div>
            <Badge tone={remoteBundleTone}>{remoteBundleLabel}</Badge>
          </div>
          <div className="form-stack">
            <label>
              URL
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
                placeholder={deployCredentialStatus?.configured ? "Saved on this device" : ""}
                value={deployToken}
                onChange={(event) => onDeployTokenChange(event.target.value)}
              />
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={rememberDeployToken}
                disabled={!deployCredentialStatus?.can_persist}
                onChange={(event) => onRememberDeployTokenChange(event.target.checked)}
              />
              <span>Remember on this device</span>
            </label>
            <div className="credential-status-row">
              {deployCredentialStatus?.configured ? (
                <Badge tone="success">Deploy token saved</Badge>
              ) : (
                <Badge tone="neutral">Deploy token not saved</Badge>
              )}
              {deployCredentialStatus?.storage_kind === "session" && (
                <span className="muted small">Secure storage is unavailable in this environment.</span>
              )}
              {deployCredentialStatus?.configured && (
                <Button variant="ghost" onClick={onClearDeployToken}>Clear saved token</Button>
              )}
            </div>
            <div className="button-row">
              <Button variant="primary" disabled={!canDeploy} onClick={onDeploy}>Deploy bundle</Button>
              <Button disabled={!remoteRuntimeUrl.trim() || !hasDeployToken} onClick={onCheckRemote}>Check runtime</Button>
            </div>
            <p className="muted small">The deployed runtime URL is saved with the project. Deploy tokens are never saved in project files or runtime bundles.</p>
          </div>
          <div className="divider" />
          <CopyableLine label="Endpoint" value={remoteEndpoint} />
          <div className="kv"><span>Runtime project</span><strong>{remoteRuntimeUrl.trim() ? runtimeProjectName : "Not configured"}</strong></div>
          <div className="kv"><span>Last checked</span><span>{lastRuntimeCheckedAt ?? "Not checked this session"}</span></div>
          <div className="kv"><span>Last deployed</span><span>{lastRuntimeDeployedAt ?? "Not deployed this session"}</span></div>
          <RuntimePreflightNotices releaseStatus={releaseStatus} isDraftDirty={isDraftDirty} />
          {activeDeployedBundle ? (
            <div className="deploy-summary">
              <div className="kv"><span>Project</span><strong>{activeDeployedBundle.project_name}</strong></div>
              <div className="kv"><span>Bundle</span><code>{activeDeployedBundle.bundle_id.slice(0, 12)}</code></div>
              <div className="kv"><span>Created</span><span>{activeDeployedBundle.created_at}</span></div>
              <div className="kv"><span>Activated</span><span>{activeDeployedBundle.activated_at ?? "Unknown"}</span></div>
              <div className="kv"><span>Prompts</span><strong>{activeDeployedBundle.prompt_count}</strong></div>
              <div className="bundle-prompt-list">
                {activeDeployedBundle.prompts.map((prompt) => (
                  <div className="kv" key={prompt.slug}>
                    <code>{prompt.slug}</code>
                    <Badge tone="success">v{prompt.published_version}</Badge>
                  </div>
                ))}
              </div>
              <h3>Deployed fetch</h3>
              <pre>{deployedFetchSnippet}</pre>
            </div>
          ) : (
            <EmptyState message={remoteRuntimeUrl.trim() ? "Deploy or check the remote runtime to see its bundle status." : "Configure a remote runtime when you are ready to ship beyond localhost."} />
          )}
        </div>
      </div>
    </section>
  );
}
