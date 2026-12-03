export interface AppShellData {
  session?:
    | {
        profile: {
          username: string;
          displayName: string;
        };
      }
    | undefined;
  profileHref: string;
  unreadNotificationCount: number;
}

export interface UnreadNotificationCountData {
  profileHref: string;
  unreadNotificationCount: number;
}
