import Fastify, { type FastifyInstance } from "fastify";

import { createDefaultRuntimeOptions, type RuntimeOptions } from "./config.js";
import { registerHealthRoute } from "./routes/health.js";
import { registerRunPublishedPromptRoute } from "./routes/run-published-prompt.js";

export function createApp(options: Partial<RuntimeOptions> = {}): FastifyInstance {
  const runtimeOptions = {
    ...createDefaultRuntimeOptions(),
    ...options
  };
  const app = Fastify({
    logger: true
  });

  registerHealthRoute(app);
  registerRunPublishedPromptRoute(app, runtimeOptions);

  return app;
}
