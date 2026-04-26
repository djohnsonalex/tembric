import { mkdtemp, rm } from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  buildRuntimeBundle,
  createProject,
  hydrateRuntimeBundle,
  loadProject,
  publishPromptVersion,
  savePromptVersion,
  validateRuntimeBundle,
  type PromptVersion
} from "../src/index.js";

function createPromptVersion(version: number): PromptVersion {
  return {
    id: `bundle-prompt@v${version}`,
    slug: "bundle-prompt",
    version,
    name: `Bundle prompt v${version}`,
    system_prompt: "You are a concise assistant.",
    user_template: "Summarize this:\n\n{{input_text}}",
    variables_schema: {
      type: "object",
      properties: {
        input_text: {
          type: "string"
        }
      },
      required: ["input_text"]
    },
    model_config: {
      target: {
        kind: "direct",
        provider: "openai"
      },
      model: "gpt-5-mini"
    },
    output_schema: null
  };
}

describe("runtime bundles", () => {
  let tempProjectRoot: string;

  beforeEach(async () => {
    tempProjectRoot = await mkdtemp(path.join(os.tmpdir(), "tembric-runtime-bundle-"));
  });

  afterEach(async () => {
    await rm(tempProjectRoot, { recursive: true, force: true });
  });

  it("builds a validated bundle from project files and hydrates it back to a loaded project", async () => {
    await createProject(tempProjectRoot, {
      project_name: "Bundle Project",
      project_id: "bundle-project",
      format_version: 1
    });
    await savePromptVersion(tempProjectRoot, createPromptVersion(1));
    await savePromptVersion(tempProjectRoot, createPromptVersion(2));
    await publishPromptVersion(tempProjectRoot, "bundle-prompt", 2);

    const loadedProject = await loadProject(tempProjectRoot);
    const bundle = buildRuntimeBundle(loadedProject, {
      createdAt: new Date("2026-04-26T00:00:00.000Z")
    });
    const hydratedProject = hydrateRuntimeBundle(bundle);
    const hydratedPrompt = hydratedProject.prompts.get("bundle-prompt");

    expect(validateRuntimeBundle(bundle).ok).toBe(true);
    expect(bundle.bundle_version).toBe(1);
    expect(bundle.bundle_id).toMatch(/^[a-f0-9]{64}$/);
    expect(bundle.prompts).toEqual([
      expect.objectContaining({
        slug: "bundle-prompt",
        published_version: 2,
        labels: {
          production: 2
        }
      })
    ]);
    expect(hydratedProject.rootPath).toBe(`bundle:${bundle.bundle_id}`);
    expect(hydratedPrompt?.release.published_version).toBe(2);
    expect(hydratedPrompt?.versions.get(2)?.name).toBe("Bundle prompt v2");
  });

  it("rejects bundle labels that point at missing versions", async () => {
    await createProject(tempProjectRoot, {
      project_name: "Bundle Project",
      project_id: "bundle-project",
      format_version: 1
    });
    await savePromptVersion(tempProjectRoot, createPromptVersion(1));
    await publishPromptVersion(tempProjectRoot, "bundle-prompt", 1);

    const loadedProject = await loadProject(tempProjectRoot);
    const bundle = buildRuntimeBundle(loadedProject);
    bundle.prompts[0]!.labels.preview = 2;
    const validation = validateRuntimeBundle(bundle);

    expect(validation.ok).toBe(false);

    if (!validation.ok) {
      expect(validation.errors).toContain('Prompt "bundle-prompt" label "preview" points to missing version 2.');
    }
  });
});
