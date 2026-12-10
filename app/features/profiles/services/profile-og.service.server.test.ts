import { afterEach, describe, expect, it, vi } from "vitest";

import {
  fetchSafeAvatarDataUri,
  PROFILE_OG_HEIGHT,
  PROFILE_OG_WIDTH,
  renderProfileOgImage,
  type ProfileOgRenderInput,
} from "~/features/profiles/services/profile-og.service.server";

const maxTargetBytes = 300 * 1024;
const googleSizedAvatarUrl =
  "https://lh3.googleusercontent.com/a/ACg8ocIVrWHnyKsZGGZrxpIR8fiKduMaw3vKa-cNU7f6XOi4e1jFHcA=s96-c";
const googleWebpSuffixAvatarUrl =
  "https://lh3.googleusercontent.com/a/ACg8ocIVrWHnyKsZGGZrxpIR8fiKduMaw3vKa-cNU7f6XOi4e1jFHcA=s96-c-rw";
const googleUnsizedAvatarUrl =
  "https://lh3.googleusercontent.com/a/ACg8ocIVrWHnyKsZGGZrxpIR8fiKduMaw3vKa-cNU7f6XOi4e1jFHcA";

// Real 16x16 #452976 PNG and JPEG fixtures.
const tinyPngBytes = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAACXBIWXMAAAABAAAAAQBPJcTWAAAAI0lEQVR4nGN01ShjIAWwkKSaYVQDcYCFSHVwMKqBGEByKAEAF2YBIY8lCY8AAAAASUVORK5CYII=",
    "base64",
  ),
);
const tinyJpegBytes = Uint8Array.from(
  Buffer.from(
    "/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYzLjI0LjEwMAD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABMAAEBAAAAAAAAAAAAAAAAAAAABwEBAQAAAAAAAAAAAAAAAAAAAwYQAQAAAAAAAAAAAAAAAAAAAAARAQAAAAAAAAAAAAAAAAAAAAD/wAARCAAQABADASIAAhEAAxEA/9oADAMBAAIRAxEAPwCcgKI7/9k=",
    "base64",
  ),
);

describe("renderProfileOgImage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders a 1200x630 PNG under 300 KB and upgrades Google avatars to =s256-c", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(tinyPngBytes, {
        headers: {
          "Content-Length": String(tinyPngBytes.byteLength),
          "Content-Type": "image/png",
        },
        status: 200,
      }),
    );

    const monogramPng = await renderProfileOgImage(
      createInput({ avatarUrl: null }),
    );
    const avatarPng = await renderProfileOgImage(
      createInput({ avatarUrl: googleSizedAvatarUrl }),
    );

    assertValidOgPng(monogramPng);
    assertValidOgPng(avatarPng);
    expect(Buffer.from(avatarPng).equals(Buffer.from(monogramPng))).toBe(false);

    expect(fetchSpy).toHaveBeenCalledOnce();
    expect(fetchSpy.mock.calls[0]?.[0]).toBe(
      `${googleUnsizedAvatarUrl}=s256-c`,
    );
    expect(fetchSpy.mock.calls[0]?.[1]?.redirect).toBe("error");
    expect(fetchSpy.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    const requestHeaders = new Headers(fetchSpy.mock.calls[0]?.[1]?.headers);
    expect(requestHeaders.get("Accept")).toBe("image/png,image/jpeg;q=0.9");
  });

  it("renders a valid card with a JPEG avatar and strips -rw from Google URLs", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(tinyJpegBytes, {
        headers: {
          "Content-Length": String(tinyJpegBytes.byteLength),
          "Content-Type": "image/jpeg; charset=binary",
        },
        status: 200,
      }),
    );

    const jpegPng = await renderProfileOgImage(
      createInput({ avatarUrl: googleWebpSuffixAvatarUrl }),
    );

    assertValidOgPng(jpegPng);
    expect(fetchSpy.mock.calls[0]?.[0]).toBe(
      `${googleUnsizedAvatarUrl}=s256-c`,
    );
  });

  it("renders long names, clamped bios, extended Latin, and Arabic RTL cleanly", async () => {
    const longPng = await renderProfileOgImage(
      createInput({
        displayName: "Łukasz Żółć-Brzęczyszczykiewicz — José Müller Dev",
        username: "lukasz_zolc_longest_handle_30c",
        bio: "Answering thoughtful questions about distributed systems,\nTypeScript architecture, product craft, Zurich coffee spots, and building calm software.",
      }),
    );
    const arabicPng = await renderProfileOgImage(
      createInput({
        displayName: "محمود أحمد — Mahmoud",
        username: "mahmoud_dev",
        bio: "بجاوب على أسئلة عن هندسة البرمجيات، TypeScript، وتصميم المنتجات بهدوء.",
      }),
    );

    assertValidOgPng(longPng);
    assertValidOgPng(arabicPng);
  });

  it("renders empty-bio, emoji-stripped, paused, suspended, and open-ask cards cleanly", async () => {
    const anonymousEmptyBioPng = await renderProfileOgImage(
      createInput({ bio: null, displayName: "Sara ✨" }),
    );
    const openPng = await renderProfileOgImage(
      createInput({ bio: null, anonymousQuestionsEnabled: false }),
    );
    const pausedPng = await renderProfileOgImage(
      createInput({ bio: null, acceptingQuestions: false }),
    );
    const suspendedPng = await renderProfileOgImage(
      createInput({ bio: null, suspensionStatus: "active" }),
    );

    assertValidOgPng(anonymousEmptyBioPng);
    assertValidOgPng(openPng);
    assertValidOgPng(pausedPng);
    assertValidOgPng(suspendedPng);

    expect(
      Buffer.from(openPng).equals(Buffer.from(anonymousEmptyBioPng)),
    ).toBe(false);
    expect(
      Buffer.from(pausedPng).equals(Buffer.from(anonymousEmptyBioPng)),
    ).toBe(false);
    expect(Buffer.from(suspendedPng).equals(Buffer.from(pausedPng))).toBe(true);
  });

  it("falls back to monogram when upstream avatar fetch fails during card rendering", async () => {
    const monogramPng = await renderProfileOgImage(
      createInput({ avatarUrl: null }),
    );

    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(
      new DOMException("Aborted", "TimeoutError"),
    );

    const fallbackPng = await renderProfileOgImage(
      createInput({ avatarUrl: googleSizedAvatarUrl }),
    );

    expect(Buffer.from(fallbackPng).equals(Buffer.from(monogramPng))).toBe(
      true,
    );
  });
});

describe("fetchSafeAvatarDataUri", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects disallowed, oversized, unsupported, or failing avatar fetches", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    await expect(
      fetchSafeAvatarDataUri("https://example.com/a/id"),
    ).resolves.toBeNull();
    await expect(
      fetchSafeAvatarDataUri("http://lh3.googleusercontent.com/a/id"),
    ).resolves.toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    const invalidResponses: (() => Promise<Response>)[] = [
      () =>
        Promise.resolve(
          new Response(tinyPngBytes, {
            headers: { "Content-Type": "image/webp" },
            status: 200,
          }),
        ),
      () =>
        Promise.resolve(
          new Response("<svg></svg>", {
            headers: { "Content-Type": "image/svg+xml" },
            status: 200,
          }),
        ),
      () =>
        Promise.resolve(
          new Response("not found", {
            headers: { "Content-Type": "text/plain" },
            status: 404,
          }),
        ),
      () =>
        Promise.resolve(
          new Response(tinyPngBytes, {
            headers: {
              "Content-Length": String(512 * 1024 + 1),
              "Content-Type": "image/png",
            },
            status: 200,
          }),
        ),
      () =>
        Promise.resolve(
          new Response(new Uint8Array(512 * 1024 + 1), {
            headers: { "Content-Type": "image/png" },
            status: 200,
          }),
        ),
      () =>
        Promise.resolve(
          new Response(Uint8Array.from([0x89, 0x50, 0x4e, 0x47]), {
            headers: { "Content-Type": "image/png" },
            status: 200,
          }),
        ),
      () => Promise.reject(new DOMException("Aborted", "TimeoutError")),
    ];

    for (const createMockResponse of invalidResponses) {
      fetchSpy.mockImplementationOnce(createMockResponse);
      await expect(
        fetchSafeAvatarDataUri(googleSizedAvatarUrl),
      ).resolves.toBeNull();
    }
  });
});

function createInput(
  overrides: Partial<ProfileOgRenderInput> = {},
): ProfileOgRenderInput {
  return {
    username: "person",
    displayName: "Person Example",
    bio: "Short thoughtful answers about software, design, and craft.",
    avatarUrl: null,
    acceptingQuestions: true,
    anonymousQuestionsEnabled: true,
    askPermission: "everyone",
    suspensionStatus: "none",
    appName: "Asides",
    appUrl: "https://asides.app",
    ...overrides,
  };
}

function assertValidOgPng(png: Uint8Array) {
  expect(png.byteLength).toBeGreaterThan(1_000);
  expect(png.byteLength).toBeLessThan(maxTargetBytes);
  expect(Array.from(png.slice(0, 8))).toEqual([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  expect(String.fromCharCode(...png.slice(12, 16))).toBe("IHDR");

  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  expect(view.getUint32(16, false)).toBe(PROFILE_OG_WIDTH);
  expect(view.getUint32(20, false)).toBe(PROFILE_OG_HEIGHT);
}
