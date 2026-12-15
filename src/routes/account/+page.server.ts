import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { Actions, PageServerLoad } from './$types';
import { authenticate, deleteUserSessions, type UserPrefs } from '#lib/server/auth.ts';
import { clearSessionCookie } from '#lib/server/session-cookie.ts';
import { deleteUser, getUser, setPassword, updatePrefs, updateProfile, UserError } from '#lib/server/users.ts';
import { str } from '#lib/server/request.ts';
import { db } from '#lib/server/db.ts';

function planRoles(): { code: string; name: string; description: string | null }[] {
	const has = db().prepare(`SELECT 1 FROM sqlite_master WHERE type='table' AND name='roles'`).get();
	return has ? (db().prepare('SELECT code, name, description FROM roles ORDER BY sort').all() as { code: string; name: string; description: string | null }[]) : [];
}

export const load: PageServerLoad = ({ locals, url }) => ({
	welcome: url.searchParams.has('welcome'),
	roles: planRoles(),
	me: locals.user!
});

export const actions: Actions = {
	profile: async ({ request, locals }) => {
		const fd = await request.formData();
		const valid = new Set(planRoles().map((r) => r.code));
		updateProfile(locals.user!.id, {
			displayName: str(fd, 'display_name'),
			roles: fd.getAll('roles').map(String).filter((r) => valid.has(r))
		});
		return { saved: 'profile' };
	},
	prefs: async ({ request, locals }) => {
		const fd = await request.formData();
		const theme = str(fd, 'theme') as UserPrefs['theme'];
		const view = str(fd, 'view') as UserPrefs['view'];
		const patch: Partial<UserPrefs> = {};
		if (theme && ['system', 'light', 'dark'].includes(theme)) patch.theme = theme;
		if (view && ['full', 'simple'].includes(view)) patch.view = view;
		if (fd.has('alwaysShift')) patch.alwaysShift = str(fd, 'alwaysShift') === 'on';
		updatePrefs(locals.user!.id, patch);
		return { saved: 'prefs' };
	},
	password: async ({ request, locals }) => {
		const fd = await request.formData();
		const me = getUser(locals.user!.id)!;
		if (!(await authenticate(me.username, str(fd, 'current')))) {
			return fail(400, { pwError: 'Your current password is wrong.' });
		}
		if (str(fd, 'password') !== str(fd, 'password2')) return fail(400, { pwError: 'The new passwords do not match.' });
		try {
			await setPassword(me.id, str(fd, 'password'));
		} catch (e) {
			if (e instanceof UserError) return fail(400, { pwError: e.message });
			throw e;
		}
		deleteUserSessions(me.id, locals.sessionId ?? undefined);
		return { saved: 'password' };
	},
	delete: async ({ request, locals, cookies }) => {
		const fd = await request.formData();
		const me = getUser(locals.user!.id)!;
		if (str(fd, 'confirm') !== me.username) return fail(400, { delError: 'Type your username to confirm.' });
		if (!(await authenticate(me.username, str(fd, 'current')))) return fail(400, { delError: 'Your password is wrong.' });
		try {
			deleteUser(me.id);
		} catch (e) {
			if (e instanceof UserError) return fail(400, { delError: e.message });
			throw e;
		}
		clearSessionCookie(cookies);
		redirect(303, resolve('/login'));
	}
};
