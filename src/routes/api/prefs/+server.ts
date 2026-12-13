import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { body, userId } from '#lib/server/api.ts';
import { updatePrefs, updateProfile } from '#lib/server/users.ts';
import type { UserPrefs } from '#lib/server/auth.ts';
import { LABEL_MAX, LABEL_MIN } from '#lib/gantt/scale.ts';

const ALLOWED: (keyof UserPrefs)[] = ['view', 'zoom', 'layers', 'window', 'resolveOption', 'theme', 'labelWidth'];

/** Saves display preferences (view, zoom, layer toggles…). */
export const POST: RequestHandler = async (event) => {
	const uid = userId(event);
	const b = await body<Partial<UserPrefs> & { roles?: string[] }>(event);
	const patch = Object.fromEntries(Object.entries(b).filter(([k]) => (ALLOWED as string[]).includes(k))) as Partial<UserPrefs>;
	if ('labelWidth' in patch) {
		const w = Math.round(Number(patch.labelWidth));
		if (Number.isFinite(w)) patch.labelWidth = Math.min(LABEL_MAX, Math.max(LABEL_MIN, w));
		else delete patch.labelWidth;
	}
	if (Array.isArray(b.roles)) updateProfile(uid, { roles: b.roles.map(String).slice(0, 20) });
	return json({ prefs: updatePrefs(uid, patch) });
};
