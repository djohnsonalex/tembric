import * as path from "node:path";
import { fileURLToPath } from "node:url";

import { OpenAIAdapter, createProviderRegistry, type ProviderRegistry } from "@tembric/providers";

export interface RuntimeState {
  getProjectRoot(): string;
  setProjectRoot(projectRoot: string): void;
}

export interface RuntimeOptions {
  runtimeState: RuntimeState;
  providerRegistry: ProviderRegistry;
}

export function resolveDefaultProjectRoot(): string {
  return fileURLToPath(new URL("../../../examples/starter-project", import.meta.url));
}

export function createRuntimeState(initialProjectRoot: string): RuntimeState {
  let projectRoot = path.resolve(initialProjectRoot);

  return {
    getProjectRoot() {
      return projectRoot;
    },
    setProjectRoot(nextProjectRoot: string) {
      projectRoot = path.resolve(nextProjectRoot);
    }
  };
}

export function createDefaultRuntimeOptions(): RuntimeOptions {
  return {
    runtimeState: createRuntimeState(
      process.env.TEMBRIC_PROJECT_PATH
        ? path.resolve(process.env.TEMBRIC_PROJECT_PATH)
        : resolveDefaultProjectRoot()
    ),
    providerRegistry: createProviderRegistry([new OpenAIAdapter()])
  };
}
