import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { authenticate, createSession } from '#lib/server/auth.ts';
import { setSessionCookie } from '#lib/server/session-cookie.ts';
import { BASE } from '#lib/paths.ts';
import { loginByAddress, loginByUser } from '#lib/server/ratelimit.ts';
import { clientAddress, safeNext, str } from '#lib/server/request.ts';
import { getSettings } from '#lib/server/settings.ts';

export const load: PageServerLoad = ({ locals, url }) => {
	if (locals.user) redirect(303, safeNext(url.searchParams.get('next'), BASE));
	return { allowRequests: getSettings().allowRequests };
};

export const actions: Actions = {
	default: async (event) => {
		const fd = await event.request.formData();
		const username = str(fd, 'username').trim();
		const password = str(fd, 'password');
		const ip = clientAddress(event);
		const userKey = username.toLowerCase();
		if (loginByUser.blocked(userKey) || (ip && loginByAddress.blocked(ip))) {
			const s = Math.max(loginByUser.retryAfter(userKey), ip ? loginByAddress.retryAfter(ip) : 0);
			return fail(429, { username, message: `Too many attempts. Try again in ${Math.ceil(s / 60)} min.` });
		}
		const row = username && password ? await authenticate(username, password) : null;
		if (!row) {
			loginByUser.hit(userKey);
			if (ip) loginByAddress.hit(ip);
			return fail(400, { username, message: 'Wrong username or password.' });
		}
		if (row.status === 'pending') {
			return fail(403, { username, message: 'Your access request is waiting for an admin to approve it.' });
		}
		loginByUser.reset(userKey);
		const { token, expires } = createSession(row.id);
		setSessionCookie(event.cookies, token, expires);
		redirect(303, safeNext(event.url.searchParams.get('next'), BASE));
	}
};
