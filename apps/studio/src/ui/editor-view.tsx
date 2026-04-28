import type {
  PromptDetail,
  PromptDraft,
  PromptSummary,
  PromptVersion,
  ProviderName,
  ReleasePromptState
} from "../types";
import { formatVersion } from "./format";
import { Badge, Button } from "./primitives";
import { ReleaseStateBadge } from "./release-state";
import { VariableBuilder } from "./variable-builder";

export type ModelConfigPatch = Omit<Partial<PromptDraft["model_config"]>, "temperature" | "max_tokens"> & {
  temperature?: number | undefined;
  max_tokens?: number | undefined;
};

const providerModelSuggestions: Record<ProviderName, string[]> = {
  openai: ["gpt-5-mini", "gpt-5", "gpt-4.1-mini"],
  anthropic: ["claude-sonnet-4", "claude-haiku-4.5"],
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

export function EditorView({
  draft,
  prompt,
  selectedPromptSummary,
  selectedReleaseState,
  schemaText,
  outputSchemaText,
  templateVariables,
  hasUnsupportedTemperature,
  onDraftChange,
  onVariablesSchemaChange,
  onSchemaTextChange,
  onOutputSchemaTextChange,
  onModelConfigChange,
  onSave,
  onSaveAndPublish,
  onRun,
  onLoadVersion
}: {
  draft: PromptDraft;
  prompt: PromptDetail | null;
  selectedPromptSummary: PromptSummary | undefined;
  selectedReleaseState: ReleasePromptState | undefined;
  schemaText: string;
  outputSchemaText: string;
  templateVariables: string[];
  hasUnsupportedTemperature: boolean;
  onDraftChange: (draft: PromptDraft) => void;
  onVariablesSchemaChange: (schema: Record<string, unknown>) => void;
  onSchemaTextChange: (value: string) => void;
  onOutputSchemaTextChange: (value: string) => void;
  onModelConfigChange: (patch: ModelConfigPatch) => void;
  onSave: () => void;
  onSaveAndPublish: () => void;
  onRun: () => void;
  onLoadVersion: (version: PromptVersion) => void;
}) {
  const provider = draft.model_config.target.provider;

  return (
    <section className="screen">
      <header className="page-header">
        <div>
          <p className="eyebrow">Prompt editor</p>
          <h1>{draft.name}</h1>
          <p>Save immutable versions, then publish the version your app should call.</p>
        </div>
        <div className="button-row">
          <Button onClick={onRun}>Run in playground</Button>
          <Button onClick={onSave}>Save version</Button>
          <Button variant="primary" onClick={onSaveAndPublish}>Save and publish</Button>
        </div>
      </header>
      <div className="grid editor-grid">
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
          <div className="panel">
            <h2>Output schema</h2>
            <p className="muted small">Leave blank for text output.</p>
            <textarea className="code-editor" value={outputSchemaText} onChange={(event) => onOutputSchemaTextChange(event.target.value)} />
          </div>
        </div>
        <div className="panel sticky-panel">
          <h2>Model</h2>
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
          <div className="divider" />
          <h2>Release</h2>
          {selectedReleaseState ? (
            <div className="release-mini">
              <div className="mini-kv"><span>Latest saved</span><strong>{formatVersion(selectedReleaseState.latest_version)}</strong></div>
              <div className="mini-kv"><span>Published locally</span><strong>{formatVersion(selectedReleaseState.local_published_version)}</strong></div>
              <div className="mini-kv"><span>Deployed runtime</span><strong>{formatVersion(selectedReleaseState.remote_active_version)}</strong></div>
              <ReleaseStateBadge state={selectedReleaseState.state} />
            </div>
          ) : (
            <p className="muted small">Save the first version to create release state.</p>
          )}
          <div className="divider" />
          <h2>Versions</h2>
          {prompt?.versions.map((version) => (
            <button className="version-row" key={version.id} onClick={() => onLoadVersion(version)}>
              <strong>v{version.version}</strong>
              <span className="version-badges">
                {version.version === prompt.published_version && <Badge tone="success">Published locally</Badge>}
                {selectedReleaseState?.remote_active_version === version.version && <Badge tone="neutral">Deployed runtime</Badge>}
              </span>
            </button>
          )) ?? <p className="muted small">Save the first version to publish this prompt.</p>}
          {selectedPromptSummary && (
            <p className="muted small">Latest saved version: v{selectedPromptSummary.latest_version}</p>
          )}
        </div>
      </div>
    </section>
  );
}
