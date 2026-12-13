import { db, now } from './db.ts';
import { newToken, sha256 } from './crypto.ts';
import { generateICS, type FeedFilter } from '../core/ics.ts';
import { loadPlanData } from './plan.ts';

export type FeedRow = { id: number; user_id: number; name: string; filter: string; is_public: number; created_at: string; revoked_at: string | null };
export type Feed = { id: number; name: string; filter: FeedFilter; isPublic: boolean; createdAt: string; revoked: boolean };

const toFeed = (r: FeedRow): Feed => ({ id: r.id, name: r.name, filter: JSON.parse(r.filter), isPublic: !!r.is_public, createdAt: r.created_at, revoked: !!r.revoked_at });

export function cleanFilter(f: Partial<FeedFilter>, roles: string[]): FeedFilter {
	return {
		roles: Array.isArray(f.roles) ? f.roles.filter((r) => roles.includes(r)) : [],
		visibility: f.visibility === 'public' || f.visibility === 'internal' ? f.visibility : 'both',
		scope: f.scope === 'milestones' ? 'milestones' : 'all'
	};
}

/** Creates a feed and returns its token (shown once; only the hash is kept). */
export function createFeed(userId: number, name: string, filter: FeedFilter, isPublic = false): { id: number; token: string } {
	const token = newToken();
	const r = db()
		.prepare('INSERT INTO feeds (user_id, name, token_hash, filter, is_public, created_at) VALUES (?, ?, ?, ?, ?, ?)')
		.run(userId, name.trim().slice(0, 80) || 'Calendar', sha256(token), JSON.stringify(filter), isPublic ? 1 : 0, now());
	return { id: Number(r.lastInsertRowid), token };
}

export function listFeeds(userId: number): Feed[] {
	return (db().prepare('SELECT * FROM feeds WHERE user_id = ? AND is_public = 0 ORDER BY revoked_at IS NOT NULL, id DESC').all(userId) as FeedRow[]).map(toFeed);
}

export function listPublicFeeds(): Feed[] {
	return (db().prepare('SELECT * FROM feeds WHERE is_public = 1 ORDER BY revoked_at IS NOT NULL, id DESC').all() as FeedRow[]).map(toFeed);
}

/** Revokes a feed the user may manage (their own; public feeds: admins). */
export function revokeFeed(id: number, userId: number, isAdmin: boolean): FeedRow | null {
	const f = db().prepare('SELECT * FROM feeds WHERE id = ?').get(id) as FeedRow | undefined;
	if (!f || (f.is_public ? !isAdmin : f.user_id !== userId)) return null;
	db().prepare('UPDATE feeds SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(now(), id);
	return f;
}

/** A new URL for the same feed: the old one stops working. */
export function regenerateFeed(id: number, userId: number, isAdmin: boolean): { token: string } | null {
	const f = revokeFeed(id, userId, isAdmin);
	if (!f) return null;
	const { token } = createFeed(f.user_id, f.name, JSON.parse(f.filter), !!f.is_public);
	return { token };
}

export function deleteFeed(id: number, userId: number, isAdmin: boolean): void {
	const f = db().prepare('SELECT * FROM feeds WHERE id = ?').get(id) as FeedRow | undefined;
	if (!f || (f.is_public ? !isAdmin : f.user_id !== userId) || !f.revoked_at) return;
	db().prepare('DELETE FROM feeds WHERE id = ?').run(id);
}

/** The active feed for a token, or null. The owner must still be an active account. */
export function feedByToken(token: string): (Feed & { userId: number }) | null {
	const r = db()
		.prepare(`SELECT f.* FROM feeds f JOIN users u ON u.id = f.user_id WHERE f.token_hash = ? AND f.revoked_at IS NULL AND u.status = 'active'`)
		.get(sha256(token)) as FeedRow | undefined;
	return r ? { ...toFeed(r), userId: r.user_id } : null;
}

/**
 * The calendar text for a feed, built from the live plan on every request, so subscribed
 * calendars see changes at their next refresh. The ETag lets them ask "anything new?" cheaply.
 */
export function renderFeed(token: string): { ics: string; etag: string; lastModified: string; name: string; isPublic: boolean } | null {
	const feed = feedByToken(token);
	if (!feed) return null;
	const d = loadPlanData();
	if (!d) return null;
	const phases = new Map(d.phases.map((p) => [p.id, p.name]));
	const ics = generateICS(d.tasks, {
		planId: d.plan.id,
		planName: d.plan.name,
		calName: feed.isPublic ? `${d.plan.name}: important dates` : `${d.plan.name}: ${feed.name}`,
		isPublic: feed.isPublic,
		filter: feed.filter,
		phaseName: (id) => phases.get(id)
	});
	// the stamp of the newest change, so a deletion (which leaves no task behind) still counts
	const newest = [d.tasks.map((t) => t.updatedAt).sort().at(-1) ?? '', lastChangeAt()].sort().at(-1) || new Date(0).toISOString();
	return {
		ics,
		etag: `"${sha256(ics).slice(0, 32)}"`,
		lastModified: new Date(newest).toUTCString(),
		name: d.plan.name,
		isPublic: feed.isPublic
	};
}

function lastChangeAt(): string {
	const r = db().prepare('SELECT MAX(at) at FROM change_actions').get() as { at: string | null } | undefined;
	return r?.at ?? '';
}
