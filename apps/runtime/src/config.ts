import * as path from "node:path";
import { fileURLToPath } from "node:url";

import { OpenAIAdapter, createProviderRegistry, type ProviderRegistry } from "@tembric/providers";

export interface RuntimeOptions {
  projectRoot: string;
  providerRegistry: ProviderRegistry;
}

function resolveDefaultProjectRoot(): string {
  return fileURLToPath(new URL("../../../examples/starter-project", import.meta.url));
}

export function createDefaultRuntimeOptions(): RuntimeOptions {
  return {
    projectRoot: process.env.TEMBRIC_PROJECT_PATH
      ? path.resolve(process.env.TEMBRIC_PROJECT_PATH)
      : resolveDefaultProjectRoot(),
    providerRegistry: createProviderRegistry([new OpenAIAdapter()])
  };
}
