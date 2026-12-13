// Loads the seed plan: npm run seed            (only into an empty database)
//                       npm run seed -- --reset (replaces the plan, its change log and snapshots; accounts stay)
//                       npm run seed -- --check (validates the seed files, writes nothing)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { databasePath, openDb, setDb } from '../src/lib/server/db.ts';
import { checkSeed, planExists, resetPlan, seedPlan, type HolidayFile, type SeedFile } from '../src/lib/server/seed.ts';

const args = new Set(process.argv.slice(2));
const dir = process.env.SEED_DIR ?? join(process.cwd(), 'seed');
const seed = JSON.parse(readFileSync(join(dir, 'ismar2027.json'), 'utf8')) as SeedFile;
const holidays = JSON.parse(readFileSync(join(dir, 'holidays.json'), 'utf8')) as HolidayFile;

if (args.has('--check')) {
	const w = checkSeed(seed);
	console.log(w.length ? w.map((x) => `! ${x}`).join('\n') : `Seed OK: ${seed.tasks.length} items, no problems found.`);
	process.exit(w.length ? 1 : 0);
}

const db = openDb(databasePath());
setDb(db);
try {
	if (planExists()) {
		if (!args.has('--reset')) {
			console.error('A plan is already loaded. Run "npm run seed -- --reset" to replace it (deletes its change log and snapshots).');
			process.exit(1);
		}
		resetPlan();
		console.log('Existing plan removed.');
	}
	const r = seedPlan(seed, holidays);
	console.log(`Loaded ${r.tasks} items, ${r.deps} dependencies and ${r.holidays} holidays into ${databasePath()}.`);
	for (const w of r.warnings) console.warn(`! ${w}`);
} finally {
	db.close();
}
