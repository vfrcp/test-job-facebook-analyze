import { pool } from "../config/db";

export interface LeaderboardParams {
  startDate: string;
  endDate: string;
  limit?: number;
  offset?: number;
  isVerified?: boolean;
  restricted?: string;
}

export interface LeaderboardRow {
  profile_id: string;
  username: string;
  full_name: string;
  is_verified: boolean;
  posts_count: number;
  total_comments: number;
  avg_comments_per_post: number;
  followers_count: number | null;
  comments_per_1k_followers: number | null;
}

export interface LeaderboardResult {
  start_date: string;
  end_date: string;
  total: number;
  limit: number;
  offset: number;
  data: LeaderboardRow[];
}

/**
 * Rank profiles by engagement quality over a time window,
 * normalized by follower count.
 *
 * Core metric: (total_comments / followers_count) * 1000
 * Profiles with no follower data are still included but ranked last.
 */
export async function getLeaderboard(
  params: LeaderboardParams
): Promise<LeaderboardResult> {
  const {
    startDate,
    endDate,
    limit = 10,
    offset = 0,
    isVerified,
    restricted,
  } = params;

  const conditions: string[] = [
    "p.created_time >= $1",
    "p.created_time < $2",
  ];
  const values: unknown[] = [startDate, endDate];
  let paramIdx = 3;

  if (isVerified !== undefined) {
    conditions.push(`a.is_verified = $${paramIdx}`);
    values.push(isVerified);
    paramIdx++;
  }

  if (restricted !== undefined) {
    if (restricted.toLowerCase() === "null" || restricted.toLowerCase() === 'false') {
      conditions.push("a.restricted IS NULL");
    } else {
      conditions.push(`a.restricted = $${paramIdx}`);
      values.push(restricted);
      paramIdx++;
    }
  }

  const whereClause = conditions.join(" AND ");

  const countSql = `
    SELECT COUNT(DISTINCT a.id)::int AS total
    FROM posts p
    JOIN accounts a ON a.id = p.profile_id
    WHERE ${whereClause}
  `;
  const { rows: countRows } = await pool.query(countSql, values.slice(0, paramIdx - 1));
  const total = countRows[0]?.total ?? 0;

  values.push(limit);
  const limitParam = `$${paramIdx}`;
  paramIdx++;
  values.push(offset);
  const offsetParam = `$${paramIdx}`;

  const sql = `
    SELECT
      a.id                                          AS profile_id,
      a.username,
      a.full_name,
      a.is_verified,
      COUNT(p.id)::int                              AS posts_count,
      COALESCE(SUM(p.comments_count), 0)::int       AS total_comments,
      ROUND(AVG(p.comments_count), 2)::float        AS avg_comments_per_post,
      sf.followers_count,
      CASE
        WHEN sf.followers_count IS NOT NULL AND sf.followers_count > 0
        THEN ROUND(SUM(p.comments_count)::numeric / sf.followers_count * 1000, 4)::float
        ELSE NULL
      END                                           AS comments_per_1k_followers
    FROM posts p
    JOIN accounts a        ON a.id = p.profile_id
    LEFT JOIN sources_for_followers sf ON sf._id = a._id
    WHERE ${whereClause}
    GROUP BY a.id, a.username, a.full_name, a.is_verified, sf.followers_count
    ORDER BY
      comments_per_1k_followers DESC NULLS LAST,
      total_comments DESC
    LIMIT ${limitParam}
    OFFSET ${offsetParam}
  `;

  const { rows } = await pool.query(sql, values);

  return {
    start_date: startDate,
    end_date: endDate,
    total,
    limit,
    offset,
    data: rows.map((r: Record<string, unknown>) => ({
      profile_id: String(r.profile_id),
      username: r.username as string,
      full_name: r.full_name as string,
      is_verified: r.is_verified as boolean,
      posts_count: r.posts_count as number,
      total_comments: r.total_comments as number,
      avg_comments_per_post: r.avg_comments_per_post as number,
      followers_count: r.followers_count as number | null,
      comments_per_1k_followers: r.comments_per_1k_followers as number | null,
    })),
  };
}
