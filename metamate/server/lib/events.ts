import { db } from './db.ts';
import crypto from 'crypto';

export function logEvent(meetingId: string, type: string, payload?: any) {
  try {
    db().prepare(
      'INSERT INTO events (id, meeting_id, type, payload_json) VALUES (?, ?, ?, ?)'
    ).run(crypto.randomUUID(), meetingId, type, payload ? JSON.stringify(payload) : null);
  } catch {}
}
