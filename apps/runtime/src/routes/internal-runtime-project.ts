import { loadProject } from "@tembric/project-spec";
import type { FastifyInstance } from "fastify";

import type { RuntimeOptions } from "../config.js";
import { RuntimeRouteError } from "../errors.js";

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

function respondWithRuntimeError(reply: { code: (statusCode: number) => { send: (body: unknown) => unknown } }, error: RuntimeRouteError) {
  return reply.code(error.statusCode).send({
    error: {
      code: error.code,
      message: error.message
    }
  });
}

export function registerInternalRuntimeProjectRoute(app: FastifyInstance, options: RuntimeOptions): void {
  app.post<{ Body: SetRuntimeProjectBody }>(
    "/internal/runtime/project",
    {
      schema: {
        body: setRuntimeProjectBodySchema
      }
    },
    async (request, reply) => {
      if (options.mode === "bundle") {
        return respondWithRuntimeError(
          reply,
          new RuntimeRouteError(
            "PROJECT_MODE_DISABLED",
            "Project path switching is disabled when TEMBRIC_RUNTIME_MODE is set to bundle.",
            403
          )
        );
      }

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
