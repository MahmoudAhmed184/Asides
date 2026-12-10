export type * from "~/features/settings/services/account-settings.service.server";
export type * from "~/features/settings/services/notification-settings.service.server";
export type * from "~/features/settings/services/privacy-settings.service.server";
export type * from "~/features/settings/services/profile-settings.service.server";
export type * from "~/features/settings/services/safety-settings.service.server";
export type * from "~/features/question-generation/question-generation-settings.service.server";

export interface SettingsRouteContext {
  isSuspended: boolean;
}
