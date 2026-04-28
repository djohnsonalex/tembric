import type { PlaygroundResult, PromptDraft } from "../types";
import { formatJson } from "./format";
import { Badge, Button } from "./primitives";
import {
  getSchemaPropertyNames,
  getSchemaPropertyType
} from "./variable-schema";

function formatUsageValue(value: number | null): string {
  return value === null ? "unknown" : String(value);
}

function parseVariableInput(value: string, type: string): unknown {
  if (type === "boolean") {
    return value === "true";
  }

  if (type === "number" || type === "integer") {
    if (!value.trim()) {
      return "";
    }

    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : value;
  }

  return value;
}

export function PlaygroundView({
  draft,
  variablesText,
  variables,
  result,
  onVariablesTextChange,
  onVariableChange,
  onRun
}: {
  draft: PromptDraft;
  variablesText: string;
  variables: Record<string, unknown>;
  result: PlaygroundResult | null;
  onVariablesTextChange: (value: string) => void;
  onVariableChange: (name: string, value: unknown) => void;
  onRun: () => void;
}) {
  const properties = getSchemaPropertyNames(draft.variables_schema);

  return (
    <section className="screen">
      <header className="page-header">
        <div>
          <p className="eyebrow">Playground</p>
          <h1>{draft.name}</h1>
          <p>Runs through the local runtime internal draft endpoint.</p>
        </div>
        <Button variant="primary" onClick={onRun}>Run prompt</Button>
      </header>
      <div className="grid two">
        <div className="panel">
          <h2>Variables</h2>
          {properties.length > 0 && (
            <div className="variable-list">
              {properties.map((property) => {
                const type = getSchemaPropertyType(draft.variables_schema, property);
                const value = variables[property];

                return (
                  <label key={property}>
                    <span>
                      <code>{property}</code>{" "}
                      <span className="muted small">{type}</span>
                    </span>
                    {type === "boolean" ? (
                      <select
                        value={value === true ? "true" : value === false ? "false" : ""}
                        onChange={(event) => onVariableChange(property, parseVariableInput(event.target.value, type))}
                      >
                        <option value="true">true</option>
                        <option value="false">false</option>
                      </select>
                    ) : (
                      <textarea
                        value={String(value ?? "")}
                        onChange={(event) => onVariableChange(property, parseVariableInput(event.target.value, type))}
                      />
                    )}
                  </label>
                );
              })}
            </div>
          )}
          <h3>Raw variables JSON</h3>
          <textarea className="code-editor" value={variablesText} onChange={(event) => onVariablesTextChange(event.target.value)} />
        </div>
        <div className="panel">
          <h2>Output</h2>
          {result ? (
            <div className="result">
              <div className="result-meta">
                <Badge tone="neutral">{result.provider}</Badge>
                <Badge tone="neutral">{result.model}</Badge>
                <Badge tone="success">{result.latency_ms}ms</Badge>
              </div>
              <pre>{formatJson("json" in result.output ? result.output.json : result.output.text)}</pre>
              <div className="usage">
                <span>Input {formatUsageValue(result.usage.input_tokens)}</span>
                <span>Output {formatUsageValue(result.usage.output_tokens)}</span>
                <span>Total {formatUsageValue(result.usage.total_tokens)}</span>
              </div>
              {result.warnings?.length ? (
                <div className="notice warning">{result.warnings.map((warning) => warning.message).join(" ")}</div>
              ) : null}
              {result.issues?.length ? (
                <div className="notice warning">{result.issues.map((issue) => issue.message).join(" ")}</div>
              ) : null}
            </div>
          ) : (
            <div className="empty-state">
              <h3>No run yet</h3>
              <p>Enter variables and run the prompt to inspect normalized output.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
