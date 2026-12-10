import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  isAllowedPushEndpointUrl,
  pushSubscriptionCreateSchema,
  pushSubscriptionDeleteSchema,
} from "~/features/notifications/validations/push.validations.server";

const validP256dh = Buffer.concat([
  Buffer.from([0x04]),
  randomBytes(64),
]).toString("base64url");
const validAuth = randomBytes(16).toString("base64url");

describe("push notification validation", () => {
  it("accepts public HTTPS push service endpoints", () => {
    expect(
      isAllowedPushEndpointUrl("https://fcm.googleapis.com/fcm/send/abc123"),
    ).toBe(true);
    expect(
      isAllowedPushEndpointUrl(
        "https://updates.push.services.mozilla.com/wpush/v2/token",
      ),
    ).toBe(true);
    expect(
      isAllowedPushEndpointUrl("https://web.push.apple.com/QBw_token"),
    ).toBe(true);
  });

  it("blocks non-HTTPS, localhost, internal domains, credentials, and IP literals", () => {
    const blocked = [
      "http://fcm.googleapis.com/fcm/send/abc123",
      "https://localhost/push",
      "https://sub.localhost/push",
      "https://internal.local/push",
      "https://metadata.internal/push",
      "https://redis/push",
      "https://127.0.0.1/push",
      "https://10.0.0.5/push",
      "https://169.254.169.254/latest/meta-data",
      "https://172.16.0.1/push",
      "https://192.168.1.1/push",
      "https://2130706433/push",
      "https://[::1]/push",
      "https://[::ffff:127.0.0.1]/push",
      "https://user:pass@fcm.googleapis.com/push",
      `https://fcm.googleapis.com/${"a".repeat(2040)}`,
    ];

    for (const candidate of blocked) {
      expect(isAllowedPushEndpointUrl(candidate)).toBe(false);
    }
  });

  it("validates and normalizes base64/base64url push keys", () => {
    const parsed = pushSubscriptionCreateSchema.safeParse({
      endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
      keys: {
        p256dh: Buffer.from(validP256dh, "base64url").toString("base64"),
        auth: Buffer.from(validAuth, "base64url").toString("base64"),
      },
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.keys.p256dh).toBe(validP256dh);
      expect(parsed.data.keys.auth).toBe(validAuth);
    }

    const wrongLeadingByte = Buffer.concat([
      Buffer.from([0x02]),
      randomBytes(64),
    ]).toString("base64url");
    expect(
      pushSubscriptionCreateSchema.safeParse({
        endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
        keys: { p256dh: wrongLeadingByte, auth: validAuth },
      }).success,
    ).toBe(false);

    expect(
      pushSubscriptionCreateSchema.safeParse({
        endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
        keys: { p256dh: validP256dh, auth: "short" },
      }).success,
    ).toBe(false);
  });

  it("validates delete payloads by endpoint or id", () => {
    expect(
      pushSubscriptionDeleteSchema.safeParse({
        endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
      }).success,
    ).toBe(true);
    expect(
      pushSubscriptionDeleteSchema.safeParse({ id: "sub_123" }).success,
    ).toBe(true);
    expect(
      pushSubscriptionDeleteSchema.safeParse({
        endpoint: "https://127.0.0.1/push",
      }).success,
    ).toBe(false);
  });
});
