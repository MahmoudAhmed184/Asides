import { describe, expect, it } from "vitest";

import type { CompletedProfileSessionSummary } from "~/features/auth/services/auth.service.server";
import {
  getQuestionGenerationCredential,
  loadQuestionGenerationSettings,
  submitQuestionGenerationSettings,
} from "~/features/question-generation/question-generation-settings.service.server";
import { QuestionGenerationCredentialError } from "~/features/question-generation/question-generation.crypto.server";
import type {
  QuestionGenerationSettingsRepository,
  StoredQuestionGenerationSettings,
} from "~/features/question-generation/question-generation.repository.server";

const now = new Date("2026-08-05T12:00:00.000Z");

describe("question generation settings", () => {
  it("validates a key before atomically storing encrypted material", async () => {
    const stores = createRepository();
    const validationInputs: unknown[] = [];
    const result = await submitQuestionGenerationSettings({
      formData: createFormData({
        intent: "connect",
        geminiApiKey: "test-key-not-to-store",
        modelPreference: "gemini-3.5-flash-lite",
      }),
      encryptCredential: () => credentialMaterial,
      now,
      repository: stores.repository,
      rateLimiter: allowRateLimit,
      session,
      validateCredential: (input) => {
        validationInputs.push(input);
        return Promise.resolve({ status: "validated" } as const);
      },
    });

    expect(validationInputs).toEqual([
      { apiKey: "test-key-not-to-store", model: "gemini-3.5-flash-lite" },
    ]);
    expect(result.status).toBe("credential_connected");
    expect(stores.savedCredentials).toHaveLength(1);
    expect(stores.savedCredentials[0]).toMatchObject({
      action: "credential_connected",
      material: credentialMaterial,
      ownerUserId: session.user.id,
    });
    expect(JSON.stringify(result)).not.toContain("test-key-not-to-store");
    expect(JSON.stringify(await loadQuestionGenerationSettings({ repository: stores.repository, session }))).not.toContain(
      credentialMaterial.ciphertext,
    );
  });

  it("does not replace an existing credential when validation fails", async () => {
    const stores = createRepository({ settings: connectedSettings });
    const result = await submitQuestionGenerationSettings({
      formData: createFormData({
        intent: "connect",
        geminiApiKey: "test-key-not-to-store",
        modelPreference: "auto",
      }),
      encryptCredential: () => credentialMaterial,
      now,
      repository: stores.repository,
      rateLimiter: allowRateLimit,
      session,
      validateCredential: () =>
        Promise.resolve({ status: "failed", reason: "invalid_credential" } as const),
    });

    expect(result).toMatchObject({ status: "credential_invalid" });
    expect(stores.savedCredentials).toEqual([]);
    expect(stores.events).toEqual([
      { action: "credential_replaced", outcome: "failure" },
    ]);
  });

  it.each([
    ["permission_or_billing", "provider_permission"],
    ["quota", "provider_quota"],
    ["model_unavailable", "provider_model_unavailable"],
    ["timeout", "provider_unavailable"],
    ["unavailable", "provider_unavailable"],
  ] as const)("preserves actionable provider failure %s", async (reason, status) => {
    const stores = createRepository();
    const result = await submitQuestionGenerationSettings({
      formData: createFormData({
        intent: "connect",
        geminiApiKey: "test-key-not-to-store",
        modelPreference: "auto",
      }),
      repository: stores.repository,
      rateLimiter: allowRateLimit,
      session,
      validateCredential: () => Promise.resolve({ status: "failed", reason }),
    });

    expect(result.status).toBe(status);
    expect(JSON.stringify(result)).not.toMatch(/provider detail|response body|test-key/iu);
    expect(stores.savedCredentials).toEqual([]);
  });

  it("falls back to the Auto fallback model only when model_unavailable occurs for auto preference", async () => {
    const stores = createRepository();
    const modelsChecked: string[] = [];
    const result = await submitQuestionGenerationSettings({
      formData: createFormData({
        intent: "connect",
        geminiApiKey: "test-key-not-to-store",
        modelPreference: "auto",
      }),
      encryptCredential: () => credentialMaterial,
      now,
      repository: stores.repository,
      rateLimiter: allowRateLimit,
      session,
      validateCredential: ({ model }) => {
        modelsChecked.push(model);
        if (modelsChecked.length === 1) {
          return Promise.resolve({ status: "failed", reason: "model_unavailable" } as const);
        }
        return Promise.resolve({ status: "validated" } as const);
      },
    });

    expect(modelsChecked).toEqual(["gemini-3.8-flash", "gemini-3.6-flash"]);
    expect(result.status).toBe("credential_connected");
    expect(stores.savedCredentials).toHaveLength(1);
  });

  it("does not fall back during explicit model validation", async () => {
    for (const explicitModel of ["gemini-4-hydrogen", "gemini-3.8-flash"] as const) {
      const stores = createRepository();
      const modelsChecked: string[] = [];
      const result = await submitQuestionGenerationSettings({
        formData: createFormData({
          intent: "connect",
          geminiApiKey: "test-key-not-to-store",
          modelPreference: explicitModel,
        }),
        repository: stores.repository,
        rateLimiter: allowRateLimit,
        session,
        validateCredential: ({ model }) => {
          modelsChecked.push(model);
          return Promise.resolve({ status: "failed", reason: "model_unavailable" } as const);
        },
      });

      expect(modelsChecked).toEqual([explicitModel]);
      expect(result.status).toBe("provider_model_unavailable");
    }
  });

  it("saves Gemini 4 Hydrogen as an explicit model preference", async () => {
    const stores = createRepository();
    const result = await submitQuestionGenerationSettings({
      formData: createFormData({
        intent: "save_preferences",
        modelPreference: "gemini-4-hydrogen",
        questionInterests: "Design",
      }),
      now,
      repository: stores.repository,
      rateLimiter: allowRateLimit,
      session,
    });

    expect(result).toMatchObject({
      status: "preferences_saved",
      values: { modelPreference: "gemini-4-hydrogen" },
    });
    expect(stores.preferences[0]?.modelPreference).toBe("gemini-4-hydrogen");
  });

  it("returns a safe configuration error when credential encryption is unavailable", async () => {
    const stores = createRepository();
    const result = await submitQuestionGenerationSettings({
      formData: createFormData({
        intent: "connect",
        geminiApiKey: "test-key-not-to-store",
        modelPreference: "auto",
      }),
      encryptCredential: () => {
        throw new QuestionGenerationCredentialError();
      },
      now,
      repository: stores.repository,
      rateLimiter: allowRateLimit,
      session,
      validateCredential: () => Promise.resolve({ status: "validated" }),
    });

    expect(result).toMatchObject({
      status: "configuration_unavailable",
      formError:
        "Asides cannot encrypt Gemini credentials right now. Contact the site operator.",
    });
    expect(JSON.stringify(result)).not.toContain("test-key-not-to-store");
    expect(stores.savedCredentials).toEqual([]);
    expect(stores.events).toEqual([
      { action: "credential_connected", outcome: "failure" },
    ]);
  });

  it("uses a separate conservative rate limit before validation", async () => {
    const stores = createRepository();
    let validated = false;
    const result = await submitQuestionGenerationSettings({
      formData: createFormData({
        intent: "connect",
        geminiApiKey: "test-key-not-to-store",
        modelPreference: "auto",
      }),
      encryptCredential: () => credentialMaterial,
      now,
      rateLimiter: () => Promise.resolve({ allowed: false, retryAfterSeconds: 30 }),
      repository: stores.repository,
      session,
      validateCredential: () => {
        validated = true;
        return Promise.resolve({ status: "validated" } as const);
      },
    });

    expect(result).toMatchObject({ status: "rate_limited", retryAfterSeconds: 30 });
    expect(validated).toBe(false);
  });

  it("saves validated private preferences and disclosure acknowledgement", async () => {
    const stores = createRepository();
    const preferences = await submitQuestionGenerationSettings({
      formData: createFormData({
        intent: "save_preferences",
        modelPreference: "auto",
        questionInterests: "Books\nSoftware engineering",
      }),
      now,
      repository: stores.repository,
      rateLimiter: allowRateLimit,
      session,
    });
    const disclosure = await submitQuestionGenerationSettings({
      formData: createFormData({
        intent: "acknowledge_disclosure",
        acknowledgeDisclosure: "true",
      }),
      now,
      repository: stores.repository,
      session,
    });

    expect(preferences.status).toBe("preferences_saved");
    expect(disclosure.status).toBe("disclosure_acknowledged");
    expect(stores.preferences[0]?.questionInterests).toEqual([
      "Books",
      "Software engineering",
    ]);
    expect(stores.disclosures).toEqual([
      { disclosureVersion: 1, now, ownerUserId: session.user.id },
    ]);
  });

  it("hard-clears every credential field on disconnect", async () => {
    const stores = createRepository({ settings: connectedSettings });

    const result = await submitQuestionGenerationSettings({
      formData: createFormData({ intent: "disconnect" }),
      now,
      repository: stores.repository,
      session,
    });

    expect(result.status).toBe("credential_disconnected");
    expect(stores.clearCalls).toEqual([{ ownerUserId: "user_1", profileId: "profile_1", now }]);
  });

  it("allows a suspended owner to delete credential material", async () => {
    const stores = createRepository({ settings: connectedSettings });

    const result = await submitQuestionGenerationSettings({
      formData: createFormData({ intent: "disconnect" }),
      now,
      repository: stores.repository,
      session: { ...session, suspensionStatus: "active" },
    });

    expect(result.status).toBe("credential_disconnected");
    expect(stores.clearCalls).toHaveLength(1);
  });

  it("preserves invalid interest tags for correction", async () => {
    const stores = createRepository();
    const result = await submitQuestionGenerationSettings({
      formData: createFormData({
        intent: "save_preferences",
        modelPreference: "auto",
        questionInterests: "Books\nbooks",
      }),
      now,
      repository: stores.repository,
      session,
    });

    expect(result).toMatchObject({
      status: "invalid",
      values: { questionInterests: ["Books", "books"] },
    });
  });

  it("lazily saves rotated credential material after a successful read", async () => {
    const stores = createRepository({ settings: connectedSettings });
    const credential = await getQuestionGenerationCredential({
      decryptCredential: () => ({
        credential: "server-only-test-key",
        rotatedMaterial: credentialMaterial,
      }),
      now,
      ownerUserId: session.user.id,
      repository: stores.repository,
    });

    expect(credential).toBe("server-only-test-key");
    expect(stores.rotations).toEqual([{
      ownerUserId: "user_1",
      material: credentialMaterial,
      previousMaterial: {
        ciphertext: "existing-ciphertext",
        nonce: "existing-nonce",
        authTag: "existing-tag",
        keyVersion: 1,
      },
      now,
    }]);
  });

  it("does not retry a stale rotation after a concurrent replacement", async () => {
    const stores = createRepository({
      settings: connectedSettings,
      rotationResult: false,
    });
    const credential = await getQuestionGenerationCredential({
      decryptCredential: () => ({
        credential: "server-only-test-key",
        rotatedMaterial: credentialMaterial,
      }),
      now,
      ownerUserId: session.user.id,
      repository: stores.repository,
    });

    expect(credential).toBe("server-only-test-key");
    expect(stores.rotations).toHaveLength(1);
  });

  it("loads settings view data via findSettingsSummary without fetching encrypted fields", async () => {
    const stores = createRepository({ settings: connectedSettings });

    const viewData = await loadQuestionGenerationSettings({
      repository: stores.repository,
      session,
    });

    expect(viewData).toEqual({
      connected: true,
      disclosureAcknowledged: false,
      disclosureVersion: 1,
      modelPreference: "auto",
      questionInterests: [],
    });
    expect(stores.counters.findSettingsSummary).toBe(1);
    expect(stores.counters.findSettings).toBe(0);
  });

  it("reuses preloaded settings in getQuestionGenerationCredential without querying findSettings again", async () => {
    const stores = createRepository({ settings: connectedSettings });

    const credential = await getQuestionGenerationCredential({
      decryptCredential: () => ({
        credential: "server-only-test-key",
        rotatedMaterial: undefined,
      }),
      now,
      ownerUserId: session.user.id,
      repository: stores.repository,
      settings: connectedSettings,
    });

    expect(credential).toBe("server-only-test-key");
    expect(stores.counters.findSettings).toBe(0);
  });
});

function createRepository({
  rotationResult = true,
  settings,
}: {
  rotationResult?: boolean;
  settings?: StoredQuestionGenerationSettings | undefined;
} = {}) {
  const savedCredentials: Parameters<
    QuestionGenerationSettingsRepository["saveValidatedCredential"]
  >[0][] = [];
  const preferences: Parameters<
    QuestionGenerationSettingsRepository["savePreferences"]
  >[0][] = [];
  const disclosures: Parameters<
    QuestionGenerationSettingsRepository["saveDisclosureAcknowledgement"]
  >[0][] = [];
  const clearCalls: Parameters<QuestionGenerationSettingsRepository["clearCredential"]>[0][] = [];
  const events: { action: string; outcome: string }[] = [];
  const rotations: Parameters<
    QuestionGenerationSettingsRepository["replaceCredentialMaterial"]
  >[0][] = [];

  const counters = {
    findSettings: 0,
    findSettingsSummary: 0,
  };

  const repository = {
    findSettings: () => {
      counters.findSettings += 1;
      return Promise.resolve(settings);
    },
    findSettingsSummary: () => {
      counters.findSettingsSummary += 1;
      if (settings === undefined) {
        return Promise.resolve(undefined);
      }

      return Promise.resolve({
        connected:
          settings.geminiKeyCiphertext !== null &&
          settings.geminiKeyNonce !== null &&
          settings.geminiKeyAuthTag !== null &&
          settings.geminiKeyVersion !== null,
        disclosureAcknowledged:
          settings.dataDisclosureVersion === 1 &&
          settings.dataDisclosureAcceptedAt !== null,
        modelPreference: settings.modelPreference,
        questionInterests: settings.questionInterests,
      });
    },
    savePreferences: (input) => {
      preferences.push(input);
      return Promise.resolve();
    },
    saveValidatedCredential: (input) => {
      savedCredentials.push(input);
      return Promise.resolve();
    },
    clearCredential: (input) => {
      clearCalls.push(input);
      return Promise.resolve();
    },
    saveDisclosureAcknowledgement: (input) => {
      disclosures.push(input);
      return Promise.resolve();
    },
    replaceCredentialMaterial: (input) => {
      rotations.push(input);
      return Promise.resolve(rotationResult);
    },
    recordSecurityEvent: ({ action, outcome }) => {
      events.push({ action, outcome });
      return Promise.resolve();
    },
  } satisfies QuestionGenerationSettingsRepository;

  return {
    repository,
    savedCredentials,
    preferences,
    disclosures,
    clearCalls,
    events,
    rotations,
    counters,
  };
}

function createFormData(values: Record<string, string>) {
  const formData = new FormData();

  for (const [key, value] of Object.entries(values)) {
    formData.set(key, value);
  }

  return formData;
}

const allowRateLimit = () => Promise.resolve({ allowed: true } as const);

const credentialMaterial = {
  ciphertext: "ciphertext",
  nonce: "nonce",
  authTag: "auth-tag",
  keyVersion: 1,
};

const connectedSettings = {
  ownerUserId: "user_1",
  geminiKeyCiphertext: "existing-ciphertext",
  geminiKeyNonce: "existing-nonce",
  geminiKeyAuthTag: "existing-tag",
  geminiKeyVersion: 1,
  modelPreference: "auto",
  questionInterests: [],
  credentialValidatedAt: now,
  dataDisclosureVersion: null,
  dataDisclosureAcceptedAt: null,
} satisfies StoredQuestionGenerationSettings;

const session = {
  status: "authenticated",
  profileStatus: "complete",
  suspensionStatus: "none",
  user: {
    id: "user_1",
    email: "person@example.test",
    name: "Person",
    image: undefined,
  },
  profile: {
    id: "profile_1",
    username: "person",
    displayName: "Person",
    avatarUrl: null,
  },
} satisfies CompletedProfileSessionSummary;
