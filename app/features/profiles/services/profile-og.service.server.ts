import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { Resvg, initWasm } from "@resvg/resvg-wasm";
import { createElement } from "react";
import satori, { type Font } from "satori";

import {
  isAllowedProxiedAvatarUrl,
  normalizeOgAvatarFetchUrl,
} from "~/features/profiles/avatar-url";
import {
  ProfileOgCard,
  type ProfileOgCardData,
} from "~/features/profiles/services/profile-og-card";

const require = createRequire(import.meta.url);

export const PROFILE_OG_WIDTH = 1200;
export const PROFILE_OG_HEIGHT = 630;

const avatarFetchTimeoutMilliseconds = 1_500;
const maxAvatarBytes = 512 * 1024;
const avatarAcceptHeader = "image/png,image/jpeg;q=0.9";
const arabicScriptPattern = /\p{Script=Arabic}/u;

let wasmInitPromise: Promise<void> | undefined;
let cachedBaseFonts: Font[] | undefined;
let cachedArabicFonts: Font[] | undefined;

export type ProfileOgRenderInput = ProfileOgCardData;

/**
 * Renders a 1200x630 PNG Open Graph card for an active public profile.
 */
export async function renderProfileOgImage(
  input: ProfileOgRenderInput,
): Promise<Uint8Array> {
  await ensureResvgInitialized();

  const needsArabicFonts = arabicScriptPattern.test(
    `${input.displayName} ${input.bio ?? ""}`,
  );
  const fonts = getFonts(needsArabicFonts);
  const avatarDataUri = await fetchSafeAvatarDataUri(input.avatarUrl);

  try {
    return await renderCardToPng({ input, fonts, avatarDataUri });
  } catch (error) {
    if (avatarDataUri === null) {
      throw error;
    }

    // Fall back to the monogram avatar if an upstream PNG/JPEG fails Satori or Resvg decoding.
    return renderCardToPng({ input, fonts, avatarDataUri: null });
  }
}

async function renderCardToPng({
  input,
  fonts,
  avatarDataUri,
}: {
  input: ProfileOgRenderInput;
  fonts: Font[];
  avatarDataUri: string | null;
}): Promise<Uint8Array> {
  const svg = await satori(
    createElement(ProfileOgCard, {
      avatarDataUri,
      height: PROFILE_OG_HEIGHT,
      profile: input,
      width: PROFILE_OG_WIDTH,
    }),
    {
      width: PROFILE_OG_WIDTH,
      height: PROFILE_OG_HEIGHT,
      fonts,
    },
  );

  const resvg = new Resvg(svg, {
    fitTo: {
      mode: "width",
      value: PROFILE_OG_WIDTH,
    },
  });

  try {
    const rendered = resvg.render();

    try {
      return rendered.asPng();
    } finally {
      rendered.free();
    }
  } finally {
    resvg.free();
  }
}

function readTracedAsset(
  cwdAssetPath: string,
  resolveFallbackPath: () => string,
): Buffer {
  try {
    return readFileSync(cwdAssetPath);
  } catch {
    return readFileSync(resolveFallbackPath());
  }
}

async function ensureResvgInitialized(): Promise<void> {
  if (wasmInitPromise === undefined) {
    // Keep join(process.cwd(), "node_modules/...") literal so @vercel/nft includes binaries in Vercel Lambdas.
    const wasmBytes = readTracedAsset(
      join(process.cwd(), "node_modules/@resvg/resvg-wasm/index_bg.wasm"),
      () => require.resolve("@resvg/resvg-wasm/index_bg.wasm"),
    );

    wasmInitPromise = initWasm(wasmBytes).catch((error: unknown) => {
      wasmInitPromise = undefined;
      throw error;
    });
  }

  await wasmInitPromise;
}

function getFonts(includeArabic: boolean): Font[] {
  cachedBaseFonts ??= [
    {
      name: "Playfair Display",
      data: readTracedAsset(
        join(
          process.cwd(),
          "node_modules/@fontsource/playfair-display/files/playfair-display-latin-600-normal.woff2",
        ),
        () =>
          require.resolve(
            "@fontsource/playfair-display/files/playfair-display-latin-600-normal.woff2",
          ),
      ),
      weight: 600,
      style: "normal",
    },
    {
      name: "Playfair Display Ext",
      data: readTracedAsset(
        join(
          process.cwd(),
          "node_modules/@fontsource/playfair-display/files/playfair-display-latin-ext-600-normal.woff2",
        ),
        () =>
          require.resolve(
            "@fontsource/playfair-display/files/playfair-display-latin-ext-600-normal.woff2",
          ),
      ),
      weight: 600,
      style: "normal",
    },
    {
      name: "Plus Jakarta Sans",
      data: readTracedAsset(
        join(
          process.cwd(),
          "node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-400-normal.woff2",
        ),
        () =>
          require.resolve(
            "@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-400-normal.woff2",
          ),
      ),
      weight: 400,
      style: "normal",
    },
    {
      name: "Plus Jakarta Sans Ext",
      data: readTracedAsset(
        join(
          process.cwd(),
          "node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-ext-400-normal.woff2",
        ),
        () =>
          require.resolve(
            "@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-ext-400-normal.woff2",
          ),
      ),
      weight: 400,
      style: "normal",
    },
    {
      name: "Plus Jakarta Sans",
      data: readTracedAsset(
        join(
          process.cwd(),
          "node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-600-normal.woff2",
        ),
        () =>
          require.resolve(
            "@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-600-normal.woff2",
          ),
      ),
      weight: 600,
      style: "normal",
    },
    {
      name: "Plus Jakarta Sans Ext",
      data: readTracedAsset(
        join(
          process.cwd(),
          "node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-ext-600-normal.woff2",
        ),
        () =>
          require.resolve(
            "@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-ext-600-normal.woff2",
          ),
      ),
      weight: 600,
      style: "normal",
    },
    {
      name: "JetBrains Mono",
      data: readTracedAsset(
        join(
          process.cwd(),
          "node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2",
        ),
        () =>
          require.resolve(
            "@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2",
          ),
      ),
      weight: 500,
      style: "normal",
    },
  ];

  if (!includeArabic) {
    return cachedBaseFonts;
  }

  cachedArabicFonts ??= [
    {
      name: "Cairo",
      data: readTracedAsset(
        join(
          process.cwd(),
          "node_modules/@fontsource/cairo/files/cairo-arabic-400-normal.woff2",
        ),
        () =>
          require.resolve(
            "@fontsource/cairo/files/cairo-arabic-400-normal.woff2",
          ),
      ),
      weight: 400,
      style: "normal",
    },
    {
      name: "Cairo",
      data: readTracedAsset(
        join(
          process.cwd(),
          "node_modules/@fontsource/cairo/files/cairo-arabic-500-normal.woff2",
        ),
        () =>
          require.resolve(
            "@fontsource/cairo/files/cairo-arabic-500-normal.woff2",
          ),
      ),
      weight: 500,
      style: "normal",
    },
    {
      name: "Cairo",
      data: readTracedAsset(
        join(
          process.cwd(),
          "node_modules/@fontsource/cairo/files/cairo-arabic-600-normal.woff2",
        ),
        () =>
          require.resolve(
            "@fontsource/cairo/files/cairo-arabic-600-normal.woff2",
          ),
      ),
      weight: 600,
      style: "normal",
    },
  ];

  return [...cachedBaseFonts, ...cachedArabicFonts];
}

export async function fetchSafeAvatarDataUri(
  avatarUrl: string | null,
): Promise<string | null> {
  if (avatarUrl === null || !isAllowedProxiedAvatarUrl(avatarUrl)) {
    return null;
  }

  let response: Response;

  try {
    response = await fetch(normalizeOgAvatarFetchUrl(avatarUrl), {
      headers: {
        Accept: avatarAcceptHeader,
      },
      redirect: "error",
      signal: AbortSignal.timeout(avatarFetchTimeoutMilliseconds),
    });
  } catch {
    return null;
  }

  if (!response.ok) {
    return null;
  }

  const mimeType = getSupportedAvatarMimeType(
    response.headers.get("Content-Type"),
  );

  if (mimeType === null) {
    return null;
  }

  const contentLength = response.headers.get("Content-Length");

  if (contentLength !== null && Number(contentLength) > maxAvatarBytes) {
    return null;
  }

  const bytes = await readBoundedBody(response, maxAvatarBytes);

  if (bytes === null || !hasMatchingImageSignature(bytes, mimeType)) {
    return null;
  }

  return `data:${mimeType};base64,${Buffer.from(bytes).toString("base64")}`;
}

function getSupportedAvatarMimeType(
  contentTypeHeader: string | null,
): "image/png" | "image/jpeg" | null {
  if (contentTypeHeader === null) {
    return null;
  }

  const mimeType = contentTypeHeader.split(";", 1)[0]?.trim().toLowerCase();

  if (mimeType === "image/png" || mimeType === "image/jpeg") {
    return mimeType;
  }

  return null;
}

async function readBoundedBody(
  response: Response,
  maxBytes: number,
): Promise<Uint8Array | null> {
  const reader = response.body?.getReader();

  if (reader === undefined) {
    return null;
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    let result = await reader.read();

    while (!result.done) {
      const { value } = result;
      totalBytes += value.byteLength;

      if (totalBytes > maxBytes) {
        await reader.cancel();
        return null;
      }

      chunks.push(value);
      result = await reader.read();
    }
  } catch {
    return null;
  }

  if (totalBytes === 0) {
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

function hasMatchingImageSignature(
  bytes: Uint8Array,
  mimeType: "image/png" | "image/jpeg",
): boolean {
  if (mimeType === "image/png") {
    // Satori reads PNG IHDR width/height at byte offsets 18..23.
    return (
      bytes.byteLength >= 24 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }

  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  );
}
