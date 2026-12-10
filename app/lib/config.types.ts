import type { ServerEnv } from "~/lib/env.server";

export interface PublicAppConfig {
  appName: string;
  appUrl: string;
  betaNoindex: boolean;
  realtimeEnabled?: boolean | undefined;
  realtimeDevStreamEnabled?: boolean | undefined;
  webPushEnabled?: boolean | undefined;
  environment?: ServerEnv["NODE_ENV"] | undefined;
}

export interface AuthProviderStatus {
  databaseConfigured: boolean;
  googleConfigured: boolean;
}
