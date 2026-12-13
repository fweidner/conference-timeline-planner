import { openDb, setDb, type DB } from '../../src/lib/server/db.ts';

/** A fresh, migrated in-memory database installed as the process database. */
export function freshDb(): DB {
	const db = openDb(':memory:');
	setDb(db);
	return db;
}
