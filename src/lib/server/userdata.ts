import { db } from './db.ts';
import { getUser } from './users.ts';

const tableExists = (name: string): boolean =>
	!!db().prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name);

/** Everything stored about one account (GDPR Art. 15/20). Never includes the password hash. */
export function exportUserData(userId: number): Record<string, unknown> {
	const u = getUser(userId);
	if (!u) return {};
	const out: Record<string, unknown> = {
		exported_at: new Date().toISOString(),
		account: {
			username: u.username,
			display_name: u.display_name,
			admin: !!u.is_admin,
			read_only: !!u.read_only,
			status: u.status,
			request_note: u.request_note,
			roles: JSON.parse(u.roles),
			preferences: JSON.parse(u.prefs),
			created_at: u.created_at,
			approved_at: u.approved_at
		},
		sessions: db().prepare('SELECT created_at, expires_at FROM sessions WHERE user_id = ?').all(userId),
		invites_created: db().prepare('SELECT note, created_at, expires_at, used_at, revoked_at FROM invites WHERE created_by = ?').all(userId)
	};
	if (tableExists('change_actions')) {
		const actions = db()
			.prepare('SELECT id, at, summary, undone_at FROM change_actions WHERE user_id = ? ORDER BY at')
			.all(userId) as { id: number }[];
		const entries = db().prepare('SELECT task_id, field, old_value, new_value FROM change_entries WHERE action_id = ?');
		out.changes = actions.map((a) => ({ ...a, entries: entries.all(a.id) }));
	}
	if (tableExists('feeds')) {
		out.calendar_feeds = db()
			.prepare('SELECT name, filter, created_at, revoked_at FROM feeds WHERE user_id = ?')
			.all(userId);
	}
	if (tableExists('snapshots')) {
		out.snapshots_created = db().prepare('SELECT name, created_at FROM snapshots WHERE created_by = ?').all(userId);
	}
	return out;
}
