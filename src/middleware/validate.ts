import { Request, Response, NextFunction } from "express";
import { ZodSchema, ZodError } from "zod";

/**
 * Validate req.query against a Zod schema.
 * On failure returns 400 with structured error details.
 */
export function validateQuery(schema: ZodSchema) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.query);

    if (!result.success) {
      const errors = formatZodError(result.error);
      res.status(400).json({
        error: "Validation error",
        details: errors,
      });
      return;
    }

    req.query = result.data as any;
    next();
  };
}

function formatZodError(err: ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of err.issues) {
    const path = issue.path.join(".") || "_root";
    errors[path] = issue.message;
  }
  return errors;
}
