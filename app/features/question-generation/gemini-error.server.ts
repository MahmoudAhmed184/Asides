import { ApiError } from "@google/genai";

export type GeminiErrorCategory =
  | "invalid_credential"
  | "permission"
  | "quota"
  | "model_unavailable"
  | "timeout"
  | "unavailable";

interface ParsedGeminiErrorBody {
  bodyStatus?: string | undefined;
  bodyMessage?: string | undefined;
  bodyCode?: number | undefined;
  reasons: string[];
}

const TIMEOUT_ERROR_CODES = new Set([
  "ABORT_ERR",
  "ETIMEDOUT",
  "ESOCKETTIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
]);

const MAX_CAUSE_DEPTH = 5;

export function classifyGeminiError(error: unknown): GeminiErrorCategory {
  const info = extractGeminiErrorInfo(error);

  if (isInvalidCredentialError(info)) {
    return "invalid_credential";
  }

  if (info.status === 403 || info.bodyStatus === "PERMISSION_DENIED") {
    return "permission";
  }

  if (info.status === 429 || info.bodyStatus === "RESOURCE_EXHAUSTED") {
    return "quota";
  }

  if (isModelUnavailable(info)) {
    return "model_unavailable";
  }

  if (isTimeoutInfo(info, error)) {
    return "timeout";
  }

  return "unavailable";
}

export function isGeminiModelUnavailableError(error: unknown) {
  return classifyGeminiError(error) === "model_unavailable";
}

interface ExtractedGeminiErrorInfo {
  status: number | undefined;
  bodyStatus: string | undefined;
  bodyMessage: string | undefined;
  reasons: string[];
}

function extractGeminiErrorInfo(error: unknown): ExtractedGeminiErrorInfo {
  if (typeof error !== "object" || error === null) {
    return {
      status: undefined,
      bodyStatus: undefined,
      bodyMessage: undefined,
      reasons: [],
    };
  }

  const message =
    "message" in error && typeof error.message === "string"
      ? error.message
      : undefined;
  const parsedBody = parseGeminiErrorBody(message);
  const directStatus =
    error instanceof ApiError ||
    ("status" in error && typeof error.status === "number")
      ? (error as { status: number }).status
      : undefined;
  const directCode =
    "code" in error && typeof error.code === "string" ? error.code : undefined;

  return {
    status: directStatus ?? parsedBody.bodyCode,
    bodyStatus: parsedBody.bodyStatus,
    bodyMessage: parsedBody.bodyMessage,
    reasons: directCode === undefined
      ? parsedBody.reasons
      : [directCode, ...parsedBody.reasons],
  };
}

function parseGeminiErrorBody(
  message: string | undefined,
): ParsedGeminiErrorBody {
  if (!message?.trimStart().startsWith("{")) {
    return { reasons: [] };
  }

  try {
    const parsed: unknown = JSON.parse(message);
    if (!isRecord(parsed)) {
      return { reasons: [] };
    }

    const payload = isRecord(parsed.error) ? parsed.error : parsed;
    const reasons = extractDetailsReasons(payload.details);

    return {
      bodyCode: typeof payload.code === "number" ? payload.code : undefined,
      bodyStatus:
        typeof payload.status === "string" ? payload.status : undefined,
      bodyMessage:
        typeof payload.message === "string" ? payload.message : undefined,
      reasons,
    };
  } catch {
    return { reasons: [] };
  }
}

function extractDetailsReasons(details: unknown): string[] {
  if (!Array.isArray(details)) {
    return [];
  }

  const reasons: string[] = [];

  for (const detail of details) {
    if (isRecord(detail) && typeof detail.reason === "string") {
      reasons.push(detail.reason);
    }
  }

  return reasons;
}

function isInvalidCredentialError(info: ExtractedGeminiErrorInfo) {
  if (info.status === 401 || info.bodyStatus === "UNAUTHENTICATED") {
    return true;
  }

  if (info.reasons.includes("API_KEY_INVALID")) {
    return true;
  }

  return (
    info.status === 400 &&
    info.bodyMessage !== undefined &&
    /api\s*key\s*(?:not\s*valid|invalid)/iu.test(info.bodyMessage)
  );
}

function isModelUnavailable(info: ExtractedGeminiErrorInfo) {
  return (
    info.status === 404 ||
    info.bodyStatus === "NOT_FOUND" ||
    info.reasons.includes("MODEL_UNAVAILABLE") ||
    info.reasons.includes("MODEL_RETIRED")
  );
}

function isTimeoutInfo(info: ExtractedGeminiErrorInfo, error: unknown) {
  if (
    info.status === 408 ||
    info.status === 504 ||
    info.bodyStatus === "DEADLINE_EXCEEDED"
  ) {
    return true;
  }

  return hasTimeoutInErrorChain(error);
}

function hasTimeoutInErrorChain(error: unknown) {
  const visited = new Set<object>();
  let current: unknown = error;

  for (let depth = 0; depth < MAX_CAUSE_DEPTH; depth += 1) {
    if (typeof current !== "object" || current === null || visited.has(current)) {
      return false;
    }

    visited.add(current);

    if (isDirectTimeoutObject(current)) {
      return true;
    }

    current = "cause" in current ? current.cause : undefined;
  }

  return false;
}

function isDirectTimeoutObject(error: object) {
  const name =
    "name" in error && typeof error.name === "string" ? error.name : undefined;
  const code =
    "code" in error && typeof error.code === "string" ? error.code : undefined;

  return (
    name === "TimeoutError" ||
    name === "AbortError" ||
    (code !== undefined && TIMEOUT_ERROR_CODES.has(code))
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
