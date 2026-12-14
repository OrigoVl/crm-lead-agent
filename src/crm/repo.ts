import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CrmChange } from '../schemas';
import type { CompanyRow, ContactRow } from '../domain/dedupe';
import type { ListingRow } from '../domain/listingMatcher';
import type { BrokerRow } from '../domain/brokerAssignment';
import { ToolError } from '../errors';

const DDL = `
CREATE TABLE IF NOT EXISTS companies (id TEXT PRIMARY KEY, name TEXT NOT NULL, domain TEXT, industry TEXT);
CREATE TABLE IF NOT EXISTS contacts (id TEXT PRIMARY KEY, first_name TEXT, last_name TEXT, email TEXT NOT NULL UNIQUE, phone TEXT,
  company_id TEXT REFERENCES companies(id), created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS brokers (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, submarkets TEXT NOT NULL,
  specialties TEXT NOT NULL, seniority TEXT NOT NULL, active_leads INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS listings (id TEXT PRIMARY KEY, title TEXT NOT NULL, type TEXT NOT NULL, submarket TEXT NOT NULL, city TEXT,
  size_sqft INTEGER NOT NULL, price_per_sqft REAL NOT NULL, available_from TEXT NOT NULL, status TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS leads (id TEXT PRIMARY KEY, contact_id TEXT REFERENCES contacts(id),
  status TEXT NOT NULL CHECK (status IN ('new','needs_info','qualified','possible_duplicate')), score INTEGER NOT NULL,
  requirements_json TEXT NOT NULL, broker_id TEXT REFERENCES brokers(id), source TEXT, source_email TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, lead_id TEXT NOT NULL REFERENCES leads(id), broker_id TEXT REFERENCES brokers(id),
  type TEXT NOT NULL, priority TEXT NOT NULL, due_at TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS email_drafts (id TEXT PRIMARY KEY, lead_id TEXT NOT NULL REFERENCES leads(id), to_email TEXT NOT NULL,
  subject TEXT NOT NULL, body TEXT NOT NULL, language TEXT NOT NULL, status TEXT NOT NULL);
`;

/** Column allowlist per entity: nothing outside this list can ever be written. There is no delete path at all. */
const TABLES: Record<CrmChange['entity'], { table: string; cols: string[] }> = {
  company: { table: 'companies', cols: ['id', 'name', 'domain', 'industry'] },
  contact: { table: 'contacts', cols: ['id', 'first_name', 'last_name', 'email', 'phone', 'company_id', 'created_at'] },
  lead: {
    table: 'leads',
    cols: [
      'id',
      'contact_id',
      'status',
      'score',
      'requirements_json',
      'broker_id',
      'source',
      'source_email',
      'created_at',
    ],
  },
  task: { table: 'tasks', cols: ['id', 'lead_id', 'broker_id', 'type', 'priority', 'due_at', 'note'] },
  email_draft: { table: 'email_drafts', cols: ['id', 'lead_id', 'to_email', 'subject', 'body', 'language', 'status'] },
};
const ORDER: CrmChange['entity'][] = ['company', 'contact', 'lead', 'task', 'email_draft'];
const SEED_DIR = fileURLToPath(new URL('../../data/seed/', import.meta.url));

export class CrmRepo {
  readonly db: Database.Database;
  constructor(file = ':memory:') {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    this.db = new Database(file);
    this.db.pragma('foreign_keys = ON');
    this.db.exec(DDL);
  }

  isSeeded(): boolean {
    return (this.db.prepare('SELECT COUNT(*) n FROM brokers').get() as { n: number }).n > 0;
  }

  seed(): void {
    const read = <T>(n: string): T[] => JSON.parse(fs.readFileSync(path.join(SEED_DIR, n + '.json'), 'utf8'));
    const tx = this.db.transaction(() => {
      for (const t of ['email_drafts', 'tasks', 'leads', 'contacts', 'companies', 'listings', 'brokers'])
        this.db.exec(`DELETE FROM ${t}`);
      const ins = (table: string, rows: Record<string, unknown>[]) => {
        for (const r of rows) {
          const cols = Object.keys(r);
          this.db
            .prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`)
            .run(...cols.map((c) => (Array.isArray(r[c]) ? JSON.stringify(r[c]) : r[c])));
        }
      };
      ins('companies', read('companies'));
      ins('contacts', read('contacts'));
      ins('brokers', read('brokers'));
      ins('listings', read('listings'));
    });
    tx();
  }

  companies(): CompanyRow[] {
    return this.db.prepare('SELECT * FROM companies').all() as CompanyRow[];
  }
  contacts(): ContactRow[] {
    return this.db.prepare('SELECT * FROM contacts').all() as ContactRow[];
  }
  listings(): ListingRow[] {
    return this.db.prepare('SELECT * FROM listings').all() as ListingRow[];
  }
  brokers(): BrokerRow[] {
    return (this.db.prepare('SELECT * FROM brokers').all() as Record<string, unknown>[]).map((b) => ({
      ...(b as unknown as BrokerRow),
      submarkets: JSON.parse(b.submarkets as string),
      specialties: JSON.parse(b.specialties as string),
    }));
  }
  count(table: string): number {
    return (this.db.prepare(`SELECT COUNT(*) n FROM ${table}`).get() as { n: number }).n;
  }
  all<T = Record<string, unknown>>(table: string): T[] {
    return this.db.prepare(`SELECT * FROM ${table}`).all() as T[];
  }

  /** Read-only view for the browser UI: row counts and the latest rows. */
  snapshot() {
    const rows = (sql: string) => this.db.prepare(sql).all();
    return {
      counts: Object.fromEntries(
        ['contacts', 'companies', 'leads', 'tasks', 'email_drafts', 'listings', 'brokers'].map((t) => [
          t,
          this.count(t),
        ]),
      ),
      leads: rows(
        'SELECT id, contact_id, status, score, broker_id, source_email, created_at FROM leads ORDER BY rowid DESC LIMIT 10',
      ),
      tasks: rows('SELECT id, lead_id, broker_id, type, priority, due_at FROM tasks ORDER BY rowid DESC LIMIT 10'),
      drafts: rows(
        'SELECT id, lead_id, to_email, subject, language, status FROM email_drafts ORDER BY rowid DESC LIMIT 5',
      ),
      brokers: rows('SELECT id, name, seniority, active_leads FROM brokers ORDER BY id'),
    };
  }

  /** Applies a staged changeset atomically. Any failure rolls the whole thing back. */
  applyChangeset(changes: CrmChange[]): void {
    const sorted = [...changes].sort((a, b) => ORDER.indexOf(a.entity) - ORDER.indexOf(b.entity));
    const tx = this.db.transaction(() => {
      for (const c of sorted) {
        const def = TABLES[c.entity];
        if (!def) throw new ToolError('COMMIT_UNKNOWN_ENTITY', `Unknown entity ${c.entity}`, false);
        const data: Record<string, unknown> = { ...c.data };
        if (c.entity === 'lead' && 'requirements' in data) {
          data.requirements_json = data.requirements;
          delete data.requirements;
        }
        const cols = Object.keys(data).filter((k) => k !== 'id');
        const bad = cols.filter((k) => !def.cols.includes(k));
        if (bad.length)
          throw new ToolError('COMMIT_BAD_COLUMN', `Column(s) not allowed on ${c.entity}: ${bad.join(', ')}`, false);
        const vals = cols.map((k) => {
          const v = data[k];
          return v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
        });
        if (c.op === 'create') {
          this.db
            .prepare(`INSERT INTO ${def.table} (id,${cols.join(',')}) VALUES (?,${cols.map(() => '?').join(',')})`)
            .run(c.id, ...vals);
          if (c.entity === 'lead' && data.broker_id)
            this.db.prepare('UPDATE brokers SET active_leads = active_leads + 1 WHERE id = ?').run(data.broker_id);
        } else {
          const r = this.db
            .prepare(`UPDATE ${def.table} SET ${cols.map((k) => `${k}=?`).join(',')} WHERE id=?`)
            .run(...vals, c.id);
          if (r.changes !== 1)
            throw new ToolError('COMMIT_UPDATE_MISSING', `Update target ${c.entity}:${c.id} not found`, false);
        }
      }
    });
    try {
      tx();
    } catch (e) {
      if (e instanceof ToolError) throw e;
      throw new ToolError('COMMIT_FAILED', `Commit rolled back: ${(e as Error).message}`, false);
    }
  }
}
