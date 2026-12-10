import {
  isSupabaseRealtimeConfigured,
  isWebPushConfigured,
  serverEnv,
  type ServerEnv,
} from "~/lib/env.server";
import type { AuthProviderStatus, PublicAppConfig } from "~/lib/config.types";

export function getPublicAppConfig(
  environment: ServerEnv = serverEnv,
): PublicAppConfig {
  const realtimeEnabled = isSupabaseRealtimeConfigured(environment);

  return {
    appName: environment.APP_NAME,
    appUrl: environment.APP_URL,
    betaNoindex: environment.PUBLIC_BETA_NOINDEX,
    realtimeEnabled,
    realtimeDevStreamEnabled:
      !realtimeEnabled && environment.NODE_ENV !== "production",
    webPushEnabled: isWebPushConfigured(environment),
  };
}

export function getAuthProviderStatus(
  environment: ServerEnv = serverEnv,
): AuthProviderStatus {
  return {
    databaseConfigured: environment.DATABASE_URL !== undefined,
    googleConfigured:
      environment.GOOGLE_CLIENT_ID !== undefined &&
      environment.GOOGLE_CLIENT_SECRET !== undefined,
  };
}
