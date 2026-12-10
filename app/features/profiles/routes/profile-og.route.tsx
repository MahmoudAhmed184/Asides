import { redirect } from "react-router";

import { USERNAME_PATTERN } from "~/features/profile-setup/username-policy";
import {
  createProfileOgVersion,
  resolvePublicProfile,
} from "~/features/profiles/queries/profile.queries.server";
import { renderProfileOgImage } from "~/features/profiles/services/profile-og.service.server";
import { createPublicNoindexHeaders } from "~/features/threads/public-thread-meta";
import { getPublicAppConfig } from "~/lib/config.server";

import type { Route } from "./+types/profile-og.route";

const versionedOgCacheControl =
  "public, max-age=86400, s-maxage=31536000, immutable";
const unversionedOgCacheControl =
  "public, max-age=60, s-maxage=300, stale-while-revalidate=3600";
const redirectOgCacheControl = "public, max-age=60";

export async function loader({ params, request }: Route.LoaderArgs) {
  const username = params.username;

  if (!USERNAME_PATTERN.test(username)) {
    return createUnavailableOgResponse();
  }

  const resolution = await resolvePublicProfile({ username });

  if (
    resolution.status === "not_found" ||
    resolution.status === "unavailable"
  ) {
    return createUnavailableOgResponse();
  }

  const app = getPublicAppConfig();

  if (resolution.status === "redirect") {
    const redirectHeaders = createPublicNoindexHeaders({
      loaderHeaders: new Headers({
        "Cache-Control": redirectOgCacheControl,
      }),
      noindex: app.betaNoindex,
    });

    return redirect(`/api/og/profile/${resolution.username}`, {
      headers: redirectHeaders,
    });
  }

  const { profile } = resolution;
  const expectedVersion = createProfileOgVersion(profile);
  const requestedVersion = new URL(request.url).searchParams.get("v");
  const cacheControl =
    requestedVersion === expectedVersion
      ? versionedOgCacheControl
      : unversionedOgCacheControl;

  const png = await renderProfileOgImage({
    ...profile,
    appName: app.appName,
    appUrl: app.appUrl,
  });

  const headers = createPublicNoindexHeaders({
    loaderHeaders: new Headers({
      "Cache-Control": cacheControl,
      "Content-Length": String(png.byteLength),
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Type": "image/png",
      "X-Content-Type-Options": "nosniff",
    }),
    noindex: app.betaNoindex,
  });

  return new Response(new Uint8Array(png), {
    headers,
    status: 200,
  });
}

function createUnavailableOgResponse() {
  const headers = createPublicNoindexHeaders({
    loaderHeaders: new Headers({
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
    }),
    noindex: true,
  });

  return new Response("Profile image unavailable", {
    headers,
    status: 404,
  });
}
