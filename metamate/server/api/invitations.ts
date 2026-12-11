import { Router } from 'express';
import crypto from 'crypto';
import { db } from '../lib/db.ts';
import { requireRole } from '../lib/auth.ts';
import { logEvent } from '../lib/events.ts';
import { sendMail } from '../lib/email.ts';

const router = Router();

// GET /api/invitations - list active pending handoff invites for logged-in SALES/ADMIN
router.get('/', requireRole('SALES', 'ADMIN'), (req: any, res) => {
  const now = new Date().toISOString();
  db().prepare("UPDATE invitations SET status = 'expired' WHERE status = 'sent' AND expires_at < ?").run(now);

  const isAdmin = req.user.role === 'ADMIN';
  const rows = db()
    .prepare(
      `SELECT i.id, i.meeting_id, i.user_id, i.token, i.status, i.sent_at, i.expires_at,
              m.room_id, m.status AS meeting_status,
              r.prospect_name, r.prospect_email,
              a.name AS agent_name,
              u.name AS assignee_name
       FROM invitations i
       JOIN meetings m ON i.meeting_id = m.id
       LEFT JOIN requests r ON m.request_id = r.id
       LEFT JOIN agents a ON r.agent_id = a.id
       LEFT JOIN users u ON i.user_id = u.id
       WHERE i.status = 'sent' AND m.status != 'ended' ${isAdmin ? '' : 'AND i.user_id = ?'}
       ORDER BY i.sent_at DESC`
    )
    .all(...(isAdmin ? [] : [req.user.id])) as any[];

  // Keep only the newest invite per meeting so repeated requests don't duplicate cards
  const seenMeetings = new Set<string>();
  const unique = rows.filter((row) => {
    if (seenMeetings.has(row.meeting_id)) return false;
    seenMeetings.add(row.meeting_id);
    return true;
  });

  res.json({
    ok: true,
    data: unique.map((r) => ({
      id: r.id,
      token: r.token,
      meetingId: r.meeting_id,
      roomId: r.room_id,
      status: r.status,
      meetingStatus: r.meeting_status,
      prospectName: r.prospect_name ?? 'Prospect',
      prospectEmail: r.prospect_email ?? '',
      agentName: r.agent_name ?? 'Demo Agent',
      assigneeName: r.assignee_name ?? 'Sales',
      sentAt: r.sent_at,
      expiresAt: r.expires_at,
    })),
  });
});

// GET /api/invitations/:token - show invite details (logged-in SALES/ADMIN, no room data until accept)
router.get('/:token', requireRole('SALES', 'ADMIN'), (req: any, res) => {
  const { token } = req.params;
  const inv = db().prepare('SELECT * FROM invitations WHERE token = ?').get(token) as any;
  if (!inv) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Invite not found' } });
  }

  const now = new Date().toISOString();
  if (inv.status === 'sent' && now > inv.expires_at) {
    db().prepare("UPDATE invitations SET status = 'expired' WHERE id = ?").run(inv.id);
    inv.status = 'expired';
  }

  const meeting = db().prepare('SELECT id, status FROM meetings WHERE id = ?').get(inv.meeting_id) as any;
  const reqRow = db()
    .prepare(
      'SELECT r.prospect_name, a.name AS agent_name FROM meetings m LEFT JOIN requests r ON m.request_id = r.id LEFT JOIN agents a ON r.agent_id = a.id WHERE m.id = ?'
    )
    .get(inv.meeting_id) as any;

  res.json({
    ok: true,
    data: {
      id: inv.id,
      status: inv.status,
      expiresAt: inv.expires_at,
      meetingStatus: meeting?.status ?? 'ended',
      prospectName: reqRow?.prospect_name ?? 'Prospect',
      agentName: reqRow?.agent_name ?? 'Demo Agent',
    },
  });
});

// POST /api/invitations/:token/accept - SALES/ADMIN accept (first wins)
router.post('/:token/accept', requireRole('SALES', 'ADMIN'), (req: any, res) => {
  const { token } = req.params;
  const inv = db().prepare('SELECT * FROM invitations WHERE token = ?').get(token) as any;
  if (!inv) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Invite not found' } });
  }
  if (inv.status !== 'sent') {
    return res.status(400).json({ ok: false, error: { code: 'ALREADY_RESPONDED', message: `Invite is ${inv.status}` } });
  }

  const now = new Date().toISOString();
  if (now > inv.expires_at) {
    db().prepare("UPDATE invitations SET status = 'expired' WHERE id = ?").run(inv.id);
    return res.status(400).json({ ok: false, error: { code: 'EXPIRED', message: 'Invite has expired' } });
  }

  const meeting = db().prepare('SELECT * FROM meetings WHERE id = ?').get(inv.meeting_id) as any;
  if (!meeting || meeting.status === 'ended') {
    return res.status(400).json({ ok: false, error: { code: 'MEETING_ENDED', message: 'Meeting has already ended' } });
  }

  const accepted = db()
    .prepare("SELECT id FROM invitations WHERE meeting_id = ? AND status = 'accepted'")
    .get(inv.meeting_id);
  if (accepted) {
    return res.status(409).json({ ok: false, error: { code: 'ALREADY_ACCEPTED', message: 'Another teammate already accepted' } });
  }

  // Max 1 HUMAN participant in the room at a time
  const activeHuman = db()
    .prepare("SELECT id FROM participants WHERE meeting_id = ? AND kind = 'HUMAN' AND left_at IS NULL")
    .get(inv.meeting_id);
  if (activeHuman) {
    return res.status(409).json({ ok: false, error: { code: 'ROOM_FULL', message: 'A teammate is already in the room' } });
  }

  const tx = db().transaction(() => {
    db()
      .prepare("UPDATE invitations SET status = 'closed' WHERE meeting_id = ? AND status = 'sent' AND token != ?")
      .run(inv.meeting_id, token);
    db()
      .prepare("UPDATE invitations SET status = 'accepted', responded_at = ? WHERE token = ?")
      .run(now, token);
    db().prepare("UPDATE meetings SET status = 'live' WHERE id = ?").run(inv.meeting_id);
    db()
      .prepare('INSERT INTO participants (id, meeting_id, kind, user_id, joined_at) VALUES (?, ?, ?, ?, ?)')
      .run(crypto.randomUUID(), inv.meeting_id, 'HUMAN', req.user.id, now);
    logEvent(inv.meeting_id, 'INVITE_ACCEPTED', { userId: req.user.id, name: req.user.name });
  });

  try {
    tx();
  } catch (e: any) {
    return res.status(500).json({ ok: false, error: { code: 'DB_ERROR', message: e.message } });
  }

  res.json({ ok: true, data: { status: 'accepted', roomId: meeting.room_id, meetingId: meeting.id } });
});

// POST /api/invitations/:token/decline - SALES/ADMIN decline
router.post('/:token/decline', requireRole('SALES', 'ADMIN'), async (req: any, res) => {
  const { token } = req.params;
  const inv = db().prepare('SELECT * FROM invitations WHERE token = ?').get(token) as any;
  if (!inv) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Invite not found' } });
  }
  if (inv.status !== 'sent') {
    return res.status(400).json({ ok: false, error: { code: 'ALREADY_RESPONDED', message: `Invite is ${inv.status}` } });
  }

  const now = new Date().toISOString();
  db().prepare("UPDATE invitations SET status = 'declined', responded_at = ? WHERE token = ?").run(now, token);

  const remaining = (
    db().prepare("SELECT COUNT(*) AS c FROM invitations WHERE meeting_id = ? AND status = 'sent'").get(inv.meeting_id) as {
      c: number;
    }
  ).c;

  if (remaining === 0) {
    logEvent(inv.meeting_id, 'INVITE_EXPIRED', { reason: 'All invites declined' });
    db().prepare("UPDATE meetings SET status = 'live' WHERE id = ? AND status = 'handoff'").run(inv.meeting_id);
    const sales = db().prepare("SELECT email FROM users WHERE role IN ('SALES','ADMIN')").all() as { email: string }[];
    for (const s of sales) {
      await sendMail({
        to: s.email,
        subject: 'MetaMate: Handoff declined — follow-up needed',
        text: `All teammates declined the live handoff for meeting ${inv.meeting_id}. Please follow up with the prospect by email.`,
      });
    }
  }

  res.json({ ok: true, data: { status: 'declined' } });
});

export default router;
