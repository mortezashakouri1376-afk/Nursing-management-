import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

export const verifyFirebaseIdToken = async (token: string): Promise<DecodedIdToken> => {
  const decoded = await adminAuth.verifyIdToken(token);
  if (decoded.email_verified !== true) {
    throw new Error('A verified email address is required.');
  }
  return decoded;
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'احراز هویت الزامی است: لطفاً ابتدا وارد حساب گوگل شوید.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'توکن احراز هویت خالی است.' });
    return;
  }

  try {
    req.user = await verifyFirebaseIdToken(token);
    next();
    return;
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'توکن احراز هویت نامعتبر یا منقضی است.' });
    return;
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        req.user = await verifyFirebaseIdToken(token);
      } catch (_err) {
        // Invalid bearer token ignored for optional auth routes
      }
    }
  }
  next();
};
