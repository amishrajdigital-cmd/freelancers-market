import type { NextFunction, Response } from 'express';
import type { AuthedRequest } from '../middleware/auth';

export function meHandler(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user || !req.profileRole) {
    next(new Error('meHandler requires an authenticated request'));
    return;
  }
  res.status(200).json({
    user: { id: req.user.id, email: req.user.email },
    role: req.profileRole
  });
}
