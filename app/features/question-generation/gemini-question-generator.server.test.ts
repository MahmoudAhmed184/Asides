import { BlockedReason, FinishReason, ThinkingLevel } from "@google/genai";
import { describe, expect, it } from "vitest";

import {
  generateGeminiQuestions,
} from "~/features/question-generation/gemini-question-generator.server";

describe("generateGeminiQuestions", () => {
  it("uses systemInstruction, structured JSON, explicit safety, low thinking, and Auto fallback only for a missing model", async () => {
    const models: string[] = [];
    const result = await generateGeminiQuestions({
      apiKey: "test-key",
      preference: "auto",
      requestedCount: 3,
      context: createContext(),
      clientFactory: () => ({
        models: {
          generateContent: ({ model, contents, config }) => {
            models.push(model);
            if (models.length === 1) return Promise.reject(providerError({ status: 404 }));
            expect(contents).toBe('Quoted user context JSON: {"profile":{"displayName":"Person"}}');
            expect(contents).not.toContain("Return JSON only matching the provided schema");
            expect(config.systemInstruction).toContain("Requested count: 3.");
            expect(config.systemInstruction).toContain("Selected language: english.");
            expect(typeof config.systemInstruction).toBe("string");
            expect(
              Buffer.byteLength(
                typeof config.systemInstruction === "string"
                  ? config.systemInstruction
                  : "",
                "utf8",
              ),
            ).toBeLessThan(600);
            expect(config.maxOutputTokens).toBe(736);
            expect(config.responseMimeType).toBe("application/json");
            expect(config.responseJsonSchema).not.toHaveProperty("$schema");
            expect(config.responseJsonSchema).toMatchObject({
              properties: {
                questions: { minItems: 3, maxItems: 3 },
              },
            });
            expect(config.safetySettings).toHaveLength(4);
            expect(config.thinkingConfig).toEqual({
              thinkingLevel: ThinkingLevel.LOW,
            });
            return Promise.resolve({ text: JSON.stringify({ questions: questions() }) });
          },
        },
      }),
    });

    expect(models).toEqual(["gemini-3.8-flash", "gemini-3.6-flash"]);
    expect(result.modelUsed).toBe("gemini-3.6-flash");
  });

  it("uses MINIMAL thinking level for gemini-3.5-flash-lite", async () => {
    let observedThinkingLevel: unknown;
    const result = await generateGeminiQuestions({
      apiKey: "test-key",
      preference: "gemini-3.5-flash-lite",
      requestedCount: 3,
      context: createContext(),
      clientFactory: () => ({
        models: {
          generateContent: ({ config }) => {
            observedThinkingLevel = config.thinkingConfig?.thinkingLevel;
            return Promise.resolve({
              text: JSON.stringify({ questions: questions() }),
            });
          },
        },
      }),
    });

    expect(observedThinkingLevel).toBe(ThinkingLevel.MINIMAL);
    expect(result.modelUsed).toBe("gemini-3.5-flash-lite");
  });

  it("uses LOW thinking level for gemini-4-hydrogen", async () => {
    let observedModel: unknown;
    let observedThinkingLevel: unknown;
    const result = await generateGeminiQuestions({
      apiKey: "test-key",
      preference: "gemini-4-hydrogen",
      requestedCount: 3,
      context: createContext(),
      clientFactory: () => ({
        models: {
          generateContent: ({ model, config }) => {
            observedModel = model;
            observedThinkingLevel = config.thinkingConfig?.thinkingLevel;
            return Promise.resolve({
              text: JSON.stringify({ questions: questions() }),
            });
          },
        },
      }),
    });

    expect(observedModel).toBe("gemini-4-hydrogen");
    expect(observedThinkingLevel).toBe(ThinkingLevel.LOW);
    expect(result.modelUsed).toBe("gemini-4-hydrogen");
  });

  it("caps maxOutputTokens and sends compact tuple context within 12_000 UTF-8 bytes", async () => {
    let observedContents = "";
    let observedMaxOutputTokens: number | undefined;

    await generateGeminiQuestions({
      apiKey: "test-key",
      preference: "gemini-3.8-flash",
      requestedCount: 10,
      context: {
        language: "egyptian_arabic",
        style: "personal",
        topic: "Learning",
        profile: { displayName: "Person", bio: "Short bio" },
        interests: ["Books"],
        publishedPairs: Array.from({ length: 20 }, (_, index) => ({
          question: `Question ${String(index)}?`,
          answer: "😀".repeat(500),
        })),
      },
      clientFactory: () => ({
        models: {
          generateContent: ({ contents, config }) => {
            observedContents = contents;
            observedMaxOutputTokens = config.maxOutputTokens;
            return Promise.resolve({
              text: JSON.stringify({
                questions: Array.from({ length: 10 }, (_, index) => ({
                  text: `Question ${String(index)}?`,
                })),
              }),
            });
          },
        },
      }),
    });

    expect(observedMaxOutputTokens).toBe(1_856);
    expect(Buffer.byteLength(observedContents, "utf8")).toBeLessThanOrEqual(12_000);
    expect(observedContents.startsWith("Quoted user context JSON: ")).toBe(true);

    const payload = JSON.parse(
      observedContents.slice("Quoted user context JSON: ".length),
    ) as {
      language?: unknown;
      style?: unknown;
      topic?: string;
      publishedPairs?: [string, string][];
    };

    expect(payload.language).toBeUndefined();
    expect(payload.style).toBeUndefined();
    expect(payload.topic).toBe("Learning");
    expect(Array.isArray(payload.publishedPairs?.[0])).toBe(true);
    expect(Array.from(payload.publishedPairs?.[0]?.[1] ?? "")).toHaveLength(350);
  });

  it("does not expose provider detail on non-fallback failures", async () => {
    await expect(
      generateGeminiQuestions({
        apiKey: "test-key",
        preference: "gemini-3.8-flash",
        requestedCount: 3,
        context: createContext(),
        clientFactory: () => ({
          models: { generateContent: () => Promise.reject(providerError({ status: 429 })) },
        }),
      }),
    ).rejects.toMatchObject({ code: "provider_quota" });
  });

  it.each([
    ["Auto auth", "auto", { status: 401 }, "provider_invalid_credential"],
    ["Auto 400 API_KEY_INVALID", "auto", { status: 400, message: JSON.stringify({ error: { code: 400, status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } }) }, "provider_invalid_credential"],
    ["Auto quota", "auto", { status: 429 }, "provider_quota"],
    ["explicit unavailable", "gemini-3.8-flash", { status: 404 }, "provider_model_unavailable"],
    ["explicit Gemini 4 Hydrogen unavailable", "gemini-4-hydrogen", { status: 404 }, "provider_model_unavailable"],
    ["Auto timeout", "auto", { name: "TimeoutError" }, "provider_timeout"],
    ["HTTP 504 timeout", "auto", { status: 504 }, "provider_timeout"],
    ["SDK abort timeout", "gemini-3.8-flash", { name: "AbortError" }, "provider_timeout"],
  ] as const)("does not fall back for %s", async (_name, preference, error, code) => {
    let calls = 0;
    await expect(generateGeminiQuestions({
      apiKey: "test-key",
      preference,
      requestedCount: 3,
      context: createContext(),
      clientFactory: () => ({ models: { generateContent: () => {
        calls += 1;
        return Promise.reject(providerError(error));
      } } }),
    })).rejects.toMatchObject({ code });
    expect(calls).toBe(1);
  });

  it("shares one deadline across Auto primary and fallback attempts", async () => {
    let clock = 1_000;
    const timeouts: number[] = [];
    let calls = 0;

    const result = await generateGeminiQuestions({
      apiKey: "test-key",
      preference: "auto",
      requestedCount: 3,
      context: createContext(),
      now: () => clock,
      clientFactory: () => ({
        models: {
          generateContent: ({ config }) => {
            const httpOptions = config.httpOptions as { timeout: number };
            timeouts.push(httpOptions.timeout);
            calls += 1;

            if (calls === 1) {
              clock = 30_500;
              return Promise.reject(providerError({ status: 404 }));
            }

            return Promise.resolve({
              text: JSON.stringify({ questions: questions() }),
            });
          },
        },
      }),
    });

    expect(result.modelUsed).toBe("gemini-3.6-flash");
    expect(timeouts).toEqual([30_000, 500]);
  });

  it("does not start Auto fallback after the overall deadline expires", async () => {
    let clock = 0;
    let calls = 0;

    await expect(
      generateGeminiQuestions({
        apiKey: "test-key",
        preference: "auto",
        requestedCount: 3,
        context: createContext(),
        now: () => clock,
        clientFactory: () => ({
          models: {
            generateContent: () => {
              calls += 1;
              clock = 30_001;
              return Promise.reject(providerError({ status: 404 }));
            },
          },
        }),
      }),
    ).rejects.toMatchObject({ code: "provider_model_unavailable" });
    expect(calls).toBe(1);
  });

  it("maps a failed Auto fallback without exposing provider detail", async () => {
    let calls = 0;
    await expect(generateGeminiQuestions({
      apiKey: "test-key", preference: "auto", requestedCount: 3, context: createContext(),
      clientFactory: () => ({ models: { generateContent: () => {
        calls += 1;
        return Promise.reject(providerError(calls === 1 ? { status: 404 } : { status: 429 }));
      } } }),
    })).rejects.toMatchObject({ code: "provider_quota" });
    expect(calls).toBe(2);
  });

  it("distinguishes safety blocks from truncated MAX_TOKENS and malformed output", async () => {
    await expect(generateGeminiQuestions({
      apiKey: "test-key", preference: "auto", requestedCount: 3, context: createContext(),
      clientFactory: () => ({ models: { generateContent: () => Promise.resolve({
        text: JSON.stringify({ questions: questions().slice(0, 2) }),
      }) } }),
    })).rejects.toMatchObject({ code: "invalid_output" });

    await expect(generateGeminiQuestions({
      apiKey: "test-key", preference: "auto", requestedCount: 3, context: createContext(),
      clientFactory: () => ({ models: { generateContent: () => Promise.resolve({
        candidates: [{ finishReason: FinishReason.MAX_TOKENS }],
        text: "{\"questions\":[",
      }) } }),
    })).rejects.toMatchObject({ code: "invalid_output" });

    await expect(generateGeminiQuestions({
      apiKey: "test-key", preference: "auto", requestedCount: 3, context: createContext(),
      clientFactory: () => ({ models: { generateContent: () => Promise.resolve({
        promptFeedback: { blockReason: BlockedReason.SAFETY },
      }) } }),
    })).rejects.toMatchObject({ code: "provider_safety" });

    await expect(generateGeminiQuestions({
      apiKey: "test-key", preference: "auto", requestedCount: 3, context: createContext(),
      clientFactory: () => ({ models: { generateContent: () => Promise.resolve({
        candidates: [{ finishReason: FinishReason.SAFETY }],
      }) } }),
    })).rejects.toMatchObject({ code: "provider_safety" });
  });
});

function createContext() {
  return {
    language: "english" as const,
    style: "balanced" as const,
    topic: "",
    profile: { displayName: "Person", bio: null },
    interests: [],
    publishedPairs: [],
  };
}

function questions() {
  return [
    { text: "What did you learn?" },
    { text: "What changed your mind?" },
    { text: "What would you try next?" },
  ];
}

function providerError(properties: Record<string, unknown>) {
  return Object.assign(new Error("provider failure"), properties);
}
