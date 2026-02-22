import { z } from "zod";

const isoDate = z
  .string()
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: "Must be a valid ISO date (e.g. 2024-01-01)",
  });

const positiveInt = z
  .string()
  .regex(/^\d+$/, "Must be a positive integer")
  .transform(Number)
  .pipe(z.number().int().positive("Must be > 0"));

const nonNegativeInt = z
  .string()
  .regex(/^\d+$/, "Must be a non-negative integer")
  .transform(Number)
  .pipe(z.number().int().nonnegative());

const numericString = z
  .string()
  .regex(/^\d+$/, "Must be a numeric ID");

export const leaderboardSchema = z
  .object({
    start_date: isoDate,
    end_date: isoDate,
    limit: positiveInt.optional(),
    offset: nonNegativeInt.optional(),
    is_verified: z.enum(["true", "false"]).optional(),
    restricted: z.string().optional(),
  })
  .refine((data) => new Date(data.start_date) < new Date(data.end_date), {
    message: "start_date must be before end_date",
    path: ["start_date"],
  });

export const bestPostingTimeSchema = z.object({
  profile_id: numericString,
  start_date: isoDate.optional(),
  end_date: isoDate.optional(),
  min_posts: positiveInt.optional(),
  limit: positiveInt.optional(),
});

export const consistencySchema = z
  .object({
    profile_id: numericString,
    start_date: isoDate,
    end_date: isoDate,
  })
  .refine((data) => new Date(data.start_date) < new Date(data.end_date), {
    message: "start_date must be before end_date",
    path: ["start_date"],
  });
