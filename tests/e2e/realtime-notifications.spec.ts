import {
  expect,
  test,
  type BrowserContext,
  type Page,
  type WebSocket,
} from "@playwright/test";
import { Pool } from "pg";

import {
  betaFixture,
  createBetaSessionCookie,
  seedBetaFixtures,
} from "../../scripts/seed-beta.mjs";

const databaseUrl = process.env.DATABASE_URL;
const playwrightAppUrl =
  process.env.PLAYWRIGHT_APP_URL ??
  (databaseUrl === undefined
    ? "http://127.0.0.1:5173"
    : "http://127.0.0.1:5183");
const authSecret = process.env.BETTER_AUTH_SECRET;

test.describe("realtime notifications", () => {
  test.skip(
    databaseUrl === undefined,
    "DATABASE_URL is unavailable; skipping DB-backed realtime E2E tests.",
  );
  test.describe.configure({ mode: "serial" });

  let pool: Pool | undefined;

  test.beforeAll(() => {
    pool = new Pool({ connectionString: getDatabaseUrl() });
  });

  test.afterAll(async () => {
    await pool?.end();
  });

  test.beforeEach(async () => {
    await getPool(pool).query("delete from rate_limits");
    await seedBetaFixtures({
      pool: getPool(pool),
      ...(authSecret === undefined ? {} : { secret: authSecret }),
    });
  });

  test("delivers live inbox updates, toasts, and multi-tab read sync without reload", async ({
    browser,
    context,
    page,
  }, testInfo) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    const ownerInboxPage = page;
    attachPageMonitors(ownerInboxPage, "ownerInboxPage", errors);

    await signInAs(context, betaFixture.users.owner);

    // Clear seeded unread notifications so badge transitions start from zero.
    await ownerInboxPage.goto("/notifications");
    const markAllButton = ownerInboxPage.getByRole("button", {
      name: "Mark all read",
    });
    if (await markAllButton.isEnabled()) {
      await markAllButton.click();
      await expectToast(ownerInboxPage, "All notifications marked read.");
    }
    await expect(ownerInboxPage.getByText("0 unread")).toBeVisible();

    await gotoAndWaitForRealtimeStream(ownerInboxPage, "/inbox");
    await expect(
      ownerInboxPage.getByRole("heading", { name: "Inbox" }),
    ).toBeVisible();
    await assertNoHorizontalOverflow(ownerInboxPage);

    const ownerFeedPage = await context.newPage();
    attachPageMonitors(ownerFeedPage, "ownerFeedPage", errors);
    await gotoAndWaitForRealtimeStream(ownerFeedPage, "/feed");
    await assertNoHorizontalOverflow(ownerFeedPage);
    await expect(getNotificationsBadgeDot(ownerFeedPage)).toHaveCount(0);

    const contextOptions = getProjectContextOptions(testInfo.project.name);
    const guestContext = await browser.newContext(contextOptions);
    const viewerContext = await browser.newContext(contextOptions);

    try {
      // 1. Anonymous guest asks a question -> Inbox, Feed badge, and toast update live.
      const guestPage = await guestContext.newPage();
      attachPageMonitors(guestPage, "guestPage", errors);
      await submitPublicQuestion({
        page: guestPage,
        questionText: "Live anonymous E2E question?",
        username: betaFixture.profiles.owner.username,
      });

      await expect(
        ownerInboxPage.getByText("Live anonymous E2E question?"),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        ownerInboxPage
          .locator("[data-sonner-toast]")
          .filter({ hasText: "New question in your inbox" }),
      ).toHaveCount(0);

      await expect(getNotificationsBadgeDot(ownerFeedPage)).toBeVisible({
        timeout: 10_000,
      });
      const liveToast = ownerFeedPage
        .locator("[data-sonner-toast]")
        .filter({ hasText: "New question in your inbox" })
        .first();
      await expect(liveToast).toBeVisible({ timeout: 10_000 });
      await expect(
        liveToast.getByRole("button", { name: "View" }),
      ).toBeVisible();

      // 2. Signed-in viewer asks an attributed question -> Inbox shows attribution live.
      await signInAs(viewerContext, betaFixture.users.viewer);
      const viewerPage = await viewerContext.newPage();
      attachPageMonitors(viewerPage, "viewerPage", errors);
      await submitPublicQuestion({
        attributed: true,
        page: viewerPage,
        questionText: "Live attributed E2E question?",
        username: betaFixture.profiles.owner.username,
      });

      const attributedCard = ownerInboxPage
        .getByRole("article")
        .filter({ hasText: "Live attributed E2E question?" });
      await expect(attributedCard).toBeVisible({ timeout: 10_000 });
      await expect(
        attributedCard.getByText(betaFixture.profiles.viewer.displayName),
      ).toBeVisible();

      // 3. Notifications route preserves anonymity and reflects live Drop cleanup without reload.
      await gotoAndWaitForRealtimeStream(ownerFeedPage, "/notifications");
      await assertNoHorizontalOverflow(ownerFeedPage);
      await expect(ownerFeedPage.getByText("2 unread")).toBeVisible();
      const questionNotifications = ownerFeedPage
        .getByRole("article")
        .filter({ hasText: "You received a new question." });
      await expect(questionNotifications).toHaveCount(2);
      await expect(
        questionNotifications.filter({
          hasText: betaFixture.profiles.viewer.displayName,
        }),
      ).toHaveCount(1);

      const anonymousCard = ownerInboxPage
        .getByRole("article")
        .filter({ hasText: "Live anonymous E2E question?" });
      await anonymousCard
        .getByRole("button", { name: "Question actions" })
        .click();
      await ownerInboxPage.getByRole("menuitem", { name: "Drop" }).click();
      await ownerInboxPage
        .getByRole("alertdialog", { name: "Delete this question?" })
        .getByRole("button", { name: "Drop" })
        .click();
      await expectToast(ownerInboxPage, "Question deleted.");
      await expect(anonymousCard).toHaveCount(0);

      await expect(ownerFeedPage.getByText("1 unread")).toBeVisible({
        timeout: 10_000,
      });
      await expect(questionNotifications).toHaveCount(1, { timeout: 10_000 });

      // 4. Multi-tab mark-all-read clears unread dot in the second tab live.
      await gotoAndWaitForRealtimeStream(ownerInboxPage, "/feed");
      await expect(getNotificationsBadgeDot(ownerInboxPage)).toBeVisible();

      await ownerFeedPage.getByRole("button", { name: "Mark all read" }).click();
      await expect(ownerFeedPage.getByText("0 unread")).toBeVisible();
      await expect(getNotificationsBadgeDot(ownerInboxPage)).toHaveCount(0, {
        timeout: 10_000,
      });
    } finally {
      await ownerFeedPage.close();
      await guestContext.close();
      await viewerContext.close();
    }

    expect(errors).toEqual([]);
  });

  test("anonymous visitors do not open realtime notification streams", async ({
    context,
    page,
  }) => {
    const errors: string[] = [];
    const forbiddenRequests: string[] = [];
    attachPageMonitors(page, "anonymousPage", errors);
    page.on("request", (request) => {
      const url = request.url();
      if (url.includes("/api/notifications/") || url.includes("realtime-js")) {
        forbiddenRequests.push(url);
      }
    });

    await context.clearCookies();
    await page.goto(`/${betaFixture.profiles.owner.username}`);
    await page.waitForLoadState("networkidle");
    await assertNoHorizontalOverflow(page);

    const registrationsCount = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) {
        return 0;
      }
      const registrations = await navigator.serviceWorker.getRegistrations();
      return registrations.length;
    });
    expect(registrationsCount).toBe(0);
    expect(forbiddenRequests).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("notification settings saves push preferences and serves PWA assets without SW on public pages", async ({
    context,
    page,
    request,
  }) => {
    const errors: string[] = [];
    attachPageMonitors(page, "pushSettingsPage", errors);

    const manifestResponse = await request.get("/manifest.webmanifest");
    expect(manifestResponse.status()).toBe(200);
    await expect(manifestResponse.json()).resolves.toMatchObject({
      name: "Asides",
      display: "standalone",
    });

    const swResponse = await request.get("/sw.js");
    expect(swResponse.status()).toBe(200);
    expect(await swResponse.text()).toContain("showNotification");

    await signInAs(context, betaFixture.users.owner);
    await page.goto("/settings/notifications");
    await assertNoHorizontalOverflow(page);

    await expect(
      page.getByRole("heading", { name: "Notifications", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("switch", { name: "Questions and follow-ups" }),
    ).toBeChecked();
    await expect(
      page.getByRole("switch", { name: "Answers to my questions" }),
    ).toBeChecked();
    await expect(
      page.getByRole("switch", { name: "Likes and new followers" }),
    ).not.toBeChecked();
    await expect(page.locator('[data-slot="checkbox"]')).toHaveCount(0);

    await page.getByRole("switch", { name: "Likes and new followers" }).click();
    await page.getByRole("button", { name: "Save preferences" }).click();
    await expectToast(page, "Notification preferences saved.");

    await page.reload();
    await expect(
      page.getByRole("switch", { name: "Likes and new followers" }),
    ).toBeChecked();

    expect(errors).toEqual([]);
  });
});

async function gotoAndWaitForRealtimeStream(page: Page, path: string) {
  const state = { joined: false, webSocketOpened: false };
  let resolveJoined: (() => void) | undefined;
  const joinedPromise = new Promise<void>((resolve) => {
    resolveJoined = resolve;
  });

  const handleWebSocket = (ws: WebSocket) => {
    if (!ws.url().includes("/realtime/v1/websocket")) {
      return;
    }
    state.webSocketOpened = true;
    ws.on("framereceived", (frame) => {
      if (
        typeof frame.payload === "string" &&
        frame.payload.includes("phx_reply") &&
        frame.payload.includes('"status":"ok"') &&
        !frame.payload.includes("heartbeat")
      ) {
        state.joined = true;
        resolveJoined?.();
      }
    });
  };

  page.on("websocket", handleWebSocket);

  try {
    const streamResponsePromise = page.waitForResponse(
      (response) =>
        (response.url().includes("/api/notifications/dev-stream") ||
          response.url().includes("/api/notifications/realtime-token")) &&
        response.status() === 200,
    );
    await page.goto(path);
    const response = await streamResponsePromise;
    if (
      response.url().includes("/api/notifications/realtime-token") &&
      !state.joined
    ) {
      await new Promise<void>((resolve, reject) => {
        const timeoutId = setTimeout(() => {
          reject(
            new Error(
              state.webSocketOpened
                ? "Timed out waiting for Supabase Realtime channel join"
                : "Timed out waiting for Supabase Realtime websocket",
            ),
          );
        }, 10_000);
        void joinedPromise.then(() => {
          clearTimeout(timeoutId);
          resolve();
        });
      });
    }
  } finally {
    page.off("websocket", handleWebSocket);
  }
}

async function submitPublicQuestion({
  attributed = false,
  page,
  questionText,
  username,
}: {
  attributed?: boolean;
  page: Page;
  questionText: string;
  username: string;
}) {
  await page.goto(`/${username}`);
  await page.waitForTimeout(1_600);

  if (attributed) {
    await page.getByRole("switch", { name: "Anonymous" }).click();
    const attributedSwitch = page.getByRole("switch", { name: "Your profile" });
    await expect(attributedSwitch).not.toBeChecked();
    await expect(attributedSwitch).toHaveAttribute(
      "data-identity",
      "attributed",
    );
  }

  await page.getByRole("textbox", { name: "Question", exact: true }).fill(questionText);
  await page.getByRole("button", { name: "Send question" }).click();
  await expectToast(page, "Question sent.");
}

function getNotificationsBadgeDot(page: Page) {
  return page
    .getByRole("navigation", { name: "Primary app navigation" })
    .getByRole("link", { name: "Notifications" })
    .locator(".bg-accent");
}

function getProjectContextOptions(projectName: string) {
  const baseOptions = { baseURL: playwrightAppUrl };

  if (projectName === "mobile-chrome") {
    return {
      ...baseOptions,
      viewport: { width: 393, height: 851 },
      hasTouch: true,
      isMobile: true,
    };
  }

  return baseOptions;
}

function attachPageMonitors(page: Page, label: string, errors: string[]) {
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(`[${label}] console.error: ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => {
    errors.push(`[${label}] pageerror: ${error.message}`);
  });
  page.on("response", (response) => {
    if (response.status() >= 500) {
      errors.push(
        `[${label}] HTTP ${String(response.status())} for ${response.url()}`,
      );
    }
  });
}

async function assertNoHorizontalOverflow(page: Page) {
  const hasOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(hasOverflow).toBe(false);
}

async function signInAs(
  context: BrowserContext,
  user: Parameters<typeof createBetaSessionCookie>[0]["user"],
) {
  await context.addCookies([
    createBetaSessionCookie({
      appUrl: playwrightAppUrl,
      ...(authSecret === undefined ? {} : { secret: authSecret }),
      user,
    }),
  ]);
}

function getDatabaseUrl() {
  if (databaseUrl === undefined) {
    throw new Error("DATABASE_URL is required for realtime E2E tests.");
  }

  return databaseUrl;
}

function getPool(pool: Pool | undefined) {
  if (pool === undefined) {
    throw new Error("Realtime E2E test pool was not initialized.");
  }

  return pool;
}

async function expectToast(page: Page, text: string | RegExp) {
  await expect(
    page.locator("[data-sonner-toast]").filter({ hasText: text }).first(),
  ).toBeVisible();
}
