import './lib/env.ts';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';

import { initDb } from './lib/db.ts';
import { authMiddleware } from './lib/auth.ts';
import agentsRouter from './api/agents.ts';
import sourcesRouter from './api/sources.ts';
import integrationsRouter from './api/integrations.ts';
import meetingsRouter from './api/meetings.ts';
import reportsRouter from './api/reports.ts';
import authRouter from './api/auth.ts';
import requestsRouter from './api/requests.ts';
import invitationsRouter from './api/invitations.ts';
import usersRouter from './api/users.ts';
import analyticsRouter from './api/analytics.ts';
import mailRouter from './api/mail.ts';
import schedulerRouter from './api/scheduler.ts';

export function createApp() {
  initDb();

  const app = express();
  app.use(cors({ credentials: true, origin: true }));
  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));
  app.use(authMiddleware);

  app.get('/health', (_req, res) => res.json({ ok: true }));
  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  app.use('/api/auth', authRouter);
  app.use('/api/requests', requestsRouter);
  app.use('/api/agents', agentsRouter);
  app.use('/api/sources', sourcesRouter);
  app.use('/api/integrations', integrationsRouter);
  app.use('/api/meetings', meetingsRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/invitations', invitationsRouter);
  app.use('/api/users', usersRouter);
app.use('/api/analytics', analyticsRouter);
  app.use('/api/mail', mailRouter);
  app.use('/api/scheduler', schedulerRouter);

  return app;
}
