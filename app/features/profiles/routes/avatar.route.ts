import { createHash } from "node:crypto";

import { isAllowedProxiedAvatarUrl } from "~/features/profiles/avatar-url";

const avatarFetchTimeoutMilliseconds = 5_000;
const maxAvatarBytes = 512 * 1024;
const defaultAvatarAcceptHeader = "image/avif,image/webp,image/*;q=0.8";
const googleAvatarSizeModifier = "=s192-c";
const proxiedAvatarCacheControl =
  "public, max-age=86400, stale-while-revalidate=604800";

export async function loader({ request }: { request: Request }) {
  const source = new URL(request.url).searchParams.get("src");

  if (source === null || !isAllowedProxiedAvatarUrl(source)) {
    return new Response("Invalid avatar source", { status: 400 });
  }

  const avatarResponse = await fetchAvatar(source, request);

  if (avatarResponse === null) {
    return new Response("Avatar unavailable", { status: 502 });
  }

  if (avatarResponse.status === 304) {
    const etag =
      avatarResponse.headers.get("ETag") ??
      getSingleIfNoneMatchEtag(request.headers.get("If-None-Match"));
    const lastModified = avatarResponse.headers.get("Last-Modified");

    return new Response(null, {
      headers: createNotModifiedAvatarHeaders({ etag, lastModified }),
      status: 304,
    });
  }

  if (!isImageResponse(avatarResponse)) {
    return new Response("Avatar unavailable", { status: 502 });
  }

  const body = await readAvatarBody(avatarResponse);

  if (body === null) {
    return new Response("Avatar unavailable", { status: 502 });
  }

  const etag = avatarResponse.headers.get("ETag") ?? createStrongEtag(body);
  const lastModified = avatarResponse.headers.get("Last-Modified");
  const ifNoneMatch = request.headers.get("If-None-Match");

  if (ifNoneMatch !== null && matchesIfNoneMatch(ifNoneMatch, etag)) {
    return new Response(null, {
      headers: createNotModifiedAvatarHeaders({ etag, lastModified }),
      status: 304,
    });
  }

  const ifModifiedSince = request.headers.get("If-Modified-Since");

  if (
    ifNoneMatch === null &&
    ifModifiedSince !== null &&
    lastModified !== null &&
    isNotModifiedSince(lastModified, ifModifiedSince)
  ) {
    return new Response(null, {
      headers: createNotModifiedAvatarHeaders({ etag, lastModified }),
      status: 304,
    });
  }

  return new Response(body, {
    headers: createAvatarResponseHeaders({
      bodyLength: body.byteLength,
      etag,
      lastModified,
      response: avatarResponse,
    }),
    status: 200,
  });
}

async function fetchAvatar(source: string, request: Request) {
  try {
    const response = await fetch(normalizeAvatarFetchUrl(source), {
      headers: createUpstreamAvatarHeaders(request),
      redirect: "error",
      signal: AbortSignal.timeout(avatarFetchTimeoutMilliseconds),
    });

    if (response.status === 304) {
      return response;
    }

    if (!response.ok) {
      return null;
    }

    const contentLength = response.headers.get("Content-Length");

    return contentLength !== null && Number(contentLength) > maxAvatarBytes
      ? null
      : response;
  } catch {
    return null;
  }
}

function normalizeAvatarFetchUrl(source: string) {
  const parsedUrl = new URL(source);

  if (
    parsedUrl.hostname.toLowerCase() === "lh3.googleusercontent.com" &&
    !/=s\d+/.test(parsedUrl.pathname)
  ) {
    parsedUrl.pathname = `${parsedUrl.pathname}${googleAvatarSizeModifier}`;
  }

  return parsedUrl.toString();
}

function createUpstreamAvatarHeaders(request: Request) {
  const headers = new Headers();

  headers.set(
    "Accept",
    request.headers.get("Accept") ?? defaultAvatarAcceptHeader,
  );

  const ifNoneMatch = request.headers.get("If-None-Match");

  if (ifNoneMatch !== null) {
    headers.set("If-None-Match", ifNoneMatch);
  }

  const ifModifiedSince = request.headers.get("If-Modified-Since");

  if (ifModifiedSince !== null) {
    headers.set("If-Modified-Since", ifModifiedSince);
  }

  return headers;
}

function isImageResponse(response: Response) {
  const contentType = response.headers.get("Content-Type")?.toLowerCase();

  return (
    contentType?.startsWith("image/") === true &&
    !contentType.startsWith("image/svg+xml")
  );
}

async function readAvatarBody(response: Response) {
  const reader = response.body?.getReader();

  if (reader === undefined) {
    return new Uint8Array();
  }
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    let result = await reader.read();

    while (!result.done) {
      const { value } = result;
      totalBytes += value.byteLength;

      if (totalBytes > maxAvatarBytes) {
        await reader.cancel();
        return null;
      }

      chunks.push(value);
      result = await reader.read();
    }
  } catch {
    return null;
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;

  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return body;
}

function createAvatarResponseHeaders({
  bodyLength,
  etag,
  lastModified,
  response,
}: {
  response: Response;
  bodyLength: number;
  etag: string;
  lastModified: string | null;
}) {
  const headers = new Headers();
  const contentType = response.headers.get("Content-Type");
  const contentLength = response.headers.get("Content-Length");

  if (contentType !== null) {
    headers.set("Content-Type", contentType);
  }

  headers.set("Content-Length", contentLength ?? String(bodyLength));
  headers.set("Cache-Control", proxiedAvatarCacheControl);
  headers.set("ETag", etag);
  headers.set("Vary", "Accept");

  if (lastModified !== null) {
    headers.set("Last-Modified", lastModified);
  }

  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Content-Security-Policy", "default-src 'none'; sandbox");

  return headers;
}

function createNotModifiedAvatarHeaders({
  etag,
  lastModified,
}: {
  etag: string | null;
  lastModified: string | null;
}) {
  const headers = new Headers();

  headers.set("Cache-Control", proxiedAvatarCacheControl);
  headers.set("Vary", "Accept");

  if (etag !== null) {
    headers.set("ETag", etag);
  }

  if (lastModified !== null) {
    headers.set("Last-Modified", lastModified);
  }

  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Content-Security-Policy", "default-src 'none'; sandbox");

  return headers;
}

function createStrongEtag(body: Uint8Array) {
  return `"${createHash("sha256").update(body).digest("base64url")}"`;
}

function getSingleIfNoneMatchEtag(ifNoneMatch: string | null) {
  if (ifNoneMatch === null) {
    return null;
  }

  const trimmed = ifNoneMatch.trim();

  if (trimmed === "" || trimmed === "*" || trimmed.includes(",")) {
    return null;
  }

  return trimmed;
}

function matchesIfNoneMatch(headerValue: string, etag: string) {
  const trimmed = headerValue.trim();

  if (trimmed === "*") {
    return true;
  }

  const normalizedTarget = normalizeWeakEtag(etag);

  for (const candidate of trimmed.split(",")) {
    if (normalizeWeakEtag(candidate.trim()) === normalizedTarget) {
      return true;
    }
  }

  return false;
}

function normalizeWeakEtag(etag: string) {
  return etag.startsWith("W/") ? etag.slice(2).trim() : etag;
}

function isNotModifiedSince(lastModified: string, ifModifiedSince: string) {
  const lastModifiedMs = Date.parse(lastModified);
  const ifModifiedSinceMs = Date.parse(ifModifiedSince);

  return (
    Number.isFinite(lastModifiedMs) &&
    Number.isFinite(ifModifiedSinceMs) &&
    lastModifiedMs <= ifModifiedSinceMs
  );
}
