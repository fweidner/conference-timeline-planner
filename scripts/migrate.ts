// Applies pending SQL migrations: npm run migrate
import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { databasePath, migrate } from '../src/lib/server/db.ts';

const path = databasePath();
mkdirSync(dirname(resolve(path)), { recursive: true });
const db = new Database(path);
db.pragma('foreign_keys = ON');
const applied = migrate(db);
console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'No pending migrations.');
console.log(`Database ${path} is up to date.`);
db.close();
