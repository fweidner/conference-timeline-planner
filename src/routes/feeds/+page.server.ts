import { fail } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { Actions, PageServerLoad } from './$types';
import { cleanFilter, createFeed, deleteFeed, listFeeds, listPublicFeeds, regenerateFeed, revokeFeed } from '#lib/server/feeds.ts';
import { currentPlan, listRoles } from '#lib/server/plan.ts';
import { str } from '#lib/server/request.ts';

const roles = () => {
	const p = currentPlan();
	return p ? listRoles(p.id) : [];
};

export const load: PageServerLoad = ({ locals }) => ({
	feeds: listFeeds(locals.user!.id),
	publicFeeds: locals.user!.isAdmin ? listPublicFeeds() : [],
	roles: roles(),
	myRoles: locals.user!.roles,
	isAdmin: locals.user!.isAdmin
});

const link = (origin: string, token: string) => origin + resolve('/feeds/[token]', { token: `${token}.ics` });

export const actions: Actions = {
	create: async ({ request, locals, url }) => {
		const fd = await request.formData();
		const filter = cleanFilter(
			{ roles: fd.getAll('roles').map(String), visibility: str(fd, 'visibility') as 'both', scope: str(fd, 'scope') as 'all' },
			roles().map((r) => r.code)
		);
		const { token } = createFeed(locals.user!.id, str(fd, 'name'), filter);
		return { link: link(url.origin, token) };
	},
	createPublic: async ({ locals, url }) => {
		if (!locals.user!.isAdmin) return fail(403, { message: 'Admins only.' });
		const { token } = createFeed(locals.user!.id, 'Public deadlines', { roles: [], visibility: 'public', scope: 'milestones' }, true);
		return { link: link(url.origin, token), public: true };
	},
	revoke: async ({ request, locals }) => {
		revokeFeed(Number((await request.formData()).get('id')), locals.user!.id, locals.user!.isAdmin);
		return {};
	},
	regenerate: async ({ request, locals, url }) => {
		const r = regenerateFeed(Number((await request.formData()).get('id')), locals.user!.id, locals.user!.isAdmin);
		return r ? { link: link(url.origin, r.token) } : fail(404, { message: 'No such feed.' });
	},
	delete: async ({ request, locals }) => {
		deleteFeed(Number((await request.formData()).get('id')), locals.user!.id, locals.user!.isAdmin);
		return {};
	}
};
