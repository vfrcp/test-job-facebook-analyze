import { pool } from "../config/db";

export interface BestTimeParams {
  profileId: string;
  startDate?: string;
  endDate?: string;
  minPosts?: number;
  limit?: number;
}

export interface TimeSlot {
  day_of_week: number;
  day_name: string;
  hour: number;
  posts_count: number;
  total_comments: number;
  avg_comments_per_post: number;
}

const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/**
 * Bucket posts into (day_of_week, hour) slots and rank by avg engagement.
 * Only slots with at least `minPosts` are returned so results are
 * backed by sufficient data.
 */
export async function getBestPostingTime(
  params: BestTimeParams
): Promise<{ profile_id: string; slots: TimeSlot[] }> {
  const {
    profileId,
    startDate,
    endDate,
    minPosts = 2,
    limit = 10,
  } = params;

  const conditions: string[] = ["p.profile_id = $1"];
  const values: unknown[] = [profileId];
  let idx = 2;

  if (startDate) {
    conditions.push(`p.created_time >= $${idx}`);
    values.push(startDate);
    idx++;
  }
  if (endDate) {
    conditions.push(`p.created_time < $${idx}`);
    values.push(endDate);
    idx++;
  }

  values.push(minPosts);
  const minPostsParam = `$${idx}`;
  idx++;
  values.push(limit);
  const limitParam = `$${idx}`;

  const sql = `
    SELECT
      EXTRACT(DOW FROM p.created_time)::int          AS day_of_week,
      EXTRACT(HOUR FROM p.created_time)::int         AS hour,
      COUNT(*)::int                                   AS posts_count,
      COALESCE(SUM(p.comments_count), 0)::int         AS total_comments,
      ROUND(AVG(p.comments_count), 2)::float          AS avg_comments_per_post
    FROM posts p
    WHERE ${conditions.join(" AND ")}
    GROUP BY day_of_week, hour
    HAVING COUNT(*) >= ${minPostsParam}
    ORDER BY avg_comments_per_post DESC, posts_count DESC
    LIMIT ${limitParam}
  `;

  const { rows } = await pool.query(sql, values);

  return {
    profile_id: profileId,
    slots: rows.map((r: Record<string, unknown>) => ({
      day_of_week: r.day_of_week as number,
      day_name: DAY_NAMES[r.day_of_week as number],
      hour: r.hour as number,
      posts_count: r.posts_count as number,
      total_comments: r.total_comments as number,
      avg_comments_per_post: r.avg_comments_per_post as number,
    })),
  };
}
