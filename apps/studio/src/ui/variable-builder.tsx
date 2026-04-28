import { useEffect, useMemo, useState } from "react";

import { Badge, Button } from "./primitives";
import {
  addVariableToSchema,
  findVariableSchemaWarnings,
  removeVariableFromSchema,
  schemaToSimpleVariables,
  simpleVariablesToSchema,
  type SimpleVariableSchema,
  type SimpleVariableType,
  type VariableRow
} from "./variable-schema";

const variableNamePattern = /^[A-Za-z_][A-Za-z0-9_]*$/;
const variableTypes: SimpleVariableType[] = ["string", "number", "integer", "boolean"];

function createUniqueVariableName(rows: VariableRow[]): string {
  const names = new Set(rows.map((row) => row.name));
  let index = rows.length + 1;
  let candidate = "new_variable";

  while (names.has(candidate)) {
    candidate = `new_variable_${index}`;
    index += 1;
  }

  return candidate;
}

function updateRow(rows: VariableRow[], index: number, patch: Partial<VariableRow>): VariableRow[] {
  return rows.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row);
}

function normalizeRowsForSchema(rows: VariableRow[]): VariableRow[] {
  return rows.map((row) => ({
    ...row,
    name: row.name.trim()
  }));
}

function getBuilderValidation(rows: VariableRow[]): string[] {
  const names = new Set<string>();
  const messages: string[] = [];

  for (const row of rows) {
    const name = row.name.trim();

    if (!name) {
      messages.push("Variable names cannot be empty.");
      continue;
    }

    if (!variableNamePattern.test(name)) {
      messages.push(`${name} should use letters, numbers, and underscores, and start with a letter or underscore.`);
    }

    if (names.has(name)) {
      messages.push(`${name} is defined more than once.`);
    }

    names.add(name);
  }

  return [...new Set(messages)];
}

function commitSimpleSchema(
  schema: SimpleVariableSchema,
  rows: VariableRow[],
  onSchemaChange: (schema: Record<string, unknown>) => void
) {
  const normalizedRows = normalizeRowsForSchema(rows);
  const validationMessages = getBuilderValidation(normalizedRows);

  if (validationMessages.length > 0) {
    return;
  }

  onSchemaChange(simpleVariablesToSchema({
    ...schema,
    rows: normalizedRows
  }));
}

export function VariableBuilder({
  schema,
  schemaText,
  templateVariables,
  onSchemaChange,
  onSchemaTextChange
}: {
  schema: Record<string, unknown>;
  schemaText: string;
  templateVariables: string[];
  onSchemaChange: (schema: Record<string, unknown>) => void;
  onSchemaTextChange: (value: string) => void;
}) {
  const simpleSchema = schemaToSimpleVariables(schema);
  const [advancedMode, setAdvancedMode] = useState(false);
  const isComplexSchema = !simpleSchema;
  const showAdvanced = advancedMode || isComplexSchema;
  const warnings = useMemo(
    () => findVariableSchemaWarnings({ schema, templateVariables }),
    [schema, templateVariables]
  );
  const validationMessages = simpleSchema ? getBuilderValidation(simpleSchema.rows) : [];

  useEffect(() => {
    if (isComplexSchema) {
      setAdvancedMode(true);
    }
  }, [isComplexSchema]);

  if (showAdvanced) {
    return (
      <div className="variable-builder">
        <div className="panel-heading compact">
          <div>
            <h2>Variables</h2>
            <p className="muted small">
              {simpleSchema
                ? "Edit the underlying JSON Schema when you need more control."
                : "Advanced schema in use. This schema is too complex for the simple builder."}
            </p>
          </div>
          {simpleSchema && (
            <Button onClick={() => setAdvancedMode(false)}>Use builder</Button>
          )}
        </div>
        <textarea
          className="code-editor"
          value={schemaText}
          onChange={(event) => onSchemaTextChange(event.target.value)}
        />
      </div>
    );
  }

  return (
    <div className="variable-builder">
      <div className="panel-heading compact">
        <div>
          <h2>Variables</h2>
          <p className="muted small">Define the inputs this prompt expects. JSON Schema is still saved under the hood.</p>
        </div>
        <div className="button-row">
          <Button
            onClick={() => {
              const nextRows = [
                ...simpleSchema.rows,
                {
                  name: createUniqueVariableName(simpleSchema.rows),
                  type: "string" as const,
                  required: true,
                  description: "",
                  sample: ""
                }
              ];

              commitSimpleSchema(simpleSchema, nextRows, onSchemaChange);
            }}
          >
            Add variable
          </Button>
          <Button onClick={() => setAdvancedMode(true)}>Advanced JSON</Button>
        </div>
      </div>

      {templateVariables.length > 0 && (
        <div className="template-variable-row">
          <span className="label">Template variables</span>
          <span className="template-variable-list">
            {templateVariables.map((variable) => (
              <code key={variable}>{`{{${variable}}}`}</code>
            ))}
          </span>
        </div>
      )}

      {validationMessages.map((message) => (
        <div className="notice warning" key={message}>{message}</div>
      ))}

      {warnings.length > 0 && (
        <div className="variable-warning-list">
          {warnings.map((warning) => (
            <div className="variable-warning" key={`${warning.kind}:${warning.name}`}>
              <span>{warning.message}</span>
              {warning.kind === "missing" ? (
                <Button
                  onClick={() => onSchemaChange(addVariableToSchema(schema, warning.name))}
                >
                  Add variable
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  onClick={() => onSchemaChange(removeVariableFromSchema(schema, warning.name))}
                >
                  Remove
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      {simpleSchema.rows.length > 0 ? (
        <div className="variable-table">
          <div className="variable-table-row variable-table-header">
            <span>Name</span>
            <span>Type</span>
            <span>Required</span>
            <span>Description</span>
            <span>Sample</span>
            <span />
          </div>
          {simpleSchema.rows.map((row, index) => (
            <div className="variable-table-row" key={`${row.name}:${index}`}>
              <input
                aria-label="Variable name"
                value={row.name}
                onChange={(event) => {
                  const nextRows = updateRow(simpleSchema.rows, index, { name: event.target.value });
                  commitSimpleSchema(simpleSchema, nextRows, onSchemaChange);
                }}
              />
              <select
                aria-label={`${row.name} type`}
                value={row.type}
                onChange={(event) => {
                  const type = event.target.value as SimpleVariableType;
                  const nextRows = updateRow(simpleSchema.rows, index, {
                    type,
                    sample: type === "boolean" && !["", "true", "false"].includes(row.sample) ? "" : row.sample
                  });
                  commitSimpleSchema(simpleSchema, nextRows, onSchemaChange);
                }}
              >
                {variableTypes.map((type) => (
                  <option key={type} value={type}>{type}</option>
                ))}
              </select>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={row.required}
                  onChange={(event) => {
                    const nextRows = updateRow(simpleSchema.rows, index, { required: event.target.checked });
                    commitSimpleSchema(simpleSchema, nextRows, onSchemaChange);
                  }}
                />
              </label>
              <input
                aria-label={`${row.name} description`}
                value={row.description}
                onChange={(event) => {
                  const nextRows = updateRow(simpleSchema.rows, index, { description: event.target.value });
                  commitSimpleSchema(simpleSchema, nextRows, onSchemaChange);
                }}
              />
              {row.type === "boolean" ? (
                <select
                  aria-label={`${row.name} sample`}
                  value={row.sample}
                  onChange={(event) => {
                    const nextRows = updateRow(simpleSchema.rows, index, { sample: event.target.value });
                    commitSimpleSchema(simpleSchema, nextRows, onSchemaChange);
                  }}
                >
                  <option value="">No sample</option>
                  <option value="true">true</option>
                  <option value="false">false</option>
                </select>
              ) : (
                <input
                  aria-label={`${row.name} sample`}
                  value={row.sample}
                  onChange={(event) => {
                    const nextRows = updateRow(simpleSchema.rows, index, { sample: event.target.value });
                    commitSimpleSchema(simpleSchema, nextRows, onSchemaChange);
                  }}
                />
              )}
              <Button
                variant="ghost"
                onClick={() => {
                  const nextRows = simpleSchema.rows.filter((_, rowIndex) => rowIndex !== index);
                  commitSimpleSchema(simpleSchema, nextRows, onSchemaChange);
                }}
              >
                Remove
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <h3>No variables</h3>
          <p>Add a variable or use template tokens like <code>{"{{input_text}}"}</code>.</p>
          <Button
            variant="primary"
            onClick={() => {
              commitSimpleSchema(simpleSchema, [
                {
                  name: "input_text",
                  type: "string",
                  required: true,
                  description: "",
                  sample: ""
                }
              ], onSchemaChange);
            }}
          >
            Add input_text
          </Button>
        </div>
      )}

      {warnings.some((warning) => warning.kind === "missing") && (
        <Badge tone="warning">Template needs variables</Badge>
      )}
    </div>
  );
}
