import { Database } from 'bun:sqlite';
import { config } from '../config';
import { mkdirSync, existsSync } from 'fs';
import { dirname } from 'path';

// Ensure data directory exists
const dataDir = dirname(config.dbPath);
if (!existsSync(dataDir)) {
    mkdirSync(dataDir, { recursive: true });
}

export const db = new Database(config.dbPath);

// Enable WAL mode for better performance
db.exec('PRAGMA journal_mode = WAL');

// Foreign keys
db.exec('PRAGMA foreign_keys = ON');

export function initDatabase() {
    // Jump Servers table
    db.exec(`
    CREATE TABLE IF NOT EXISTS jump_servers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      host TEXT NOT NULL,
      port INTEGER DEFAULT 22,
      username TEXT NOT NULL,
      auth_type TEXT DEFAULT 'key',
      private_key_path TEXT,
      password TEXT,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    )
  `);

    // Target Servers table
    db.exec(`
    CREATE TABLE IF NOT EXISTS servers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      host TEXT NOT NULL,
      port INTEGER DEFAULT 22,
      username TEXT NOT NULL,
      auth_type TEXT DEFAULT 'key',
      private_key_path TEXT,
      password TEXT,
      jump_server_id TEXT,
      environment TEXT DEFAULT 'development',
      status TEXT DEFAULT 'unknown',
      last_check_at TEXT,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (jump_server_id) REFERENCES jump_servers(id)
    )
  `);

    // Monitors table
    db.exec(`
    CREATE TABLE IF NOT EXISTS monitors (
      id TEXT PRIMARY KEY,
      server_id TEXT NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      config TEXT DEFAULT '{}',
      interval_seconds INTEGER DEFAULT 60,
      timeout_seconds INTEGER DEFAULT 30,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
    )
  `);

    // Monitor Results table
    db.exec(`
    CREATE TABLE IF NOT EXISTS monitor_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      monitor_id TEXT NOT NULL,
      status TEXT NOT NULL,
      response_time_ms INTEGER,
      message TEXT,
      details TEXT,
      checked_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (monitor_id) REFERENCES monitors(id) ON DELETE CASCADE
    )
  `);

    // Create index for faster queries
    db.exec(`
    CREATE INDEX IF NOT EXISTS idx_monitor_results_monitor_id 
    ON monitor_results(monitor_id, checked_at DESC)
  `);

    // Error Logs table (untuk phase selanjutnya)
    db.exec(`
    CREATE TABLE IF NOT EXISTS error_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      server_id TEXT NOT NULL,
      app_name TEXT,
      level TEXT DEFAULT 'error',
      message TEXT NOT NULL,
      stack_trace TEXT,
      metadata TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
    )
  `);

    // Agent tokens table
    db.exec(`
    CREATE TABLE IF NOT EXISTS agent_tokens (
      id TEXT PRIMARY KEY,
      server_id TEXT NOT NULL UNIQUE,
      token TEXT NOT NULL UNIQUE,
      is_active INTEGER DEFAULT 1,
      last_seen_at TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
    )
  `);

    // Docker audit logs table
    db.exec(`
    CREATE TABLE IF NOT EXISTS docker_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      server_id TEXT NOT NULL,
      container_id TEXT,
      command TEXT NOT NULL,
      result TEXT,
      executed_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
    )
  `);

    // Index for docker audit logs
    db.exec(`
    CREATE INDEX IF NOT EXISTS idx_docker_audit_server 
    ON docker_audit_logs(server_id, executed_at DESC)
  `);

    // Migration: Add environment column if not exists
    try {
        db.exec(`ALTER TABLE servers ADD COLUMN environment TEXT DEFAULT 'development'`);
        console.log('✅ Added environment column to servers table');
    } catch (e: any) {
        // Column already exists, ignore
        if (!e.message.includes('duplicate column')) {
            console.error('Migration error:', e.message);
        }
    }

    console.log('✅ Database initialized');
}

export default db;
