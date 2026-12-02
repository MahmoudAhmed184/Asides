import {
  checkRateLimit,
  type RateLimitDecision,
  type RateLimitOptions,
} from "~/lib/rate-limit.server";
import { getRequestInfoHashes } from "~/lib/request-info.server";

const GOOGLE_SIGN_IN_HOURLY_WINDOW_SECONDS = 60 * 60;
const GOOGLE_SIGN_IN_IP_HOURLY_MAX = 20;

export async function checkGoogleSignInRateLimit({
  request,
  rateLimit = checkRateLimit,
}: {
  request: Request;
  rateLimit?: (options: RateLimitOptions) => Promise<RateLimitDecision>;
}) {
  const requestInfo = getRequestInfoHashes(request);

  return rateLimit({
    key: `google-sign-in:ip:${requestInfo.ipHash}:hourly`,
    max: GOOGLE_SIGN_IN_IP_HOURLY_MAX,
    windowSeconds: GOOGLE_SIGN_IN_HOURLY_WINDOW_SECONDS,
  });
}
