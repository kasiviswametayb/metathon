import { Router } from 'express';
import { db } from '../lib/db.ts';
import { runSchedulerOnce, startScheduler } from '../lib/scheduler.ts';
import { requireRole } from '../lib/auth.ts';

const router = Router();

// POST /api/scheduler/run - ADMIN: run once now
router.post('/run', requireRole('ADMIN'), async (_req, res) => {
  const result = await runSchedulerOnce();
  res.json({ ok: true, data: result });
});

// GET /api/scheduler/status - ADMIN
router.get('/status', requireRole('ADMIN'), (_req, res) => {
  const pending = (db().prepare("SELECT COUNT(*) AS c FROM requests WHERE status = 'pending'").get() as { c: number }).c;
  const scheduled = (db().prepare("SELECT COUNT(*) AS c FROM requests WHERE status = 'scheduled'").get() as { c: number }).c;
  res.json({ ok: true, data: { pending, scheduled } });
});

export default router;
export { startScheduler };
