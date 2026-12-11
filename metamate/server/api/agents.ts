import { Router } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { db } from '../lib/db.ts';
import { requireRole } from '../lib/auth.ts';
import { validateProductUrlAsync } from '../lib/validate.ts';
import { scrapeAndExtractForAgent } from '../lib/knowledge.ts';

const router = Router();

// GET /api/agents - team only (ADMIN, SALES, PRODUCT)
router.get('/', requireRole('ADMIN', 'SALES', 'PRODUCT'), (_req, res) => {
  const rows = db().prepare('SELECT * FROM agents ORDER BY created_at DESC').all() as any[];
  const enriched = rows.map((agent) => {
    const sources = db().prepare('SELECT id, type, origin, status, created_at FROM knowledge_sources WHERE agent_id = ?').all(agent.id);
    const featureCount = (db().prepare('SELECT COUNT(*) AS c FROM features WHERE agent_id = ?').get(agent.id) as { c: number }).c;
    return { ...agent, sources, featureCount };
  });
  res.json({ ok: true, data: enriched });
});

// POST /api/agents - ADMIN only
router.post('/', requireRole('ADMIN'), async (req, res) => {
  const body = z.object({
    name: z.string().min(1),
    url: z.string().url().optional(),
    source: z
      .object({
        type: z.enum(['url', 'pdf', 'excel']).default('url'),
        origin: z.string().url(),
      })
      .optional(),
    demoCredentials: z
      .object({
        loginUrl: z.string().url().optional().or(z.literal('')),
        username: z.string().min(1),
        password: z.string().min(1),
      })
      .optional(),
  }).safeParse(req.body);

  if (!body.success) {
    return res.status(400).json({ ok: false, error: { code: 'INVALID_INPUT', message: 'Agent name and valid URL required' } });
  }

  const origin = body.data.url ?? body.data.source?.origin;
  if (!origin) {
    return res.status(400).json({ ok: false, error: { code: 'INVALID_INPUT', message: 'Product URL is required' } });
  }

  const urlCheck = await validateProductUrlAsync(origin);
  if (!urlCheck.ok) {
    return res.status(400).json({ ok: false, error: { code: 'BLOCKED_URL', message: urlCheck.error } });
  }

  const id = crypto.randomUUID();
  const sourceId = crypto.randomUUID();

  try {
    db().prepare('INSERT INTO agents (id, name, status) VALUES (?, ?, ?)').run(id, body.data.name.trim(), 'scraping');
    db()
      .prepare('INSERT INTO knowledge_sources (id, agent_id, type, origin, status) VALUES (?, ?, ?, ?, ?)')
      .run(sourceId, id, body.data.source?.type ?? 'url', origin, 'scraping');

    const scrapeResult = await scrapeAndExtractForAgent(id, sourceId, origin, body.data.demoCredentials);
    const agent = db().prepare('SELECT * FROM agents WHERE id = ?').get(id) as any;
    const sources = db().prepare('SELECT * FROM knowledge_sources WHERE agent_id = ?').all(id);

    res.json({
      ok: true,
      data: {
        ...agent,
        sources,
        features: scrapeResult.features,
        demoMode: scrapeResult.demoMode,
      },
    });
  } catch (e: any) {
    res.status(500).json({ ok: false, error: { code: 'DB_ERROR', message: e.message } });
  }
});

// GET /api/agents/:id - team only
router.get('/:id', requireRole('ADMIN', 'SALES', 'PRODUCT'), (req, res) => {
  const agent = db().prepare('SELECT * FROM agents WHERE id = ?').get(req.params.id) as any;
  if (!agent) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Agent not found' } });
  }

  const sources = db().prepare('SELECT * FROM knowledge_sources WHERE agent_id = ?').all(req.params.id);
  const features = db().prepare('SELECT * FROM features WHERE agent_id = ?').all(req.params.id);

  res.json({ ok: true, data: { ...agent, sources, features } });
});

// DELETE /api/agents/:id - ADMIN only
router.delete('/:id', requireRole('ADMIN'), (req, res) => {
  const existing = db().prepare('SELECT id FROM agents WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Agent not found' } });
  }

  const tx = db().transaction(() => {
    db().prepare('DELETE FROM features WHERE agent_id = ?').run(req.params.id);
    db().prepare('DELETE FROM knowledge_sources WHERE agent_id = ?').run(req.params.id);
    db().prepare('DELETE FROM requests WHERE agent_id = ?').run(req.params.id);
    db().prepare('DELETE FROM agents WHERE id = ?').run(req.params.id);
  });
  tx();

  res.json({ ok: true, data: { deleted: true } });
});

export default router;
