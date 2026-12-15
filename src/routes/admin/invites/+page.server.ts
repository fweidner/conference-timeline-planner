import { resolve } from '$app/paths';
import type { Actions, PageServerLoad } from './$types';
import { createInvite, inviteStatus, listInvites, revokeInvite } from '#lib/server/invites.ts';
import { str } from '#lib/server/request.ts';

export const load: PageServerLoad = () => ({
	invites: listInvites().map((i) => ({ ...i, status: inviteStatus(i) }))
});

export const actions: Actions = {
	create: async ({ request, locals, url }) => {
		const fd = await request.formData();
		const { token } = createInvite(locals.user!.id, str(fd, 'note').slice(0, 120));
		// The link is shown once. Only a hash of the token is stored.
		return { link: url.origin + resolve('/invite/[token]', { token }) };
	},
	revoke: async ({ request }) => {
		revokeInvite(Number((await request.formData()).get('id')));
		return {};
	}
};
