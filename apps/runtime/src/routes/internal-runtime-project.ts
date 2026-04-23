import { loadProject } from "@tembric/project-spec";
import type { FastifyInstance } from "fastify";

import type { RuntimeOptions } from "../config.js";

interface SetRuntimeProjectBody {
  project_root: string;
}

const setRuntimeProjectBodySchema = {
  type: "object",
  properties: {
    project_root: {
      type: "string",
      minLength: 1
    }
  },
  required: ["project_root"],
  additionalProperties: false
} as const;

export function registerInternalRuntimeProjectRoute(app: FastifyInstance, options: RuntimeOptions): void {
  app.post<{ Body: SetRuntimeProjectBody }>(
    "/internal/runtime/project",
    {
      schema: {
        body: setRuntimeProjectBodySchema
      }
    },
    async (request, reply) => {
      const project = await loadProject(request.body.project_root);
      options.runtimeState.setProjectRoot(project.rootPath);

      return reply.send({
        ok: true,
        project_root: project.rootPath,
        project_id: project.config.project_id
      });
    }
  );
}
