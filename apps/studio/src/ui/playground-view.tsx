import type { PlaygroundResult, PromptDraft } from "../types";
import { formatJson } from "./format";
import { Badge, Button, CopyableLine, EmptyState } from "./primitives";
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

export function PlaygroundPane({
  draft,
  variablesText,
  variables,
  result,
  endpoint,
  onVariablesTextChange,
  onVariableChange,
  onRun
}: {
  draft: PromptDraft;
  variablesText: string;
  variables: Record<string, unknown>;
  result: PlaygroundResult | null;
  endpoint: string;
  onVariablesTextChange: (value: string) => void;
  onVariableChange: (name: string, value: unknown) => void;
  onRun: () => void;
}) {
  const properties = getSchemaPropertyNames(draft.variables_schema);

  return (
    <div className="playground-pane">
      <div className="panel">
        <div className="panel-heading compact">
          <h2>Playground</h2>
          <Button variant="primary" onClick={onRun}>Run</Button>
        </div>
        <div className="playground-stack">
          <CopyableLine label="Local endpoint" value={endpoint} />
          <h3>Variables</h3>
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
          <EmptyState message="Enter variables and run the prompt to inspect normalized output." />
        )}
      </div>
    </div>
  );
}
