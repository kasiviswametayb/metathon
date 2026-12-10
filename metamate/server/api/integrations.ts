import { Router } from 'express';
import { db } from '../lib/db.ts';
import { requireRole } from '../lib/auth.ts';

const router = Router();

router.get('/', requireRole('ADMIN', 'SALES', 'PRODUCT'), (_req, res) => {
  const rows = db().prepare('SELECT * FROM meeting_connections ORDER BY created_at DESC').all();
  res.json({ ok: true, data: rows });
});

router.post('/:provider/connect', requireRole('ADMIN'), (req, res) => {
  const { provider } = req.params;
  if (!['jitsi', 'google-meet', 'teams'].includes(provider)) {
    return res.status(400).json({ ok: false, error: { code: 'UNKNOWN_PROVIDER', message: 'Unknown provider' } });
  }

  const id = `conn-${provider}`;
  const existing = db().prepare('SELECT * FROM meeting_connections WHERE provider = ?').get(provider);
  const status = provider === 'jitsi' ? 'connected' : 'not_connected';

  if (existing) {
    db().prepare('UPDATE meeting_connections SET status = ? WHERE provider = ?').run(status, provider);
  } else {
    db().prepare('INSERT INTO meeting_connections (id, provider, status) VALUES (?, ?, ?)').run(id, provider, status);
  }

  res.json({
    ok: true,
    data: {
      provider,
      status,
      message: provider === 'jitsi' ? 'Connected (free embed)' : 'Requires paid provider key',
    },
  });
});

export default router;
