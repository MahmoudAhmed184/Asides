import { RouterContextProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { loader, middleware, shouldRevalidate } from "~/root";
import * as appShellService from "~/features/app-shell/services/app-shell.service.server";
import { currentSessionContext } from "~/features/auth/auth.context";
import {
  auth,
  isAccountSettingsPathname,
  isAuthRoutePathname,
  shouldBypassSessionCookieCache,
  withSessionCookieHeaders,
} from "~/features/auth/services/auth.service.server";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("root session middleware", () => {
  it.each([
    "/admin",
    "/admin/reports/report_1",
    "/settings/account",
    "/settings/account/",
  ])("forces an authoritative session read for %s", (pathname) => {
    expect(shouldBypassSessionCookieCache(pathname)).toBe(true);
  });

  it("matches account settings with or without a trailing slash", () => {
    expect(isAccountSettingsPathname("/settings/account")).toBe(true);
    expect(isAccountSettingsPathname("/settings/account/")).toBe(true);
    expect(isAccountSettingsPathname("/settings/account-extra")).toBe(false);
  });

  it.each(["/feed", "/inbox", "/settings/profile", "/administrator"])(
    "allows the short cookie cache for %s",
    (pathname) => {
      expect(shouldBypassSessionCookieCache(pathname)).toBe(false);
    },
  );

  it("identifies Better Auth API routes", () => {
    expect(isAuthRoutePathname("/api/auth")).toBe(true);
    expect(isAuthRoutePathname("/api/auth/sign-out")).toBe(true);
    expect(isAuthRoutePathname("/api/authz")).toBe(false);
  });

  it("skips session resolution and cookie wrapping on /api/auth/* routes", async () => {
    const getSession = vi.spyOn(auth.api, "getSession");
    const context = new RouterContextProvider();
    const authResponse = new Response(null, {
      status: 200,
      headers: {
        "Set-Cookie": "better-auth.session_token=; Max-Age=0",
      },
    });
    const next = vi.fn(() => Promise.resolve(authResponse));

    const authMiddleware = middleware[0];
    expect(authMiddleware).toBeDefined();

    if (authMiddleware === undefined) {
      throw new Error("Expected root middleware to be defined");
    }

    const response = await authMiddleware(
      {
        context,
        params: {},
        pattern: "*",
        request: new Request("https://app.example.test/api/auth/sign-out", {
          method: "POST",
        }),
        url: new URL("https://app.example.test/api/auth/sign-out"),
      },
      next,
    );

    expect(getSession).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(context.get(currentSessionContext)).toEqual({
      status: "anonymous",
    });
    expect(response).toBe(authResponse);
  });

  it("forwards Better Auth's cache cookie without replacing route headers", () => {
    const response = withSessionCookieHeaders(
      new Response("ok", {
        headers: { "X-Route": "preserved" },
      }),
      new Headers({
        "Set-Cookie": "better-auth.session_data=signed-cache; Path=/; HttpOnly",
      }),
    );

    expect(response.headers.get("X-Route")).toBe("preserved");
    expect(response.headers.get("Set-Cookie")).toContain(
      "better-auth.session_data=signed-cache",
    );
  });
});

describe("root shell loader filtering", () => {
  it.each([
    "/",
    "/login",
    "/setup",
    "/terms",
    "/privacy",
    "/up",
    "/reports",
    "/likes",
    "/follows",
    "/admin",
    "/admin/reports/report_1",
    "/api/notifications/unread-count",
  ])("skips loadAppShellData on %s", async (pathname) => {
    const loadShellSpy = vi
      .spyOn(appShellService, "loadAppShellData")
      .mockResolvedValue({
        profileHref: "/person",
        unreadNotificationCount: 0,
      });

    const result = await callRootLoader(pathname);

    expect(loadShellSpy).not.toHaveBeenCalled();
    expect(result.data.shell).toBeUndefined();
  });

  it.each([
    "/feed",
    "/inbox",
    "/settings/profile",
    "/administrator",
    "/person",
    "/person/a/thr_1",
  ])("loads app shell data on %s for completed sessions", async (pathname) => {
    const shell = {
      profileHref: "/person",
      unreadNotificationCount: 2,
    };
    const loadShellSpy = vi
      .spyOn(appShellService, "loadAppShellData")
      .mockResolvedValue(shell);

    const result = await callRootLoader(pathname);

    expect(loadShellSpy).toHaveBeenCalledOnce();
    expect(result.data.shell).toEqual(shell);
  });
});

describe("root revalidation", () => {
  it("skips the root loader for ordinary pathname navigation", () => {
    expect(shouldRevalidateBetween("/feed", "/inbox")).toBe(false);
  });

  it("revalidates the root loader after mutations", () => {
    expect(
      shouldRevalidateBetween("/inbox", "/notifications", {
        formMethod: "POST",
      }),
    ).toBe(true);
  });

  it("skips the root loader after failed mutations", () => {
    expect(
      shouldRevalidateBetween("/inbox", "/inbox", {
        formMethod: "POST",
        actionStatus: 400,
      }),
    ).toBe(false);
    expect(
      shouldRevalidateBetween("/settings/profile", "/settings/profile", {
        formMethod: "POST",
        actionStatus: 500,
      }),
    ).toBe(false);
  });

  it.each([
    "/likes",
    "/follows",
    "/reports",
    "/settings/notifications",
    "/settings/privacy",
    "/settings/safety",
    "/settings/question-generation",
    "/answers/titem_1/actions",
  ])(
    "skips the root loader for non-shell-mutating formAction %s",
    (formAction) => {
      expect(
        shouldRevalidateBetween("/person", "/person", {
          formMethod: "POST",
          formAction,
          actionStatus: 200,
        }),
      ).toBe(false);
    },
  );

  it("revalidates the root loader across authentication boundaries", () => {
    expect(shouldRevalidateBetween("/login", "/feed")).toBe(true);
  });

  it("revalidates when navigating from a non-shell route to an app-shell route", () => {
    expect(shouldRevalidateBetween("/terms", "/feed")).toBe(true);
    expect(shouldRevalidateBetween("/admin", "/feed")).toBe(true);
    expect(shouldRevalidateBetween("/feed", "/terms")).toBe(false);
  });

  it("revalidates the root loader when answer modal parameters change", () => {
    expect(
      shouldRevalidateBetween(
        "/inbox",
        "/inbox?answerQuestionId=question-public-id",
      ),
    ).toBe(true);
  });

  it("revalidates the root loader when thread modal parameters change", () => {
    expect(
      shouldRevalidateBetween(
        "/feed",
        "/feed?threadUsername=person&threadPublicId=thread-public-id",
      ),
    ).toBe(true);
  });

  it("skips the root loader when closing modals with defaultShouldRevalidate false", () => {
    expect(
      shouldRevalidateBetween(
        "/feed?threadUsername=person&threadPublicId=thread-public-id",
        "/feed",
        { defaultShouldRevalidate: false },
      ),
    ).toBe(false);
    expect(
      shouldRevalidateBetween(
        "/inbox?answerQuestionId=question-public-id",
        "/inbox",
        { defaultShouldRevalidate: false },
      ),
    ).toBe(false);
  });

  it("ignores invalid or mutually conflicting modal search parameters", () => {
    expect(
      shouldRevalidateBetween(
        "/feed",
        "/feed?threadUsername=INVALID&threadPublicId=thread-public-id",
        { defaultShouldRevalidate: false },
      ),
    ).toBe(false);
    expect(
      shouldRevalidateBetween(
        "/feed",
        "/feed?answerQuestionId=q1&threadUsername=person&threadPublicId=thr_1",
        { defaultShouldRevalidate: false },
      ),
    ).toBe(false);
  });

  it("keeps React Router's default for same-path revalidation", () => {
    expect(
      shouldRevalidateBetween("/feed", "/feed", {
        defaultShouldRevalidate: false,
      }),
    ).toBe(false);
  });
});

async function callRootLoader(pathname: string) {
  const context = new RouterContextProvider();
  context.set(currentSessionContext, {
    status: "authenticated",
    profileStatus: "complete",
    suspensionStatus: "none",
    user: {
      id: "user_1",
      email: "person@example.com",
      name: "Person",
      image: undefined,
    },
    profile: {
      id: "prof_1",
      username: "person",
      displayName: "Person",
      avatarUrl: null,
    },
  });

  const url = new URL(pathname, "https://app.example.test");

  return loader({
    context,
    params: {},
    pattern: "*",
    request: new Request(url),
    url,
  });
}

function shouldRevalidateBetween(
  currentPath: string,
  nextPath: string,
  overrides: Partial<Parameters<typeof shouldRevalidate>[0]> = {},
) {
  return shouldRevalidate({
    currentParams: {},
    currentUrl: new URL(currentPath, "https://app.example.test"),
    defaultShouldRevalidate: true,
    nextParams: {},
    nextUrl: new URL(nextPath, "https://app.example.test"),
    ...overrides,
  });
}
