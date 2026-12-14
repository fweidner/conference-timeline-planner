import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { freshDb } from './helpers.ts';
import { db } from '../../src/lib/server/db.ts';
import { seedPlan, type HolidayFile, type SeedFile } from '../../src/lib/server/seed.ts';
import { createUser, deleteUser } from '../../src/lib/server/users.ts';
import { createSession, validateSession } from '../../src/lib/server/auth.ts';
import { commit, listLog } from '../../src/lib/server/changes.ts';
import { createFeed, renderFeed } from '../../src/lib/server/feeds.ts';
import { createSnapshot } from '../../src/lib/server/snapshots.ts';
import { exportUserData } from '../../src/lib/server/userdata.ts';

const seed = JSON.parse(readFileSync('seed/ismar2027.json', 'utf8')) as SeedFile;
const holidays = JSON.parse(readFileSync('seed/holidays.json', 'utf8')) as HolidayFile;

let u: number;
let sessionToken: string;
let feedToken: string;
beforeEach(async () => {
	freshDb();
	seedPlan(seed, holidays);
	u = await createUser({ username: 'alice', password: 'longenough1', displayName: 'Alice', requestNote: 'APC 3' });
	await createUser({ username: 'admin', password: 'longenough1', isAdmin: true });
	sessionToken = createSession(u).token;
	feedToken = createFeed(u, 'Mine', { roles: ['PC'], visibility: 'both', scope: 'all' }).token;
	commit(u, 'edit', 'alice edits', [{ op: 'update', id: 't005', patch: { title: 'Changed by Alice' } }]);
	createSnapshot(u, 'Alice snapshot');
});

describe('Account → Your data', () => {
	it('holds the account, sessions, changes, feeds and snapshots, and no secrets', () => {
		const d = exportUserData(u);
		expect(d.account).toMatchObject({ username: 'alice', display_name: 'Alice', request_note: 'APC 3' });
		expect(d.sessions).toHaveLength(1);
		expect((d.changes as { summary: string }[]).map((c) => c.summary)).toContain('alice edits');
		expect(d.calendar_feeds).toMatchObject([{ name: 'Mine' }]);
		expect(d.snapshots_created).toMatchObject([{ name: 'Alice snapshot' }]);
		const text = JSON.stringify(d);
		const secrets = [
			...(db().prepare('SELECT password_hash FROM users WHERE id = ?').pluck().all(u) as string[]),
			...(db().prepare('SELECT id_hash FROM sessions WHERE user_id = ?').pluck().all(u) as string[]),
			...(db().prepare('SELECT token_hash FROM feeds WHERE user_id = ?').pluck().all(u) as string[]),
			sessionToken,
			feedToken
		];
		for (const s of secrets) expect(text).not.toContain(s);
		expect(text).not.toMatch(/argon2|token_hash|id_hash|password/);
	});
});

describe('deleting an account', () => {
	it('removes it at once, with its sessions and feeds; its edits stay as "deleted user"', () => {
		expect(validateSession(sessionToken)).not.toBeNull();
		expect(renderFeed(feedToken)).not.toBeNull();
		deleteUser(u);
		expect(db().prepare('SELECT COUNT(*) FROM users WHERE id = ?').pluck().get(u)).toBe(0);
		expect(validateSession(sessionToken), 'signed out everywhere').toBeNull();
		expect(renderFeed(feedToken), 'its calendar feeds stop working').toBeNull();
		const edit = listLog({ limit: 200 }).find((a) => a.summary === 'alice edits')!;
		expect(edit.user).toBe('deleted user');
		expect(db().prepare(`SELECT title FROM tasks WHERE id = 't005'`).pluck().get(), 'the plan keeps the edit').toBe('Changed by Alice');
		expect(db().prepare(`SELECT created_by FROM snapshots WHERE name = 'Alice snapshot'`).pluck().get(), 'snapshot kept, not attributed').toBeNull();
	});
});
