import { Router } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { db } from '../lib/db.ts';
import { requireRole } from '../lib/auth.ts';
import { validateProductUrlAsync } from '../lib/validate.ts';
import { startProductExploration, type ScrapeLevel } from '../lib/knowledge.ts';

const router = Router();

// POST /api/sources - ADMIN only: scrape or re-scrape an agent's URL source
router.post('/', requireRole('ADMIN'), async (req, res) => {
  const body = z.object({
    agentId: z.string().uuid(),
    url: z.string().url(),
    demoCredentials: z
      .object({
        loginUrl: z.string().url().optional().or(z.literal('')),
        username: z.string().min(1),
        password: z.string().min(1),
      })
      .optional(),
    scrapeLevel: z.enum(['quick', 'standard', 'deep']).optional(),
  }).safeParse(req.body);

  if (!body.success) {
    return res.status(400).json({ ok: false, error: { code: 'INVALID_INPUT', message: 'agentId and valid url required' } });
  }

  const { agentId, url, demoCredentials, scrapeLevel } = body.data;
  const agent = db().prepare('SELECT * FROM agents WHERE id = ?').get(agentId) as any;
  if (!agent) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Agent not found' } });
  }

  const check = await validateProductUrlAsync(url);
  if (!check.ok) {
    return res.status(400).json({ ok: false, error: { code: 'BLOCKED_URL', message: check.error } });
  }

  const existingSource = db()
    .prepare("SELECT * FROM knowledge_sources WHERE agent_id = ? AND type = 'url' ORDER BY created_at DESC LIMIT 1")
    .get(agentId) as any;

  let sourceId: string;
  if (existingSource) {
    sourceId = existingSource.id;
    db().prepare('UPDATE knowledge_sources SET origin = ?, status = ? WHERE id = ?').run(url, 'scraping', sourceId);
  } else {
    sourceId = crypto.randomUUID();
    db()
      .prepare('INSERT INTO knowledge_sources (id, agent_id, type, origin, status) VALUES (?, ?, ?, ?, ?)')
      .run(sourceId, agentId, 'url', url, 'scraping');
  }

  const level = (scrapeLevel || agent.scrape_level || 'standard') as ScrapeLevel;
  db()
    .prepare("UPDATE agents SET status = 'scraping', scrape_level = ?, progress = ?, updated_at = datetime('now') WHERE id = ?")
    .run(level, 'Starting', agentId);
  startProductExploration(agentId, sourceId, url, level, demoCredentials);

  res.json({
    ok: true,
    data: {
      sourceId,
      features: [],
      status: 'scraping',
      demoMode: false,
    },
  });
});

export default router;
