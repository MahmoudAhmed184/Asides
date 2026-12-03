import { afterEach, describe, expect, it, vi } from "vitest";

import { loader } from "~/features/profiles/routes/avatar.route";

const googleAvatarUrl =
  "https://lh3.googleusercontent.com/a/ACg8ocIVrWHnyKsZGGZrxpIR8fiKduMaw3vKa-cNU7f6XOi4e1jFHcA=s96-c";
const unsizedGoogleAvatarUrl =
  "https://lh3.googleusercontent.com/a/ACg8ocIVrWHnyKsZGGZrxpIR8fiKduMaw3vKa-cNU7f6XOi4e1jFHcA";

describe("avatar proxy route", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects invalid avatar sources", async () => {
    const response = await loader({
      request: new Request("http://localhost/api/avatar?src=https://example.com/a/id"),
    });

    expect(response.status).toBe(400);
  });

  it("proxies allowed image responses with ETag and Vary headers", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("img", {
        headers: {
          "Content-Length": "3",
          "Content-Type": "image/png",
        },
      }),
    );

    const response = await loader({
      request: new Request(
        `http://localhost/api/avatar?src=${encodeURIComponent(googleAvatarUrl)}`,
      ),
    });

    expect(fetchSpy).toHaveBeenCalledOnce();
    expect(fetchSpy.mock.calls[0]?.[0]).toBe(googleAvatarUrl);
    expect(fetchSpy.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    expect(fetchSpy.mock.calls[0]?.[1]?.redirect).toBe("error");
    const upstreamHeaders = new Headers(fetchSpy.mock.calls[0]?.[1]?.headers);
    expect(upstreamHeaders.get("Accept")).toBe(
      "image/avif,image/webp,image/*;q=0.8",
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/png");
    expect(response.headers.get("Content-Length")).toBe("3");
    expect(response.headers.get("Cache-Control")).toContain("max-age=86400");
    expect(response.headers.get("ETag")).toBeTruthy();
    expect(response.headers.get("Vary")).toBe("Accept");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Content-Security-Policy")).toBe(
      "default-src 'none'; sandbox",
    );
    expect(await response.text()).toBe("img");
  });

  it("clamps unsized Google avatar URLs to =s192-c when fetching upstream", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("img", {
        headers: {
          "Content-Length": "3",
          "Content-Type": "image/webp",
        },
      }),
    );

    const response = await loader({
      request: new Request(
        `http://localhost/api/avatar?src=${encodeURIComponent(unsizedGoogleAvatarUrl)}`,
        {
          headers: { Accept: "image/webp,image/*;q=0.8" },
        },
      ),
    });

    expect(response.status).toBe(200);
    expect(fetchSpy.mock.calls[0]?.[0]).toBe(`${unsizedGoogleAvatarUrl}=s192-c`);
    const upstreamHeaders = new Headers(fetchSpy.mock.calls[0]?.[1]?.headers);
    expect(upstreamHeaders.get("Accept")).toBe("image/webp,image/*;q=0.8");
  });

  it("returns 304 Not Modified when If-None-Match matches the avatar ETag", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response("img", {
          headers: {
            "Content-Length": "3",
            "Content-Type": "image/png",
            ETag: '"avatar-etag-1"',
            "Last-Modified": "Wed, 01 Jan 2025 00:00:00 GMT",
          },
        }),
      )
      .mockResolvedValueOnce(
        new Response(null, {
          status: 304,
          headers: {
            ETag: '"avatar-etag-1"',
          },
        }),
      );

    const initialResponse = await loader({
      request: new Request(
        `http://localhost/api/avatar?src=${encodeURIComponent(googleAvatarUrl)}`,
      ),
    });
    const etag = initialResponse.headers.get("ETag");

    expect(etag).toBe('"avatar-etag-1"');

    const revalidatedResponse = await loader({
      request: new Request(
        `http://localhost/api/avatar?src=${encodeURIComponent(googleAvatarUrl)}`,
        {
          headers: {
            "If-None-Match": etag ?? "",
            "If-Modified-Since": "Wed, 01 Jan 2025 00:00:00 GMT",
          },
        },
      ),
    });

    const revalidationHeaders = new Headers(fetchSpy.mock.calls[1]?.[1]?.headers);
    expect(revalidationHeaders.get("If-None-Match")).toBe('"avatar-etag-1"');
    expect(revalidationHeaders.get("If-Modified-Since")).toBe(
      "Wed, 01 Jan 2025 00:00:00 GMT",
    );
    expect(revalidatedResponse.status).toBe(304);
    expect(revalidatedResponse.headers.get("ETag")).toBe('"avatar-etag-1"');
    expect(revalidatedResponse.headers.get("Cache-Control")).toContain(
      "max-age=86400",
    );
    expect(revalidatedResponse.headers.get("Vary")).toBe("Accept");
    expect(await revalidatedResponse.text()).toBe("");
  });

  it("returns 304 Not Modified locally when upstream ignores If-None-Match", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      Promise.resolve(
        new Response("img", {
          headers: {
            "Content-Length": "3",
            "Content-Type": "image/png",
            "Last-Modified": "Wed, 01 Jan 2025 00:00:00 GMT",
          },
        }),
      ),
    );

    const firstResponse = await loader({
      request: new Request(
        `http://localhost/api/avatar?src=${encodeURIComponent(googleAvatarUrl)}`,
      ),
    });
    const computedEtag = firstResponse.headers.get("ETag");

    expect(computedEtag).toBeTruthy();

    const etagMatchedResponse = await loader({
      request: new Request(
        `http://localhost/api/avatar?src=${encodeURIComponent(googleAvatarUrl)}`,
        {
          headers: {
            "If-None-Match": computedEtag ?? "",
          },
        },
      ),
    });

    expect(etagMatchedResponse.status).toBe(304);
    expect(etagMatchedResponse.headers.get("ETag")).toBe(computedEtag);
    expect(etagMatchedResponse.headers.get("Cache-Control")).toContain(
      "max-age=86400",
    );

    const modifiedSinceMatchedResponse = await loader({
      request: new Request(
        `http://localhost/api/avatar?src=${encodeURIComponent(googleAvatarUrl)}`,
        {
          headers: {
            "If-Modified-Since": "Thu, 02 Jan 2025 00:00:00 GMT",
          },
        },
      ),
    });

    expect(modifiedSinceMatchedResponse.status).toBe(304);
    expect(modifiedSinceMatchedResponse.headers.get("ETag")).toBe(computedEtag);
  });

  it("returns a bad gateway response for non-image upstream responses", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("not an image", {
        headers: {
          "Content-Type": "text/plain",
        },
      }),
    );

    const response = await loader({
      request: new Request(
        `http://localhost/api/avatar?src=${encodeURIComponent(googleAvatarUrl)}`,
      ),
    });

    expect(response.status).toBe(502);
  });

  it("refuses redirects and SVG responses", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("<svg></svg>", {
        headers: {
          "Content-Type": "image/svg+xml",
        },
      }),
    );

    const response = await loader({
      request: new Request(
        `http://localhost/api/avatar?src=${encodeURIComponent(googleAvatarUrl)}`,
      ),
    });

    expect(response.status).toBe(502);
    expect(fetchSpy.mock.calls[0]?.[1]?.redirect).toBe("error");
  });

  it("rejects upstream bodies exceeding 512 KiB", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("x".repeat(512 * 1024 + 1), {
        headers: {
          "Content-Type": "image/png",
        },
      }),
    );

    const response = await loader({
      request: new Request(
        `http://localhost/api/avatar?src=${encodeURIComponent(googleAvatarUrl)}`,
      ),
    });

    expect(response.status).toBe(502);
  });
});
