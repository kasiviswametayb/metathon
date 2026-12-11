import { Router } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { db } from '../lib/db.ts';
import { hashPassword, requireRole } from '../lib/auth.ts';

const router = Router();

// GET /api/users - ADMIN
router.get('/', requireRole('ADMIN'), (_req, res) => {
  const rows = db()
    .prepare('SELECT id, name, email, role, calendar_status, created_at FROM users ORDER BY created_at DESC')
    .all();
  res.json({ ok: true, data: rows });
});

// PATCH /api/users/:id/availability - ADMIN or self
router.patch('/:id/availability', requireRole('ADMIN', 'SALES', 'PRODUCT'), (req: any, res) => {
  if (req.user?.role !== 'ADMIN' && req.user?.id !== req.params.id) {
    return res.status(403).json({ ok: false, error: { code: 'FORBIDDEN', message: 'Insufficient permissions' } });
  }
  const body = z.object({ calendar_status: z.enum(['available', 'busy']) }).safeParse(req.body);
  if (!body.success) {
    return res.status(400).json({ ok: false, error: { code: 'INVALID_INPUT', message: 'calendar_status must be available or busy' } });
  }
  db().prepare('UPDATE users SET calendar_status = ? WHERE id = ?').run(body.data.calendar_status, req.params.id);
  const updated = db().prepare('SELECT id, name, email, role, calendar_status, created_at FROM users WHERE id = ?').get(req.params.id);
  res.json({ ok: true, data: updated });
});

// POST /api/users - ADMIN (name, email, role, temp password)
router.post('/', requireRole('ADMIN'), (req, res) => {
  const body = z.object({
    name: z.string().min(1),
    email: z.string().email(),
    role: z.enum(['ADMIN', 'SALES', 'PRODUCT']),
    password: z.string().min(6),
  }).safeParse(req.body);

  if (!body.success) {
    return res.status(400).json({ ok: false, error: { code: 'INVALID_INPUT', message: 'Valid name, email, role, and password (min 6 chars) required' } });
  }

  const { name, email, role, password } = body.data;
  const id = crypto.randomUUID();
  try {
    db()
      .prepare('INSERT INTO users (id, name, email, role, password_hash) VALUES (?, ?, ?, ?, ?)')
      .run(id, name.trim(), email.trim().toLowerCase(), role, hashPassword(password));
    const user = db().prepare('SELECT id, name, email, role, created_at FROM users WHERE id = ?').get(id);
    res.json({ ok: true, data: user });
  } catch (e: any) {
    res.status(400).json({ ok: false, error: { code: 'DB_ERROR', message: e.message } });
  }
});

// DELETE /api/users/:id - ADMIN
router.delete('/:id', requireRole('ADMIN'), (req: any, res) => {
  if (req.user?.id === req.params.id) {
    return res.status(400).json({ ok: false, error: { code: 'SELF_DELETE', message: 'Cannot delete your own account' } });
  }
  db().prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  res.json({ ok: true, data: { deleted: true } });
});

export default router;
