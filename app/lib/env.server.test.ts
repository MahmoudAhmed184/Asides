import { describe, expect, it } from "vitest";

import { DEVELOPMENT_AUTH_SECRET, parseServerEnv } from "~/lib/env.server";

describe("parseServerEnv", () => {
  it("provides local development defaults without secrets", () => {
    const environment = parseServerEnv({});

    expect(environment.APP_NAME).toBe("Askora");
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

  it("requires production auth providers and email delivery", () => {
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
      RESEND_API_KEY: "resend",
      AUTH_EMAIL_FROM: "Askora <auth@example.com>",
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
});
