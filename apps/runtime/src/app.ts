import Fastify, { type FastifyInstance } from "fastify";

import {
  createRuntimeOptions,
  type RuntimeMode,
  type RuntimeOptions,
  type RuntimeState
} from "./config.js";
import { registerHealthRoute } from "./routes/health.js";
import { registerInternalDeployRoute } from "./routes/internal-deploy.js";
import { registerInternalDeployStatusRoute } from "./routes/internal-deploy-status.js";
import { registerInternalRunVersionRoute } from "./routes/internal-run-version.js";
import { registerInternalRuntimeProjectRoute } from "./routes/internal-runtime-project.js";
import { registerRunPublishedPromptRoute } from "./routes/run-published-prompt.js";

export interface CreateRuntimeAppOptions {
  projectRoot?: string;
  runtimeState?: RuntimeState;
  providerRegistry?: RuntimeOptions["providerRegistry"];
  bundlePath?: string;
  deployToken?: string;
  executionToken?: string;
  runtimeMode?: RuntimeMode;
}

export function createApp(options: CreateRuntimeAppOptions = {}): FastifyInstance {
  const runtimeOptions = createRuntimeOptions(options);
  const app = Fastify({
    logger: true
  });

  registerHealthRoute(app);
  registerRunPublishedPromptRoute(app, runtimeOptions);
  registerInternalRunVersionRoute(app, runtimeOptions);
  registerInternalRuntimeProjectRoute(app, runtimeOptions);
  registerInternalDeployRoute(app, runtimeOptions);
  registerInternalDeployStatusRoute(app, runtimeOptions);

  return app;
}
