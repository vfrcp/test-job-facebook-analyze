import { Router, Request, Response, NextFunction } from "express";
import { validateQuery } from "../middleware/validate";
import {
  leaderboardSchema,
  bestPostingTimeSchema,
  consistencySchema,
} from "../middleware/schemas";
import { getLeaderboard } from "../services/leaderboard";
import { getBestPostingTime } from "../services/best_posting_time";
import { getConsistencyScore } from "../services/consistency";
import { assertProfileExists } from "../services/profile_check";

const router = Router();

/**
 * Wraps an async route handler so thrown errors (including AppError)
 * propagate to the global error handler instead of crashing.
 */
function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

router.get(
  "/leaderboard",
  validateQuery(leaderboardSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const q = req.query as Record<string, any>;

    const result = await getLeaderboard({
      startDate: q.start_date,
      endDate: q.end_date,
      limit: q.limit,
      offset: q.offset,
      isVerified:
        q.is_verified !== undefined ? q.is_verified === "true" : undefined,
      restricted: q.restricted,
    });

    res.json(result);
  })
);

router.get(
  "/best-posting-time",
  validateQuery(bestPostingTimeSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const q = req.query as Record<string, any>;

    await assertProfileExists(q.profile_id);

    const result = await getBestPostingTime({
      profileId: q.profile_id,
      startDate: q.start_date,
      endDate: q.end_date,
      minPosts: q.min_posts,
      limit: q.limit,
    });

    if (result.slots.length === 0) {
      res.json({
        ...result,
        message:
          "No time slots with sufficient data. Try lowering min_posts or widening the time range.",
      });
      return;
    }

    res.json(result);
  })
);

router.get(
  "/consistency",
  validateQuery(consistencySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const q = req.query as Record<string, any>;

    await assertProfileExists(q.profile_id);

    const result = await getConsistencyScore({
      profileId: q.profile_id,
      startDate: q.start_date,
      endDate: q.end_date,
    });

    if (result.total_posts === 0) {
      res.json({
        ...result,
        message: "No posts found for this profile in the given time range.",
      });
      return;
    }

    if (result.consistency_score === null) {
      res.json({
        ...result,
        message:
          "Insufficient data to compute consistency (need at least 3 posts).",
      });
      return;
    }

    res.json(result);
  })
);

export default router;
