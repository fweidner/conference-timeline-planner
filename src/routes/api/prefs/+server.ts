import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { body, userId } from '#lib/server/api.ts';
import { updatePrefs, updateProfile } from '#lib/server/users.ts';
import type { UserPrefs } from '#lib/server/auth.ts';

const ALLOWED: (keyof UserPrefs)[] = ['view', 'zoom', 'layers', 'window', 'resolveOption', 'theme'];

/** Saves display preferences (view, zoom, layer toggles…). */
export const POST: RequestHandler = async (event) => {
	const uid = userId(event);
	const b = await body<Partial<UserPrefs> & { roles?: string[] }>(event);
	const patch = Object.fromEntries(Object.entries(b).filter(([k]) => (ALLOWED as string[]).includes(k))) as Partial<UserPrefs>;
	if (Array.isArray(b.roles)) updateProfile(uid, { roles: b.roles.map(String).slice(0, 20) });
	return json({ prefs: updatePrefs(uid, patch) });
};
