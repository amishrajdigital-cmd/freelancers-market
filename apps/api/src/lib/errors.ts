export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function notFoundError(message = 'Resource not found'): ApiError {
  return new ApiError(404, 'NOT_FOUND', message);
}

export function forbiddenError(message = 'You do not have access to this resource'): ApiError {
  return new ApiError(403, 'FORBIDDEN', message);
}

export function unauthenticatedError(message = 'Authentication required'): ApiError {
  return new ApiError(401, 'UNAUTHENTICATED', message);
}
