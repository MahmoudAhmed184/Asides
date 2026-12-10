import { createPrivateKey, type KeyObject } from "node:crypto";
import { z } from "zod";

export const DEVELOPMENT_AUTH_SECRET =
  "development-only-better-auth-secret-change-before-production";

const emptyStringToUndefined = (value: unknown) =>
  value === "" ? undefined : value;

const optionalString = z.preprocess(
  emptyStringToUndefined,
  z.string().min(1).optional(),
);

const optionalUrl = z.preprocess(
  emptyStringToUndefined,
  z.url().optional(),
);

const optionalSecret = z.preprocess(
  emptyStringToUndefined,
  z.string().min(32).optional(),
);

const optionalQuestionGenerationEncryptionKeys = z.preprocess(
  emptyStringToUndefined,
  z
    .string()
    .min(1)
    .transform((value, context) => parseQuestionGenerationEncryptionKeys(value, context))
    .optional(),
);

const optionalQuestionGenerationEncryptionKeyVersion = z.preprocess(
  emptyStringToUndefined,
  z.coerce.number().int().positive().max(2_147_483_647).optional(),
);

const optionalRealtimePrivateKey = z.preprocess(
  emptyStringToUndefined,
  z
    .string()
    .min(1)
    .transform((value, context) => parseRealtimePrivateKey(value, context))
    .optional(),
);

const optionalVapidPublicKey = z.preprocess(
  emptyStringToUndefined,
  z
    .string()
    .min(1)
    .transform((value, context) => parseVapidPublicKey(value, context))
    .optional(),
);

const optionalVapidPrivateKey = z.preprocess(
  emptyStringToUndefined,
  z
    .string()
    .min(1)
    .transform((value, context) => parseVapidPrivateKey(value, context))
    .optional(),
);

const optionalVapidSubject = z.preprocess(
  emptyStringToUndefined,
  z
    .string()
    .min(1)
    .transform((value, context) => parseVapidSubject(value, context))
    .optional(),
);

const booleanFromEnvironment = z.preprocess((value) => {
  if (value === undefined || value === "") {
    return undefined;
  }

  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();

    if (["1", "true", "yes", "on"].includes(normalized)) {
      return true;
    }

    if (["0", "false", "no", "off"].includes(normalized)) {
      return false;
    }
  }

  return value;
}, z.boolean().default(true));

const trustedOriginsFromEnvironment = z.preprocess((value) => {
  if (value === undefined || value === "") {
    return [];
  }

  if (Array.isArray(value)) {
    return value.filter((origin): origin is string => typeof origin === "string");
  }

  if (typeof value === "string") {
    return value
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean);
  }

  return value;
}, z.array(z.url()));

const trustedProxyIpHeader = z.enum([
  "x-vercel-forwarded-for",
  "cf-connecting-ip",
  "fly-client-ip",
  "x-real-ip",
  "x-client-ip",
]);

const vercelEnv = z.preprocess(
  emptyStringToUndefined,
  z.enum(["production", "preview", "development"]).optional(),
);

const baseServerEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  VERCEL_ENV: vercelEnv,
  APP_NAME: z.string().min(1).default("Asides"),
  APP_URL: z.url().default("http://localhost:5173"),
  PUBLIC_BETA_NOINDEX: booleanFromEnvironment,
  DATABASE_URL: optionalUrl,
  DIRECT_DATABASE_URL: optionalUrl,
  CRON_SECRET: optionalSecret,
  TRUSTED_PROXY_IP_HEADER: trustedProxyIpHeader.default("x-vercel-forwarded-for"),
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(1),
  BETTER_AUTH_URL: optionalUrl,
  BETTER_AUTH_SECRET: optionalSecret,
  TRUSTED_ORIGINS: trustedOriginsFromEnvironment,
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  QUESTION_GENERATION_ENCRYPTION_KEYS: optionalQuestionGenerationEncryptionKeys,
  QUESTION_GENERATION_ACTIVE_ENCRYPTION_KEY_VERSION:
    optionalQuestionGenerationEncryptionKeyVersion,
  SUPABASE_URL: optionalUrl,
  SUPABASE_ANON_KEY: optionalString,
  SUPABASE_SERVICE_ROLE_KEY: optionalString,
  SUPABASE_JWT_SECRET: optionalString,
  SUPABASE_REALTIME_JWT_PRIVATE_KEY: optionalRealtimePrivateKey,
  SUPABASE_REALTIME_JWT_KID: optionalString,
  VAPID_PUBLIC_KEY: optionalVapidPublicKey,
  VAPID_PRIVATE_KEY: optionalVapidPrivateKey,
  VAPID_SUBJECT: optionalVapidSubject,
});

export const serverEnvSchema = baseServerEnvSchema
  .superRefine((environment, context) => {
    validateQuestionGenerationEncryptionConfiguration(environment, context);
    validateRealtimeConfiguration(environment, context);
    validateVapidConfiguration(environment, context);

    const isStrictProduction =
      environment.NODE_ENV === "production" &&
      environment.VERCEL_ENV !== "preview";

    if (
      environment.NODE_ENV === "production" &&
      (isStrictProduction || environment.DATABASE_URL !== undefined)
    ) {
      requireNonDefaultAuthSecret(context, environment.BETTER_AUTH_SECRET);
    }

    if (!isStrictProduction) {
      return;
    }

    requireProductionValue(context, environment.DATABASE_URL, "DATABASE_URL");
    requireProductionValue(
      context,
      environment.GOOGLE_CLIENT_ID,
      "GOOGLE_CLIENT_ID",
    );
    requireProductionValue(
      context,
      environment.GOOGLE_CLIENT_SECRET,
      "GOOGLE_CLIENT_SECRET",
    );
    requireProductionValue(context, environment.CRON_SECRET, "CRON_SECRET");
  })
  .transform((environment) => {
    const betterAuthUrl = environment.BETTER_AUTH_URL ?? environment.APP_URL;
    const trustedOrigins = uniqueValues([
      environment.APP_URL,
      betterAuthUrl,
      ...environment.TRUSTED_ORIGINS,
    ]);

    return {
      ...environment,
      BETTER_AUTH_URL: betterAuthUrl,
      TRUSTED_ORIGINS: trustedOrigins,
    };
  });

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function parseServerEnv(environment: NodeJS.ProcessEnv): ServerEnv {
  return serverEnvSchema.parse(environment);
}

export const serverEnv = parseServerEnv(process.env);

export function isSupabaseRealtimeConfigured(
  environment: Pick<
    ServerEnv,
    | "SUPABASE_URL"
    | "SUPABASE_ANON_KEY"
    | "SUPABASE_SERVICE_ROLE_KEY"
    | "SUPABASE_JWT_SECRET"
    | "SUPABASE_REALTIME_JWT_PRIVATE_KEY"
    | "SUPABASE_REALTIME_JWT_KID"
  > = serverEnv,
) {
  return (
    environment.SUPABASE_URL !== undefined &&
    environment.SUPABASE_ANON_KEY !== undefined &&
    environment.SUPABASE_SERVICE_ROLE_KEY !== undefined &&
    (environment.SUPABASE_JWT_SECRET !== undefined ||
      (environment.SUPABASE_REALTIME_JWT_PRIVATE_KEY !== undefined &&
        environment.SUPABASE_REALTIME_JWT_KID !== undefined))
  );
}

export function isWebPushConfigured(
  environment: Pick<
    ServerEnv,
    "VAPID_PUBLIC_KEY" | "VAPID_PRIVATE_KEY" | "VAPID_SUBJECT"
  > = serverEnv,
) {
  return (
    environment.VAPID_PUBLIC_KEY !== undefined &&
    environment.VAPID_PRIVATE_KEY !== undefined &&
    environment.VAPID_SUBJECT !== undefined
  );
}

function requireNonDefaultAuthSecret(
  context: z.RefinementCtx,
  value: string | undefined,
) {
  if (value === undefined) {
    context.addIssue({
      code: "custom",
      message: "BETTER_AUTH_SECRET is required in production",
      path: ["BETTER_AUTH_SECRET"],
    });
    return;
  }

  if (value === DEVELOPMENT_AUTH_SECRET) {
    context.addIssue({
      code: "custom",
      message:
        "BETTER_AUTH_SECRET must not use the development default in production",
      path: ["BETTER_AUTH_SECRET"],
    });
  }
}

function requireProductionValue(
  context: z.RefinementCtx,
  value: string | undefined,
  path: keyof z.input<typeof baseServerEnvSchema>,
) {
  if (value === undefined) {
    context.addIssue({
      code: "custom",
      message: `${path} is required in production`,
      path: [path],
    });
  }
}

function uniqueValues(values: string[]) {
  return Array.from(new Set(values));
}

function parseQuestionGenerationEncryptionKeys(
  value: string,
  context: z.RefinementCtx,
) {
  const parsed = parseQuestionGenerationEncryptionKeyJson(value, context);

  if (parsed === undefined) {
    return z.NEVER;
  }

  const keys = new Map<number, Buffer>();

  for (const [version, encodedKey] of Object.entries(parsed)) {
    if (!/^[1-9]\d*$/.test(version)) {
      context.addIssue({
        code: "custom",
        message:
          "QUESTION_GENERATION_ENCRYPTION_KEYS must use canonical positive decimal version names",
      });
      return z.NEVER;
    }

    const numericVersion = Number(version);
    const key = decodeQuestionGenerationEncryptionKey(encodedKey);

    if (
      !Number.isSafeInteger(numericVersion) ||
      numericVersion > 2_147_483_647 ||
      key === undefined
    ) {
      context.addIssue({
        code: "custom",
        message:
          "QUESTION_GENERATION_ENCRYPTION_KEYS must map positive numeric versions to base64-encoded 32-byte keys",
      });
      return z.NEVER;
    }

    if (keys.has(numericVersion)) {
      context.addIssue({
        code: "custom",
        message:
          "QUESTION_GENERATION_ENCRYPTION_KEYS must not contain duplicate numeric versions",
      });
      return z.NEVER;
    }

    keys.set(numericVersion, key);
  }

  if (keys.size === 0) {
    context.addIssue({
      code: "custom",
      message: "QUESTION_GENERATION_ENCRYPTION_KEYS must contain at least one key",
    });
    return z.NEVER;
  }

  return keys;
}

function parseQuestionGenerationEncryptionKeyJson(
  value: string,
  context: z.RefinementCtx,
) {
  try {
    const parsed: unknown = JSON.parse(value);

    if (
      parsed === null ||
      Array.isArray(parsed) ||
      typeof parsed !== "object" ||
      Object.values(parsed).some((key) => typeof key !== "string")
    ) {
      throw new Error("Invalid keyring shape");
    }

    return parsed as Record<string, string>;
  } catch {
    context.addIssue({
      code: "custom",
      message:
        "QUESTION_GENERATION_ENCRYPTION_KEYS must be a JSON object mapping versions to keys",
    });
    return undefined;
  }
}

function decodeQuestionGenerationEncryptionKey(value: string) {
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(value)) {
    return undefined;
  }

  const key = Buffer.from(value, "base64");

  if (key.length !== 32) {
    return undefined;
  }

  const canonicalValues = [key.toString("base64"), key.toString("base64url")];

  return canonicalValues.includes(value) ? key : undefined;
}

function validateQuestionGenerationEncryptionConfiguration(
  environment: {
    QUESTION_GENERATION_ACTIVE_ENCRYPTION_KEY_VERSION?: number | undefined;
    QUESTION_GENERATION_ENCRYPTION_KEYS?:
      | ReadonlyMap<number, Buffer>
      | undefined;
  },
  context: z.RefinementCtx,
) {
  const keyring = environment.QUESTION_GENERATION_ENCRYPTION_KEYS;
  const activeVersion = environment.QUESTION_GENERATION_ACTIVE_ENCRYPTION_KEY_VERSION;

  if (keyring === undefined && activeVersion === undefined) {
    return;
  }

  if (keyring === undefined) {
    context.addIssue({
      code: "custom",
      message:
        "QUESTION_GENERATION_ENCRYPTION_KEYS is required when an active encryption key version is configured",
      path: ["QUESTION_GENERATION_ENCRYPTION_KEYS"],
    });
    return;
  }

  if (activeVersion === undefined) {
    context.addIssue({
      code: "custom",
      message:
        "QUESTION_GENERATION_ACTIVE_ENCRYPTION_KEY_VERSION is required when encryption keys are configured",
      path: ["QUESTION_GENERATION_ACTIVE_ENCRYPTION_KEY_VERSION"],
    });
    return;
  }

  if (!keyring.has(activeVersion)) {
    context.addIssue({
      code: "custom",
      message:
        "QUESTION_GENERATION_ACTIVE_ENCRYPTION_KEY_VERSION must exist in QUESTION_GENERATION_ENCRYPTION_KEYS",
      path: ["QUESTION_GENERATION_ACTIVE_ENCRYPTION_KEY_VERSION"],
    });
  }
}

function parseRealtimePrivateKey(
  value: string,
  context: z.RefinementCtx,
): KeyObject {
  const normalized = value.trim().replaceAll("\\n", "\n");

  try {
    const key = normalized.startsWith("{")
      ? createPrivateKey({
          key: JSON.parse(normalized) as JsonWebKey,
          format: "jwk",
        })
      : createPrivateKey(normalized);

    if (
      key.asymmetricKeyType !== "ec" ||
      key.asymmetricKeyDetails?.namedCurve !== "prime256v1"
    ) {
      context.addIssue({
        code: "custom",
        message:
          "SUPABASE_REALTIME_JWT_PRIVATE_KEY must be an EC P-256 (ES256) private key",
      });
      return z.NEVER;
    }

    return key;
  } catch {
    context.addIssue({
      code: "custom",
      message:
        "SUPABASE_REALTIME_JWT_PRIVATE_KEY must be a valid PEM or JWK EC P-256 private key",
    });
    return z.NEVER;
  }
}

function validateRealtimeConfiguration(
  environment: {
    SUPABASE_URL?: string | undefined;
    SUPABASE_ANON_KEY?: string | undefined;
    SUPABASE_SERVICE_ROLE_KEY?: string | undefined;
    SUPABASE_JWT_SECRET?: string | undefined;
    SUPABASE_REALTIME_JWT_PRIVATE_KEY?: KeyObject | undefined;
    SUPABASE_REALTIME_JWT_KID?: string | undefined;
  },
  context: z.RefinementCtx,
) {
  const hasAnyRealtimeVar =
    environment.SUPABASE_URL !== undefined ||
    environment.SUPABASE_ANON_KEY !== undefined ||
    environment.SUPABASE_SERVICE_ROLE_KEY !== undefined ||
    environment.SUPABASE_JWT_SECRET !== undefined ||
    environment.SUPABASE_REALTIME_JWT_PRIVATE_KEY !== undefined ||
    environment.SUPABASE_REALTIME_JWT_KID !== undefined;

  if (!hasAnyRealtimeVar) {
    return;
  }

  if (environment.SUPABASE_URL === undefined) {
    context.addIssue({
      code: "custom",
      message:
        "SUPABASE_URL is required when Supabase Realtime is configured",
      path: ["SUPABASE_URL"],
    });
  }

  if (environment.SUPABASE_ANON_KEY === undefined) {
    context.addIssue({
      code: "custom",
      message:
        "SUPABASE_ANON_KEY is required when Supabase Realtime is configured",
      path: ["SUPABASE_ANON_KEY"],
    });
  }

  if (environment.SUPABASE_SERVICE_ROLE_KEY === undefined) {
    context.addIssue({
      code: "custom",
      message:
        "SUPABASE_SERVICE_ROLE_KEY is required when Supabase Realtime is configured",
      path: ["SUPABASE_SERVICE_ROLE_KEY"],
    });
  }

  if (
    environment.SUPABASE_REALTIME_JWT_PRIVATE_KEY !== undefined &&
    environment.SUPABASE_REALTIME_JWT_KID === undefined
  ) {
    context.addIssue({
      code: "custom",
      message:
        "SUPABASE_REALTIME_JWT_KID is required when SUPABASE_REALTIME_JWT_PRIVATE_KEY is configured",
      path: ["SUPABASE_REALTIME_JWT_KID"],
    });
  }

  if (
    environment.SUPABASE_REALTIME_JWT_KID !== undefined &&
    environment.SUPABASE_REALTIME_JWT_PRIVATE_KEY === undefined
  ) {
    context.addIssue({
      code: "custom",
      message:
        "SUPABASE_REALTIME_JWT_PRIVATE_KEY is required when SUPABASE_REALTIME_JWT_KID is configured",
      path: ["SUPABASE_REALTIME_JWT_PRIVATE_KEY"],
    });
  }

  if (
    environment.SUPABASE_JWT_SECRET === undefined &&
    environment.SUPABASE_REALTIME_JWT_PRIVATE_KEY === undefined
  ) {
    context.addIssue({
      code: "custom",
      message:
        "SUPABASE_JWT_SECRET or SUPABASE_REALTIME_JWT_PRIVATE_KEY + SUPABASE_REALTIME_JWT_KID is required when Supabase Realtime is configured",
      path: ["SUPABASE_JWT_SECRET"],
    });
  }
}

function parseVapidPublicKey(value: string, context: z.RefinementCtx) {
  const trimmed = value.trim();
  const decoded = decodeBase64UrlWithoutPadding(trimmed);

  if (decoded?.length !== 65 || decoded[0] !== 0x04) {
    context.addIssue({
      code: "custom",
      message:
        "VAPID_PUBLIC_KEY must be an unpadded base64url-encoded 65-byte P-256 public key",
    });
    return z.NEVER;
  }

  return trimmed;
}

function parseVapidPrivateKey(value: string, context: z.RefinementCtx) {
  const trimmed = value.trim();
  const decoded = decodeBase64UrlWithoutPadding(trimmed);

  if (decoded?.length !== 32) {
    context.addIssue({
      code: "custom",
      message:
        "VAPID_PRIVATE_KEY must be an unpadded base64url-encoded 32-byte P-256 private key",
    });
    return z.NEVER;
  }

  return trimmed;
}

function parseVapidSubject(value: string, context: z.RefinementCtx) {
  const trimmed = value.trim();

  try {
    const parsed = new URL(trimmed);

    if (parsed.protocol === "https:") {
      return trimmed;
    }

    if (parsed.protocol === "mailto:") {
      const address = parsed.pathname.trim();
      const [localPart, domainPart] = address.split("@");

      if (
        address.split("@").length === 2 &&
        (localPart?.length ?? 0) > 0 &&
        domainPart?.includes(".") === true
      ) {
        return trimmed;
      }
    }
  } catch {
    // Handled below with a custom validation issue.
  }

  context.addIssue({
    code: "custom",
    message:
      "VAPID_SUBJECT must be a valid mailto: email URI or https: URL",
  });
  return z.NEVER;
}

function decodeBase64UrlWithoutPadding(value: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    return undefined;
  }

  const decoded = Buffer.from(value, "base64url");
  return decoded.toString("base64url") === value ? decoded : undefined;
}

function validateVapidConfiguration(
  environment: {
    VAPID_PUBLIC_KEY?: string | undefined;
    VAPID_PRIVATE_KEY?: string | undefined;
    VAPID_SUBJECT?: string | undefined;
  },
  context: z.RefinementCtx,
) {
  const hasAnyVapidVar =
    environment.VAPID_PUBLIC_KEY !== undefined ||
    environment.VAPID_PRIVATE_KEY !== undefined ||
    environment.VAPID_SUBJECT !== undefined;

  if (!hasAnyVapidVar) {
    return;
  }

  if (environment.VAPID_PUBLIC_KEY === undefined) {
    context.addIssue({
      code: "custom",
      message: "VAPID_PUBLIC_KEY is required when Web Push is configured",
      path: ["VAPID_PUBLIC_KEY"],
    });
  }

  if (environment.VAPID_PRIVATE_KEY === undefined) {
    context.addIssue({
      code: "custom",
      message: "VAPID_PRIVATE_KEY is required when Web Push is configured",
      path: ["VAPID_PRIVATE_KEY"],
    });
  }

  if (environment.VAPID_SUBJECT === undefined) {
    context.addIssue({
      code: "custom",
      message: "VAPID_SUBJECT is required when Web Push is configured",
      path: ["VAPID_SUBJECT"],
    });
  }
}
