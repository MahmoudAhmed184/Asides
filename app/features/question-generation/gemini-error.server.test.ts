import { ApiError } from "@google/genai";
import { describe, expect, it } from "vitest";

import {
  classifyGeminiError,
  isGeminiModelUnavailableError,
} from "~/features/question-generation/gemini-error.server";

describe("classifyGeminiError", () => {
  it("treats HTTP 400 API_KEY_INVALID ApiError payloads as invalid_credential", () => {
    const error = new ApiError({
      status: 400,
      message: JSON.stringify({
        error: {
          code: 400,
          message: "API key not valid. Please pass a valid API key.",
          status: "INVALID_ARGUMENT",
          details: [
            {
              "@type": "type.googleapis.com/google.rpc.ErrorInfo",
              reason: "API_KEY_INVALID",
              domain: "googleapis.com",
            },
          ],
        },
      }),
    });

    expect(classifyGeminiError(error)).toBe("invalid_credential");
  });

  it("does not treat unrelated HTTP 400 INVALID_ARGUMENT errors as invalid_credential", () => {
    const error = new ApiError({
      status: 400,
      message: JSON.stringify({
        error: {
          code: 400,
          message: "Invalid JSON payload received.",
          status: "INVALID_ARGUMENT",
        },
      }),
    });

    expect(classifyGeminiError(error)).toBe("unavailable");
  });

  it("classifies MODEL_UNAVAILABLE and MODEL_RETIRED from ErrorInfo details or code", () => {
    const fromDetails = new ApiError({
      status: 400,
      message: JSON.stringify({
        error: {
          code: 400,
          status: "FAILED_PRECONDITION",
          details: [{ reason: "MODEL_RETIRED" }],
        },
      }),
    });
    const fromCode = Object.assign(new Error("unavailable"), {
      code: "MODEL_UNAVAILABLE",
    });

    expect(classifyGeminiError(fromDetails)).toBe("model_unavailable");
    expect(isGeminiModelUnavailableError(fromDetails)).toBe(true);
    expect(classifyGeminiError(fromCode)).toBe("model_unavailable");
    expect(isGeminiModelUnavailableError(fromCode)).toBe(true);
  });

  it("detects HTTP 408/504, DEADLINE_EXCEEDED, and nested error.cause timeouts", () => {
    const nestedCauseTimeout = new TypeError("fetch failed", {
      cause: Object.assign(new Error("connect timeout"), {
        code: "UND_ERR_CONNECT_TIMEOUT",
      }),
    });

    expect(classifyGeminiError({ status: 408 })).toBe("timeout");
    expect(classifyGeminiError({ status: 504 })).toBe("timeout");
    expect(
      classifyGeminiError(
        new ApiError({
          status: 504,
          message: JSON.stringify({
            error: { code: 504, status: "DEADLINE_EXCEEDED" },
          }),
        }),
      ),
    ).toBe("timeout");
    expect(classifyGeminiError(nestedCauseTimeout)).toBe("timeout");
  });
});
