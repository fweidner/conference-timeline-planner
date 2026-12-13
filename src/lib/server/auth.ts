import { hash, verify } from '@node-rs/argon2';
import { db, now } from './db.ts';
import { newToken, sha256 } from './crypto.ts';

export type UserPrefs = {
	view?: 'full' | 'simple';
	theme?: 'system' | 'light' | 'dark';
	zoom?: 'week' | 'month' | 'quarter' | 'fit';
	resolveOption?: 'shift' | 'absorb' | 'take' | 'only';
	alwaysShift?: boolean;
	layers?: { weekends?: boolean; traditionsOff?: string[]; conferencesOff?: number[]; heatmap?: boolean };
	window?: 7 | 14 | 30;
	/** Width of the item column on the timeline, in px. */
	labelWidth?: number;
};

export type SessionUser = {
	id: number;
	username: string;
	displayName: string | null;
	isAdmin: boolean;
	roles: string[];
	prefs: UserPrefs;
};

export type UserRow = {
	id: number;
	username: string;
	password_hash: string;
	display_name: string | null;
	is_admin: number;
	status: 'active' | 'pending';
	request_note: string | null;
	roles: string;
	prefs: string;
	created_at: string;
	approved_at: string | null;
};

export const SESSION_COOKIE = 'sid';
export const SESSION_DAYS = 30;

/** The only cookie the app sets. */
export const sessionCookieOptions = (expires: Date) => ({
	path: '/',
	httpOnly: true,
	secure: true,
	sameSite: 'lax' as const,
	expires
});

// argon2id is the library default (algorithm 2); OWASP-level parameters.
const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export const hashPassword = (pw: string): Promise<string> => hash(pw, ARGON);
export const verifyPassword = (h: string, pw: string): Promise<boolean> => verify(h, pw).catch(() => false);

export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/i;
export function checkUsername(u: string): string | null {
	if (!USERNAME_RE.test(u)) return 'Use 3–32 letters, digits, dots, dashes or underscores.';
	return null;
}
export function checkPassword(pw: string): string | null {
	if (pw.length < 10) return 'Use at least 10 characters.';
	if (pw.length > 200) return 'Use at most 200 characters.';
	return null;
}

export function toSessionUser(r: UserRow): SessionUser {
	return {
		id: r.id,
		username: r.username,
		displayName: r.display_name,
		isAdmin: !!r.is_admin,
		roles: JSON.parse(r.roles),
		prefs: JSON.parse(r.prefs)
	};
}

export function createSession(userId: number): { token: string; expires: Date } {
	const token = newToken();
	const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
	db()
		.prepare('INSERT INTO sessions (id_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
		.run(sha256(token), userId, now(), expires.toISOString());
	return { token, expires };
}

/** Returns the user for a session token, extending the session when it is past half-life. */
export function validateSession(token: string): { user: SessionUser; expires: Date | null } | null {
	const idHash = sha256(token);
	const row = db()
		.prepare(
			`SELECT s.expires_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.id_hash = ? AND u.status = 'active'`
		)
		.get(idHash) as (UserRow & { expires_at: string }) | undefined;
	if (!row) return null;
	const exp = Date.parse(row.expires_at);
	if (exp <= Date.now()) {
		db().prepare('DELETE FROM sessions WHERE id_hash = ?').run(idHash);
		return null;
	}
	let renewed: Date | null = null;
	if (exp - Date.now() < (SESSION_DAYS / 2) * 864e5) {
		renewed = new Date(Date.now() + SESSION_DAYS * 864e5);
		db().prepare('UPDATE sessions SET expires_at = ? WHERE id_hash = ?').run(renewed.toISOString(), idHash);
	}
	return { user: toSessionUser(row), expires: renewed };
}

export function deleteSession(token: string): void {
	db().prepare('DELETE FROM sessions WHERE id_hash = ?').run(sha256(token));
}

export function deleteUserSessions(userId: number, exceptToken?: string): void {
	if (exceptToken) db().prepare('DELETE FROM sessions WHERE user_id = ? AND id_hash != ?').run(userId, sha256(exceptToken));
	else db().prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

/** Checks credentials. Runs a hash even for unknown users so timing does not reveal which usernames exist. */
export async function authenticate(username: string, password: string): Promise<UserRow | null> {
	const row = db().prepare('SELECT * FROM users WHERE username = ?').get(username) as UserRow | undefined;
	if (!row) {
		dummyHash ??= hashPassword(newToken());
		await verifyPassword(await dummyHash, password);
		return null;
	}
	const ok = await verifyPassword(row.password_hash, password);
	return ok ? row : null;
}

/** A real hash of a random secret, so unknown usernames cost the same as wrong passwords. */
let dummyHash: Promise<string> | undefined;
