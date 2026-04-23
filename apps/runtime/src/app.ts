import Fastify, { type FastifyInstance } from "fastify";

import {
  createDefaultRuntimeOptions,
  createRuntimeState,
  type RuntimeOptions,
  type RuntimeState
} from "./config.js";
import { registerHealthRoute } from "./routes/health.js";
import { registerInternalRunVersionRoute } from "./routes/internal-run-version.js";
import { registerInternalRuntimeProjectRoute } from "./routes/internal-runtime-project.js";
import { registerRunPublishedPromptRoute } from "./routes/run-published-prompt.js";

export interface CreateRuntimeAppOptions {
  projectRoot?: string;
  runtimeState?: RuntimeState;
  providerRegistry?: RuntimeOptions["providerRegistry"];
}

export function createApp(options: CreateRuntimeAppOptions = {}): FastifyInstance {
  const defaultOptions = createDefaultRuntimeOptions();
  const runtimeOptions: RuntimeOptions = {
    runtimeState:
      options.runtimeState
      ?? (options.projectRoot ? createRuntimeState(options.projectRoot) : defaultOptions.runtimeState),
    providerRegistry: options.providerRegistry ?? defaultOptions.providerRegistry
  };
  const app = Fastify({
    logger: true
  });

  registerHealthRoute(app);
  registerRunPublishedPromptRoute(app, runtimeOptions);
  registerInternalRunVersionRoute(app, runtimeOptions);
  registerInternalRuntimeProjectRoute(app, runtimeOptions);

  return app;
}
