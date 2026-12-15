import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { Actions, PageServerLoad } from './$types';
import { findOpenInvite, redeemInvite } from '#lib/server/invites.ts';
import { createSession } from '#lib/server/auth.ts';
import { setSessionCookie } from '#lib/server/session-cookie.ts';
import { UserError } from '#lib/server/users.ts';
import { signupByAddress } from '#lib/server/ratelimit.ts';
import { clientAddress, str } from '#lib/server/request.ts';

export const load: PageServerLoad = ({ params }) => {
	const inv = findOpenInvite(params.token);
	return { valid: !!inv, expires: inv?.expires_at ?? null };
};

export const actions: Actions = {
	default: async (event) => {
		const ip = clientAddress(event);
		if (ip && signupByAddress.blocked(ip)) return fail(429, { username: '', displayName: '', message: 'Too many attempts. Try again later.' });
		if (ip) signupByAddress.hit(ip);
		const fd = await event.request.formData();
		const username = str(fd, 'username').trim();
		const displayName = str(fd, 'display_name');
		const password = str(fd, 'password');
		if (password !== str(fd, 'password2')) return fail(400, { username, displayName, message: 'The passwords do not match.' });
		let id: number | null;
		try {
			id = await redeemInvite(event.params.token, { username, password, displayName });
		} catch (e) {
			if (e instanceof UserError) return fail(400, { username, displayName, message: e.message });
			throw e;
		}
		if (!id) return fail(410, { username, displayName, message: 'This invite link is no longer valid.' });
		const { token, expires } = createSession(id);
		setSessionCookie(event.cookies, token, expires);
		redirect(303, resolve('/account?welcome=1'));
	}
};
