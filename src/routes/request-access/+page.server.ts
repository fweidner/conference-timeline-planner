import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getSettings } from '#lib/server/settings.ts';
import { createUser, UserError } from '#lib/server/users.ts';
import { signupByAddress } from '#lib/server/ratelimit.ts';
import { clientAddress, str } from '#lib/server/request.ts';

export const load: PageServerLoad = () => {
	if (!getSettings().allowRequests) error(404, 'Access requests are closed.');
	return {};
};

export const actions: Actions = {
	default: async (event) => {
		if (!getSettings().allowRequests) error(404, 'Access requests are closed.');
		const ip = clientAddress(event);
		if (ip && signupByAddress.blocked(ip)) return fail(429, { message: 'Too many requests. Try again later.' });
		if (ip) signupByAddress.hit(ip);
		const fd = await event.request.formData();
		const username = str(fd, 'username').trim();
		const displayName = str(fd, 'display_name');
		const note = str(fd, 'note').slice(0, 300);
		const password = str(fd, 'password');
		if (password !== str(fd, 'password2')) return fail(400, { username, displayName, note, message: 'The passwords do not match.' });
		try {
			await createUser({ username, password, displayName, status: 'pending', requestNote: note });
		} catch (e) {
			if (e instanceof UserError) return fail(400, { username, displayName, note, message: e.message });
			throw e;
		}
		return { done: true };
	}
};
