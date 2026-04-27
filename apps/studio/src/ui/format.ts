export function formatJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export function formatVersion(version: number | null | undefined): string {
  return typeof version === "number" && version > 0 ? `v${version}` : "Unknown";
}

export function getEndpoint(runtimeUrl: string | undefined, slug: string | undefined): string {
  if (!runtimeUrl || !slug) {
    return "Open a project and select a prompt to see the endpoint.";
  }

  return `${runtimeUrl.replace(/\/$/, "")}/v1/prompts/${slug}/run`;
}
