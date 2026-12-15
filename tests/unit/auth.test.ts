import { beforeEach, describe, expect, it } from 'vitest';
import { freshDb } from './helpers.ts';
import type { DB } from '../../src/lib/server/db.ts';
import { authenticate, createSession, deleteSession, validateSession } from '../../src/lib/server/auth.ts';
import { createUser, deleteUser, purgeStalePending, setAccess, UserError } from '../../src/lib/server/users.ts';
import { createInvite, findOpenInvite, redeemInvite, revokeInvite } from '../../src/lib/server/invites.ts';
import { RateLimiter } from '../../src/lib/server/ratelimit.ts';
import { redactPath } from '../../src/lib/server/log.ts';
import { safeNext } from '../../src/lib/server/request.ts';
import { exportUserData } from '../../src/lib/server/userdata.ts';

let db: DB;
beforeEach(() => {
	db = freshDb();
});

describe('accounts', () => {
	it('hashes with argon2id and authenticates', async () => {
		const id = await createUser({ username: 'chair', password: 'correct horse' });
		const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(id) as { password_hash: string };
		expect(row.password_hash.startsWith('$argon2id$')).toBe(true);
		expect(await authenticate('chair', 'correct horse')).not.toBeNull();
		expect(await authenticate('CHAIR', 'correct horse')).not.toBeNull();
		expect(await authenticate('chair', 'wrong password')).toBeNull();
		expect(await authenticate('nobody', 'correct horse')).toBeNull();
	});

	it('rejects bad usernames, short passwords and duplicates', async () => {
		await expect(createUser({ username: 'a', password: 'longenough1' })).rejects.toThrow(UserError);
		await expect(createUser({ username: 'ok.user', password: 'short' })).rejects.toThrow(UserError);
		await createUser({ username: 'ok.user', password: 'longenough1' });
		await expect(createUser({ username: 'OK.User', password: 'longenough1' })).rejects.toThrow(/taken/);
	});

	it('keeps at least one admin', async () => {
		const a = await createUser({ username: 'admin', password: 'longenough1', isAdmin: true });
		expect(() => deleteUser(a)).toThrow(/last admin/);
		expect(() => setAccess(a, 'edit')).toThrow(UserError);
		const b = await createUser({ username: 'admin2', password: 'longenough1', isAdmin: true });
		deleteUser(a);
		expect(db.prepare('SELECT COUNT(*) n FROM users').get()).toEqual({ n: 1 });
		expect(b).toBeGreaterThan(0);
	});

	it('purges pending requests older than 30 days only', async () => {
		await createUser({ username: 'old', password: 'longenough1', status: 'pending' });
		await createUser({ username: 'new', password: 'longenough1', status: 'pending' });
		await createUser({ username: 'active', password: 'longenough1' });
		db.prepare(`UPDATE users SET created_at = '2000-01-01T00:00:00.000Z' WHERE username IN ('old', 'active')`).run();
		expect(purgeStalePending()).toBe(1);
		const names = (db.prepare('SELECT username FROM users ORDER BY username').all() as { username: string }[]).map((r) => r.username);
		expect(names).toEqual(['active', 'new']);
	});

	it('exports a user without the password hash', async () => {
		const id = await createUser({ username: 'me.too', password: 'longenough1', displayName: 'Pseudo' });
		const out = JSON.stringify(exportUserData(id));
		expect(out).toContain('Pseudo');
		expect(out).not.toContain('argon2');
	});
});

describe('sessions', () => {
	it('stores only a hash and validates the token', async () => {
		const id = await createUser({ username: 'chair', password: 'longenough1' });
		const { token } = createSession(id);
		const stored = db.prepare('SELECT id_hash FROM sessions').get() as { id_hash: string };
		expect(stored.id_hash).not.toBe(token);
		expect(validateSession(token)?.user.username).toBe('chair');
		deleteSession(token);
		expect(validateSession(token)).toBeNull();
	});

	it('rejects expired sessions and pending users', async () => {
		const id = await createUser({ username: 'chair', password: 'longenough1' });
		const { token } = createSession(id);
		db.prepare(`UPDATE sessions SET expires_at = '2000-01-01T00:00:00.000Z'`).run();
		expect(validateSession(token)).toBeNull();
		const p = await createUser({ username: 'pend', password: 'longenough1', status: 'pending' });
		expect(validateSession(createSession(p).token)).toBeNull();
	});
});

describe('invites', () => {
	it('work once', async () => {
		const admin = await createUser({ username: 'admin', password: 'longenough1', isAdmin: true });
		const { token } = createInvite(admin, 'APC');
		expect(await redeemInvite(token, { username: 'apc1', password: 'longenough1' })).toBeTypeOf('number');
		expect(await redeemInvite(token, { username: 'apc2', password: 'longenough1' })).toBeNull();
	});

	it('expire after 7 days and can be revoked', async () => {
		const admin = await createUser({ username: 'admin', password: 'longenough1', isAdmin: true });
		const t0 = Date.parse('2027-01-01T00:00:00Z');
		const a = createInvite(admin, null, t0);
		expect(findOpenInvite(a.token, t0 + 6.9 * 864e5)).not.toBeNull();
		expect(findOpenInvite(a.token, t0 + 7 * 864e5)).toBeNull();
		const b = createInvite(admin, null);
		revokeInvite(b.id);
		expect(findOpenInvite(b.token)).toBeNull();
		expect(findOpenInvite('made-up')).toBeNull();
	});
});

describe('rate limiter', () => {
	it('blocks after max hits within the window', () => {
		const rl = new RateLimiter(3, 1000);
		for (let i = 0; i < 3; i++) rl.hit('k', 0);
		expect(rl.blocked('k', 500)).toBe(true);
		expect(rl.retryAfter('k', 500)).toBe(1);
		expect(rl.blocked('k', 1000)).toBe(false);
	});
});

describe('logging', () => {
	it('redacts tokens in paths', () => {
		expect(redactPath('/invite/abcDEF123')).toBe('/invite/[redacted]');
		expect(redactPath('/feeds/xyz.ics')).toBe('/feeds/[redacted]');
		expect(redactPath('/gantt/invite/abcDEF123')).toBe('/gantt/invite/[redacted]');
		expect(redactPath('/gantt/feeds/xyz.ics')).toBe('/gantt/feeds/[redacted]');
		expect(redactPath('/timeline')).toBe('/timeline');
	});
});

describe('redirect after sign-in', () => {
	it('allows paths inside the app only', () => {
		expect(safeNext('/timeline?x=1')).toBe('/timeline?x=1');
		for (const bad of [null, '', 'https://evil.example', '//evil.example', '/\\evil.example']) expect(safeNext(bad)).toBe('/');
	});
	it('stays below the base path', () => {
		expect(safeNext('/gantt/timeline', '/gantt')).toBe('/gantt/timeline');
		for (const bad of [null, '/other-app', '/ganttx', '//evil.example']) expect(safeNext(bad, '/gantt')).toBe('/gantt/');
	});
});
