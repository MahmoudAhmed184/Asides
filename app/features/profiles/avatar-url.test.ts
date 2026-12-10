import { describe, expect, it } from "vitest";

import {
  getAvatarImageSource,
  isAllowedProxiedAvatarUrl,
  normalizeAvatarFetchUrl,
  normalizeOgAvatarFetchUrl,
} from "~/features/profiles/avatar-url";

const googleAvatarUrl =
  "https://lh3.googleusercontent.com/a/ACg8ocIVrWHnyKsZGGZrxpIR8fiKduMaw3vKa-cNU7f6XOi4e1jFHcA=s96-c";
const unsizedGoogleAvatarUrl =
  "https://lh3.googleusercontent.com/a/ACg8ocIVrWHnyKsZGGZrxpIR8fiKduMaw3vKa-cNU7f6XOi4e1jFHcA";

describe("avatar URL helpers", () => {
  it("rewrites Google account avatars to the same-origin proxy", () => {
    expect(getAvatarImageSource(googleAvatarUrl)).toBe(
      `/api/avatar?src=${encodeURIComponent(googleAvatarUrl)}`,
    );
  });

  it("leaves non-Google avatars unchanged", () => {
    const customAvatarUrl = "https://cdn.example.com/avatar.png";

    expect(getAvatarImageSource(customAvatarUrl)).toBe(customAvatarUrl);
  });

  it("allows only HTTPS Google account avatar URLs to be proxied", () => {
    expect(isAllowedProxiedAvatarUrl(googleAvatarUrl)).toBe(true);
    expect(isAllowedProxiedAvatarUrl("http://lh3.googleusercontent.com/a/id")).toBe(
      false,
    );
    expect(isAllowedProxiedAvatarUrl("https://lh3.googleusercontent.com/not-a/id")).toBe(
      false,
    );
    expect(isAllowedProxiedAvatarUrl("https://example.com/a/id")).toBe(false);
    expect(
      isAllowedProxiedAvatarUrl(
        "https://accounts.googleusercontent.com/a/id",
      ),
    ).toBe(false);
    expect(isAllowedProxiedAvatarUrl("not a url")).toBe(false);
  });

  it("normalizes unsized Google avatar URLs to =s192-c while preserving sized and custom URLs", () => {
    expect(normalizeAvatarFetchUrl(unsizedGoogleAvatarUrl)).toBe(
      `${unsizedGoogleAvatarUrl}=s192-c`,
    );
    expect(normalizeAvatarFetchUrl(googleAvatarUrl)).toBe(googleAvatarUrl);
    expect(normalizeAvatarFetchUrl("https://cdn.example.com/avatar.png")).toBe(
      "https://cdn.example.com/avatar.png",
    );
  });

  it("upgrades Google avatar URLs to =s256-c and strips -rw for OG cards", () => {
    expect(normalizeOgAvatarFetchUrl(unsizedGoogleAvatarUrl)).toBe(
      `${unsizedGoogleAvatarUrl}=s256-c`,
    );
    expect(normalizeOgAvatarFetchUrl(googleAvatarUrl)).toBe(
      `${unsizedGoogleAvatarUrl}=s256-c`,
    );
    expect(
      normalizeOgAvatarFetchUrl(`${unsizedGoogleAvatarUrl}=s96-c-rw`),
    ).toBe(`${unsizedGoogleAvatarUrl}=s256-c`);
    expect(
      normalizeOgAvatarFetchUrl("https://cdn.example.com/avatar.png"),
    ).toBe("https://cdn.example.com/avatar.png");
  });
});
