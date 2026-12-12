
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Ajv2020, type ValidateFunction } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { solverInputSchema, solverOutputSchema } from "../src/contracts.js";
import { validationResultSchema } from "../src/validation-contract.js";

/**
 * The JSON Schema files in `docs/contracts/` are the published contract.
 * Every example must validate, and the seed files must validate against the
 * staff and duty arrangement sheet contracts.
 */

const contractsDir = fileURLToPath(new URL("../../docs/contracts/", import.meta.url));
const examplesDir = join(contractsDir, "examples");

function readJson(path: string | URL): unknown {
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

const schemaFiles = readdirSync(contractsDir)
  .filter((file) => file.endsWith(".schema.json"))
  .sort();

const exampleFiles = readdirSync(examplesDir)
  .filter((file) => file.endsWith(".json"))
  .sort();

function buildValidators(): Map<string, ValidateFunction> {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  // The contracts use `format: "date"` as an annotation. Validate the ISO shape
  // without pulling in a formats plugin, so the check is the same everywhere.
  ajv.addFormat("date", /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
  ajv.addFormat(
    "date-time",
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/,
  );
  const validators = new Map<string, ValidateFunction>();
  for (const file of schemaFiles) {
    const schema = readJson(join(contractsDir, file)) as object;
    validators.set(file.replace(".schema.json", ""), ajv.compile(schema));
  }
  return validators;
}

const validators = buildValidators();

function validate(schemaName: string, data: unknown): void {
  const validator = validators.get(schemaName);
  expect(validator, `missing schema ${schemaName}.schema.json`).toBeDefined();
  const ok = validator?.(data);
  expect(ok, `${schemaName}: ${JSON.stringify(validator?.errors)}`).toBe(true);
}

describe("contract schemas", () => {
  it("every contract is versioned and compiles", () => {
    expect(schemaFiles.length).toBeGreaterThan(0);
    for (const file of schemaFiles) {
      const schema = readJson(join(contractsDir, file)) as Record<string, unknown>;
      expect(schema.$id, `${file} needs an $id`).toMatch(/\/contracts\/v0\//);
      expect(schema.title, `${file} needs a title`).toBeTruthy();
      expect(validators.has(file.replace(".schema.json", ""))).toBe(true);
    }
  });

  it("every example has a matching schema", () => {
    for (const file of exampleFiles) {
      const name = file.replace(".json", "");
      expect(validators.has(name), `no schema for example ${file}`).toBe(true);
    }
  });

  it.each(exampleFiles)("example %s matches its schema", (file) => {
    const name = file.replace(".json", "");
    validate(name, readJson(join(examplesDir, file)));
  });

  it("seed/staff.json matches the staff contract", () => {
    validate("staff", readJson(new URL("../../seed/staff.json", import.meta.url)));
  });

  it("seed/sample_duty_arrangements.json matches the sheet contract", () => {
    validate(
      "duty-arrangement-sheet",
      readJson(new URL("../../seed/sample_duty_arrangements.json", import.meta.url)),
    );
  });

  it("the solver Zod schemas accept the published examples", () => {
    expect(solverInputSchema.safeParse(readJson(join(examplesDir, "solver-input.json"))).success).toBe(
      true,
    );
    expect(
      solverOutputSchema.safeParse(readJson(join(examplesDir, "solver-output.json"))).success,
    ).toBe(true);
  });

  it("the validation Zod schema accepts the published example", () => {
    expect(
      validationResultSchema.safeParse(readJson(join(examplesDir, "validation.json"))).success,
    ).toBe(true);
  });

  it("the validation Zod schema rejects data the JSON Schema rejects", () => {
    validate("validation", readJson(join(examplesDir, "validation.json")));
    const invalid = {
      ...(readJson(join(examplesDir, "validation.json")) as object),
      extra: true,
    };
    expect(validationResultSchema.safeParse(invalid).success).toBe(false);
  });

  it("the solver Zod schemas reject data the JSON Schema rejects", () => {
    const invalid = { ...(readJson(join(examplesDir, "solver-input.json")) as object), extra: true };
    validate("solver-input", readJson(join(examplesDir, "solver-input.json")));
    expect(solverInputSchema.safeParse(invalid).success).toBe(false);
  });
});
