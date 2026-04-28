import * as path from "node:path";
import { fileURLToPath } from "node:url";

import {
  pickDirectory,
  resolveDefaultProjectsDirectory,
  type DirectoryPickerImplementation
} from "./folder-picker.js";
import {
  createDefaultDeployCredentialStore,
  type DeployCredentialStore
} from "./deploy-credentials.js";

export interface StudioServerState {
  getCurrentProjectRoot(): string | undefined;
  setCurrentProjectRoot(projectRoot: string): void;
}

export interface StudioServerOptions {
  runtimeBaseUrl: string;
  starterProjectPath: string;
  defaultProjectsDirectory: string;
  state: StudioServerState;
  fetchImplementation: typeof fetch;
  directoryPickerImplementation: DirectoryPickerImplementation;
  deployCredentialStore: DeployCredentialStore;
}

export function resolveDefaultStarterProjectPath(): string {
  return fileURLToPath(new URL("../../../examples/starter-project", import.meta.url));
}

export function createStudioServerState(initialProjectRoot?: string): StudioServerState {
  let currentProjectRoot = initialProjectRoot ? path.resolve(initialProjectRoot) : undefined;

  return {
    getCurrentProjectRoot() {
      return currentProjectRoot;
    },
    setCurrentProjectRoot(projectRoot: string) {
      currentProjectRoot = path.resolve(projectRoot);
    }
  };
}

export function createDefaultStudioServerOptions(): StudioServerOptions {
  const starterProjectPath = resolveDefaultStarterProjectPath();

  return {
    runtimeBaseUrl: process.env.TEMBRIC_RUNTIME_URL ?? "http://127.0.0.1:3000",
    starterProjectPath,
    defaultProjectsDirectory: process.env.TEMBRIC_PROJECTS_DIRECTORY ?? resolveDefaultProjectsDirectory(),
    state: createStudioServerState(process.env.TEMBRIC_PROJECT_PATH),
    fetchImplementation: fetch,
    directoryPickerImplementation: pickDirectory,
    deployCredentialStore: createDefaultDeployCredentialStore()
  };
}
