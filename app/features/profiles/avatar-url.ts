const proxiedAvatarHost = "lh3.googleusercontent.com";
const googleAvatarSizeModifier = "=s192-c";
const googleOgAvatarSizeModifier = "=s256-c";

export function getAvatarImageSource(avatarUrl: string) {
  return isAllowedProxiedAvatarUrl(avatarUrl)
    ? `/api/avatar?src=${encodeURIComponent(avatarUrl)}`
    : avatarUrl;
}

export function normalizeAvatarFetchUrl(source: string) {
  const parsedUrl = new URL(source);

  if (
    parsedUrl.hostname.toLowerCase() === proxiedAvatarHost &&
    !/=s\d+/.test(parsedUrl.pathname)
  ) {
    parsedUrl.pathname = `${parsedUrl.pathname}${googleAvatarSizeModifier}`;
  }

  return parsedUrl.toString();
}

export function normalizeOgAvatarFetchUrl(source: string) {
  const parsedUrl = new URL(source);

  if (parsedUrl.hostname.toLowerCase() === proxiedAvatarHost) {
    parsedUrl.pathname = parsedUrl.pathname.includes("=")
      ? parsedUrl.pathname.replace(/=[^/]*$/, googleOgAvatarSizeModifier)
      : `${parsedUrl.pathname}${googleOgAvatarSizeModifier}`;
  }

  return parsedUrl.toString();
}

export function isAllowedProxiedAvatarUrl(avatarUrl: string) {
  let parsedUrl: URL;

  try {
    parsedUrl = new URL(avatarUrl);
  } catch {
    return false;
  }

  return (
    parsedUrl.protocol === "https:" &&
    isAllowedAvatarHostname(parsedUrl.hostname) &&
    isGoogleAccountAvatarPath(parsedUrl.pathname)
  );
}

function isAllowedAvatarHostname(hostname: string) {
  const normalizedHostname = hostname.toLowerCase();

  return normalizedHostname === proxiedAvatarHost;
}

function isGoogleAccountAvatarPath(pathname: string) {
  return pathname === "/a" || pathname.startsWith("/a/");
}
