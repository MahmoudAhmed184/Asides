import type { Route } from "./+types/auth.$.route";

import { auth } from "~/features/auth/services/auth.service.server";
import { checkGoogleSignInRateLimit } from "~/features/auth/services/google-sign-in-rate-limit.server";
import {
  clearTemporaryInviteCookieHeader,
  TEMPORARY_INVITE_COOKIE_NAME,
} from "~/features/auth/services/invite.service.server";
import { checkMagicLinkRateLimit } from "~/features/auth/services/magic-link-rate-limit.server";
import { magicLinkRequestSchema } from "~/features/auth/validations/magic-link.validations";

const noStoreHeaders = { "Cache-Control": "no-store" };

export async function loader({ request, url }: Route.LoaderArgs) {
  if (isAuthHealthCheck(url)) {
    return Response.json({ status: "ok" }, { headers: noStoreHeaders });
  }

  return handleAuthRequest(request);
}

export async function action({ request }: Route.ActionArgs) {
  const rateLimitResponse = await checkDirectSignInRateLimit(request);

  if (rateLimitResponse !== undefined) {
    return rateLimitResponse;
  }

  return handleAuthRequest(request);
}

function isAuthHealthCheck(url: URL) {
  return url.pathname === "/api/auth/ok";
}

async function handleAuthRequest(request: Request) {
  const response = await auth.handler(request);
  const shouldClearCookie =
    shouldClearTemporaryInviteCookie(new URL(request.url).pathname) &&
    hasTemporaryInviteCookie(request);
  const needsCacheControl = !response.headers.has("Cache-Control");

  if (!shouldClearCookie && !needsCacheControl) {
    return response;
  }

  const headers = new Headers(response.headers);

  if (needsCacheControl) {
    headers.set("Cache-Control", "no-store");
  }

  if (shouldClearCookie) {
    headers.append("Set-Cookie", clearTemporaryInviteCookieHeader());
  }

  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  });
}

async function checkDirectSignInRateLimit(request: Request) {
  if (request.method.toUpperCase() !== "POST") {
    return undefined;
  }

  const pathname = normalizePathname(new URL(request.url).pathname);

  if (pathname === "/api/auth/sign-in/magic-link") {
    const email = await readMagicLinkEmail(request);

    if (email === undefined) {
      return undefined;
    }

    const decision = await checkMagicLinkRateLimit({ email, request });

    if (!decision.allowed) {
      return createRateLimitResponse(
        "Too many magic-link requests. Try again later.",
        decision.retryAfterSeconds,
      );
    }

    return undefined;
  }

  if (pathname === "/api/auth/sign-in/social") {
    const provider = await readSocialProvider(request);

    if (provider !== "google") {
      return undefined;
    }

    const decision = await checkGoogleSignInRateLimit({ request });

    if (!decision.allowed) {
      return createRateLimitResponse(
        "Too many Google sign-in requests. Try again later.",
        decision.retryAfterSeconds,
      );
    }
  }

  return undefined;
}

function normalizePathname(pathname: string) {
  return pathname.length > 1 && pathname.endsWith("/")
    ? pathname.slice(0, -1)
    : pathname;
}

async function readJsonRecord(request: Request) {
  try {
    const body: unknown = await request.clone().json();
    return typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

async function readMagicLinkEmail(request: Request) {
  const body = await readJsonRecord(request);
  const parsed = magicLinkRequestSchema.safeParse({ email: body?.email });
  return parsed.success ? parsed.data.email : undefined;
}

async function readSocialProvider(request: Request) {
  const body = await readJsonRecord(request);
  return typeof body?.provider === "string" ? body.provider : undefined;
}

function createRateLimitResponse(message: string, retryAfterSeconds: number) {
  return Response.json(
    {
      code: "TOO_MANY_REQUESTS",
      message,
    },
    {
      status: 429,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": String(retryAfterSeconds),
      },
    },
  );
}

function shouldClearTemporaryInviteCookie(pathname: string) {
  return pathname.includes("/callback/") || pathname.endsWith("/magic-link/verify");
}

function hasTemporaryInviteCookie(request: Request) {
  const cookieHeader = request.headers.get("cookie");

  if (cookieHeader === null) {
    return false;
  }

  const cookiePrefix = `${TEMPORARY_INVITE_COOKIE_NAME}=`;
  return cookieHeader
    .split(";")
    .some((cookie) => cookie.trim().startsWith(cookiePrefix));
}
