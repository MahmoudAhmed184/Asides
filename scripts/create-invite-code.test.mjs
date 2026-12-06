import { describe, expect, it } from "vitest";

import {
  createInviteCode,
  DEVELOPMENT_AUTH_SECRET,
  generateInviteCode,
  getInviteCodeHash,
  getServerAuthSecret,
} from "./create-invite-code.mjs";

describe("getServerAuthSecret", () => {
  it("falls back to the development secret outside production", () => {
    expect(getServerAuthSecret({ NODE_ENV: "development" })).toBe(
      DEVELOPMENT_AUTH_SECRET,
    );
  });

  it("forbids the development secret fallback in production", () => {
    expect(() =>
      getServerAuthSecret({ NODE_ENV: "production" }),
    ).toThrow("BETTER_AUTH_SECRET must be set to a non-default secret in production.");

    expect(() =>
      getServerAuthSecret({
        NODE_ENV: "production",
        BETTER_AUTH_SECRET: DEVELOPMENT_AUTH_SECRET,
      }),
    ).toThrow("BETTER_AUTH_SECRET must be set to a non-default secret in production.");
  });

  it("uses the configured secret in production", () => {
    const secret = "x".repeat(32);

    expect(
      getServerAuthSecret({
        NODE_ENV: "production",
        BETTER_AUTH_SECRET: secret,
      }),
    ).toBe(secret);
  });
});

describe("createInviteCode", () => {
  it("generates uppercase alphanumeric ASIDES invite codes", () => {
    for (let index = 0; index < 20; index++) {
      expect(generateInviteCode()).toMatch(/^ASIDES-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    }
  });

  it("hashes and inserts the generated invite code", async () => {
    const queries = [];
    const pool = {
      query(sql, values) {
        queries.push({ sql: sql.replace(/\s+/g, " ").trim(), values });
        return Promise.resolve({ rows: [], rowCount: 1 });
      },
    };
    const secret = "test-invite-secret";

    const created = await createInviteCode({ pool, secret });

    expect(created.id).toMatch(/^cli_[0-9a-f]{12}$/);
    expect(created.code).toMatch(/^ASIDES-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(queries).toHaveLength(1);
    expect(queries[0].sql).toContain("insert into invite_codes");
    expect(queries[0].values).toEqual([
      created.id,
      getInviteCodeHash(created.code, secret),
    ]);
  });
});
