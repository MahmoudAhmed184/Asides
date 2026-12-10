import { isIP } from "node:net";
import { z } from "zod";

export const MAX_PUSH_ENDPOINT_LENGTH = 2048;

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
]);

const BLOCKED_HOSTNAME_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".home.arpa",
] as const;

export function isAllowedPushEndpointUrl(value: string) {
  if (value.length === 0 || value.length > MAX_PUSH_ENDPOINT_LENGTH) {
    return false;
  }

  let parsed: URL;

  try {
    parsed = new URL(value);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") {
    return false;
  }

  if (parsed.username !== "" || parsed.password !== "") {
    return false;
  }

  const normalizedHost = parsed.hostname
    .replace(/^\[(.*)\]$/, "$1")
    .split("%")[0]
    ?.replace(/\.+$/, "")
    .toLowerCase();

  if (normalizedHost === undefined || normalizedHost.length === 0) {
    return false;
  }

  if (isIP(normalizedHost) !== 0) {
    return false;
  }

  if (
    BLOCKED_HOSTNAMES.has(normalizedHost) ||
    BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => normalizedHost.endsWith(suffix))
  ) {
    return false;
  }

  return normalizedHost.includes(".");
}

export function normalizePushKeyBase64Url(
  value: string,
  expectedByteLength: number,
  expectedLeadingByte?: number,
) {
  const trimmed = value.trim();

  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(trimmed)) {
    return undefined;
  }

  const standardBase64 = trimmed.replaceAll("-", "+").replaceAll("_", "/");
  const paddingLength = (4 - (standardBase64.length % 4)) % 4;
  const padded = `${standardBase64}${"=".repeat(paddingLength)}`;
  const decoded = Buffer.from(padded, "base64");

  if (decoded.length !== expectedByteLength) {
    return undefined;
  }

  if (
    expectedLeadingByte !== undefined &&
    decoded[0] !== expectedLeadingByte
  ) {
    return undefined;
  }

  const canonicalBase64 = decoded.toString("base64");
  const canonicalBase64Url = decoded.toString("base64url");

  if (trimmed !== canonicalBase64 && trimmed !== canonicalBase64Url) {
    return undefined;
  }

  return canonicalBase64Url;
}

const pushEndpointSchema = z
  .string()
  .trim()
  .min(1, "Push endpoint is required.")
  .max(MAX_PUSH_ENDPOINT_LENGTH, "Push endpoint is too long.")
  .refine(isAllowedPushEndpointUrl, {
    error: "Push endpoint must be a public HTTPS URL.",
  });

const pushP256dhSchema = z
  .string()
  .trim()
  .transform((value, context) => {
    const normalized = normalizePushKeyBase64Url(value, 65, 0x04);

    if (normalized === undefined) {
      context.addIssue({
        code: "custom",
        message: "Push p256dh key is invalid.",
      });
      return z.NEVER;
    }

    return normalized;
  });

const pushAuthSchema = z
  .string()
  .trim()
  .transform((value, context) => {
    const normalized = normalizePushKeyBase64Url(value, 16);

    if (normalized === undefined) {
      context.addIssue({
        code: "custom",
        message: "Push auth secret is invalid.",
      });
      return z.NEVER;
    }

    return normalized;
  });

export const pushSubscriptionCreateSchema = z.object({
  endpoint: pushEndpointSchema,
  keys: z.object({
    p256dh: pushP256dhSchema,
    auth: pushAuthSchema,
  }),
});

export const pushSubscriptionDeleteSchema = z.union([
  z.object({
    endpoint: pushEndpointSchema,
  }),
  z.object({
    id: z.string().trim().min(1, "Subscription id is required.").max(128),
  }),
]);

export type PushSubscriptionCreateInput = z.infer<
  typeof pushSubscriptionCreateSchema
>;
export type PushSubscriptionDeleteInput = z.infer<
  typeof pushSubscriptionDeleteSchema
>;
