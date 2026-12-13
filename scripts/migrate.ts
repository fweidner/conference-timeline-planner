// Applies pending SQL migrations: npm run migrate
import { databasePath, migrate, openDb } from '../src/lib/server/db.ts';

const db = openDb(databasePath()); // openDb migrates
console.log(`Database ${databasePath()} is up to date.`);
console.log(migrate(db).length === 0 ? 'No pending migrations.' : 'Applied migrations.');
db.close();
