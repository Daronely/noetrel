// 4.5.0: Durable step-level checkpoints for long multi-step turns so an interrupted turn
// (server restart, network drop) preserves its step progress and active plan for 1-click resume.
import type { DatabaseSync } from 'node:sqlite';
import { defineSchema, ensureSchema } from './db-schema.ts';

export interface TurnCheckpoint {
  conversationId: string;
  step: number;
  maxSteps: number;
  receiptsCount: number;
  lastTool: string | null;
  summary: string | null;
  updatedAt: string;
}

const SCHEMA = defineSchema('turn_checkpoints', 1, (db) => {
  db.exec(`CREATE TABLE IF NOT EXISTS turn_checkpoints (
    conversation_id TEXT PRIMARY KEY,
    step INTEGER NOT NULL,
    max_steps INTEGER NOT NULL,
    receipts_count INTEGER NOT NULL DEFAULT 0,
    last_tool TEXT,
    summary TEXT,
    updated_at TEXT NOT NULL
  )`);
});

function rowToCheckpoint(r: Record<string, unknown>): TurnCheckpoint {
  return {
    conversationId: String(r.conversation_id),
    step: Number(r.step),
    maxSteps: Number(r.max_steps),
    receiptsCount: Number(r.receipts_count ?? 0),
    lastTool: r.last_tool ? String(r.last_tool) : null,
    summary: r.summary ? String(r.summary) : null,
    updatedAt: String(r.updated_at),
  };
}

export function saveTurnCheckpoint(db: DatabaseSync, cp: Omit<TurnCheckpoint, 'updatedAt'> & { updatedAt?: string }): TurnCheckpoint {
  ensureSchema(db, SCHEMA);
  const updatedAt = cp.updatedAt ?? new Date().toISOString();
  db.prepare(
    `INSERT INTO turn_checkpoints (conversation_id, step, max_steps, receipts_count, last_tool, summary, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(conversation_id) DO UPDATE SET
       step = excluded.step, max_steps = excluded.max_steps, receipts_count = excluded.receipts_count,
       last_tool = excluded.last_tool, summary = excluded.summary, updated_at = excluded.updated_at`,
  ).run(cp.conversationId, cp.step, cp.maxSteps, cp.receiptsCount, cp.lastTool ?? null, cp.summary ?? null, updatedAt);
  return { ...cp, updatedAt };
}

export function getTurnCheckpoint(db: DatabaseSync, conversationId: string): TurnCheckpoint | undefined {
  ensureSchema(db, SCHEMA);
  const row = db.prepare('SELECT * FROM turn_checkpoints WHERE conversation_id = ?').get(conversationId) as Record<string, unknown> | undefined;
  return row ? rowToCheckpoint(row) : undefined;
}

export function clearTurnCheckpoint(db: DatabaseSync, conversationId: string): void {
  ensureSchema(db, SCHEMA);
  db.prepare('DELETE FROM turn_checkpoints WHERE conversation_id = ?').run(conversationId);
}

export function listTurnCheckpoints(db: DatabaseSync): TurnCheckpoint[] {
  ensureSchema(db, SCHEMA);
  const rows = db.prepare('SELECT * FROM turn_checkpoints ORDER BY updated_at DESC LIMIT 50').all() as Record<string, unknown>[];
  return rows.map(rowToCheckpoint);
}
