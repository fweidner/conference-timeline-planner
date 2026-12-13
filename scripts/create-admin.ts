// Creates an admin account: npm run create-admin -- <username>
// The password is read from the terminal (never from argv, so it stays out of shell history).
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { databasePath, openDb, setDb } from '../src/lib/server/db.ts';
import { createUser, UserError } from '../src/lib/server/users.ts';

async function ask(question: string, hidden = false): Promise<string> {
	let muted = false;
	const out = new Writable({
		write(chunk, enc, cb) {
			if (!muted) process.stdout.write(chunk, enc);
			cb();
		}
	});
	const rl = createInterface({ input: process.stdin, output: out, terminal: true });
	return new Promise((resolve) => {
		rl.question(question, (a) => {
			rl.close();
			if (hidden) process.stdout.write('\n');
			resolve(a);
		});
		muted = hidden;
	});
}

const username = process.argv[2] ?? (await ask('Username: '));
// Non-interactive use (tests, provisioning): ADMIN_PASSWORD from the environment.
const password = process.env.ADMIN_PASSWORD ?? (await ask('Password (min. 10 characters): ', true));
if (process.env.ADMIN_PASSWORD === undefined) {
	const again = await ask('Repeat password: ', true);
	if (again !== password) {
		console.error('The passwords do not match.');
		process.exit(1);
	}
}

const db = openDb(databasePath());
setDb(db);
try {
	await createUser({ username, password, isAdmin: true });
	console.log(`Admin account "${username}" created in ${databasePath()}.`);
} catch (e) {
	console.error(e instanceof UserError ? e.message : e);
	process.exit(1);
} finally {
	db.close();
}
