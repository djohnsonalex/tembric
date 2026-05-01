import type {
  PromptDetail,
  PromptDraft,
  PromptVersion,
  ProviderName,
  ReleasePromptState
} from "../types";
import { formatVersion } from "./format";
import { Badge, CopyableLine } from "./primitives";
import { VariableBuilder } from "./variable-builder";

export type ModelConfigPatch = Omit<Partial<PromptDraft["model_config"]>, "temperature" | "max_tokens"> & {
  temperature?: number | undefined;
  max_tokens?: number | undefined;
};

const providerModelSuggestions: Record<ProviderName, string[]> = {
  openai: ["gpt-5-mini", "gpt-5", "gpt-4.1-mini"],
  anthropic: ["claude-sonnet-4-6", "claude-haiku-4-5-20251001"],
  google: ["gemini-2.5-flash", "gemini-2.5-pro"],
  xai: ["grok-4"]
};

export function isGpt5TemperatureUnsupported(draft: PromptDraft): boolean {
  return draft.model_config.target.provider === "openai"
    && draft.model_config.model.trim().toLowerCase().startsWith("gpt-5");
}

export function applyModelConfigPatch(
  current: PromptDraft["model_config"],
  patch: ModelConfigPatch
): PromptDraft["model_config"] {
  const next = {
    ...current
  };

  if (patch.target) {
    next.target = patch.target;
  }

  if (typeof patch.model === "string") {
    next.model = patch.model;
  }

  if ("temperature" in patch) {
    if (typeof patch.temperature === "number") {
      next.temperature = patch.temperature;
    } else {
      delete next.temperature;
    }
  }

  if ("max_tokens" in patch) {
    if (typeof patch.max_tokens === "number") {
      next.max_tokens = patch.max_tokens;
    } else {
      delete next.max_tokens;
    }
  }

  return next;
}

export function EditorPane({
  draft,
  prompt,
  selectedReleaseState,
  schemaText,
  outputSchemaText,
  templateVariables,
  hasUnsupportedTemperature,
  envFilePath,
  providerKeyConfigured,
  outputSchemaExpanded,
  onDraftChange,
  onVariablesSchemaChange,
  onSchemaTextChange,
  onOutputSchemaTextChange,
  onModelConfigChange,
  onOutputSchemaExpandedChange,
  onLoadVersion,
  onPublish
}: {
  draft: PromptDraft;
  prompt: PromptDetail | null;
  selectedReleaseState: ReleasePromptState | undefined;
  schemaText: string;
  outputSchemaText: string;
  templateVariables: string[];
  hasUnsupportedTemperature: boolean;
  envFilePath: string | undefined;
  providerKeyConfigured: boolean | undefined;
  outputSchemaExpanded: boolean;
  onDraftChange: (draft: PromptDraft) => void;
  onVariablesSchemaChange: (schema: Record<string, unknown>) => void;
  onSchemaTextChange: (value: string) => void;
  onOutputSchemaTextChange: (value: string) => void;
  onModelConfigChange: (patch: ModelConfigPatch) => void;
  onOutputSchemaExpandedChange: (expanded: boolean) => void;
  onLoadVersion: (version: PromptVersion) => void;
  onPublish: (version: number) => void;
}) {
  const provider = draft.model_config.target.provider;
  const providerEnvVar = {
    openai: "OPENAI_API_KEY",
    anthropic: "ANTHROPIC_API_KEY",
    google: "GOOGLE_API_KEY",
    xai: "XAI_API_KEY"
  } satisfies Record<ProviderName, string>;

  return (
    <div className="editor-stack">
      <div className="panel">
        <h2>Metadata</h2>
        <div className="form-grid">
          <label>
            Name
            <input value={draft.name} onChange={(event) => onDraftChange({ ...draft, name: event.target.value })} />
          </label>
          <label>
            Slug
            <input value={draft.slug} onChange={(event) => onDraftChange({ ...draft, slug: event.target.value })} />
          </label>
        </div>
      </div>
      <div className="panel">
        <h2>Model</h2>
        <div className="form-grid">
          <label>
            Provider
            <select
              value={provider}
              onChange={(event) => {
                const nextProvider = event.target.value as ProviderName;
                onModelConfigChange({
                  target: {
                    kind: "direct",
                    provider: nextProvider
                  },
                  model: providerModelSuggestions[nextProvider][0] ?? draft.model_config.model
                });
              }}
            >
              <option value="openai">OpenAI</option>
              <option value="anthropic">Anthropic</option>
              <option value="google">Google Gemini</option>
              <option value="xai">xAI</option>
            </select>
          </label>
          <label>
            Model
            <input
              list="model-suggestions"
              value={draft.model_config.model}
              onChange={(event) => onModelConfigChange({ model: event.target.value })}
            />
            <datalist id="model-suggestions">
              {providerModelSuggestions[provider].map((model) => (
                <option key={model} value={model} />
              ))}
            </datalist>
          </label>
        </div>
        {providerKeyConfigured === false && (
          <div className="notice warning provider-key-note">
            <span>{providerEnvVar[provider]} is not set. Add it to `.env` at the repo root and restart the runtime.</span>
            {envFilePath && <CopyableLine label=".env path" value={envFilePath} />}
            <CopyableLine label="Env var" value={providerEnvVar[provider]} />
          </div>
        )}
        <div className="form-grid model-params-grid">
          <label>
            Temperature
            <input
              type="number"
              min="0"
              max="2"
              step="0.1"
              disabled={isGpt5TemperatureUnsupported(draft)}
              value={draft.model_config.temperature ?? ""}
              onChange={(event) => {
                const nextTemperature = event.target.value ? Number(event.target.value) : undefined;
                onModelConfigChange(
                  typeof nextTemperature === "number"
                    ? { temperature: nextTemperature }
                    : { temperature: undefined }
                );
              }}
            />
          </label>
          {hasUnsupportedTemperature && (
            <div className="notice warning">GPT-5-family models do not support temperature. It will be omitted on save/run.</div>
          )}
          <label>
            Max tokens
            <input
              type="number"
              min="1"
              value={draft.model_config.max_tokens ?? ""}
              onChange={(event) => {
                const nextMaxTokens = event.target.value ? Number(event.target.value) : undefined;
                onModelConfigChange(
                  typeof nextMaxTokens === "number"
                    ? { max_tokens: nextMaxTokens }
                    : { max_tokens: undefined }
                );
              }}
            />
          </label>
        </div>
      </div>
      <div className="panel">
        <h2>System prompt</h2>
        <textarea className="prompt-editor" value={draft.system_prompt} onChange={(event) => onDraftChange({ ...draft, system_prompt: event.target.value })} />
      </div>
      <div className="panel">
        <h2>User template</h2>
        <textarea className="prompt-editor tall" value={draft.user_template} onChange={(event) => onDraftChange({ ...draft, user_template: event.target.value })} />
      </div>
      <div className="panel">
        <VariableBuilder
          schema={draft.variables_schema}
          schemaText={schemaText}
          templateVariables={templateVariables}
          onSchemaChange={onVariablesSchemaChange}
          onSchemaTextChange={onSchemaTextChange}
        />
      </div>
      <details
        className="panel output-schema-panel"
        open={outputSchemaExpanded}
        onToggle={(event) => onOutputSchemaExpandedChange(event.currentTarget.open)}
      >
        <summary>
          <span>
            <strong>Output schema</strong>
            <small>Leave blank for text output.</small>
          </span>
        </summary>
        <textarea className="code-editor" value={outputSchemaText} onChange={(event) => onOutputSchemaTextChange(event.target.value)} />
      </details>
      <div className="panel">
        <div className="panel-heading compact">
          <h2>Versions</h2>
          {selectedReleaseState && <Badge tone="neutral">Latest {formatVersion(selectedReleaseState.latest_version)}</Badge>}
        </div>
        {prompt?.versions.map((version) => (
          <div className="version-row" key={version.id}>
            <button className="version-load-button" onClick={() => onLoadVersion(version)}>
              <strong>v{version.version}</strong>
              <span className="version-badges">
                {version.version === prompt.published_version && <Badge tone="success">Live (local)</Badge>}
                {selectedReleaseState?.remote_active_version === version.version && <Badge tone="neutral">Deployed</Badge>}
              </span>
            </button>
            <span className="button-row">
              {version.version !== prompt.published_version && (
                <button className="button button-secondary" onClick={() => onPublish(version.version)}>
                  {version.version < prompt.published_version ? "Roll back" : "Publish"}
                </button>
              )}
            </span>
          </div>
        )) ?? <p className="muted small">Save the first version to publish this prompt.</p>}
      </div>
    </div>
  );
}
