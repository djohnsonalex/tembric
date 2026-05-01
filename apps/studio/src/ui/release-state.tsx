import type { ReleasePromptState, ReleaseStateKind } from "../types";
import { formatVersion } from "./format";
import { Badge } from "./primitives";

export function getReleaseStateLabel(state: ReleaseStateKind): string {
  switch (state) {
    case "live":
      return "Live";
    case "draft_newer":
      return "Unpublished version";
    case "ready_to_deploy":
      return "Deploy needed";
    case "not_deployed":
      return "Not deployed";
    case "remote_unknown":
      return "Runtime not checked";
    case "wrong_remote_project":
      return "Runtime is serving another project";
    case "remote_ahead":
      return "Deployed version not found locally";
  }
}

export function getReleaseStateTone(state: ReleaseStateKind): "neutral" | "success" | "warning" | "danger" {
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

export function ReleaseStateBadge({ state }: { state: ReleaseStateKind }) {
  return <Badge tone={getReleaseStateTone(state)}>{getReleaseStateLabel(state)}</Badge>;
}

function getLocalTone(state: ReleasePromptState): "success" | "warning" {
  return state.latest_version === state.local_published_version ? "success" : "warning";
}

function getRemoteTone(state: ReleasePromptState): "success" | "warning" | "danger" {
  if (state.state === "remote_unknown" || state.state === "wrong_remote_project" || state.state === "remote_ahead") {
    return "danger";
  }

  if (state.remote_active_version === state.local_published_version) {
    return "success";
  }

  return "warning";
}

export function ReleaseStatusChip({
  state,
  showRemote
}: {
  state: ReleasePromptState | undefined;
  showRemote: boolean;
}) {
  if (!state) {
    return <Badge tone="neutral">Saved unknown</Badge>;
  }

  return (
    <span className="release-chip" aria-label={getReleaseStateLabel(state.state)}>
      <Badge tone="neutral">Saved {formatVersion(state.latest_version)}</Badge>
      <Badge tone={getLocalTone(state)}>Live (local) {formatVersion(state.local_published_version)}</Badge>
      {showRemote && (
        <Badge tone={getRemoteTone(state)}>Deployed {formatVersion(state.remote_active_version)}</Badge>
      )}
    </span>
  );
}
