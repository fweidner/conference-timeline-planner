import { db, now } from './db.ts';
import { newToken, sha256 } from './crypto.ts';
import { createUser } from './users.ts';

export const INVITE_DAYS = 7;

export type InviteRow = {
	id: number;
	note: string | null;
	created_by: number | null;
	created_at: string;
	expires_at: string;
	used_at: string | null;
	used_by: number | null;
	revoked_at: string | null;
};

export function createInvite(createdBy: number, note: string | null, at = Date.now()): { id: number; token: string } {
	const token = newToken();
	const r = db()
		.prepare('INSERT INTO invites (token_hash, note, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?)')
		.run(sha256(token), note?.trim() || null, createdBy, new Date(at).toISOString(), new Date(at + INVITE_DAYS * 864e5).toISOString());
	return { id: Number(r.lastInsertRowid), token };
}

export function inviteStatus(i: InviteRow, at = Date.now()): 'used' | 'revoked' | 'expired' | 'open' {
	if (i.used_at) return 'used';
	if (i.revoked_at) return 'revoked';
	if (Date.parse(i.expires_at) <= at) return 'expired';
	return 'open';
}

/** The open invite for a token, or null when it is unknown, used, revoked or expired. */
export function findOpenInvite(token: string, at = Date.now()): InviteRow | null {
	const row = db().prepare('SELECT * FROM invites WHERE token_hash = ?').get(sha256(token)) as InviteRow | undefined;
	return row && inviteStatus(row, at) === 'open' ? row : null;
}

export function listInvites(): (InviteRow & { creator: string | null })[] {
	return db()
		.prepare(
			`SELECT i.*, u.username AS creator FROM invites i LEFT JOIN users u ON u.id = i.created_by
       ORDER BY i.created_at DESC LIMIT 100`
		)
		.all() as (InviteRow & { creator: string | null })[];
}

export function revokeInvite(id: number): void {
	db().prepare('UPDATE invites SET revoked_at = ? WHERE id = ? AND used_at IS NULL').run(now(), id);
}

/** Redeems an invite: creates an active account and marks the invite used, atomically. */
export async function redeemInvite(
	token: string,
	account: { username: string; password: string; displayName?: string | null }
): Promise<number | null> {
	const inv = findOpenInvite(token);
	if (!inv) return null;
	const id = await createUser({ ...account, status: 'active' });
	const r = db()
		.prepare('UPDATE invites SET used_at = ?, used_by = ? WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL')
		.run(now(), id, inv.id);
	if (r.changes === 0) {
		// Lost a race with a second redemption: undo the account.
		db().prepare('DELETE FROM users WHERE id = ?').run(id);
		return null;
	}
	return id;
}
