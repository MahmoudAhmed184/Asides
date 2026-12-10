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
const unsupportedGlyphPattern =
  /(?:\p{Extended_Pictographic}|\u200D|\uFE0E|\uFE0F)/gu;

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
  const rawDisplayName = profile.displayName.trim();
  const sanitizedDisplayName = sanitizeOgText(rawDisplayName);
  const displayName =
    sanitizedDisplayName.length > 0 ? sanitizedDisplayName : profile.username;
  const normalizedBio =
    profile.bio === null ? "" : sanitizeOgText(profile.bio);
  const bodyCopy =
    normalizedBio.length > 0
      ? normalizedBio
      : getEmptyBioFallback(askMode, profile.appName);
  const displayNameDirection = getQuestionDirection(displayName);
  const bodyDirection =
    normalizedBio.length > 0 ? getQuestionDirection(normalizedBio) : "ltr";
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
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: colors.card,
        color: colors.foreground,
        fontFamily: bodyFontFamily,
      }}
    >
      {/* Top editorial accent rule */}
      <div
        style={{
          width: "100%",
          height: "6px",
          backgroundColor: colors.primary,
          flexShrink: 0,
        }}
      />

      {/* Header row */}
      <div
        style={{
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "32px 60px 8px 60px",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            gap: "14px",
          }}
        >
          <AsidesDocumentMark />
          <div
            style={{
              display: "flex",
              fontFamily: displayFontFamily,
              fontSize: "32px",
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
            padding: "10px 22px",
            borderRadius: "9999px",
            backgroundColor: copy.statusBackground,
            border: `1px solid ${colors.border}`,
            color: copy.statusColor,
            fontFamily: bodyFontFamily,
            fontSize: "20px",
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
          gap: "36px",
          padding: "16px 60px",
        }}
      >
        {avatarDataUri !== null ? (
          <img
            alt=""
            height={140}
            src={avatarDataUri}
            style={{
              width: "140px",
              height: "140px",
              borderRadius: "9999px",
              border: `2px solid ${colors.border}`,
              objectFit: "cover",
              flexShrink: 0,
            }}
            width={140}
          />
        ) : (
          <div
            style={{
              width: "140px",
              height: "140px",
              borderRadius: "9999px",
              backgroundColor: colors.secondary,
              border: `2px solid ${colors.border}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              fontFamily: displayFontFamily,
              fontSize: "58px",
              fontWeight: 600,
              color: colors.primary,
              lineHeight: 1,
            }}
          >
            {getAvatarInitial(rawDisplayName, profile.username)}
          </div>
        )}

        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: isRtlPrimary ? "flex-end" : "flex-start",
            gap: "8px",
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
              lineHeight: 1.15,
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
              fontSize: "26px",
              fontWeight: 500,
              lineHeight: 1.3,
              color: colors.mutedForeground,
              direction: "ltr",
            }}
          >
            @{profile.username}
          </div>

          <div
            style={{
              display: "block",
              lineClamp: 2,
              width: "100%",
              marginTop: "6px",
              fontFamily: bodyFontFamily,
              fontSize: "28px",
              fontWeight: 400,
              lineHeight: 1.42,
              color: colors.mutedForeground,
              direction: bodyDirection,
              textAlign: bodyDirection === "rtl" ? "right" : "left",
              wordBreak: "break-word",
              overflowWrap: "anywhere",
              textOverflow: "ellipsis",
              overflow: "hidden",
            }}
          >
            {bodyCopy}
          </div>
        </div>
      </div>

      {/* Footer strip: keep bottom-left clear so X's domain pill does not cover text */}
      <div
        style={{
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "flex-end",
          gap: "24px",
          backgroundColor: colors.surface,
          borderTop: `1px solid ${colors.border}`,
          padding: "20px 60px",
        }}
      >
        <div
          style={{
            display: "flex",
            fontFamily: monoFontFamily,
            fontSize: "21px",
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
            padding: "13px 26px",
            borderRadius: "9999px",
            backgroundColor: colors.primary,
            color: colors.primaryForeground,
            fontFamily: bodyFontFamily,
            fontSize: "21px",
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
  );
}

function AsidesDocumentMark() {
  return (
    <svg
      fill="none"
      height="36"
      viewBox="0 0 24 24"
      width="36"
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
      height="20"
      viewBox="0 0 24 24"
      width="20"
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
    return 42;
  }

  if (length > 22) {
    return 48;
  }

  return 58;
}

function getEmptyBioFallback(askMode: ProfileOgAskMode, appName: string): string {
  switch (askMode) {
    case "paused":
      return "Not accepting new questions right now.";
    case "anonymous":
      return `Ask me anything anonymously on ${appName}.`;
    case "open":
      return `Ask me a question on ${appName}.`;
  }
}

function sanitizeOgText(value: string): string {
  let withoutControl = "";

  for (const character of value) {
    const codePoint = character.codePointAt(0) ?? 0;

    if (codePoint >= 0x20 && codePoint !== 0x7f) {
      withoutControl += character;
    } else {
      withoutControl += " ";
    }
  }

  return withoutControl
    .replaceAll(unsupportedGlyphPattern, " ")
    .replaceAll(/\s+/g, " ")
    .trim();
}

function getAvatarInitial(displayName: string, username: string): string {
  for (const character of displayName) {
    if (firstReadableCharacterPattern.test(character)) {
      return character.toUpperCase();
    }
  }

  return (Array.from(username)[0] ?? "A").toUpperCase();
}

function formatCanonicalProfilePath(appUrl: string, username: string): string {
  try {
    return `${new URL(appUrl).host}/${username}`;
  } catch {
    return `/${username}`;
  }
}
