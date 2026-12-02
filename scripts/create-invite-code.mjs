import "dotenv/config";

import { createHmac, randomBytes, randomInt } from "node:crypto";
import { pathToFileURL } from "node:url";

import pg from "pg";

const { Pool } = pg;

export const DEVELOPMENT_AUTH_SECRET =
  "development-only-better-auth-secret-change-before-production";

const INVITE_CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

export function getServerAuthSecret(environment = process.env) {
  const configuredSecret =
    environment.BETTER_AUTH_SECRET === ""
      ? undefined
      : environment.BETTER_AUTH_SECRET;

  if (
    environment.NODE_ENV === "production" &&
    (configuredSecret === undefined ||
      configuredSecret === DEVELOPMENT_AUTH_SECRET)
  ) {
    throw new Error(
      "BETTER_AUTH_SECRET must be set to a non-default secret in production.",
    );
  }

  return configuredSecret ?? DEVELOPMENT_AUTH_SECRET;
}

export function getInviteCodeHash(
  inviteCode,
  secret = getServerAuthSecret(),
) {
  return createHmac("sha256", secret)
    .update("invite-code")
    .update("\0")
    .update(inviteCode)
    .digest("hex");
}

// Generate a random code: ASKORA-XXXX-XXXX where X is uppercase alphanumeric
export function generateInviteCode() {
  let part1 = "";
  let part2 = "";

  for (let i = 0; i < 4; i++) {
    part1 += INVITE_CODE_ALPHABET[randomInt(0, INVITE_CODE_ALPHABET.length)];
    part2 += INVITE_CODE_ALPHABET[randomInt(0, INVITE_CODE_ALPHABET.length)];
  }

  return `ASKORA-${part1}-${part2}`;
}

export async function createInviteCode({
  pool,
  secret = getServerAuthSecret(),
}) {
  const code = generateInviteCode();
  const hash = getInviteCodeHash(code, secret);
  const id = `cli_${randomBytes(6).toString("hex")}`;

  await pool.query(
    `
      insert into invite_codes (id, code_hash, created_at)
      values ($1, $2, now())
    `,
    [id, hash],
  );

  return { id, code };
}

async function main() {
  const databaseUrl = process.env.DIRECT_DATABASE_URL ?? process.env.DATABASE_URL;

  if (databaseUrl === undefined || databaseUrl.length === 0) {
    throw new Error("DIRECT_DATABASE_URL or DATABASE_URL is required.");
  }

  const secret = getServerAuthSecret();
  const pool = new Pool({ connectionString: databaseUrl });

  try {
    const { code } = await createInviteCode({ pool, secret });

    console.log("\n========================================");
    console.log("SUCCESS: Created a new active invite code!");
    console.log("Invite Code:", code);
    console.log("========================================\n");
  } finally {
    await pool.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error("Failed to generate or save invite code:", error);
    process.exitCode = 1;
  });
}
