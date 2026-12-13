import Database from 'better-sqlite3';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export type DB = Database.Database;

let instance: DB | null = null;

export function migrationsDir(): string {
	return resolve(process.env.MIGRATIONS_DIR ?? join(process.cwd(), 'migrations'));
}

/** Applies every migrations/*.sql file that has not run yet, each in its own transaction. */
export function migrate(db: DB, dir = migrationsDir()): string[] {
	db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)`);
	const done = new Set(
		(db.prepare('SELECT name FROM schema_migrations').all() as { name: string }[]).map((r) => r.name)
	);
	const files = readdirSync(dir)
		.filter((f) => f.endsWith('.sql'))
		.sort();
	const applied: string[] = [];
	for (const f of files) {
		if (done.has(f)) continue;
		const sql = readFileSync(join(dir, f), 'utf8');
		db.transaction(() => {
			db.exec(sql);
			db.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(f, new Date().toISOString());
		})();
		applied.push(f);
	}
	return applied;
}

export function openDb(path: string): DB {
	if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
	const db = new Database(path);
	db.pragma('journal_mode = WAL');
	db.pragma('foreign_keys = ON');
	db.pragma('busy_timeout = 5000');
	migrate(db);
	return db;
}

export function databasePath(): string {
	return process.env.DATABASE_PATH ?? join(process.cwd(), 'data', 'gantt.sqlite');
}

/** The process-wide database connection. */
export function db(): DB {
	if (!instance) instance = openDb(databasePath());
	return instance;
}

/** Tests swap in an in-memory database. */
export function setDb(d: DB | null): void {
	instance = d;
}

export const now = (): string => new Date().toISOString();
