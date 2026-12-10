import { Router } from 'express';
import { db } from '../lib/db.ts';
import { requireRole } from '../lib/auth.ts';

const router = Router();

// GET /api/reports - team only
router.get('/', requireRole('ADMIN', 'SALES', 'PRODUCT'), (_req, res) => {
  const rows = db()
    .prepare(
      `SELECT rep.id, rep.meeting_id, rep.created_at, m.room_id, m.status AS meeting_status, m.started_at, m.ended_at,
              r.prospect_name, r.prospect_email, a.name AS agent_name
       FROM reports rep
       JOIN meetings m ON rep.meeting_id = m.id
       LEFT JOIN requests r ON m.request_id = r.id
       LEFT JOIN agents a ON r.agent_id = a.id
       ORDER BY rep.created_at DESC`
    )
    .all();
  res.json({ ok: true, data: rows });
});

// GET /api/reports/:meetingId - team only (ADMIN, SALES, PRODUCT)
router.get('/:meetingId', requireRole('ADMIN', 'SALES', 'PRODUCT'), (req, res) => {
  const { meetingId } = req.params;
  const meeting = db()
    .prepare('SELECT * FROM meetings WHERE id = ? OR room_id = ?')
    .get(meetingId, meetingId) as any;
  if (!meeting) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Meeting not found' } });
  }

  const report = db()
    .prepare('SELECT * FROM reports WHERE meeting_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(meeting.id) as any;
  if (!report) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Report not found' } });
  }

  const request = meeting.request_id
    ? db().prepare('SELECT id, prospect_name, prospect_email, agent_id, preferred_time FROM requests WHERE id = ?').get(meeting.request_id)
    : null;
  const participants = db()
    .prepare(
      'SELECT p.*, u.name AS user_name, u.role AS user_role FROM participants p LEFT JOIN users u ON p.user_id = u.id WHERE p.meeting_id = ? ORDER BY p.joined_at ASC'
    )
    .all(meeting.id);
  const invitations = db()
    .prepare(
      'SELECT i.id, i.status, i.sent_at, i.expires_at, i.responded_at, u.name AS user_name FROM invitations i LEFT JOIN users u ON i.user_id = u.id WHERE i.meeting_id = ? ORDER BY i.sent_at ASC'
    )
    .all(meeting.id);

  let content = {};
  try {
    content = JSON.parse(report.content_json || '{}');
  } catch {}

  res.json({
    ok: true,
    data: {
      meeting,
      request,
      participants,
      invitations,
      report: content,
      createdAt: report.created_at,
    },
  });
});

export default router;
