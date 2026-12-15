import { db, now } from './db.ts';
import { checkPassword, checkUsername, hashPassword, type UserPrefs, type UserRow } from './auth.ts';

export class UserError extends Error {}

export async function createUser(opts: {
	username: string;
	password: string;
	displayName?: string | null;
	isAdmin?: boolean;
	status?: 'active' | 'pending';
	requestNote?: string | null;
}): Promise<number> {
	const username = opts.username.trim();
	const err = checkUsername(username) ?? checkPassword(opts.password);
	if (err) throw new UserError(err);
	if (db().prepare('SELECT 1 FROM users WHERE username = ?').get(username)) {
		throw new UserError('That username is taken.');
	}
	const ph = await hashPassword(opts.password);
	const status = opts.status ?? 'active';
	const r = db()
		.prepare(
			`INSERT INTO users (username, password_hash, display_name, is_admin, status, request_note, created_at, approved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
		)
		.run(
			username,
			ph,
			opts.displayName?.trim() || null,
			opts.isAdmin ? 1 : 0,
			status,
			opts.requestNote?.trim() || null,
			now(),
			status === 'active' ? now() : null
		);
	return Number(r.lastInsertRowid);
}

export const getUser = (id: number): UserRow | undefined =>
	db().prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;

export const listUsers = (): UserRow[] =>
	db().prepare('SELECT * FROM users ORDER BY status DESC, username COLLATE NOCASE').all() as UserRow[];

export function activeAdminCount(): number {
	return (db().prepare(`SELECT COUNT(*) n FROM users WHERE is_admin = 1 AND status = 'active'`).get() as { n: number }).n;
}

export function approveUser(id: number): void {
	db().prepare(`UPDATE users SET status = 'active', approved_at = ? WHERE id = ? AND status = 'pending'`).run(now(), id);
}

/**
 * Deletes an account. The change log keeps the entries with user_id NULL,
 * shown as "deleted user" (FK is ON DELETE SET NULL).
 */
export function deleteUser(id: number): void {
	const u = getUser(id);
	if (!u) return;
	if (u.is_admin && u.status === 'active' && activeAdminCount() <= 1) {
		throw new UserError('This is the last admin account. Make another user admin first.');
	}
	db().prepare('DELETE FROM users WHERE id = ?').run(id);
}

/** What an account may do: look only, also edit the plan, or also manage people and plan settings. */
export const ACCESS = ['read', 'edit', 'admin'] as const;
export type Access = (typeof ACCESS)[number];

export const accessOf = (u: Pick<UserRow, 'is_admin' | 'read_only'>): Access => (u.is_admin ? 'admin' : u.read_only ? 'read' : 'edit');

export function setAccess(id: number, access: Access): void {
	if (access !== 'admin' && activeAdminCount() <= 1 && getUser(id)?.is_admin) {
		throw new UserError('There must be at least one admin.');
	}
	db().prepare('UPDATE users SET is_admin = ?, read_only = ? WHERE id = ?').run(access === 'admin' ? 1 : 0, access === 'read' ? 1 : 0, id);
}

export async function setPassword(id: number, password: string): Promise<void> {
	const err = checkPassword(password);
	if (err) throw new UserError(err);
	db().prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(password), id);
}

export function updateProfile(id: number, p: { displayName?: string | null; roles?: string[] }): void {
	if (p.displayName !== undefined) {
		db().prepare('UPDATE users SET display_name = ? WHERE id = ?').run(p.displayName?.trim().slice(0, 60) || null, id);
	}
	if (p.roles !== undefined) db().prepare('UPDATE users SET roles = ? WHERE id = ?').run(JSON.stringify(p.roles), id);
}

export function updatePrefs(id: number, patch: Partial<UserPrefs>): UserPrefs {
	const row = getUser(id);
	if (!row) throw new UserError('No such user.');
	const prefs = { ...JSON.parse(row.prefs), ...patch } as UserPrefs;
	db().prepare('UPDATE users SET prefs = ? WHERE id = ?').run(JSON.stringify(prefs), id);
	return prefs;
}

/** Pending requests older than 30 days are deleted (brief §1). */
export function purgeStalePending(at = Date.now()): number {
	const cutoff = new Date(at - 30 * 864e5).toISOString();
	return db().prepare(`DELETE FROM users WHERE status = 'pending' AND created_at < ?`).run(cutoff).changes;
}

export const displayName = (u: { display_name?: string | null; username: string }): string =>
	u.display_name || u.username;
