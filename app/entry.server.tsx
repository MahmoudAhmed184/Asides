import { PassThrough } from "node:stream";
import { randomUUID } from "node:crypto";
import { createReadableStreamFromReadable } from "@react-router/node";
import { isbot } from "isbot";
import type { EntryContext, RouterContextProvider } from "react-router";
import { ServerRouter } from "react-router";
import { renderToPipeableStream } from "react-dom/server";

export const streamTimeout = 5_000;

const publicDataCacheControl = "public, max-age=30, stale-while-revalidate=120";
const privateNoStoreCacheControl = "private, no-store";

export default function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  routerContext: EntryContext,
  _loadContext: RouterContextProvider,
) {
  return new Promise<Response>((resolve, reject) => {
    let shellRendered = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const clearAbortTimeout = () => {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
        timeoutId = undefined;
      }
    };

    const userAgent = request.headers.get("user-agent");
    const readyOption =
      (userAgent !== null && isbot(userAgent)) || routerContext.isSpaMode
        ? "onAllReady"
        : "onShellReady";

    const { pipe, abort } = renderToPipeableStream(
      <ServerRouter context={routerContext} url={request.url} />,
      {
        [readyOption]() {
          shellRendered = true;
          const body = new PassThrough();
          body.once("close", clearAbortTimeout);
          body.once("error", clearAbortTimeout);
          const stream = createReadableStreamFromReadable(body);

          applyDocumentResponseHeaders(responseHeaders, responseStatusCode);
          resolve(
            new Response(stream, {
              headers: responseHeaders,
              status: responseStatusCode,
            }),
          );
          pipe(body);
        },
        onShellError(error) {
          clearAbortTimeout();
          handleError(error, { request });
          reject(normalizeError(error));
        },
        onError(error) {
          responseStatusCode = 500;
          if (shellRendered) {
            handleError(error, { request });
          }
        },
      },
    );

    timeoutId = setTimeout(abort, streamTimeout + 1_000);
    timeoutId.unref();
  });
}

export function handleDataRequest(
  response: Response,
  { request }: { request: Request },
) {
  const headers = new Headers(response.headers);

  if (response.status >= 500) {
    headers.set("Cache-Control", "no-store");
  } else if (request.method !== "GET" && request.method !== "HEAD") {
    if (!headers.has("Cache-Control")) {
      headers.set("Cache-Control", privateNoStoreCacheControl);
    }
  } else {
    if (!headers.has("Cache-Control")) {
      const isPubliclyCacheable =
        response.status === 200 &&
        !request.headers.has("Cookie") &&
        !request.headers.has("Authorization") &&
        !headers.has("Set-Cookie");

      headers.set(
        "Cache-Control",
        isPubliclyCacheable
          ? publicDataCacheControl
          : privateNoStoreCacheControl,
      );
    }

    appendVaryHeader(headers, "Cookie");
  }

  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  });
}

function applyDocumentResponseHeaders(
  headers: Headers,
  responseStatusCode: number,
) {
  headers.set("Content-Type", "text/html");

  if (responseStatusCode >= 500) {
    headers.set("Cache-Control", "no-store");
  } else if (!headers.has("Cache-Control")) {
    headers.set("Cache-Control", privateNoStoreCacheControl);
  }
}

function appendVaryHeader(headers: Headers, value: string) {
  const existing = headers.get("Vary");

  if (existing === null || existing.trim() === "") {
    headers.set("Vary", value);
    return;
  }

  const existingValues = existing
    .split(",")
    .map((headerValue) => headerValue.trim().toLowerCase());

  if (existingValues.includes(value.toLowerCase())) {
    return;
  }

  headers.set("Vary", `${existing}, ${value}`);
}

export function handleError(
  error: unknown,
  { request }: { request: Request },
) {
  if (request.signal.aborted || isAbortError(error)) {
    return;
  }

  console.error(
    JSON.stringify({
      event: "request_error",
      errorId: randomUUID(),
      method: request.method,
      url: request.url,
      userAgent: request.headers.get("user-agent"),
      error: serializeError(error),
    }),
  );
}

function isAbortError(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}

function serializeError(error: unknown) {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
    };
  }

  return {
    name: "UnknownError",
    message: String(error),
  };
}

function normalizeError(error: unknown) {
  return error instanceof Error ? error : new Error(String(error));
}
