import {
  getProfileOgAskMode,
  type ProfileOgAskMode,
  type PublicProfile,
} from "~/features/profiles/queries/profile.queries.server";
import { getQuestionDirection } from "~/lib/question-direction";

export interface ProfileOgCardData
  extends Pick<
    PublicProfile,
    | "username"
    | "displayName"
    | "bio"
    | "avatarUrl"
    | "acceptingQuestions"
    | "anonymousQuestionsEnabled"
    | "askPermission"
    | "suspensionStatus"
  > {
  appName: string;
  appUrl: string;
}

const colors = {
  background: "#f6f5fa",
  card: "#fefdff",
  surface: "#f0eff5",
  border: "#d6d5dd",
  primary: "#452976",
  primaryForeground: "#fdfcfe",
  secondary: "#edecf3",
  foreground: "#110f19",
  mutedForeground: "#52515d",
} as const;

const askModeCopy: Record<
  ProfileOgAskMode,
  {
    statusLabel: string;
    ctaLabel: string;
    statusBackground: string;
    statusColor: string;
  }
> = {
  paused: {
    statusLabel: "Questions paused",
    ctaLabel: "View profile",
    statusBackground: colors.surface,
    statusColor: colors.mutedForeground,
  },
  anonymous: {
    statusLabel: "Ask anonymously",
    ctaLabel: "Ask me anything",
    statusBackground: colors.secondary,
    statusColor: colors.primary,
  },
  open: {
    statusLabel: "Ask a question",
    ctaLabel: "Ask me anything",
    statusBackground: colors.secondary,
    statusColor: colors.primary,
  },
};

const displayFontFamily =
  '"Playfair Display", "Playfair Display Ext", "Cairo"';
const bodyFontFamily =
  '"Plus Jakarta Sans", "Plus Jakarta Sans Ext", "Cairo"';
const monoFontFamily = '"JetBrains Mono"';
const firstReadableCharacterPattern = /\p{L}|\p{N}/u;

export function ProfileOgCard({
  avatarDataUri,
  height,
  profile,
  width,
}: {
  avatarDataUri: string | null;
  height: number;
  profile: ProfileOgCardData;
  width: number;
}) {
  const askMode = getProfileOgAskMode(profile);
  const copy = askModeCopy[askMode];
  const displayName = profile.displayName.trim();
  const normalizedBio =
    profile.bio === null ? "" : profile.bio.replaceAll(/\s+/g, " ").trim();
  const displayNameDirection = getQuestionDirection(displayName);
  const bioDirection = getQuestionDirection(normalizedBio);
  const isRtlPrimary = displayNameDirection === "rtl";
  const displayNameSize = getDisplayNameFontSize(displayName);
  const canonicalPath = formatCanonicalProfilePath(
    profile.appUrl,
    profile.username,
  );

  return (
    <div
      style={{
        width: `${String(width)}px`,
        height: `${String(height)}px`,
        boxSizing: "border-box",
        display: "flex",
        padding: "48px 56px",
        backgroundColor: colors.background,
        color: colors.foreground,
        fontFamily: bodyFontFamily,
      }}
    >
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: colors.card,
          border: `1px solid ${colors.border}`,
          borderRadius: "24px",
          overflow: "hidden",
          boxShadow: "0 4px 16px rgba(17, 15, 25, 0.04)",
        }}
      >
        {/* Header row */}
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "32px 44px 0 44px",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <AsidesDocumentMark />
            <div
              style={{
                display: "flex",
                fontFamily: displayFontFamily,
                fontSize: "28px",
                fontWeight: 600,
                letterSpacing: "-0.02em",
                color: colors.foreground,
                lineHeight: 1,
              }}
            >
              {profile.appName}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "10px 20px",
              borderRadius: "9999px",
              backgroundColor: copy.statusBackground,
              border: `1px solid ${colors.border}`,
              color: copy.statusColor,
              fontFamily: bodyFontFamily,
              fontSize: "18px",
              fontWeight: 600,
              lineHeight: 1.2,
            }}
          >
            {copy.statusLabel}
          </div>
        </div>

        {/* Profile identity & bio */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: isRtlPrimary ? "row-reverse" : "row",
            alignItems: "center",
            gap: "32px",
            padding: "20px 44px",
          }}
        >
          {avatarDataUri !== null ? (
            <img
              alt=""
              height={116}
              src={avatarDataUri}
              style={{
                width: "116px",
                height: "116px",
                borderRadius: "9999px",
                border: `2px solid ${colors.border}`,
                objectFit: "cover",
                flexShrink: 0,
              }}
              width={116}
            />
          ) : (
            <div
              style={{
                width: "116px",
                height: "116px",
                borderRadius: "9999px",
                backgroundColor: colors.secondary,
                border: `2px solid ${colors.border}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                fontFamily: displayFontFamily,
                fontSize: "50px",
                fontWeight: 600,
                color: colors.primary,
                lineHeight: 1,
              }}
            >
              {getAvatarInitial(displayName)}
            </div>
          )}

          <div
            style={{
              flex: 1,
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: isRtlPrimary ? "flex-end" : "flex-start",
              gap: "6px",
            }}
          >
            <div
              style={{
                display: "block",
                lineClamp: 2,
                width: "100%",
                fontFamily: displayFontFamily,
                fontSize: `${String(displayNameSize)}px`,
                fontWeight: 600,
                lineHeight: 1.18,
                letterSpacing: displayNameDirection === "rtl" ? "0em" : "-0.02em",
                color: colors.foreground,
                direction: displayNameDirection,
                textAlign: isRtlPrimary ? "right" : "left",
                wordBreak: "break-word",
                overflowWrap: "anywhere",
                textOverflow: "ellipsis",
                overflow: "hidden",
              }}
            >
              {displayName}
            </div>

            <div
              style={{
                display: "flex",
                fontFamily: monoFontFamily,
                fontSize: "22px",
                fontWeight: 500,
                lineHeight: 1.35,
                color: colors.mutedForeground,
                direction: "ltr",
              }}
            >
              @{profile.username}
            </div>

            {normalizedBio.length > 0 ? (
              <div
                style={{
                  display: "block",
                  lineClamp: 3,
                  width: "100%",
                  marginTop: "8px",
                  fontFamily: bodyFontFamily,
                  fontSize: "23px",
                  fontWeight: 400,
                  lineHeight: 1.48,
                  color: colors.mutedForeground,
                  direction: bioDirection,
                  textAlign: bioDirection === "rtl" ? "right" : "left",
                  wordBreak: "break-word",
                  overflowWrap: "anywhere",
                  textOverflow: "ellipsis",
                  overflow: "hidden",
                }}
              >
                {normalizedBio}
              </div>
            ) : null}
          </div>
        </div>

        {/* Footer strip */}
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: colors.surface,
            borderTop: `1px solid ${colors.border}`,
            padding: "20px 44px",
          }}
        >
          <div
            style={{
              display: "flex",
              fontFamily: monoFontFamily,
              fontSize: "20px",
              fontWeight: 500,
              color: colors.mutedForeground,
              lineHeight: 1.3,
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {canonicalPath}
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              gap: "10px",
              padding: "12px 24px",
              borderRadius: "9999px",
              backgroundColor: colors.primary,
              color: colors.primaryForeground,
              fontFamily: bodyFontFamily,
              fontSize: "20px",
              fontWeight: 600,
              lineHeight: 1.2,
              flexShrink: 0,
            }}
          >
            <span>{copy.ctaLabel}</span>
            <ArrowRightIcon />
          </div>
        </div>
      </div>
    </div>
  );
}

function AsidesDocumentMark() {
  return (
    <svg
      fill="none"
      height="32"
      viewBox="0 0 24 24"
      width="32"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M5 4.5A2.5 2.5 0 0 1 7.5 2h7.75L20 6.75V19.5A2.5 2.5 0 0 1 17.5 22h-10A2.5 2.5 0 0 1 5 19.5V4.5Z"
        stroke={colors.primary}
        strokeWidth="1.75"
      />
      <path
        d="M15 2v4.5a1 1 0 0 0 1 1H20"
        stroke={colors.primary}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.75"
      />
      <path
        d="M8.5 11.25h7M8.5 15h4.75"
        stroke={colors.primary}
        strokeLinecap="round"
        strokeWidth="1.75"
      />
    </svg>
  );
}

function ArrowRightIcon() {
  return (
    <svg
      fill="none"
      height="18"
      viewBox="0 0 24 24"
      width="18"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M5 12h14M13 6l6 6-6 6"
        stroke={colors.primaryForeground}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2.25"
      />
    </svg>
  );
}

function getDisplayNameFontSize(displayName: string): number {
  const length = Array.from(displayName).length;

  if (length > 34) {
    return 36;
  }

  if (length > 22) {
    return 42;
  }

  return 48;
}

function getAvatarInitial(displayName: string): string {
  for (const character of displayName) {
    if (firstReadableCharacterPattern.test(character)) {
      return character.toUpperCase();
    }
  }

  return (Array.from(displayName)[0] ?? "A").toUpperCase();
}

function formatCanonicalProfilePath(appUrl: string, username: string): string {
  try {
    return `${new URL(appUrl).host}/${username}`;
  } catch {
    return `/${username}`;
  }
}
