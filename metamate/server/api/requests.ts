import { Router } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { db } from '../lib/db.ts';
import { authMiddleware, requireRole } from '../lib/auth.ts';

const router = Router();

// Public list of agents for the Request Demo dropdown (minimal fields only)
router.get('/agents', (_req, res) => {
  const rows = db()
    .prepare("SELECT id, name, status FROM agents ORDER BY created_at DESC")
    .all();
  res.json({ ok: true, data: rows });
});

// Prospect submits a demo request (public)
router.post('/', (req, res) => {
  const body = z.object({
    prospect_name: z.string().min(1),
    prospect_email: z.string().email(),
    agent_id: z.string().uuid(),
    preferred_time: z.string().optional(),
  }).safeParse(req.body);

  if (!body.success) {
    return res.status(400).json({ ok: false, error: { code: 'INVALID_INPUT', message: 'Name, valid email, and agent are required' } });
  }

  const { prospect_name, prospect_email, agent_id, preferred_time } = body.data;
  const agent = db().prepare('SELECT id FROM agents WHERE id = ?').get(agent_id);
  if (!agent) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Selected agent not found' } });
  }

  const id = crypto.randomUUID();
  try {
    db().prepare(
      'INSERT INTO requests (id, prospect_name, prospect_email, agent_id, preferred_time, status) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, prospect_name.trim(), prospect_email.trim(), agent_id, preferred_time?.trim() || null, 'pending');

    const request = db().prepare('SELECT * FROM requests WHERE id = ?').get(id);
    res.json({ ok: true, data: request });
  } catch (e: any) {
    res.status(400).json({ ok: false, error: { code: 'DB_ERROR', message: e.message } });
  }
});

// Fallback instant join for a prospect request (creates room if still pending)
router.post('/:id/join-now', (req, res) => {
  const { id } = req.params;
  const row = db().prepare('SELECT * FROM requests WHERE id = ?').get(id) as any;
  if (!row) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Request not found' } });
  }
  if (row.status === 'ended' || row.status === 'failed') {
    return res.status(400).json({ ok: false, error: { code: 'UNAVAILABLE', message: 'This session is no longer active' } });
  }

  if (row.room_id) {
    return res.json({ ok: true, data: { roomId: row.room_id, meetPath: `/meet/${row.room_id}` } });
  }

  const roomId = crypto.randomUUID();
  const meetingId = crypto.randomUUID();
  const tx = db().transaction(() => {
    const current = db().prepare('SELECT room_id, status FROM requests WHERE id = ?').get(id) as any;
    if (current?.room_id) return current.room_id as string;

    db().prepare('UPDATE requests SET status = ?, room_id = ? WHERE id = ?').run('scheduled', roomId, id);
    db().prepare('INSERT INTO meetings (id, request_id, room_id, status) VALUES (?, ?, ?, ?)').run(
      meetingId,
      id,
      roomId,
      'scheduled'
    );
    return roomId;
  });

  const resolvedRoomId = tx();
  res.json({ ok: true, data: { roomId: resolvedRoomId, meetPath: `/meet/${resolvedRoomId}` } });
});

// Team list (filter by status) - team only
router.get('/', authMiddleware, requireRole('ADMIN', 'SALES', 'PRODUCT'), (req: any, res) => {
  const status = req.query.status as string | undefined;
  let rows: any[];
  if (status && status !== 'all') {
    rows = db()
      .prepare(
        `SELECT r.*, a.name AS agent_name
         FROM requests r
         LEFT JOIN agents a ON r.agent_id = a.id
         WHERE r.status = ?
         ORDER BY r.created_at DESC`
      )
      .all(status);
  } else {
    rows = db()
      .prepare(
        `SELECT r.*, a.name AS agent_name
         FROM requests r
         LEFT JOIN agents a ON r.agent_id = a.id
         ORDER BY r.created_at DESC`
      )
      .all();
  }
  res.json({ ok: true, data: rows });
});

export default router;
