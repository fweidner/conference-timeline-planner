// Nightly backup (cron): an online copy of the SQLite database, keeping 14 days.
// Uses SQLite's backup API (same result as `sqlite3 db ".backup file"`), so no sqlite3 CLI is needed.
//   DATABASE_PATH=~/gantt-data/gantt.sqlite node --experimental-strip-types scripts/backup.ts
import Database from 'better-sqlite3';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { databasePath } from '../src/lib/server/db.ts';

const KEEP_DAYS = Number(process.env.BACKUP_KEEP_DAYS ?? 14);
const src = resolve(databasePath());
const dir = resolve(process.env.BACKUP_DIR ?? join(dirname(src), 'backups'));
mkdirSync(dir, { recursive: true });
const day = new Date().toISOString().slice(0, 10);
const target = join(dir, `gantt-${day}.sqlite`);

const db = new Database(src, { readonly: true, fileMustExist: true });
await db.backup(target);
db.close();

// make the copy one self-contained file (no -wal/-shm), then check it
const copy = new Database(target);
copy.pragma('journal_mode = DELETE');
const ok = (copy.pragma('integrity_check', { simple: true }) as string) === 'ok';
copy.close();
if (!ok) {
	console.error(`${new Date().toISOString()} backup ${target} FAILED integrity check`);
	process.exit(1);
}

const cutoff = Date.now() - KEEP_DAYS * 864e5;
let removed = 0;
for (const f of readdirSync(dir)) {
	const m = /^gantt-(\d{4}-\d{2}-\d{2})\.sqlite(-wal|-shm)?$/.exec(f);
	if (m && Date.parse(m[1]) < cutoff) {
		rmSync(join(dir, f));
		removed++;
	}
}
console.log(`${new Date().toISOString()} backup ok: ${target}; removed ${removed} older than ${KEEP_DAYS} days`);
