import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export interface HttpError extends Error {
  statusCode?: number;
  code?: string;
}

export function errorHandler(
  err: HttpError,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message
        }))
      }
    });
    return;
  }

  const statusCode = err.statusCode ?? 500;
  const isDev = process.env.NODE_ENV !== 'production';

  res.status(statusCode).json({
    error: {
      code: err.code ?? (statusCode === 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR'),
      message: statusCode === 500 && !isDev ? 'Internal server error' : err.message,
      ...(statusCode === 500 && isDev && err.stack ? { stack: err.stack } : {})
    }
  });
}
