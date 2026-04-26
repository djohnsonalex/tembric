import * as path from "node:path";
import { fileURLToPath } from "node:url";

import { OpenAIAdapter, createProviderRegistry, type ProviderRegistry } from "@tembric/providers";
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

export interface RuntimeBundleActivation {
  bundle: RuntimeBundle;
  bundlePath?: string;
}

export interface RuntimeDeployStatus {
  active_source: "project" | "bundle";
  project_root: string | null;
  bundle: RuntimeBundle | null;
  bundle_path: string | null;
  activated_at: string | null;
}

export interface RuntimeState {
  getProjectRoot(): string | undefined;
  setProjectRoot(projectRoot: string): void;
  loadActiveProject(): Promise<LoadedProject>;
  activateBundle(activation: RuntimeBundleActivation): void;
  getDeployStatus(): RuntimeDeployStatus;
}

export interface RuntimeOptions {
  runtimeState: RuntimeState;
  providerRegistry: ProviderRegistry;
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
  initialBundleActivation?: RuntimeBundleActivation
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
        : {
            kind: "project",
            projectRoot: path.resolve(initialProjectRoot)
          };

  return {
    getProjectRoot() {
      return source.kind === "project" ? source.projectRoot : undefined;
    },
    setProjectRoot(nextProjectRoot: string) {
      source = {
        kind: "project",
        projectRoot: path.resolve(nextProjectRoot)
      };
    },
    async loadActiveProject() {
      if (source.kind === "bundle") {
        return source.project;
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

      return {
        active_source: "project",
        project_root: source.projectRoot,
        bundle: null,
        bundle_path: null,
        activated_at: null
      };
    }
  };
}

export interface CreateRuntimeOptionsInput {
  projectRoot?: string;
  runtimeState?: RuntimeState;
  providerRegistry?: ProviderRegistry;
  bundlePath?: string;
  deployToken?: string;
}

export function createRuntimeOptions(input: CreateRuntimeOptionsInput = {}): RuntimeOptions {
  const projectRoot = input.projectRoot
    ?? (process.env.TEMBRIC_PROJECT_PATH
      ? path.resolve(process.env.TEMBRIC_PROJECT_PATH)
      : resolveDefaultProjectRoot());
  const bundlePath = input.bundlePath ?? resolveDefaultRuntimeBundlePath();
  const persistedBundle = input.runtimeState
    ? undefined
    : loadRuntimeBundleFromDiskIfExistsSync(bundlePath);
  const deployToken = input.deployToken ?? process.env.TEMBRIC_DEPLOY_TOKEN;

  return {
    runtimeState: input.runtimeState
      ?? createRuntimeState(
        projectRoot,
        persistedBundle
          ? {
              bundle: persistedBundle,
              bundlePath
            }
          : undefined
      ),
    providerRegistry: input.providerRegistry ?? createProviderRegistry([new OpenAIAdapter()]),
    deploy: {
      bundlePath,
      ...(deployToken ? { deployToken } : {})
    }
  };
}

export function createDefaultRuntimeOptions(): RuntimeOptions {
  return createRuntimeOptions();
}
