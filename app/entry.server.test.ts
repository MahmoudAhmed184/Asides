import { describe, expect, it, vi } from "vitest";

import { handleDataRequest, handleError } from "~/entry.server";

describe("server error handling", () => {
  it("writes structured request context without logging aborted requests", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const request = new Request("https://app.example.test/inbox", {
      headers: { "User-Agent": "test-browser" },
    });

    handleError(new Error("database unavailable"), { request });

    expect(errorSpy).toHaveBeenCalledOnce();
    const calls = errorSpy.mock.calls as unknown[][];
    const payload: unknown = calls[0]?.[0];
    const record = JSON.parse(String(payload)) as Record<string, unknown>;

    expect(record).toMatchObject({
      event: "request_error",
      method: "GET",
      url: "https://app.example.test/inbox",
      userAgent: "test-browser",
      error: {
        name: "Error",
        message: "database unavailable",
      },
    });
    expect(record.errorId).toEqual(expect.any(String));

    errorSpy.mockClear();
    const controller = new AbortController();
    controller.abort();
    handleError(new Error("request aborted"), {
      request: new Request("https://app.example.test/inbox", {
        signal: controller.signal,
      }),
    });

    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});

describe("single-fetch data response headers", () => {
  it("allows short public caching for anonymous cookieless 200 GET data requests", () => {
    const response = handleDataRequest(new Response("[]", { status: 200 }), {
      request: new Request("https://app.example.test/terms.data"),
    });

    expect(response.headers.get("Cache-Control")).toBe(
      "public, max-age=30, stale-while-revalidate=120",
    );
    expect(response.headers.get("Vary")).toBe("Cookie");
  });

  it("prevents shared caching when GET data requests carry cookies or authorization or set cookies", () => {
    const cookied = handleDataRequest(new Response("[]", { status: 200 }), {
      request: new Request("https://app.example.test/feed.data", {
        headers: { Cookie: "better-auth.session_token=abc" },
      }),
    });
    expect(cookied.headers.get("Cache-Control")).toBe("private, no-store");
    expect(cookied.headers.get("Vary")).toBe("Cookie");

    const authorized = handleDataRequest(new Response("[]", { status: 200 }), {
      request: new Request("https://app.example.test/feed.data", {
        headers: { Authorization: "Bearer token" },
      }),
    });
    expect(authorized.headers.get("Cache-Control")).toBe("private, no-store");

    const settingCookie = handleDataRequest(
      new Response("[]", {
        status: 200,
        headers: { "Set-Cookie": "session=1; HttpOnly" },
      }),
      {
        request: new Request("https://app.example.test/login.data"),
      },
    );
    expect(settingCookie.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("does not publicly cache redirects, 4xx responses, or mutations", () => {
    const redirectData = handleDataRequest(new Response("[]", { status: 202 }), {
      request: new Request("https://app.example.test/feed.data"),
    });
    expect(redirectData.headers.get("Cache-Control")).toBe("private, no-store");

    const notFoundData = handleDataRequest(new Response("[]", { status: 404 }), {
      request: new Request("https://app.example.test/missing.data"),
    });
    expect(notFoundData.headers.get("Cache-Control")).toBe("private, no-store");

    const postAction = handleDataRequest(new Response("[]", { status: 200 }), {
      request: new Request("https://app.example.test/likes.data", {
        method: "POST",
      }),
    });
    expect(postAction.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("forces no-store on 5xx responses even if a route previously set public caching", () => {
    const response = handleDataRequest(
      new Response("error", {
        status: 500,
        headers: {
          "Cache-Control": "public, max-age=30, stale-while-revalidate=120",
        },
      }),
      {
        request: new Request("https://app.example.test/_root.data"),
      },
    );

    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("preserves explicit Cache-Control headers and deduplicates Vary: Cookie", () => {
    const response = handleDataRequest(
      new Response("[]", {
        status: 200,
        headers: {
          "Cache-Control": "private, no-cache",
          Vary: "Accept-Encoding, Cookie",
        },
      }),
      {
        request: new Request("https://app.example.test/inbox.data"),
      },
    );

    expect(response.headers.get("Cache-Control")).toBe("private, no-cache");
    expect(response.headers.get("Vary")).toBe("Accept-Encoding, Cookie");
  });
});
