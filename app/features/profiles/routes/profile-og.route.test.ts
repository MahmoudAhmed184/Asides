import { afterEach, describe, expect, it, vi } from "vitest";

import { loader } from "~/features/profiles/routes/profile-og.route";
import type * as ProfileQueriesModule from "~/features/profiles/queries/profile.queries.server";
import {
  createProfileOgVersion,
  resolvePublicProfile,
  type PublicProfile,
} from "~/features/profiles/queries/profile.queries.server";
import { getPublicAppConfig } from "~/lib/config.server";

vi.mock("~/features/profiles/queries/profile.queries.server", async () => {
  const actual = await vi.importActual<typeof ProfileQueriesModule>(
    "~/features/profiles/queries/profile.queries.server",
  );

  return {
    ...actual,
    resolvePublicProfile: vi.fn(),
  };
});

vi.mock("~/lib/config.server", () => ({
  getPublicAppConfig: vi.fn(() => ({
    appName: "Asides",
    appUrl: "https://asides.app",
    betaNoindex: true,
  })),
}));

describe("profile OG image route", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns 404 with no-store without hitting profile lookup for invalid usernames", async () => {
    const mockedResolve = vi.mocked(resolvePublicProfile);

    for (const invalidHandle of ["../etc", "Admin", "ab", "person.png"]) {
      const response = await loader({
        params: { username: invalidHandle },
        request: new Request(
          `https://asides.app/api/og/profile/${encodeURIComponent(invalidHandle)}`,
        ),
      } as Parameters<typeof loader>[0]);

      expect(response.status).toBe(404);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
      expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    }

    expect(mockedResolve).not.toHaveBeenCalled();
  });

  it("returns 404 with no-store and noindex for not_found and unavailable profiles", async () => {
    const mockedResolve = vi.mocked(resolvePublicProfile);

    mockedResolve.mockResolvedValueOnce({
      status: "not_found",
      username: "missing",
    });

    const missingResponse = await loader({
      params: { username: "missing" },
      request: new Request("https://asides.app/api/og/profile/missing"),
    } as Parameters<typeof loader>[0]);

    expect(missingResponse.status).toBe(404);
    expect(missingResponse.headers.get("Cache-Control")).toBe("no-store");
    expect(missingResponse.headers.get("X-Robots-Tag")).toBe(
      "noindex, nofollow",
    );
    expect(missingResponse.headers.get("X-Content-Type-Options")).toBe(
      "nosniff",
    );

    mockedResolve.mockResolvedValueOnce({
      status: "unavailable",
      username: "deactivated",
    });

    const unavailableResponse = await loader({
      params: { username: "deactivated" },
      request: new Request("https://asides.app/api/og/profile/deactivated"),
    } as Parameters<typeof loader>[0]);

    expect(unavailableResponse.status).toBe(404);
    expect(unavailableResponse.headers.get("Cache-Control")).toBe("no-store");
    expect(unavailableResponse.headers.get("X-Robots-Tag")).toBe(
      "noindex, nofollow",
    );
  });

  it("redirects active username reservations with a short cache header", async () => {
    vi.mocked(resolvePublicProfile).mockResolvedValueOnce({
      status: "redirect",
      username: "new_person",
    });

    const response = await loader({
      params: { username: "old_person" },
      request: new Request("https://asides.app/api/og/profile/old_person"),
    } as Parameters<typeof loader>[0]);

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/api/og/profile/new_person");
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=60");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  });

  it("returns an immutable PNG with security headers and no Vary: Cookie when ?v= matches", async () => {
    const profile = createProfile();
    const version = createProfileOgVersion(profile);

    vi.mocked(resolvePublicProfile).mockResolvedValueOnce({
      status: "active",
      profile,
    });

    const response = await loader({
      params: { username: "person" },
      request: new Request(
        `https://asides.app/api/og/profile/person?v=${version}`,
      ),
    } as Parameters<typeof loader>[0]);

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/png");
    expect(response.headers.get("Cache-Control")).toBe(
      "public, max-age=86400, s-maxage=31536000, immutable",
    );
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Content-Security-Policy")).toBe(
      "default-src 'none'; sandbox",
    );
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(response.headers.get("Vary")).toBeNull();

    const body = new Uint8Array(await response.arrayBuffer());
    expect(response.headers.get("Content-Length")).toBe(
      String(body.byteLength),
    );
    expect(Array.from(body.slice(0, 8))).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
  });

  it("uses short cache headers when ?v= is missing or stale and omits X-Robots-Tag when betaNoindex is false", async () => {
    const profile = createProfile();

    vi.mocked(getPublicAppConfig).mockReturnValue({
      appName: "Asides",
      appUrl: "https://asides.app",
      betaNoindex: false,
    });
    vi.mocked(resolvePublicProfile)
      .mockResolvedValueOnce({ status: "active", profile })
      .mockResolvedValueOnce({ status: "active", profile });

    const unversionedResponse = await loader({
      params: { username: "person" },
      request: new Request("https://asides.app/api/og/profile/person"),
    } as Parameters<typeof loader>[0]);

    expect(unversionedResponse.status).toBe(200);
    expect(unversionedResponse.headers.get("Cache-Control")).toBe(
      "public, max-age=60, s-maxage=300, stale-while-revalidate=3600",
    );
    expect(unversionedResponse.headers.get("X-Robots-Tag")).toBeNull();

    const staleResponse = await loader({
      params: { username: "person" },
      request: new Request(
        "https://asides.app/api/og/profile/person?v=stale1234567",
      ),
    } as Parameters<typeof loader>[0]);

    expect(staleResponse.status).toBe(200);
    expect(staleResponse.headers.get("Cache-Control")).toBe(
      "public, max-age=60, s-maxage=300, stale-while-revalidate=3600",
    );
  });
});

function createProfile(overrides: Partial<PublicProfile> = {}): PublicProfile {
  return {
    id: "profile_1",
    userId: "user_1",
    username: "person",
    displayName: "Person Example",
    avatarUrl: null,
    bio: "Short bio.",
    isActive: true,
    acceptingQuestions: true,
    anonymousQuestionsEnabled: true,
    askPermission: "everyone",
    showFollowerCounts: true,
    showLikeCounts: true,
    userDeletedAt: null,
    suspensionStatus: "none",
    ...overrides,
  };
}
