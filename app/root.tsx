import {
  lazy,
  Suspense,
  useCallback,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  data,
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  type ShouldRevalidateFunctionArgs,
  useLocation,
  useMatches,
  useRouteError,
} from "react-router";

import type { Route } from "./+types/root";
import "./app.css";

import { AppShellDataContext } from "~/components/layout/app-shell/app-shell-data-context";
import { toasterMountStore } from "~/components/shared/action-toast/action-toast";
import { BrandLogo } from "~/components/shared/brand-logo/brand-logo";
import { ThemeWatcher } from "~/components/shared/theme-watcher/theme-watcher";
import { usesAppShell } from "~/features/app-shell/app-shell-route";
import { loadAppShellData } from "~/features/app-shell/services/app-shell.service.server";
import { loadAnswerModalData } from "~/features/answers/services/answer-modal.service.server";
import {
  hasAnswerModalSearchParamChange,
  getAnswerModalParams,
} from "~/features/answers/answer-modal";
import { currentSessionContext } from "~/features/auth/auth.context";
import {
  getCurrentSessionSummaryWithHeaders,
  getCurrentSessionSummaryFromContext,
  isAuthRoutePathname,
  shouldBypassSessionCookieCache,
  toPublicSessionSummary,
  type PublicSessionSummary,
  withSessionCookieHeaders,
} from "~/features/auth/services/auth.service.server";
import { loadThreadModalData } from "~/features/threads/services/thread-modal.service.server";
import {
  getThreadModalParams,
  hasThreadModalSearchParamChange,
  type ThreadModalData,
} from "~/features/threads/thread-modal";
import { getPublicAppConfig } from "~/lib/config.server";
import type { PublicAppConfig } from "~/lib/config.types";
import type {
  AppShellData,
  UnreadNotificationCountData,
} from "~/types/app-shell-data";
import {
  createDocumentHeaders,
  mergeNoindexHeaders,
} from "~/lib/response.server";

const LazyAppShellNavigationHost = lazy(() =>
  import("~/components/layout/app-shell/app-shell").then((module) => ({
    default: module.AppShellNavigationHost,
  })),
);
const LazyThreadModalHost = lazy(() =>
  import("~/features/threads/components/thread-modal-host").then((module) => ({
    default: module.ThreadModalHost,
  })),
);
const LazyAnswerEditorModalHost = lazy(() =>
  import("~/features/answers/components/answer-editor-modal-host").then(
    (module) => ({
      default: module.AnswerEditorModalHost,
    }),
  ),
);
const LazyToaster = lazy(() =>
  import("~/components/ui/sonner/sonner").then((module) => ({
    default: module.Toaster,
  })),
);

const nonAppShellExactPathnames = new Set([
  "/",
  "/login",
  "/setup",
  "/setup/username-availability",
  "/terms",
  "/privacy",
  "/up",
  "/reports",
  "/likes",
  "/follows",
]);

const nonShellMutatingActionExactPathnames = new Set([
  "/likes",
  "/follows",
  "/reports",
  "/settings/privacy",
  "/settings/safety",
  "/settings/question-generation",
]);

export interface RootLoaderData {
  app: PublicAppConfig;
  shell: AppShellData | undefined;
  session: PublicSessionSummary;
  threadModal: ThreadModalData | undefined;
  answerModal: Awaited<ReturnType<typeof loadAnswerModalData>>;
}

export const middleware: Route.MiddlewareFunction[] = [
  async ({ context, request, url }, next) => {
    if (isAuthRoutePathname(url.pathname)) {
      context.set(currentSessionContext, { status: "anonymous" });
      return next();
    }

    const sessionResult = await getCurrentSessionSummaryWithHeaders(request, {
      disableCookieCache: shouldBypassSessionCookieCache(url.pathname),
    });

    context.set(currentSessionContext, sessionResult.session);

    return withSessionCookieHeaders(await next(), sessionResult.headers);
  },
];

export async function loader({ context, request }: Route.LoaderArgs) {
  const session = getCurrentSessionSummaryFromContext(context);
  const url = new URL(request.url);
  const searchParams = url.searchParams;
  const answerParams = getAnswerModalParams(searchParams);
  const threadParams = getThreadModalParams(searchParams);
  const [shell, threadModal, answerModal] = await Promise.all([
    session.status === "authenticated" &&
    session.profileStatus === "complete" &&
    shouldLoadAppShellData(url.pathname)
      ? loadAppShellData({ session })
      : Promise.resolve(undefined),
    answerParams === undefined && threadParams !== undefined
      ? loadThreadModalData({ request, session })
      : Promise.resolve(undefined),
    threadParams === undefined && answerParams !== undefined
      ? loadAnswerModalData({ request, session })
      : Promise.resolve(undefined),
  ]);

  const loaderData: RootLoaderData = {
    app: getPublicAppConfig(),
    shell,
    session: toPublicSessionSummary(session),
    threadModal,
    answerModal,
  };

  return data(loaderData, {
    headers: createDocumentHeaders({
      hasCookie: request.headers.has("Cookie"),
      isAuthenticated: session.status === "authenticated",
    }),
  });
}

export function shouldRevalidate({
  actionStatus,
  currentUrl,
  defaultShouldRevalidate,
  formAction,
  formMethod,
  nextUrl,
}: ShouldRevalidateFunctionArgs) {
  if (hasAuthenticationBoundaryChange(currentUrl, nextUrl)) {
    return true;
  }

  if (
    currentUrl.pathname !== nextUrl.pathname &&
    !shouldLoadAppShellData(currentUrl.pathname) &&
    shouldLoadAppShellData(nextUrl.pathname)
  ) {
    return true;
  }

  if (isMutation(formMethod)) {
    if (actionStatus !== undefined && actionStatus >= 400) {
      return false;
    }

    if (isNonShellMutatingFormAction(formAction, currentUrl)) {
      return false;
    }

    return true;
  }

  if (
    hasThreadModalSearchParamChange(currentUrl, nextUrl) ||
    hasAnswerModalSearchParamChange(currentUrl, nextUrl)
  ) {
    const hasNextModalParams =
      getThreadModalParams(nextUrl.searchParams) !== undefined ||
      getAnswerModalParams(nextUrl.searchParams) !== undefined;

    if (hasNextModalParams) {
      return true;
    }

    if (!defaultShouldRevalidate) {
      return false;
    }
  }

  if (currentUrl.pathname !== nextUrl.pathname) {
    return false;
  }

  return defaultShouldRevalidate;
}

function normalizePathname(pathname: string) {
  return pathname.length > 1 && pathname.endsWith("/")
    ? pathname.slice(0, -1)
    : pathname;
}

function shouldLoadAppShellData(pathname: string) {
  const normalizedPathname = normalizePathname(pathname);

  if (nonAppShellExactPathnames.has(normalizedPathname)) {
    return false;
  }

  if (
    normalizedPathname === "/admin" ||
    normalizedPathname.startsWith("/admin/") ||
    normalizedPathname === "/api" ||
    normalizedPathname.startsWith("/api/")
  ) {
    return false;
  }

  return true;
}

function isNonShellMutatingFormAction(
  formAction: string | undefined,
  currentUrl: URL,
) {
  if (formAction === undefined) {
    return false;
  }

  const pathname = normalizePathname(new URL(formAction, currentUrl).pathname);

  return (
    nonShellMutatingActionExactPathnames.has(pathname) ||
    /^\/answers\/[^/]+\/actions$/.test(pathname)
  );
}

function isMutation(formMethod: string | undefined) {
  return formMethod !== undefined && formMethod.toUpperCase() !== "GET";
}

function hasAuthenticationBoundaryChange(currentUrl: URL, nextUrl: URL) {
  return (
    currentUrl.pathname !== nextUrl.pathname &&
    (isAuthenticationPath(currentUrl.pathname) ||
      isAuthenticationPath(nextUrl.pathname))
  );
}

function isAuthenticationPath(pathname: string) {
  return (
    pathname === "/login" ||
    pathname === "/setup" ||
    pathname === "/api/auth" ||
    pathname.startsWith("/api/auth/")
  );
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  const app = getPublicAppConfig();
  return mergeNoindexHeaders(new Headers(loaderHeaders), app.betaNoindex);
}

export function meta({ loaderData }: Route.MetaArgs) {
  const appName = loaderData?.app.appName ?? "Askora";
  const tags = [
    { title: appName },
    {
      name: "description",
      content:
        "A creator-owned Q&A foundation for receiving questions and publishing selected answers.",
    },
  ];

  if (loaderData?.app.betaNoindex) {
    tags.push({ name: "robots", content: "noindex,nofollow" });
  }

  return tags;
}

const themeBootstrapScript = `(function () {
  try {
    var stored = localStorage.getItem("theme");
    var dark =
      stored === "dark" ||
      (stored !== "light" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
  } catch (error) {}
})();`;

export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript }} />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App({ loaderData }: Route.ComponentProps) {
  const matches = useMatches();
  const location = useLocation();
  const shell = matches.some((match) => usesAppShell(match.handle))
    ? loaderData.shell
    : undefined;
  const [polledCount, setPolledCount] = useState<{
    baseShell: AppShellData;
    data: UnreadNotificationCountData;
  }>();
  const handleUnreadCountChange = useCallback(
    (nextData: UnreadNotificationCountData) => {
      if (shell !== undefined) {
        setPolledCount({ baseShell: shell, data: nextData });
      }
    },
    [shell],
  );
  const effectiveShell = useMemo(() => {
    if (
      shell === undefined ||
      polledCount?.baseShell !== shell ||
      polledCount.data.profileHref !== shell.profileHref
    ) {
      return shell;
    }

    return {
      ...shell,
      unreadNotificationCount: polledCount.data.unreadNotificationCount,
    };
  }, [polledCount, shell]);

  const searchParams = useMemo(
    () => new URLSearchParams(location.search),
    [location.search],
  );
  const activeThreadModal =
    getThreadModalParams(searchParams) !== undefined
      ? loaderData.threadModal
      : undefined;
  const activeAnswerModal =
    getAnswerModalParams(searchParams) !== undefined
      ? loaderData.answerModal
      : undefined;
  const [hasMountedThreadModal, setHasMountedThreadModal] = useState(
    activeThreadModal !== undefined,
  );
  const [hasMountedAnswerModal, setHasMountedAnswerModal] = useState(
    activeAnswerModal !== undefined,
  );

  if (activeThreadModal !== undefined && !hasMountedThreadModal) {
    setHasMountedThreadModal(true);
  }

  if (activeAnswerModal !== undefined && !hasMountedAnswerModal) {
    setHasMountedAnswerModal(true);
  }

  const toasterRequested = useSyncExternalStore(
    toasterMountStore.subscribe,
    toasterMountStore.getSnapshot,
    () => false,
  );
  const shouldMountToaster = shell !== undefined || toasterRequested;

  const content = (
    <>
      <Outlet />
      {shell === undefined ? null : (
        <Suspense fallback={null}>
          <LazyAppShellNavigationHost
            onUnreadCountChange={handleUnreadCountChange}
          />
        </Suspense>
      )}
      {hasMountedThreadModal ? (
        <Suspense fallback={null}>
          <LazyThreadModalHost modal={activeThreadModal} />
        </Suspense>
      ) : null}
      {hasMountedAnswerModal ? (
        <Suspense fallback={null}>
          <LazyAnswerEditorModalHost modal={activeAnswerModal} />
        </Suspense>
      ) : null}
      <ThemeWatcher />
      {shouldMountToaster ? (
        <Suspense fallback={null}>
          <LazyToaster />
        </Suspense>
      ) : null}
    </>
  );

  if (effectiveShell === undefined) {
    return content;
  }

  return (
    <AppShellDataContext.Provider value={effectiveShell}>
      {content}
    </AppShellDataContext.Provider>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  const title = isRouteErrorResponse(error)
    ? `${String(error.status)} ${error.statusText}`
    : "Something went wrong";
  const message =
    isRouteErrorResponse(error) && typeof error.data === "string"
      ? error.data
      : "The app could not render this route.";

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col justify-center px-5 py-12">
      <div className="flex flex-col gap-3 rounded-lg border bg-card p-6 text-card-foreground">
        <BrandLogo className="h-9" />
        <h1 className="font-serif text-3xl font-bold text-primary">{title}</h1>
        <p className="text-sm leading-6 text-muted-foreground">
          {message}
        </p>
      </div>
    </main>
  );
}
