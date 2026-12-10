import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { generateVAPIDKeys } from "web-push";

import {
  DEVELOPMENT_AUTH_SECRET,
  isSupabaseRealtimeConfigured,
  isWebPushConfigured,
  parseServerEnv,
} from "~/lib/env.server";

describe("parseServerEnv", () => {
  it("provides local development defaults without secrets", () => {
    const environment = parseServerEnv({});

    expect(environment.APP_NAME).toBe("Asides");
    expect(environment.APP_URL).toBe("http://localhost:5173");
    expect(environment.PUBLIC_BETA_NOINDEX).toBe(true);
    expect(environment.BETTER_AUTH_URL).toBe("http://localhost:5173");
  });

  it("parses false boolean strings", () => {
    const environment = parseServerEnv({
      PUBLIC_BETA_NOINDEX: "false",
    });

    expect(environment.PUBLIC_BETA_NOINDEX).toBe(false);
  });

  it("deduplicates trusted origins with the app and auth URLs", () => {
    const environment = parseServerEnv({
      APP_URL: "https://app.example.com",
      BETTER_AUTH_URL: "https://auth.example.com",
      TRUSTED_ORIGINS:
        "https://app.example.com,https://preview.example.com",
    });

    expect(environment.TRUSTED_ORIGINS).toEqual([
      "https://app.example.com",
      "https://auth.example.com",
      "https://preview.example.com",
    ]);
  });

  it("requires runtime database and auth secret in production", () => {
    expect(() =>
      parseServerEnv({
        NODE_ENV: "production",
      }),
    ).toThrow(/DATABASE_URL/);
  });

  it("requires production Google auth configuration", () => {
    expect(() =>
      parseServerEnv({
        NODE_ENV: "production",
        DATABASE_URL: "postgres://user:password@example.com:5432/app",
        BETTER_AUTH_SECRET: "x".repeat(32),
      }),
    ).toThrow(/GOOGLE_CLIENT_ID/);
  });

  it("parses a versioned question-generation encryption keyring", () => {
    const key = Buffer.alloc(32, 7).toString("base64");
    const environment = parseServerEnv({
      QUESTION_GENERATION_ACTIVE_ENCRYPTION_KEY_VERSION: "3",
      QUESTION_GENERATION_ENCRYPTION_KEYS: JSON.stringify({ 3: key }),
    });

    expect(environment.QUESTION_GENERATION_ACTIVE_ENCRYPTION_KEY_VERSION).toBe(3);
    expect(
      environment.QUESTION_GENERATION_ENCRYPTION_KEYS?.get(3)?.equals(
        Buffer.alloc(32, 7),
      ),
    ).toBe(true);
  });

  it("rejects incomplete or invalid question-generation encryption configuration", () => {
    expect(() =>
      parseServerEnv({
        QUESTION_GENERATION_ACTIVE_ENCRYPTION_KEY_VERSION: "1",
      }),
    ).toThrow(/QUESTION_GENERATION_ENCRYPTION_KEYS/);

    expect(() =>
      parseServerEnv({
        QUESTION_GENERATION_ACTIVE_ENCRYPTION_KEY_VERSION: "1",
        QUESTION_GENERATION_ENCRYPTION_KEYS: JSON.stringify({ 2: "invalid" }),
      }),
    ).toThrow(/QUESTION_GENERATION_ENCRYPTION_KEYS/);
  });

  it("rejects non-canonical aliases and out-of-range encryption versions", () => {
    const key = Buffer.alloc(32, 7).toString("base64");

    for (const version of ["01", "1e0", "0", "2147483648"]) {
      expect(() =>
        parseServerEnv({
          QUESTION_GENERATION_ACTIVE_ENCRYPTION_KEY_VERSION: "1",
          QUESTION_GENERATION_ENCRYPTION_KEYS: JSON.stringify({ [version]: key }),
        }),
      ).toThrow(/QUESTION_GENERATION_ENCRYPTION_KEYS/);
    }
  });

  it("keeps production available when question-generation encryption is unconfigured", () => {
    const environment = parseServerEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgres://user:password@example.com:5432/app",
      BETTER_AUTH_SECRET: "x".repeat(32),
      GOOGLE_CLIENT_ID: "client",
      GOOGLE_CLIENT_SECRET: "secret",
      CRON_SECRET: "x".repeat(32),
    });

    expect(environment.QUESTION_GENERATION_ENCRYPTION_KEYS).toBeUndefined();
    expect(
      environment.QUESTION_GENERATION_ACTIVE_ENCRYPTION_KEY_VERSION,
    ).toBeUndefined();
  });

  it("skips production-only requirements on Vercel preview", () => {
    const environment = parseServerEnv({
      NODE_ENV: "production",
      VERCEL_ENV: "preview",
      APP_URL: "https://preview.example.com",
    });

    expect(environment.NODE_ENV).toBe("production");
    expect(environment.VERCEL_ENV).toBe("preview");
    expect(environment.DATABASE_URL).toBeUndefined();
  });

  it("requires a non-default BETTER_AUTH_SECRET on database-backed Vercel previews", () => {
    expect(() =>
      parseServerEnv({
        NODE_ENV: "production",
        VERCEL_ENV: "preview",
        APP_URL: "https://preview.example.com",
        DATABASE_URL: "postgres://user:password@example.com:5432/app",
      }),
    ).toThrow(/BETTER_AUTH_SECRET/);

    expect(() =>
      parseServerEnv({
        NODE_ENV: "production",
        VERCEL_ENV: "preview",
        APP_URL: "https://preview.example.com",
        DATABASE_URL: "postgres://user:password@example.com:5432/app",
        BETTER_AUTH_SECRET: DEVELOPMENT_AUTH_SECRET,
      }),
    ).toThrow(/BETTER_AUTH_SECRET/);

    const environment = parseServerEnv({
      NODE_ENV: "production",
      VERCEL_ENV: "preview",
      APP_URL: "https://preview.example.com",
      DATABASE_URL: "postgres://user:password@example.com:5432/app",
      BETTER_AUTH_SECRET: "x".repeat(32),
    });

    expect(environment.BETTER_AUTH_SECRET).toBe("x".repeat(32));
  });

  it("parses optional Supabase Realtime HS256 and ES256 configurations cleanly", () => {
    const emptyEnvironment = parseServerEnv({});
    expect(isSupabaseRealtimeConfigured(emptyEnvironment)).toBe(false);

    const hsEnvironment = parseServerEnv({
      SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_ANON_KEY: "anon_key",
      SUPABASE_SERVICE_ROLE_KEY: "service_role_key",
      SUPABASE_JWT_SECRET: "jwt_secret_value",
    });
    expect(isSupabaseRealtimeConfigured(hsEnvironment)).toBe(true);

    const { privateKey } = generateKeyPairSync("ec", {
      namedCurve: "prime256v1",
    });
    const pemWithEscapedNewlines = privateKey
      .export({ type: "pkcs8", format: "pem" })
      .replaceAll("\n", "\\n");
    const esEnvironment = parseServerEnv({
      SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_ANON_KEY: "anon_key",
      SUPABASE_SERVICE_ROLE_KEY: "service_role_key",
      SUPABASE_REALTIME_JWT_PRIVATE_KEY: pemWithEscapedNewlines,
      SUPABASE_REALTIME_JWT_KID: "kid-1",
    });
    expect(isSupabaseRealtimeConfigured(esEnvironment)).toBe(true);
    expect(esEnvironment.SUPABASE_REALTIME_JWT_PRIVATE_KEY?.asymmetricKeyType).toBe(
      "ec",
    );

    const jwkEnvironment = parseServerEnv({
      SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_ANON_KEY: "anon_key",
      SUPABASE_SERVICE_ROLE_KEY: "service_role_key",
      SUPABASE_REALTIME_JWT_PRIVATE_KEY: JSON.stringify(
        privateKey.export({ format: "jwk" }),
      ),
      SUPABASE_REALTIME_JWT_KID: "kid-2",
    });
    expect(isSupabaseRealtimeConfigured(jwkEnvironment)).toBe(true);
  });

  it("rejects partial or invalid Supabase Realtime configuration", () => {
    expect(() =>
      parseServerEnv({
        SUPABASE_URL: "https://project.supabase.co",
      }),
    ).toThrow(/SUPABASE_ANON_KEY/);

    const { privateKey } = generateKeyPairSync("ec", {
      namedCurve: "prime256v1",
    });
    expect(() =>
      parseServerEnv({
        SUPABASE_URL: "https://project.supabase.co",
        SUPABASE_ANON_KEY: "anon_key",
        SUPABASE_SERVICE_ROLE_KEY: "service_role_key",
        SUPABASE_REALTIME_JWT_PRIVATE_KEY: privateKey.export({
          type: "pkcs8",
          format: "pem",
        }),
      }),
    ).toThrow(/SUPABASE_REALTIME_JWT_KID/);

    expect(() =>
      parseServerEnv({
        SUPABASE_URL: "https://project.supabase.co",
        SUPABASE_ANON_KEY: "anon_key",
        SUPABASE_SERVICE_ROLE_KEY: "service_role_key",
        SUPABASE_REALTIME_JWT_PRIVATE_KEY: "not-a-valid-key",
        SUPABASE_REALTIME_JWT_KID: "kid-1",
      }),
    ).toThrow(/SUPABASE_REALTIME_JWT_PRIVATE_KEY/);
  });

  it("parses optional VAPID Web Push configuration cleanly", () => {
    const emptyEnvironment = parseServerEnv({});
    expect(isWebPushConfigured(emptyEnvironment)).toBe(false);

    const vapidKeys = generateVAPIDKeys();
    const mailtoEnv = parseServerEnv({
      VAPID_PUBLIC_KEY: vapidKeys.publicKey,
      VAPID_PRIVATE_KEY: vapidKeys.privateKey,
      VAPID_SUBJECT: "mailto:notifications@asides.example",
    });
    expect(isWebPushConfigured(mailtoEnv)).toBe(true);
    expect(mailtoEnv.VAPID_PUBLIC_KEY).toBe(vapidKeys.publicKey);
    expect(mailtoEnv.VAPID_PRIVATE_KEY).toBe(vapidKeys.privateKey);

    const httpsEnv = parseServerEnv({
      VAPID_PUBLIC_KEY: vapidKeys.publicKey,
      VAPID_PRIVATE_KEY: vapidKeys.privateKey,
      VAPID_SUBJECT: "https://asides.example",
    });
    expect(isWebPushConfigured(httpsEnv)).toBe(true);
  });

  it("rejects partial or invalid VAPID Web Push configuration", () => {
    const vapidKeys = generateVAPIDKeys();

    expect(() =>
      parseServerEnv({
        VAPID_PUBLIC_KEY: vapidKeys.publicKey,
      }),
    ).toThrow(/VAPID_PRIVATE_KEY/);

    expect(() =>
      parseServerEnv({
        VAPID_PUBLIC_KEY: "not-a-vapid-key",
        VAPID_PRIVATE_KEY: vapidKeys.privateKey,
        VAPID_SUBJECT: "mailto:notifications@asides.example",
      }),
    ).toThrow(/VAPID_PUBLIC_KEY/);

    expect(() =>
      parseServerEnv({
        VAPID_PUBLIC_KEY: vapidKeys.publicKey,
        VAPID_PRIVATE_KEY: "short",
        VAPID_SUBJECT: "mailto:notifications@asides.example",
      }),
    ).toThrow(/VAPID_PRIVATE_KEY/);

    expect(() =>
      parseServerEnv({
        VAPID_PUBLIC_KEY: vapidKeys.publicKey,
        VAPID_PRIVATE_KEY: vapidKeys.privateKey,
        VAPID_SUBJECT: "http://asides.example",
      }),
    ).toThrow(/VAPID_SUBJECT/);
  });
});
