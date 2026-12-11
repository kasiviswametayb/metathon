import { Router } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { db } from '../lib/db.ts';
import { requireRole } from '../lib/auth.ts';
import { validateProductUrlAsync } from '../lib/validate.ts';
import { scrapeAndExtractForAgent } from '../lib/knowledge.ts';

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
  }).safeParse(req.body);

  if (!body.success) {
    return res.status(400).json({ ok: false, error: { code: 'INVALID_INPUT', message: 'agentId and valid url required' } });
  }

  const { agentId, url, demoCredentials } = body.data;
  const agent = db().prepare('SELECT * FROM agents WHERE id = ?').get(agentId);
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

  const result = await scrapeAndExtractForAgent(agentId, sourceId, url, demoCredentials);
  if (!result.ok) {
    return res.status(400).json({ ok: false, error: { code: 'SCRAPE_FAILED', message: result.error ?? 'Explore failed' } });
  }

  res.json({
    ok: true,
    data: {
      sourceId,
      features: result.features,
      status: 'ready',
      demoMode: result.demoMode,
    },
  });
});

export default router;
