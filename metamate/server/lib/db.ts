import { DatabaseSync } from 'node:sqlite';
import path from 'path';

const DB_PATH = process.env.SQLITE_PATH
  ? path.resolve(process.cwd(), process.env.SQLITE_PATH)
  : path.join(process.cwd(), 'metamate.db');

const rawDb = new DatabaseSync(DB_PATH);

const dbInstance = {
  prepare(sql: string) {
    return rawDb.prepare(sql);
  },
  exec(sql: string) {
    return rawDb.exec(sql);
  },
  pragma(pragmaStmt: string) {
    rawDb.exec(`PRAGMA ${pragmaStmt};`);
  },
  transaction<T>(fn: () => T): () => T {
    return () => {
      rawDb.exec('BEGIN IMMEDIATE;');
      try {
        const result = fn();
        rawDb.exec('COMMIT;');
        return result;
      } catch (err) {
        try {
          rawDb.exec('ROLLBACK;');
        } catch {}
        throw err;
      }
    };
  },
};

dbInstance.pragma('journal_mode = WAL');
dbInstance.pragma('foreign_keys = ON');

function hasColumn(table: string, column: string): boolean {
  const rows = dbInstance.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  return rows.some((r) => r.name === column);
}

function tableExists(table: string): boolean {
  const row = dbInstance
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(table);
  return !!row;
}

function migrateLegacyTables() {
  dbInstance.pragma('foreign_keys = OFF');
  try {
    if (tableExists('features') && !hasColumn('features', 'agent_id')) {
      dbInstance.exec('DROP TABLE features;');
    }
    if (tableExists('events') && !hasColumn('events', 'meeting_id')) {
      dbInstance.exec('DROP TABLE events;');
    }
    if (tableExists('meetings') && (!hasColumn('meetings', 'room_id') || !hasColumn('meetings', 'request_id'))) {
      dbInstance.exec('DROP TABLE IF EXISTS reports;');
      dbInstance.exec('DROP TABLE IF EXISTS invitations;');
      dbInstance.exec('DROP TABLE IF EXISTS participants;');
      dbInstance.exec('DROP TABLE meetings;');
    }
    if (tableExists('users') && !hasColumn('users', 'calendar_status')) {
      dbInstance.exec("ALTER TABLE users ADD COLUMN calendar_status TEXT NOT NULL DEFAULT 'available';");
    }
    if (tableExists('meetings') && !hasColumn('meetings', 'owner_user_id')) {
      dbInstance.exec('ALTER TABLE meetings ADD COLUMN owner_user_id TEXT;');
    }
    if (tableExists('agents') && !hasColumn('agents', 'scrape_level')) {
      dbInstance.exec("ALTER TABLE agents ADD COLUMN scrape_level TEXT NOT NULL DEFAULT 'quick';");
    }
    if (tableExists('agents') && !hasColumn('agents', 'progress')) {
      dbInstance.exec('ALTER TABLE agents ADD COLUMN progress TEXT;');
    }
    if (tableExists('agents') && !hasColumn('agents', 'product_name')) {
      dbInstance.exec('ALTER TABLE agents ADD COLUMN product_name TEXT;');
    }
    if (tableExists('products')) {
      dbInstance.exec('DROP TABLE products;');
    }
  } finally {
    dbInstance.pragma('foreign_keys = ON');
  }
}

export function initDb() {
  migrateLegacyTables();

  dbInstance.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('ADMIN','SALES','PRODUCT')),
      calendar_status TEXT NOT NULL DEFAULT 'available',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'idle',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS knowledge_sources (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('url','pdf','excel')),
      origin TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'scraping',
      text TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS features (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS requests (
      id TEXT PRIMARY KEY,
      prospect_name TEXT NOT NULL,
      prospect_email TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      preferred_time TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','scheduled','live','ended','failed')),
      room_id TEXT UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS meetings (
      id TEXT PRIMARY KEY,
      request_id TEXT,
      room_id TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','live','handoff','ended')),
      owner_user_id TEXT,
      started_at TEXT,
      ended_at TEXT,
      FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS meeting_connections (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL CHECK (provider IN ('jitsi','google-meet','teams')),
      status TEXT NOT NULL DEFAULT 'not_connected' CHECK (status IN ('not_connected','connected')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invitations (
      id TEXT PRIMARY KEY,
      meeting_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','accepted','declined','expired','closed')),
      sent_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      responded_at TEXT,
      FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS participants (
      id TEXT PRIMARY KEY,
      meeting_id TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('CLIENT','AI','HUMAN')),
      user_id TEXT,
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      left_at TEXT,
      FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      meeting_id TEXT NOT NULL,
      type TEXT NOT NULL,
      payload_json TEXT,
      ts TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      meeting_id TEXT NOT NULL,
      content_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS kb_pages (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      url TEXT NOT NULL,
      title TEXT,
      purpose TEXT,
      controls_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS kb_workflows (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      name TEXT NOT NULL,
      steps_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS demo_credentials (
      agent_id TEXT PRIMARY KEY,
      login_url TEXT,
      username TEXT NOT NULL,
      password TEXT NOT NULL,
      FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE
    );
  `);

  if (tableExists('agents') && !hasColumn('agents', 'product_name')) {
    dbInstance.exec('ALTER TABLE agents ADD COLUMN product_name TEXT;');
  }

  // Seed default Jitsi / Meet / Teams integration rows if empty
  const connCount = (dbInstance.prepare('SELECT COUNT(*) AS c FROM meeting_connections').get() as { c: number }).c;
  if (connCount === 0) {
    dbInstance.prepare('INSERT INTO meeting_connections (id, provider, status) VALUES (?, ?, ?)').run('conn-jitsi', 'jitsi', 'connected');
    dbInstance.prepare('INSERT INTO meeting_connections (id, provider, status) VALUES (?, ?, ?)').run('conn-google-meet', 'google-meet', 'not_connected');
    dbInstance.prepare('INSERT INTO meeting_connections (id, provider, status) VALUES (?, ?, ?)').run('conn-teams', 'teams', 'not_connected');
  }
}

export function db() {
  return dbInstance;
}

export { DB_PATH };
