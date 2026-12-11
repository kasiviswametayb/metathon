import { Router } from 'express';
import { db } from '../lib/db.ts';
import { requireRole } from '../lib/auth.ts';

const router = Router();

// GET /api/analytics/summary - SALES, PRODUCT, ADMIN
router.get('/summary', requireRole('SALES', 'PRODUCT', 'ADMIN'), (_req, res) => {
  const totalMeetings = (db().prepare('SELECT COUNT(*) AS c FROM meetings').get() as { c: number }).c;
  const totalRequests = (db().prepare('SELECT COUNT(*) AS c FROM requests').get() as { c: number }).c;
  const totalEvents = (db().prepare('SELECT COUNT(*) AS c FROM events').get() as { c: number }).c;
  const handoffs = (
    db().prepare("SELECT COUNT(*) AS c FROM events WHERE type = 'HANDOFF_REQUESTED'").get() as { c: number }
  ).c;
  const handoffMeetings = (
    db().prepare("SELECT COUNT(DISTINCT meeting_id) AS c FROM events WHERE type = 'HANDOFF_REQUESTED'").get() as { c: number }
  ).c;

  const questionRows = db()
    .prepare("SELECT payload_json FROM events WHERE type = 'QUESTION_ASKED' ORDER BY ts DESC LIMIT 100")
    .all() as { payload_json: string | null }[];

  const counts = new Map<string, number>();
  for (const row of questionRows) {
    try {
      const q = String(JSON.parse(row.payload_json || '{}').question || '').trim();
      if (q) counts.set(q, (counts.get(q) ?? 0) + 1);
    } catch {}
  }

  const topQuestions = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([question, count]) => ({ question, count }));

  const confusionRows = db()
    .prepare("SELECT payload_json, ts FROM events WHERE type IN ('HANDOFF_REQUESTED', 'ACTION_FAILED') ORDER BY ts DESC LIMIT 20")
    .all() as { payload_json: string | null; ts: string }[];

  const confusionPoints = confusionRows.map((r) => {
    try {
      const p = JSON.parse(r.payload_json || '{}');
      return { text: p.question || p.error || p.reason || 'Handoff triggered', ts: r.ts };
    } catch {
      return { text: 'Handoff triggered', ts: r.ts };
    }
  });

  res.json({
    ok: true,
    data: {
      totalMeetings,
      totalRequests,
      totalEvents,
      handoffs,
      handoffRate: totalMeetings ? Math.min(100, Math.round((handoffMeetings / totalMeetings) * 1000) / 10) : 0,
      topQuestions,
      confusionPoints,
    },
  });
});

// GET /api/analytics/questions - PRODUCT, ADMIN: questions grouped by agent
router.get('/questions', requireRole('PRODUCT', 'ADMIN'), (_req, res) => {
  const rows = db()
    .prepare(
      `SELECT e.payload_json, e.ts, COALESCE(a.name, 'Unknown Agent') AS agent_name
       FROM events e
       JOIN meetings m ON e.meeting_id = m.id
       LEFT JOIN requests r ON m.request_id = r.id
       LEFT JOIN agents a ON r.agent_id = a.id
       WHERE e.type = 'QUESTION_ASKED'
       ORDER BY e.ts DESC
       LIMIT 100`
    )
    .all() as { payload_json: string | null; ts: string; agent_name: string }[];

  const grouped: Record<string, { question: string; ts: string }[]> = {};
  for (const row of rows) {
    try {
      const q = String(JSON.parse(row.payload_json || '{}').question || '').trim();
      if (!q) continue;
      if (!grouped[row.agent_name]) grouped[row.agent_name] = [];
      grouped[row.agent_name].push({ question: q, ts: row.ts });
    } catch {}
  }

  res.json({ ok: true, data: grouped });
});

export default router;
