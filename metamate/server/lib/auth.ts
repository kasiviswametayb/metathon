import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db } from './db.ts';

const JWT_EXPIRES_IN = '8h';
const BCRYPT_COST = 10;

function getJwtSecret(): string {
  return process.env.JWT_SECRET || 'metamate-dev-secret-change-me';
}

// In-memory login rate limiter: max 5 failed attempts per 15 minutes per email
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const failedLogins = new Map<string, { count: number; firstAt: number }>();

export function isLoginRateLimited(email: string): boolean {
  const key = email.toLowerCase();
  const entry = failedLogins.get(key);
  if (!entry) return false;
  if (Date.now() - entry.firstAt > RATE_LIMIT_WINDOW_MS) {
    failedLogins.delete(key);
    return false;
  }
  return entry.count >= RATE_LIMIT_MAX;
}

export function recordFailedLogin(email: string): void {
  const key = email.toLowerCase();
  const now = Date.now();
  const entry = failedLogins.get(key);
  if (!entry || now - entry.firstAt > RATE_LIMIT_WINDOW_MS) {
    failedLogins.set(key, { count: 1, firstAt: now });
  } else {
    entry.count += 1;
  }
}

export function clearFailedLogins(email: string): void {
  failedLogins.delete(email.toLowerCase());
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, BCRYPT_COST);
}

export function comparePassword(password: string, hash: string): boolean {
  return bcrypt.compareSync(password, hash);
}

export function signToken(payload: { id: string; email: string; role: string }): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: JWT_EXPIRES_IN });
}

export function verifyToken(token: string): { id: string; email: string; role: string } | null {
  try {
    return jwt.verify(token, getJwtSecret()) as { id: string; email: string; role: string };
  } catch {
    return null;
  }
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export function getUserById(id: string): AuthUser | null {
  const row = db().prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(id);
  if (!row) return null;
  return row as unknown as AuthUser;
}

export function getUserByEmail(email: string): (AuthUser & { password_hash: string }) | null {
  const row = db()
    .prepare('SELECT id, name, email, role, password_hash FROM users WHERE email = ?')
    .get(email.toLowerCase());
  if (!row) return null;
  return row as unknown as AuthUser & { password_hash: string };
}

export function authenticateUser(email: string, password: string): AuthUser | null {
  const user = getUserByEmail(email);
  if (!user) return null;
  if (!comparePassword(password, user.password_hash)) return null;
  const { password_hash: _, ...rest } = user;
  return rest;
}

export function createAuthCookie(res: any, token: string) {
  res.cookie('token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 8 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res: any) {
  res.clearCookie('token', { path: '/' });
}

export function authMiddleware(req: any, _res: any, next: any) {
  const token = req.cookies?.token;
  if (!token) return next();
  const payload = verifyToken(token);
  if (payload) {
    const user = getUserById(payload.id);
    if (user) req.user = user;
  }
  next();
}

export function requireAuth(req: any, res: any, next: any) {
  if (!req.user) {
    return res.status(401).json({ ok: false, error: { code: 'UNAUTHENTICATED', message: 'Login required' } });
  }
  next();
}

export function requireRole(...allowedRoles: string[]) {
  return (req: any, res: any, next: any) => {
    if (!req.user) {
      return res.status(401).json({ ok: false, error: { code: 'UNAUTHENTICATED', message: 'Login required' } });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ ok: false, error: { code: 'FORBIDDEN', message: 'Insufficient role' } });
    }
    next();
  };
}
