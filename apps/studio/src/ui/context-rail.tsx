import type {
  PromptDetail,
  PromptDraft,
  ReleasePromptState,
  RuntimeStatus,
  StudioStatus,
  ProjectView
} from "../types";
import { formatVersion } from "./format";
import { Badge, Button } from "./primitives";
import { ReleaseStateBadge } from "./release-state";

export function ContextRail({
  project,
  draft,
  prompt,
  selectedReleaseState,
  endpoint,
  runtimeStatus,
  status,
  isDraftDirty,
  onShowVersions,
  onShowPlayground
}: {
  project: ProjectView | null;
  draft: PromptDraft;
  prompt: PromptDetail | null;
  selectedReleaseState: ReleasePromptState | undefined;
  endpoint: string;
  runtimeStatus: RuntimeStatus | null;
  status: StudioStatus | null;
  isDraftDirty: boolean;
  onShowVersions: () => void;
  onShowPlayground: () => void;
}) {
  return (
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
            {prompt ? <Badge tone="success">Published locally {formatVersion(prompt.published_version)}</Badge> : <Badge tone="warning">Draft</Badge>}
            {isDraftDirty && <Badge tone="warning">Unsaved edits</Badge>}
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
            <div className="mini-kv"><span>Published locally</span><strong>{formatVersion(selectedReleaseState.local_published_version)}</strong></div>
            <div className="mini-kv"><span>Deployed runtime</span><strong>{formatVersion(selectedReleaseState.remote_active_version)}</strong></div>
            <ReleaseStateBadge state={selectedReleaseState.state} />
          </>
        ) : (
          <span className="muted small">Save and publish a prompt to track release state.</span>
        )}
      </div>
      <div className="rail-card">
        <span className="label">Local endpoint</span>
        <code>{endpoint}</code>
      </div>
      <div className="rail-card">
        <span className="label">Runtime</span>
        {runtimeStatus?.healthy ? <Badge tone="success">Healthy</Badge> : <Badge tone="warning">Check runtime</Badge>}
        <span className="muted small">{runtimeStatus?.runtime_url ?? status?.runtime_url ?? "http://127.0.0.1:3000"}</span>
      </div>
      {prompt && (
        <div className="rail-actions">
          <Button variant="ghost" onClick={onShowVersions}>Versions</Button>
          <Button variant="ghost" onClick={onShowPlayground}>Playground</Button>
        </div>
      )}
    </aside>
  );
}
