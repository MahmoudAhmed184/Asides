import { describe, expect, it } from "vitest";

import {
  meta,
  shouldRevalidate,
} from "~/features/profiles/routes/public-profile.route";
import type { PublicProfilePageData } from "~/features/profiles/queries/profile.queries.server";
import type { PublicAppConfig } from "~/lib/config.types";

describe("public profile route metadata", () => {
  it("marks unavailable profiles noindex with generic copy", () => {
    const tags = createMeta({
      app: createAppConfig(),
      page: {
        status: "unavailable",
        username: "person",
      },
    });

    expect(tags).toContainEqual({ title: "Profile unavailable | Asides" });
    expect(tags).toContainEqual({
      name: "robots",
      content: "noindex,nofollow",
    });
    expect(JSON.stringify(tags)).not.toContain("deleted");
    expect(JSON.stringify(tags)).not.toContain("deactivated");
  });

  it("uses beta noindex meta for available profiles", () => {
    const tags = createMeta({
      app: createAppConfig({ betaNoindex: true }),
      page: createAvailablePage(),
    });

    expect(tags).toContainEqual({
      name: "robots",
      content: "noindex,nofollow",
    });
  });

  it("emits canonical Open Graph and Twitter metadata", () => {
    const page = createAvailablePage();
    page.profile.bio = "Questions, software, and thoughtful answers.";
    page.profile.avatarUrl = "https://images.example.com/person.jpg";

    const tags = createMeta({
      app: createAppConfig(),
      page,
    });

    const title = "Person (@person) | Asides";
    const description = "Questions, software, and thoughtful answers.";
    const ogImageUrl = `https://app.example.com/api/og/profile/person?v=${page.ogImageVersion}`;
    const ogImageAlt = "Person (@person) on Asides";

    expect(tags).toEqual(
      expect.arrayContaining([
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "profile" },
        { property: "og:url", content: "https://app.example.com/person" },
        { property: "og:image", content: ogImageUrl },
        { property: "og:image:type", content: "image/png" },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:image:alt", content: ogImageAlt },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:image", content: ogImageUrl },
        { name: "twitter:image:alt", content: ogImageAlt },
      ]),
    );
  });

  it("emits dynamic OG image tags even when the profile has no avatar", () => {
    const page = createAvailablePage();
    const tags = createMeta({
      app: createAppConfig(),
      page,
    });
    const ogImageUrl = `https://app.example.com/api/og/profile/person?v=${page.ogImageVersion}`;

    expect(tags).toContainEqual({ property: "og:image", content: ogImageUrl });
    expect(tags).toContainEqual({ name: "twitter:image", content: ogImageUrl });
  });

  it("omits OG image tags when the profile is unavailable", () => {
    const tags = createMeta({
      app: createAppConfig(),
      page: {
        status: "unavailable",
        username: "person",
      },
    });

    expect(JSON.stringify(tags)).not.toContain("og:image");
    expect(JSON.stringify(tags)).not.toContain("twitter:image");
  });
});

describe("public profile route revalidation", () => {
  it("skips unrelated mutations and same-route GETs while revalidating profile mutations", () => {
    const baseUrl = new URL("https://app.example.com/person");

    expect(
      shouldRevalidate({
        currentUrl: baseUrl,
        defaultShouldRevalidate: true,
        formAction: "/reports",
        nextUrl: baseUrl,
      } as Parameters<typeof shouldRevalidate>[0]),
    ).toBe(false);

    expect(
      shouldRevalidate({
        currentUrl: baseUrl,
        defaultShouldRevalidate: true,
        formAction: "/likes",
        nextUrl: baseUrl,
      } as Parameters<typeof shouldRevalidate>[0]),
    ).toBe(true);

    expect(
      shouldRevalidate({
        currentUrl: baseUrl,
        defaultShouldRevalidate: true,
        formAction: "/person/questions",
        nextUrl: baseUrl,
      } as Parameters<typeof shouldRevalidate>[0]),
    ).toBe(true);

    expect(
      shouldRevalidate({
        currentUrl: baseUrl,
        defaultShouldRevalidate: true,
        nextUrl: new URL("https://app.example.com/person#ask"),
      } as Parameters<typeof shouldRevalidate>[0]),
    ).toBe(false);
  });
});

function createMeta(loaderData: {
  app: PublicAppConfig;
  page: PublicProfilePageData;
}) {
  return meta({
    loaderData,
  } as Parameters<typeof meta>[0]);
}

function createAvailablePage(): Extract<
  PublicProfilePageData,
  { status: "available" }
> {
  return {
    status: "available",
    ogImageVersion: "abc123def456",
    profile: {
      username: "person",
      displayName: "Person",
      avatarUrl: null,
      bio: null,
      askSettings: {
        acceptingQuestions: true,
        anonymousQuestionsEnabled: true,
        permission: "everyone",
      },
      counts: {
        answers: 0,
        followers: 0,
        following: 0,
        reactions: 0,
      },
    },
    ask: {
      status: "allowed",
      defaultIdentity: "anonymous",
      anonymousAllowed: true,
      isSelfAsk: false,
      attributedAllowed: false,
      description: "Ask anonymously.",
    },
    askFlash: undefined,
    timingToken: undefined,
    publishedAnswers: [],
    nextAnswerCursor: undefined,
    publishedAnswerControls: {
      canManage: false,
      disabled: false,
    },
    follow: {
      visible: false,
      username: "person",
      isFollowing: false,
      disabled: false,
    },
    canReport: false,
  };
}

function createAppConfig(
  overrides: Partial<PublicAppConfig> = {},
): PublicAppConfig {
  return {
    appName: "Asides",
    appUrl: "https://app.example.com",
    betaNoindex: false,
    environment: "test",
    ...overrides,
  };
}
