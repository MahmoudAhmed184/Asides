import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

describe("question-generation migration", () => {
  it("keeps generation tables server-only and removes question provenance", async () => {
    const setupMigration = await readFile(
      resolve("drizzle/0018_premium_nekra.sql"),
      "utf8",
    );
    const cleanupMigration = await readFile(
      resolve("drizzle/0021_remove-question-generation-provenance.sql"),
      "utf8",
    );

    expect(setupMigration).toContain(
      "ALTER TABLE public.question_generation_batches ENABLE ROW LEVEL SECURITY",
    );
    expect(setupMigration).toContain(
      "ALTER TABLE public.question_generation_settings ENABLE ROW LEVEL SECURITY",
    );
    expect(setupMigration).toContain(
      "REVOKE ALL PRIVILEGES ON TABLE public.question_generation_batches FROM anon, authenticated",
    );
    expect(setupMigration).toContain(
      "REVOKE ALL PRIVILEGES ON TABLE public.question_generation_settings FROM anon, authenticated",
    );
    expect(cleanupMigration).toContain(
      'ALTER TABLE "questions" DROP COLUMN "source"',
    );
    expect(cleanupMigration).toContain(
      'ALTER TABLE "questions" DROP COLUMN "generation_batch_id"',
    );
    expect(cleanupMigration).toContain(
      'CONSTRAINT "questions_safety_metadata_pair_check" CHECK',
    );
    expect(cleanupMigration).toContain('DROP TYPE "public"."question_source"');
  });

  it("upgrades model preference enum to gemini-3.8-flash while keeping historical model_used values", async () => {
    const upgradeMigration = await readFile(
      resolve("drizzle/0022_upgrade-gemini-3-8-flash.sql"),
      "utf8",
    );
    const journal = JSON.parse(
      await readFile(resolve("drizzle/meta/_journal.json"), "utf8"),
    );

    expect(upgradeMigration).toContain(
      `UPDATE "question_generation_settings" SET "model_preference" = 'gemini-3.8-flash' WHERE "model_preference" = 'gemini-3.6-flash'`,
    );
    expect(upgradeMigration).toContain(
      `CREATE TYPE "public"."question_generation_model_preference" AS ENUM('auto', 'gemini-3.8-flash', 'gemini-3.5-flash-lite')`,
    );
    expect(upgradeMigration).toContain(
      `CHECK ("question_generation_batches"."model_used" in ('gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'))`,
    );
    expect(
      journal.entries.some(
        (entry) => entry.tag === "0022_upgrade-gemini-3-8-flash",
      ),
    ).toBe(true);
  });

  it("adds gemini-4-hydrogen to model preference enum and batch model_used check", async () => {
    const addHydrogenMigration = await readFile(
      resolve("drizzle/0023_add-gemini-4-hydrogen.sql"),
      "utf8",
    );
    const journal = JSON.parse(
      await readFile(resolve("drizzle/meta/_journal.json"), "utf8"),
    );

    expect(addHydrogenMigration).toContain(
      `ALTER TYPE "public"."question_generation_model_preference" ADD VALUE 'gemini-4-hydrogen' BEFORE 'gemini-3.8-flash'`,
    );
    expect(addHydrogenMigration).toContain(
      `CHECK ("question_generation_batches"."model_used" in ('gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'))`,
    );
    expect(
      journal.entries.some(
        (entry) => entry.tag === "0023_add-gemini-4-hydrogen",
      ),
    ).toBe(true);
  });
});
