import { GoogleGenAI, type Model } from "@google/genai";

import {
  classifyGeminiError,
  type GeminiErrorCategory,
} from "~/features/question-generation/gemini-error.server";

const GEMINI_CREDENTIAL_VALIDATION_TIMEOUT_MILLISECONDS = 8_000;

export type GeminiCredentialValidationFailure =
  | "invalid_credential"
  | "permission_or_billing"
  | "quota"
  | "model_unavailable"
  | "timeout"
  | "unavailable";

export type GeminiCredentialValidationResult =
  | { status: "validated" }
  | { status: "failed"; reason: GeminiCredentialValidationFailure };

export interface GeminiCredentialValidationClient {
  models: {
    get(params: {
      model: string;
      config: { httpOptions: { timeout: number } };
    }): Promise<Model>;
  };
}

const VALIDATION_FAILURE_MAP: Record<
  GeminiErrorCategory,
  GeminiCredentialValidationFailure
> = {
  invalid_credential: "invalid_credential",
  permission: "permission_or_billing",
  quota: "quota",
  model_unavailable: "model_unavailable",
  timeout: "timeout",
  unavailable: "unavailable",
};

export async function validateGeminiCredential({
  apiKey,
  clientFactory = createGeminiCredentialValidationClient,
  model,
}: {
  apiKey: string;
  model: string;
  clientFactory?: (
    apiKey: string,
  ) => GeminiCredentialValidationClient | undefined;
}): Promise<GeminiCredentialValidationResult> {
  try {
    const client = clientFactory(apiKey);

    if (client === undefined) {
      return { status: "failed", reason: "unavailable" };
    }

    const metadata = await client.models.get({
      model,
      config: {
        httpOptions: {
          timeout: GEMINI_CREDENTIAL_VALIDATION_TIMEOUT_MILLISECONDS,
        },
      },
    });

    return supportsTextGeneration(metadata)
      ? { status: "validated" }
      : { status: "failed", reason: "model_unavailable" };
  } catch (error) {
    return { status: "failed", reason: classifyGeminiValidationError(error) };
  }
}

function createGeminiCredentialValidationClient(apiKey: string) {
  return new GoogleGenAI({ apiKey });
}

function supportsTextGeneration(metadata: Model) {
  return (
    metadata.name !== undefined &&
    metadata.supportedActions?.includes("generateContent") === true
  );
}

function classifyGeminiValidationError(
  error: unknown,
): GeminiCredentialValidationFailure {
  return VALIDATION_FAILURE_MAP[classifyGeminiError(error)];
}
