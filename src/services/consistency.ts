import { pool } from "../config/db";

export interface ConsistencyParams {
  profileId: string;
  startDate: string;
  endDate: string;
}

export interface ConsistencyResult {
  profile_id: string;
  start_date: string;
  end_date: string;
  total_posts: number;
  total_days_in_range: number;
  active_days: number;
  active_weeks: number;
  total_weeks_in_range: number;
  activity_ratio: number; // active_days / total_days
  avg_gap_days: number | null;
  median_gap_days: number | null;
  std_gap_days: number | null;
  consistency_score: number | null;
}

export async function getConsistencyScore(
  params: ConsistencyParams
): Promise<ConsistencyResult> {
  const { profileId, startDate, endDate } = params;

  const { rows: postRows } = await pool.query(
    `SELECT created_time
     FROM posts
     WHERE profile_id = $1
       AND created_time >= $2
       AND created_time < $3
     ORDER BY created_time ASC`,
    [profileId, startDate, endDate]
  );

  const totalPosts = postRows.length;
  const start = new Date(startDate);
  const end = new Date(endDate);
  const totalDays = Math.max(
    1,
    Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24))
  );
  const totalWeeks = Math.max(1, Math.ceil(totalDays / 7));

  if (totalPosts < 3) {
    const dates = postRows.map((r: { created_time: string }) => new Date(r.created_time));
    const activeDays = new Set(dates.map((d: Date) => d.toISOString().slice(0, 10))).size;
    const activeWeeks = new Set(dates.map((d: Date) => getISOWeek(d))).size;
    return {
      profile_id: profileId,
      start_date: startDate,
      end_date: endDate,
      total_posts: totalPosts,
      total_days_in_range: totalDays,
      active_days: activeDays,
      active_weeks: activeWeeks,
      total_weeks_in_range: totalWeeks,
      activity_ratio: round(activeDays / totalDays),
      avg_gap_days: null,
      median_gap_days: null,
      std_gap_days: null,
      consistency_score: null,
    };
  }

  const timestamps = postRows.map(
    (r: { created_time: string }) => new Date(r.created_time)
  );

  const uniqueDays = new Set(
    timestamps.map((d: Date) => d.toISOString().slice(0, 10))
  );
  const uniqueWeeks = new Set(
    timestamps.map((d: Date) => getISOWeek(d))
  );

  const gaps: number[] = [];
  for (let i = 1; i < timestamps.length; i++) {
    const diffMs = timestamps[i].getTime() - timestamps[i - 1].getTime();
    gaps.push(diffMs / (1000 * 60 * 60 * 24));
  }

  const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const medianGap = median(gaps);
  const stdGap = std(gaps, avgGap);

  let consistencyScore: number | null = null;
  if (avgGap > 0) {
    const cv = stdGap / avgGap;
    consistencyScore = round(100 * Math.exp(-cv));
  }

  return {
    profile_id: profileId,
    start_date: startDate,
    end_date: endDate,
    total_posts: totalPosts,
    total_days_in_range: totalDays,
    active_days: uniqueDays.size,
    active_weeks: uniqueWeeks.size,
    total_weeks_in_range: totalWeeks,
    activity_ratio: round(uniqueDays.size / totalDays),
    avg_gap_days: round(avgGap),
    median_gap_days: round(medianGap),
    std_gap_days: round(stdGap),
    consistency_score: consistencyScore,
  };
}

function median(arr: number[]): number {
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function std(arr: number[], mean: number): number {
  if (arr.length < 2) return 0;
  const variance =
    arr.reduce((sum, val) => sum + (val - mean) ** 2, 0) / (arr.length - 1);
  return Math.sqrt(variance);
}

function round(n: number, decimals = 4): number {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

function getISOWeek(d: Date): string {
  const year = d.getFullYear();
  const jan1 = new Date(year, 0, 1);
  const dayNum = Math.ceil(
    (d.getTime() - jan1.getTime()) / (1000 * 60 * 60 * 24)
  );
  const weekNum = Math.ceil((dayNum + jan1.getDay() + 1) / 7);
  return `${year}-W${weekNum}`;
}
