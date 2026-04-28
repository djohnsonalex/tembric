import * as path from "node:path";
import { fileURLToPath } from "node:url";

import {
  AnthropicAdapter,
  GoogleAdapter,
  OpenAIAdapter,
  XaiAdapter,
  createProviderRegistry,
  type ProviderRegistry
} from "@tembric/providers";
import {
  hydrateRuntimeBundle,
  loadProject,
  type LoadedProject,
  type RuntimeBundle
} from "@tembric/project-spec";

import {
  loadRuntimeBundleFromDiskIfExistsSync,
  resolveDefaultRuntimeBundlePath
} from "./deploy/bundle-store.js";
import { RuntimeRouteError } from "./errors.js";

export type RuntimeMode = "project" | "bundle";

export interface RuntimeBundleActivation {
  bundle: RuntimeBundle;
  bundlePath?: string;
}

export interface RuntimeDeployStatus {
  active_source: "project" | "bundle" | "none";
  project_root: string | null;
  bundle: RuntimeBundle | null;
  bundle_path: string | null;
  activated_at: string | null;
}

export interface RuntimeState {
  getMode(): RuntimeMode;
  getProjectRoot(): string | undefined;
  setProjectRoot(projectRoot: string): void;
  loadActiveProject(): Promise<LoadedProject>;
  activateBundle(activation: RuntimeBundleActivation): void;
  getDeployStatus(): RuntimeDeployStatus;
}

export interface RuntimeOptions {
  mode: RuntimeMode;
  runtimeState: RuntimeState;
  providerRegistry: ProviderRegistry;
  execution: {
    executionToken?: string;
  };
  deploy: {
    bundlePath: string;
    deployToken?: string;
  };
}

export function resolveDefaultProjectRoot(): string {
  return fileURLToPath(new URL("../../../examples/starter-project", import.meta.url));
}

export function createRuntimeState(
  initialProjectRoot: string,
  initialBundleActivation?: RuntimeBundleActivation,
  mode: RuntimeMode = "project"
): RuntimeState {
  let source:
    | {
        kind: "project";
        projectRoot: string;
      }
    | {
        kind: "bundle";
        bundle: RuntimeBundle;
        project: LoadedProject;
        bundlePath?: string;
        activatedAt: string;
      }
    | {
        kind: "empty_bundle";
      } = initialBundleActivation
        ? {
            kind: "bundle",
            bundle: initialBundleActivation.bundle,
            project: hydrateRuntimeBundle(initialBundleActivation.bundle),
            ...(initialBundleActivation.bundlePath
              ? { bundlePath: path.resolve(initialBundleActivation.bundlePath) }
              : {}),
            activatedAt: new Date().toISOString()
          }
        : mode === "bundle"
          ? {
              kind: "empty_bundle"
            }
        : {
            kind: "project",
            projectRoot: path.resolve(initialProjectRoot)
          };

  return {
    getMode() {
      return mode;
    },
    getProjectRoot() {
      return source.kind === "project" ? source.projectRoot : undefined;
    },
    setProjectRoot(nextProjectRoot: string) {
      if (mode === "bundle") {
        throw new RuntimeRouteError(
          "PROJECT_MODE_DISABLED",
          "Project path switching is disabled when TEMBRIC_RUNTIME_MODE is set to bundle.",
          403
        );
      }

      source = {
        kind: "project",
        projectRoot: path.resolve(nextProjectRoot)
      };
    },
    async loadActiveProject() {
      if (source.kind === "bundle") {
        return source.project;
      }

      if (source.kind === "empty_bundle") {
        throw new RuntimeRouteError(
          "NO_ACTIVE_BUNDLE",
          "No active runtime bundle is loaded. Deploy a bundle before running prompts.",
          503
        );
      }

      return loadProject(source.projectRoot);
    },
    activateBundle(activation: RuntimeBundleActivation) {
      source = {
        kind: "bundle",
        bundle: activation.bundle,
        project: hydrateRuntimeBundle(activation.bundle),
        ...(activation.bundlePath
          ? { bundlePath: path.resolve(activation.bundlePath) }
          : {}),
        activatedAt: new Date().toISOString()
      };
    },
    getDeployStatus() {
      if (source.kind === "bundle") {
        return {
          active_source: "bundle",
          project_root: null,
          bundle: source.bundle,
          bundle_path: source.bundlePath ?? null,
          activated_at: source.activatedAt
        };
      }

      if (source.kind === "project") {
        return {
          active_source: "project",
          project_root: source.projectRoot,
          bundle: null,
          bundle_path: null,
          activated_at: null
        };
      }

      return {
        active_source: "none",
        project_root: null,
        bundle: null,
        bundle_path: null,
        activated_at: null
      };
    }
  };
}

export function resolveRuntimeMode(value: string | undefined = process.env.TEMBRIC_RUNTIME_MODE): RuntimeMode {
  if (!value) {
    return "project";
  }

  if (value === "project" || value === "bundle") {
    return value;
  }

  throw new Error(`TEMBRIC_RUNTIME_MODE must be "project" or "bundle", received "${value}".`);
}

export interface CreateRuntimeOptionsInput {
  projectRoot?: string;
  runtimeState?: RuntimeState;
  providerRegistry?: ProviderRegistry;
  bundlePath?: string;
  deployToken?: string;
  executionToken?: string;
  runtimeMode?: RuntimeMode;
}

export function createRuntimeOptions(input: CreateRuntimeOptionsInput = {}): RuntimeOptions {
  const mode = input.runtimeMode ?? resolveRuntimeMode();
  const projectRoot = input.projectRoot
    ?? (process.env.TEMBRIC_PROJECT_PATH
      ? path.resolve(process.env.TEMBRIC_PROJECT_PATH)
      : resolveDefaultProjectRoot());
  const bundlePath = input.bundlePath ?? resolveDefaultRuntimeBundlePath();
  const persistedBundle = input.runtimeState
    ? undefined
    : loadRuntimeBundleFromDiskIfExistsSync(bundlePath);
  const deployToken = input.deployToken ?? process.env.TEMBRIC_DEPLOY_TOKEN;
  const executionToken = input.executionToken ?? process.env.TEMBRIC_EXECUTION_TOKEN;

  return {
    mode,
    runtimeState: input.runtimeState
      ?? createRuntimeState(
        projectRoot,
        persistedBundle
          ? {
              bundle: persistedBundle,
              bundlePath
            }
          : undefined,
        mode
      ),
    providerRegistry: input.providerRegistry ?? createProviderRegistry([
      new OpenAIAdapter(),
      new AnthropicAdapter(),
      new GoogleAdapter(),
      new XaiAdapter()
    ]),
    execution: {
      ...(executionToken ? { executionToken } : {})
    },
    deploy: {
      bundlePath,
      ...(deployToken ? { deployToken } : {})
    }
  };
}

export function createDefaultRuntimeOptions(): RuntimeOptions {
  return createRuntimeOptions();
}
