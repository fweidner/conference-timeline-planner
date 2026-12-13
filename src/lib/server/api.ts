import { error, json, type RequestEvent } from '@sveltejs/kit';
import { ChangeError, VersionConflict } from './changes.ts';
import { logError } from './log.ts';

/** Reads a JSON body; refuses other content types (no form-encoded cross-site posts). */
export async function body<T>(event: RequestEvent): Promise<T> {
	if (!event.request.headers.get('content-type')?.includes('application/json')) error(415, 'Expected JSON.');
	try {
		return (await event.request.json()) as T;
	} catch {
		error(400, 'Invalid JSON.');
	}
}

export function userId(event: RequestEvent): number {
	const u = event.locals.user;
	if (!u) error(401, 'Please sign in.');
	return u.id;
}

/** Maps domain errors to JSON responses. */
export function handle<T>(event: RequestEvent, fn: () => T): Response {
	try {
		return json(fn());
	} catch (e) {
		if (e instanceof VersionConflict) {
			return json({ error: e.message, code: 'version', stale: e.stale }, { status: 409 });
		}
		if (e instanceof ChangeError) {
			const status = { invalid: 400, 'not-found': 404, cycle: 422, version: 409, 'undo-conflict': 409, 'nothing-to-undo': 409 }[e.code];
			return json({ error: e.message, code: e.code, details: e.details ?? null }, { status });
		}
		logError('api', event.url.pathname, e);
		return json({ error: 'Something went wrong on our side.', code: 'server' }, { status: 500 });
	}
}
