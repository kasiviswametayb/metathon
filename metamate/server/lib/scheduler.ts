import cron from 'node-cron';
import crypto from 'crypto';
import { db } from './db.ts';
import { logEvent } from './events.ts';

let running = false;

export async function runSchedulerOnce(): Promise<{ processed: number; failed: number }> {
  if (running) return { processed: 0, failed: 0 };
  running = true;

  let processed = 0;
  let failed = 0;

  console.log('[Scheduler] run started');

  try {
    const rows = db()
      .prepare("SELECT * FROM requests WHERE status = 'pending' ORDER BY created_at ASC LIMIT 20")
      .all() as any[];

    for (const req of rows) {
      const roomId = crypto.randomUUID();
      const meetingId = crypto.randomUUID();

      const claimTx = db().transaction(() => {
        const current = db()
          .prepare('SELECT status FROM requests WHERE id = ?')
          .get(req.id) as { status: string } | undefined;
        if (!current || current.status !== 'pending') return false;

        db().prepare('UPDATE requests SET status = ?, room_id = ? WHERE id = ?').run('scheduled', roomId, req.id);
        db()
          .prepare('INSERT INTO meetings (id, request_id, room_id, status) VALUES (?, ?, ?, ?)')
          .run(meetingId, req.id, roomId, 'scheduled');
        return true;
      });

      let claimed = false;
      try {
        claimed = claimTx();
      } catch {
        failed++;
        continue;
      }

      if (!claimed) continue;

      logEvent(meetingId, 'SCHEDULER_PROCESSED', { roomId });
      processed++;
    }
  } finally {
    running = false;
  }

  console.log(`[Scheduler] run finished processed=${processed} failed=${failed}`);
  return { processed, failed };
}

export function startScheduler(cronExpr = process.env.SCHEDULER_CRON ?? '*/1 * * * *') {
  cron.schedule(cronExpr, () => {
    void runSchedulerOnce();
  });
  console.log(`[Scheduler] started with ${cronExpr}`);
}
