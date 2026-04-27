import type { ReleaseStateKind } from "../types";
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
