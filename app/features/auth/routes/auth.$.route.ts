import type { Route } from "./+types/auth.$.route";

import { auth } from "~/features/auth/services/auth.service.server";
import { checkGoogleSignInRateLimit } from "~/features/auth/services/google-sign-in-rate-limit.server";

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

  if (response.headers.has("Cache-Control")) {
    return response;
  }

  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");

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
