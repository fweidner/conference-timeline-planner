/**
 * Live updates (brief §3a): server-sent events from the app itself.
 * Presence ("X is also viewing this task") is kept in memory only and never logged or stored.
 */
export type LiveEvent =
	| { type: 'change'; by: number | null; actionId: number; tasks: string[]; removed: string[]; summary: string }
	| { type: 'plan'; by: number | null }
	| { type: 'account' }
	| { type: 'presence'; viewers: Record<string, { id: number; name: string }[]> };

type Client = { userId: number; send: (ev: LiveEvent) => void };
const clients = new Set<Client>();

export function subscribe(userId: number, send: Client['send']): () => void {
	const c = { userId, send };
	clients.add(c);
	send({ type: 'presence', viewers: presenceSnapshot() });
	return () => {
		clients.delete(c);
	};
}

export function publish(ev: LiveEvent): void {
	for (const c of clients) {
		try {
			c.send(ev);
		} catch {
			clients.delete(c);
		}
	}
}

/** Tells one user's open pages that their rights changed, so the edit controls come or go without a reload. */
export function publishAccount(userId: number): void {
	for (const c of clients) {
		if (c.userId !== userId) continue;
		try {
			c.send({ type: 'account' });
		} catch {
			clients.delete(c);
		}
	}
}

export const clientCount = () => clients.size;

// ----- presence -----
const PRESENCE_TTL = 60_000;
/** userId → what they look at. */
const presence = new Map<number, { name: string; taskId: string; at: number }>();

function presenceSnapshot(at = Date.now()): Record<string, { id: number; name: string }[]> {
	const out: Record<string, { id: number; name: string }[]> = {};
	for (const [id, p] of presence) {
		if (at - p.at > PRESENCE_TTL) {
			presence.delete(id);
			continue;
		}
		(out[p.taskId] ??= []).push({ id, name: p.name });
	}
	return out;
}

export function setPresence(userId: number, name: string, taskId: string | null): void {
	const before = JSON.stringify(presenceSnapshot());
	if (taskId) presence.set(userId, { name, taskId, at: Date.now() });
	else presence.delete(userId);
	const now = presenceSnapshot();
	if (JSON.stringify(now) !== before) publish({ type: 'presence', viewers: now });
}

/** Called periodically: drops stale presence and tells clients. */
export function sweepPresence(): void {
	const before = presence.size;
	const snap = presenceSnapshot();
	if (presence.size !== before) publish({ type: 'presence', viewers: snap });
}
