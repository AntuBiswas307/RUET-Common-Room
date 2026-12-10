import { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError } from 'zod';

/**
 * Validates request body, query, or params against a Zod schema.
 * Returns consistent 400 response shape on validation failure.
 */
export function validateRequest(
  schema: ZodSchema,
  source: 'body' | 'query' | 'params' = 'body'
) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = await schema.parseAsync(req[source]);
      req[source] = parsed;
      next();
    } catch (error: any) {
      if (error instanceof ZodError || error?.name === 'ZodError') {
        const formattedErrors = (error.errors || []).map((err: any) => ({
          field: err.path ? err.path.join('.') : '',
          message: err.message,
        }));

        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: formattedErrors[0]?.message || 'Input validation failed',
            details: formattedErrors,
          },
        });
        return;
      }
      next(error);
    }
  };
}
