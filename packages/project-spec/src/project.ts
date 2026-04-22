import type { PromptRelease } from "./release.js";
import type { PromptVersion } from "./prompt-version.js";
import type { TembricProjectConfig } from "./config.js";

export interface LoadedPrompt {
  slug: string;
  directoryPath: string;
  release: PromptRelease;
  versions: Map<number, PromptVersion>;
}

export interface LoadedProject {
  rootPath: string;
  config: TembricProjectConfig;
  prompts: Map<string, LoadedPrompt>;
}
