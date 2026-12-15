import { beforeEach, describe, expect, it } from 'vitest';
import { freshDb } from './helpers.ts';
import type { DB } from '../../src/lib/server/db.ts';
import { createSession, validateSession } from '../../src/lib/server/auth.ts';
import { accessOf, createUser, getUser, setAccess, UserError } from '../../src/lib/server/users.ts';
import { refusedAsReadOnly } from '../../src/lib/server/access.ts';
import { publishAccount, subscribe, type LiveEvent } from '../../src/lib/server/events.ts';
import { exportUserData } from '../../src/lib/server/userdata.ts';

let db: DB;
let admin: number;
let user: number;
beforeEach(async () => {
	db = freshDb();
	admin = await createUser({ username: 'admin', password: 'longenough1', isAdmin: true });
	user = await createUser({ username: 'viewer', password: 'longenough1' });
});

describe('access levels', () => {
	it('start at editor, and change at once for a session that is already open', () => {
		expect(accessOf(getUser(user)!)).toBe('edit');
		const { token } = createSession(user);
		expect(validateSession(token)!.user.readOnly).toBe(false);
		setAccess(user, 'read');
		expect(validateSession(token)!.user).toMatchObject({ readOnly: true, isAdmin: false });
		setAccess(user, 'edit');
		expect(validateSession(token)!.user.readOnly).toBe(false);
	});

	it('are exclusive: an admin is never read-only', () => {
		setAccess(user, 'read');
		setAccess(user, 'admin');
		expect(getUser(user)).toMatchObject({ is_admin: 1, read_only: 0 });
		setAccess(user, 'read');
		expect(getUser(user)).toMatchObject({ is_admin: 0, read_only: 1 });
		expect(() => db.prepare('UPDATE users SET is_admin = 1 WHERE id = ?').run(user)).toThrow(/CHECK/);
	});

	it('keep at least one admin', () => {
		expect(() => setAccess(admin, 'read')).toThrow(UserError);
		expect(accessOf(getUser(admin)!)).toBe('admin');
	});

	it('are in the data export', () => {
		setAccess(user, 'read');
		expect(exportUserData(user).account).toMatchObject({ read_only: true, admin: false });
	});

	it('are announced to that user only', () => {
		const got: Record<string, LiveEvent['type'][]> = { user: [], admin: [] };
		const off = [subscribe(user, (e) => got.user.push(e.type)), subscribe(admin, (e) => got.admin.push(e.type))];
		publishAccount(user);
		off.forEach((f) => f());
		expect(got.user).toContain('account');
		expect(got.admin).not.toContain('account');
	});
});

describe('what a read-only account may send', () => {
	const ro = { readOnly: true };
	it('reads everything', () => {
		for (const m of ['GET', 'HEAD']) expect(refusedAsReadOnly(ro, m, '/api/plan')).toBe(false);
	});
	it('changes its own account, feeds and preferences', () => {
		for (const r of ['/account', '/logout', '/feeds', '/api/prefs', '/api/presence']) expect(refusedAsReadOnly(ro, 'POST', r), r).toBe(false);
	});
	it('changes nothing else, also on routes nobody listed', () => {
		for (const r of ['/api/tasks', '/api/tasks/[id]', '/api/reschedule', '/api/undo', '/snapshots', '/api/some-new-route', null])
			for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) expect(refusedAsReadOnly(ro, m, r), `${m} ${r}`).toBe(true);
	});
	it('leaves editors and visitors to the other checks', () => {
		expect(refusedAsReadOnly({ readOnly: false }, 'POST', '/api/tasks')).toBe(false);
		expect(refusedAsReadOnly(null, 'POST', '/login')).toBe(false);
	});
});
