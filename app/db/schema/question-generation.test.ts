import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import {
  questionGenerationBatches,
  questionGenerationModelPreferenceEnum,
  questionGenerationSettings,
} from "~/db/schema/question-generation";

describe("question generation schema", () => {
  it("stores one encrypted credential configuration for each owner", () => {
    const settings = getTableConfig(questionGenerationSettings);

    expect(questionGenerationSettings.ownerUserId.primary).toBe(true);
    expect(settings.checks.map((check) => check.name)).toContain(
      "question_generation_settings_credential_material_check",
    );
    expect(questionGenerationModelPreferenceEnum.enumValues).toEqual([
      "auto",
      "gemini-4-hydrogen",
      "gemini-3.8-flash",
      "gemini-3.5-flash-lite",
    ]);
  });

  it("constrains generation batches to the supported request contract", () => {
    const batches = getTableConfig(questionGenerationBatches);
    const modelUsedCheck = batches.checks.find(
      (check) => check.name === "question_generation_batches_model_used_check",
    );

    expect(batches.checks.map((check) => check.name)).toEqual(
      expect.arrayContaining([
        "question_generation_batches_requested_count_check",
        "question_generation_batches_model_used_check",
        "question_generation_batches_token_counts_check",
      ]),
    );
    expect(modelUsedCheck).toBeDefined();
    if (modelUsedCheck === undefined) {
      throw new Error("Expected question_generation_batches_model_used_check");
    }
    const modelCheckSql = new PgDialect().sqlToQuery(modelUsedCheck.value).sql;
    for (const model of [
      "gemini-4-hydrogen",
      "gemini-3.8-flash",
      "gemini-3.6-flash",
      "gemini-3.5-flash",
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
    ]) {
      expect(modelCheckSql).toContain(`'${model}'`);
    }
  });
});
