import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

describe("question-generation repository query shapes", () => {
  it("bounds public context and serializes persistence behind the owned-profile lock", async () => {
    const source = await readFile(
      resolve("app/features/question-generation/question-generation.repository.server.ts"),
      "utf8",
    );

    expect(source).toContain(".limit(20)");
    expect(source).toContain(".for(\"update\")");
    expect(source).toContain("database.transaction");
    expect(source).toContain("new QuestionGenerationError(\"duplicate\")");
    expect(source).toContain("threads.ownerProfileId, profileId");
    expect(source).toContain("question: threadItems.displayQuestionText");
    expect(source).toContain("left(${threadItems.answerText}, 1000)");
    expect(source).toContain("findSettingsSummary");
    expect(source).toContain("geminiKeyCiphertext} is not null");
    expect(source).toContain("isNotNull(threadItems.displayQuestionText)");
    expect(source).toContain("previousMaterial.ciphertext");
    expect(source).toContain(".returning({ ownerUserId");
  });
});
