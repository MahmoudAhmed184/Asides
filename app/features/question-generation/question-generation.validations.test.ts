import { describe, expect, it } from "vitest";

import {
  createGeneratedQuestionBatchJsonSchema,
  generatedQuestionBatchJsonSchema,
  generatedQuestionBatchSchema,
  normalizeInterestFormValue,
  normalizeQuestionGenerationInterest,
  questionGenerationPreferencesSchema,
  questionGenerationRequestSchema,
} from "~/features/question-generation/question-generation.validations";

describe("question generation preferences validation", () => {
  it("removes empty interests while preserving entered order", () => {
    const result = questionGenerationPreferencesSchema.parse({
      modelPreference: "auto",
      questionInterests: "Software engineering\n\nBooks\n",
    });

    expect(result.questionInterests).toEqual([
      "Software engineering",
      "Books",
    ]);
  });

  it("rejects interests duplicated after Unicode normalization and case folding", () => {
    const result = questionGenerationPreferencesSchema.safeParse({
      modelPreference: "auto",
      questionInterests: "Café\nCafé",
    });

    expect(result.success).toBe(false);
  });

  it("enforces the private interest limit and per-interest length", () => {
    const tooMany = Array.from({ length: 13 }, (_, index) => `Topic ${String(index)}`).join("\n");

    expect(
      questionGenerationPreferencesSchema.safeParse({
        modelPreference: "auto",
        questionInterests: tooMany,
      }).success,
    ).toBe(false);
    expect(
      questionGenerationPreferencesSchema.safeParse({
        modelPreference: "auto",
        questionInterests: "x",
      }).success,
    ).toBe(false);
  });

  it("counts Unicode code points for topic and interest limits", () => {
    expect(
      questionGenerationRequestSchema.safeParse({
        topic: "😀".repeat(160),
        language: "english",
        style: "balanced",
        requestedCount: 3,
      }).success,
    ).toBe(true);
    expect(
      questionGenerationRequestSchema.safeParse({
        topic: "😀".repeat(161),
        language: "english",
        style: "balanced",
        requestedCount: 3,
      }).success,
    ).toBe(false);
    expect(
      questionGenerationPreferencesSchema.safeParse({
        modelPreference: "auto",
        questionInterests: "😀".repeat(40),
      }).success,
    ).toBe(true);
    expect(
      questionGenerationPreferencesSchema.safeParse({
        modelPreference: "auto",
        questionInterests: "😀".repeat(41),
      }).success,
    ).toBe(false);
  });

  it("normalizes comparisons without changing the stored interest wording", () => {
    expect(normalizeQuestionGenerationInterest("  SOFTware  ")).toBe(
      "software",
    );
  });

  it("accepts only the generation request controls and strict output shape", () => {
    expect(
      questionGenerationRequestSchema.parse({
        topic: "  Career  ",
        language: "english",
        style: "balanced",
        requestedCount: 5,
      }),
    ).toMatchObject({ topic: "Career", requestedCount: 5 });
    expect(questionGenerationRequestSchema.safeParse({
      topic: "x".repeat(161), language: "english", style: "balanced", requestedCount: 4,
    }).success).toBe(false);
    expect(questionGenerationRequestSchema.safeParse({
      language: "other", style: "balanced", requestedCount: 3,
    }).success).toBe(false);
    expect(generatedQuestionBatchSchema.safeParse({
      questions: [{ text: "Question?", extra: "no" }],
    }).success).toBe(false);
  });

  it("builds Gemini JSON schemas without $schema while preserving bounds", () => {
    const schema = createGeneratedQuestionBatchJsonSchema(5);

    expect(schema).not.toHaveProperty("$schema");
    expect(generatedQuestionBatchJsonSchema).not.toHaveProperty("$schema");
    expect(schema).toMatchObject({
      type: "object",
      additionalProperties: false,
      properties: {
        questions: {
          type: "array",
          minItems: 5,
          maxItems: 5,
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              text: {
                type: "string",
                minLength: 1,
                maxLength: 500,
              },
            },
          },
        },
      },
    });
    expect(normalizeInterestFormValue(" Books \n\n Software \n")).toEqual([
      "Books",
      "Software",
    ]);
  });

  it.each([
    "egyptian_arabic",
    "modern_standard_arabic",
    "english",
  ])("accepts supported language %s", (language) => {
    expect(questionGenerationRequestSchema.safeParse({
      topic: "", language, style: "balanced", requestedCount: 3,
    }).success).toBe(true);
  });

  it.each([
    "balanced", "deep_reflective", "professional", "personal", "light_fun", "surprise_me",
  ])("accepts supported style %s", (style) => {
    expect(questionGenerationRequestSchema.safeParse({
      topic: "", language: "english", style, requestedCount: 10,
    }).success).toBe(true);
  });

  it.each([
    "auto",
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
    "gemini-3.5-flash-lite",
  ])("accepts supported model preference %s", (modelPreference) => {
    expect(
      questionGenerationPreferencesSchema.safeParse({
        modelPreference,
        questionInterests: "",
      }).success,
    ).toBe(true);
  });

  it("rejects unsupported model preferences", () => {
    expect(
      questionGenerationPreferencesSchema.safeParse({
        modelPreference: "gemini-unknown",
        questionInterests: "",
      }).success,
    ).toBe(false);
  });
});
