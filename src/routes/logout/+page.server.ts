import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { Actions, PageServerLoad } from './$types';
import { deleteSession } from '#lib/server/auth.ts';
import { clearSessionCookie } from '#lib/server/session-cookie.ts';

export const load: PageServerLoad = () => redirect(303, resolve('/'));

export const actions: Actions = {
	default: ({ locals, cookies }) => {
		if (locals.sessionId) deleteSession(locals.sessionId);
		clearSessionCookie(cookies);
		redirect(303, resolve('/login'));
	}
};
