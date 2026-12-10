import '../lib/env.ts';
import crypto from 'crypto';
import { db, initDb } from '../lib/db.ts';
import { hashPassword } from '../lib/auth.ts';

initDb();

const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'Admin123!';
const salesPassword = process.env.SEED_SALES_PASSWORD ?? 'Sales123!';
const productPassword = process.env.SEED_PRODUCT_PASSWORD ?? 'Product123!';

const users = [
  { name: 'Admin User', email: 'admin@metamate.local', role: 'ADMIN' as const, password: adminPassword },
  { name: 'Sales User', email: 'sales@metamate.local', role: 'SALES' as const, password: salesPassword },
  { name: 'Product User', email: 'product@metamate.local', role: 'PRODUCT' as const, password: productPassword },
];

for (const u of users) {
  const existing = db().prepare('SELECT id FROM users WHERE email = ?').get(u.email) as { id: string } | undefined;
  if (existing) {
    db()
      .prepare('UPDATE users SET name = ?, role = ?, password_hash = ? WHERE id = ?')
      .run(u.name, u.role, hashPassword(u.password), existing.id);
  } else {
    db()
      .prepare('INSERT INTO users (id, name, email, role, password_hash) VALUES (?, ?, ?, ?, ?)')
      .run(crypto.randomUUID(), u.name, u.email, u.role, hashPassword(u.password));
  }
}

// Seed a sample ready agent ("Acme Demo") if none exist
const agentCount = (db().prepare('SELECT COUNT(*) AS c FROM agents').get() as { c: number }).c;
if (agentCount === 0) {
  const agentId = crypto.randomUUID();
  db().prepare('INSERT INTO agents (id, name, status) VALUES (?, ?, ?)').run(agentId, 'Acme Demo', 'ready');
  db()
    .prepare('INSERT INTO knowledge_sources (id, agent_id, type, origin, status, text) VALUES (?, ?, ?, ?, ?, ?)')
    .run(
      crypto.randomUUID(),
      agentId,
      'url',
      'https://example.com',
      'ready',
      'Acme Demo lets teams create projects from the dashboard by clicking New Project, inviting collaborators, and tracking live status across workspaces.'
    );
  const sampleFeatures = [
    { name: 'Create Project', description: 'Click New Project in the top bar, choose a template, and name your workspace.' },
    { name: 'Team Collaboration', description: 'Invite teammates by email and assign Editor or Viewer roles.' },
    { name: 'Live Status Board', description: 'Track milestones, tasks, and automated progress updates in real time.' },
  ];
  for (const f of sampleFeatures) {
    db()
      .prepare('INSERT INTO features (id, agent_id, name, description) VALUES (?, ?, ?, ?)')
      .run(crypto.randomUUID(), agentId, f.name, f.description);
  }
}

console.log('Seeded 3 demo users (ADMIN, SALES, PRODUCT) and sample agent.');
