import { Flag, Settings, Share2 } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { Link } from "react-router";

import { toasterMountStore } from "~/components/shared/action-toast/action-toast";
import { Button } from "~/components/ui/button/button";
import { getAvatarImageSource } from "~/features/profiles/avatar-url";
import { ProfileBackLink } from "~/features/profiles/components/profile-back-link";
import type { PublicProfileView } from "~/features/profiles/types/profiles.types";
import { FollowButton } from "~/features/social/components/follow-button";
import type { FollowControlState } from "~/features/social/types/social.types";
import { cn } from "~/lib/utils";

const LazyPublicReportDialog = lazy(() =>
  import("~/features/moderation/components/public-report-dialog").then(
    (module) => ({ default: module.PublicReportDialog }),
  ),
);

interface ProfileHeaderProps {
  profile: PublicProfileView;
  betaNoindex?: boolean | undefined;
  canReport?: boolean | undefined;
  follow?: FollowControlState | undefined;
  isOwnerView?: boolean | undefined;
  backFallbackHref?: string | undefined;
}

export function ProfileHeader({
  backFallbackHref,
  betaNoindex = false,
  follow,
  canReport = false,
  isOwnerView = false,
  profile,
}: ProfileHeaderProps) {
  const showBackLink = !isOwnerView && backFallbackHref !== undefined;

  return (
    <section className="overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-card">
      {showBackLink || betaNoindex ? (
        <div className="flex min-h-10 items-center justify-between gap-3 border-b bg-surface px-4 py-2 sm:px-6">
          <div className="flex min-w-0 items-center">
            {showBackLink ? (
              <ProfileBackLink fallbackHref={backFallbackHref} />
            ) : (
              <span className="h-2" aria-hidden="true" />
            )}
          </div>
          {betaNoindex ? <BetaNoindexBadge /> : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-6 p-5 sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center">
            <div className="shrink-0">
              <ProfileAvatar profile={profile} />
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <h1 className="break-words font-serif text-3xl font-semibold leading-tight tracking-[-0.02em] text-foreground sm:text-4xl">
                {profile.displayName}
              </h1>
              <p className="break-all font-mono text-xs text-muted-foreground">
                @{profile.username}
              </p>
              {profile.bio === null ? null : (
                <p className="mt-1.5 max-w-2xl whitespace-pre-wrap break-words text-base leading-7 text-muted-foreground">
                  {profile.bio}
                </p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-start gap-2.5 sm:pt-1">
            {isOwnerView ? (
              <OwnerProfileActions profile={profile} />
            ) : follow === undefined ? null : (
              <>
                <FollowButton follow={follow} />
                <ProfileReportButton
                  canReport={canReport}
                  username={profile.username}
                />
              </>
            )}
          </div>
        </div>

        <ProfileCounts profile={profile} />
      </div>
    </section>
  );
}

export function ProfileReportButton({
  canReport,
  username,
}: {
  canReport: boolean;
  username: string;
}) {
  const [hasActivated, setHasActivated] = useState(false);
  const [open, setOpen] = useState(false);

  if (!canReport) {
    return null;
  }

  return (
    <>
      <Button
        aria-label="Report profile"
        onClick={() => {
          setHasActivated(true);
          setOpen(true);
        }}
        size="sm"
        type="button"
        variant="outline"
      >
        <Flag data-icon="inline-start" />
        Report
      </Button>
      {hasActivated ? (
        <Suspense fallback={null}>
          <LazyPublicReportDialog
            canReport={canReport}
            onOpenChange={setOpen}
            open={open}
            targetId={username}
            targetLabel="profile"
            targetType="profile"
            trigger="none"
          />
        </Suspense>
      ) : null}
    </>
  );
}

function OwnerProfileActions({ profile }: { profile: PublicProfileView }) {
  return (
    <>
      <Button
        onClick={() => {
          void copyProfileLink(profile.username);
        }}
        size="sm"
        type="button"
        variant="outline"
      >
        <Share2 data-icon="inline-start" />
        Share
      </Button>
      <Button asChild size="sm">
        <Link to="/settings/profile">
          <Settings data-icon="inline-start" />
          Edit profile
        </Link>
      </Button>
    </>
  );
}

async function copyProfileLink(username: string) {
  const profileUrl = new URL(`/${username}`, window.location.origin).toString();
  toasterMountStore.request();

  try {
    await navigator.clipboard.writeText(profileUrl);
    const [{ toast }] = await Promise.all([
      import("sonner"),
      toasterMountStore.whenReady(),
    ]);
    toast.success("Profile URL copied.", { id: "profile-url-copied" });
  } catch {
    const [{ toast }] = await Promise.all([
      import("sonner"),
      toasterMountStore.whenReady(),
    ]);
    toast.error("Could not copy profile URL.", {
      id: "profile-url-copy-unavailable",
    });
  }
}

function ProfileAvatar({ profile }: { profile: PublicProfileView }) {
  if (profile.avatarUrl !== null) {
    return (
      <img
        alt=""
        className="size-18 shrink-0 rounded-full border bg-muted object-cover sm:size-22"
        src={getAvatarImageSource(profile.avatarUrl)}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className="flex size-18 shrink-0 items-center justify-center rounded-full border bg-secondary font-serif text-2xl font-semibold text-primary sm:size-22 sm:text-3xl"
    >
      {profile.displayName.slice(0, 1).toUpperCase()}
    </span>
  );
}

function ProfileCounts({ profile }: { profile: PublicProfileView }) {
  const items: { label: string; value: number }[] = [
    { label: "Answers", value: profile.counts.answers },
  ];

  if (profile.counts.followers !== undefined) {
    items.push({ label: "Followers", value: profile.counts.followers });
  }

  if (profile.counts.following !== undefined) {
    items.push({ label: "Following", value: profile.counts.following });
  }

  if (profile.counts.reactions !== undefined) {
    items.push({ label: "Reactions", value: profile.counts.reactions });
  }

  return (
    <dl className="flex items-stretch rounded-xl border bg-surface/70">
      {items.map((item, index) => (
        <div
          key={item.label}
          className={cn(
            "flex min-w-0 flex-1 flex-col items-center gap-1 px-1.5 py-2.5 sm:px-6 sm:py-3.5",
            index > 0 && "border-l",
          )}
        >
          <dd className="font-mono text-lg font-semibold tabular-nums leading-none text-foreground sm:text-xl">
            {item.value}
          </dd>
          <dt className="text-xs font-medium text-muted-foreground">
            {item.label}
          </dt>
        </div>
      ))}
    </dl>
  );
}

export function BetaNoindexBadge() {
  return (
    <span className="font-mono text-xs text-muted-foreground">
      Noindex beta
    </span>
  );
}
