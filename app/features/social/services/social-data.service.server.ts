import { and, eq, inArray, sql } from "drizzle-orm";

import { getRuntimeDatabase, type RuntimeDatabase } from "~/db/client.server";
import { follows, likes } from "~/db/schema";

export interface ThreadItemLikeSummary {
  threadItemId: string;
  count: number;
  isLikedByViewer: boolean;
}

export interface PublicProfileSocialStats {
  followerCount: number;
  followingCount: number;
  isFollowedByViewer: boolean;
}

export async function findThreadItemLikeSummaries({
  database = getRuntimeDatabase(),
  threadItemIds,
  viewerProfileId,
}: {
  threadItemIds: readonly string[];
  viewerProfileId: string | undefined;
  database?: RuntimeDatabase;
}): Promise<Map<string, ThreadItemLikeSummary>> {
  const summaries = createEmptyLikeSummaryMap(threadItemIds);

  if (threadItemIds.length === 0) {
    return summaries;
  }

  const rows = await database
    .select({
      threadItemId: likes.threadItemId,
      count: sql<number>`count(*)::int`,
      viewerLikeCount:
        viewerProfileId === undefined
          ? sql<number>`0`
          : sql<number>`count(*) filter (where ${likes.profileId} = ${viewerProfileId})::int`,
    })
    .from(likes)
    .where(inArray(likes.threadItemId, [...threadItemIds]))
    .groupBy(likes.threadItemId);

  for (const row of rows) {
    summaries.set(row.threadItemId, {
      threadItemId: row.threadItemId,
      count: row.count,
      isLikedByViewer: row.viewerLikeCount > 0,
    });
  }

  return summaries;
}

export async function findPublicProfileSocialStats({
  database = getRuntimeDatabase(),
  includeCounts = true,
  profileId,
  viewerProfileId,
}: {
  profileId: string;
  viewerProfileId: string | undefined;
  includeCounts?: boolean | undefined;
  database?: RuntimeDatabase;
}): Promise<PublicProfileSocialStats> {
  const canFollow =
    viewerProfileId !== undefined && viewerProfileId !== profileId;

  if (!includeCounts) {
    if (!canFollow) {
      return {
        followerCount: 0,
        followingCount: 0,
        isFollowedByViewer: false,
      };
    }

    const isFollowedByViewer = await findViewerFollow({
      database,
      profileId,
      viewerProfileId,
    });

    return {
      followerCount: 0,
      followingCount: 0,
      isFollowedByViewer,
    };
  }

  const [row] = await database
    .select({
      followerCount: sql<number>`(select count(*)::int from ${follows} where ${follows.followedProfileId} = ${profileId})`,
      followingCount: sql<number>`(select count(*)::int from ${follows} where ${follows.followerProfileId} = ${profileId})`,
      isFollowedByViewer: canFollow
        ? sql<boolean>`exists(select 1 from ${follows} where ${follows.followerProfileId} = ${viewerProfileId} and ${follows.followedProfileId} = ${profileId})`
        : sql<boolean>`false`,
    })
    .from(sql`(select 1) as _profile_social_stats`);

  return {
    followerCount: row?.followerCount ?? 0,
    followingCount: row?.followingCount ?? 0,
    isFollowedByViewer: row?.isFollowedByViewer ?? false,
  };
}

function createEmptyLikeSummaryMap(threadItemIds: readonly string[]) {
  return new Map(
    threadItemIds.map((threadItemId) => [
      threadItemId,
      {
        threadItemId,
        count: 0,
        isLikedByViewer: false,
      },
    ]),
  );
}

async function findViewerFollow({
  database,
  profileId,
  viewerProfileId,
}: {
  database: RuntimeDatabase;
  profileId: string;
  viewerProfileId: string;
}) {
  const [row] = await database
    .select({ followedProfileId: follows.followedProfileId })
    .from(follows)
    .where(
      and(
        eq(follows.followerProfileId, viewerProfileId),
        eq(follows.followedProfileId, profileId),
      ),
    )
    .limit(1);

  return row !== undefined;
}
