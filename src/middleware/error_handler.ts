import { Request, Response, NextFunction } from "express";
import { logger } from "../config/logger";

export class AppError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public code?: string
  ) {
    super(message);
    this.name = "AppError";
  }

  static notFound(resource: string, id: string): AppError {
    return new AppError(404, `${resource} not found: ${id}`, "NOT_FOUND");
  }

  static badRequest(message: string): AppError {
    return new AppError(400, message, "BAD_REQUEST");
  }
}

export function errorHandler(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
    });
    return;
  }

  if ((err as NodeJS.ErrnoException).code === "ECONNREFUSED") {
    logger.error("Database connection refused");
    res.status(503).json({
      error: "Database unavailable",
      code: "DB_UNAVAILABLE",
    });
    return;
  }

  if ("severity" in err && "routine" in err) {
    logger.error({ err }, "Database query error");
    res.status(500).json({
      error: "Database error",
      code: "DB_ERROR",
    });
    return;
  }

  logger.error({ err }, "Unhandled error");
  res.status(500).json({
    error: "Internal server error",
    code: "INTERNAL_ERROR",
  });
}
