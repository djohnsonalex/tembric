import { describe, expect, it } from "vitest";

import {
  addVariableToSchema,
  createVariablesFromSchema,
  findTemplateVariables,
  findVariableSchemaWarnings,
  removeVariableFromSchema,
  schemaToSimpleVariables,
  simpleVariablesToSchema
} from "./variable-schema";

describe("variable schema helpers", () => {
  it("round-trips simple variable rows through JSON Schema", () => {
    const schema = simpleVariablesToSchema({
      additionalProperties: false,
      rows: [
        {
          name: "input_text",
          type: "string",
          required: true,
          description: "User input",
          sample: "Hello"
        },
        {
          name: "count",
          type: "integer",
          required: false,
          description: "",
          sample: "3"
        }
      ]
    });

    expect(schema).toEqual({
      type: "object",
      properties: {
        input_text: {
          type: "string",
          description: "User input",
          examples: ["Hello"]
        },
        count: {
          type: "integer",
          examples: [3]
        }
      },
      required: ["input_text"],
      additionalProperties: false
    });
    expect(schemaToSimpleVariables(schema)).toMatchObject({
      rows: [
        {
          name: "input_text",
          type: "string",
          required: true,
          sample: "Hello"
        },
        {
          name: "count",
          type: "integer",
          required: false,
          sample: "3"
        }
      ]
    });
  });

  it("rejects schemas the simple builder should not round-trip", () => {
    expect(schemaToSimpleVariables({
      type: "object",
      properties: {
        nested: {
          type: "object",
          properties: {
            value: {
              type: "string"
            }
          }
        }
      }
    })).toBeNull();
  });

  it("detects missing and unused template variables", () => {
    const schema = simpleVariablesToSchema({
      rows: [
        {
          name: "defined_only",
          type: "string",
          required: false,
          description: "",
          sample: ""
        }
      ]
    });
    const templateVariables = findTemplateVariables("", "Hello {{customer_name}}");

    expect(templateVariables).toEqual(["customer_name"]);
    expect(findVariableSchemaWarnings({ schema, templateVariables })).toEqual([
      {
        kind: "missing",
        name: "customer_name",
        message: "Template uses {{customer_name}}, but it is not defined."
      },
      {
        kind: "unused",
        name: "defined_only",
        message: "defined_only is defined but not used in the prompt template."
      }
    ]);
  });

  it("adds, removes, and seeds playground values from simple variables", () => {
    const schema = addVariableToSchema({
      type: "object",
      properties: {},
      required: []
    }, "is_active");
    const withSample = simpleVariablesToSchema({
      rows: [
        {
          name: "is_active",
          type: "boolean",
          required: true,
          description: "",
          sample: "true"
        }
      ]
    });

    expect(schemaToSimpleVariables(schema)?.rows).toEqual([
      {
        name: "is_active",
        type: "string",
        required: true,
        description: "",
        sample: ""
      }
    ]);
    expect(createVariablesFromSchema(withSample)).toEqual({
      is_active: true
    });
    expect(removeVariableFromSchema(withSample, "is_active")).toEqual({
      type: "object",
      properties: {}
    });
  });
});
