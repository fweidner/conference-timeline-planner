// Prepares a throwaway database for the Playwright tests: migrate, seed, create a test admin.
import { rmSync } from 'node:fs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { databasePath, openDb, setDb } from '../src/lib/server/db.ts';
import { seedPlan, type HolidayFile, type SeedFile } from '../src/lib/server/seed.ts';
import { createUser, updateProfile } from '../src/lib/server/users.ts';

const path = databasePath();
if (!/e2e/.test(path)) throw new Error(`Refusing to reset a database that is not an e2e one: ${path}`);
for (const ext of ['', '-wal', '-shm']) rmSync(path + ext, { force: true });
const db = openDb(path);
setDb(db);
const seed = JSON.parse(readFileSync(join('seed', 'ismar2027.json'), 'utf8')) as SeedFile;
const holidays = JSON.parse(readFileSync(join('seed', 'holidays.json'), 'utf8')) as HolidayFile;
seedPlan(seed, holidays);
await createUser({ username: 'e2e-admin', password: 'e2e-password-1', isAdmin: true });
// an admin with a role: the timeline opens filtered to it, as it does for most committee members
updateProfile(await createUser({ username: 'e2e-pc', password: 'e2e-password-1', isAdmin: true }), { roles: ['PC'] });
db.close();
console.log(`e2e database ready: ${path}`);
