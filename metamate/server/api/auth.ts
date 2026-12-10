import { Router } from 'express';
import { z } from 'zod';
import {
  authenticateUser,
  signToken,
  createAuthCookie,
  clearAuthCookie,
  authMiddleware,
  isLoginRateLimited,
  recordFailedLogin,
  clearFailedLogins,
} from '../lib/auth.ts';

const router = Router();

router.post('/login', (req, res) => {
  const body = z.object({ email: z.string().email(), password: z.string().min(1) }).safeParse(req.body);
  if (!body.success) {
    return res.status(400).json({ ok: false, error: { code: 'INVALID_INPUT', message: 'Email and password required' } });
  }

  const email = body.data.email.trim().toLowerCase();
  if (isLoginRateLimited(email)) {
    return res.status(429).json({
      ok: false,
      error: { code: 'RATE_LIMITED', message: 'Too many failed login attempts. Try again in 15 minutes.' },
    });
  }

  const user = authenticateUser(email, body.data.password);
  if (!user) {
    recordFailedLogin(email);
    return res.status(401).json({ ok: false, error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
  }

  clearFailedLogins(email);
  const token = signToken({ id: user.id, email: user.email, role: user.role });
  createAuthCookie(res, token);
  res.json({ ok: true, data: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

router.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true, data: { loggedOut: true } });
});

router.get('/me', authMiddleware, (req: any, res) => {
  if (!req.user) {
    return res.status(401).json({ ok: false, error: { code: 'UNAUTHENTICATED', message: 'Login required' } });
  }
  res.json({ ok: true, data: req.user });
});

export default router;
