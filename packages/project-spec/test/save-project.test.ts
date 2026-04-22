import { mkdtemp, readFile, rm } from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  createProject,
  loadProject,
  publishPromptVersion,
  savePromptVersion,
  type PromptVersion
} from "../src/index.js";

function createPromptVersion(version: number): PromptVersion {
  return {
    id: `example-prompt@v${version}`,
    slug: "example-prompt",
    version,
    name: "Example prompt",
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

describe("project-spec save utilities", () => {
  let tempProjectRoot: string;

  beforeEach(async () => {
    tempProjectRoot = await mkdtemp(path.join(os.tmpdir(), "tembric-project-spec-"));
  });

  afterEach(async () => {
    await rm(tempProjectRoot, { recursive: true, force: true });
  });

  it("creates a project, saves a prompt version, publishes it, and loads it back", async () => {
    await createProject(tempProjectRoot, {
      project_name: "Test Project",
      project_id: "test-project",
      format_version: 1
    });

    await savePromptVersion(tempProjectRoot, createPromptVersion(1));
    await publishPromptVersion(tempProjectRoot, "example-prompt", 1);

    const loadedProject = await loadProject(tempProjectRoot);
    const prompt = loadedProject.prompts.get("example-prompt");

    expect(loadedProject.config).toEqual({
      project_name: "Test Project",
      project_id: "test-project",
      format_version: 1
    });
    expect(prompt?.release.published_version).toBe(1);
    expect(prompt?.versions.get(1)?.id).toBe("example-prompt@v1");

    const configPath = path.join(tempProjectRoot, "tembric.config.json");
    const configFile = await readFile(configPath, "utf8");
    expect(configFile.endsWith("\n")).toBe(true);
  });

  it("does not overwrite an existing prompt version file by default", async () => {
    await createProject(tempProjectRoot, {
      project_name: "Test Project",
      project_id: "test-project",
      format_version: 1
    });

    await savePromptVersion(tempProjectRoot, createPromptVersion(1));

    await expect(savePromptVersion(tempProjectRoot, createPromptVersion(1))).rejects.toThrow(
      /Versions are immutable by default/
    );
  });

  it("rejects publishing a prompt version that does not exist on disk", async () => {
    await createProject(tempProjectRoot, {
      project_name: "Test Project",
      project_id: "test-project",
      format_version: 1
    });

    await expect(publishPromptVersion(tempProjectRoot, "missing-prompt", 1)).rejects.toThrow(
      /does not exist/
    );
  });
});
