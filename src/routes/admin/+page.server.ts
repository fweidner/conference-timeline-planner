import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { approveUser, deleteUser, getUser, listUsers, setAdmin, updateProfile, UserError } from '#lib/server/users.ts';
import { currentPlan, listRoles } from '#lib/server/plan.ts';
import { deleteUserSessions } from '#lib/server/auth.ts';

const planRoles = () => {
	const p = currentPlan();
	return p ? listRoles(p.id).map((r) => ({ code: r.code, name: r.name, description: r.description })) : [];
};

export const load: PageServerLoad = ({ locals }) => ({
	me: locals.user!.id,
	roles: planRoles(),
	users: listUsers().map((u) => ({
		id: u.id,
		username: u.username,
		displayName: u.display_name,
		isAdmin: !!u.is_admin,
		status: u.status,
		note: u.request_note,
		createdAt: u.created_at,
		roles: JSON.parse(u.roles) as string[]
	}))
});

const id = async (request: Request) => Number((await request.formData()).get('id'));

export const actions: Actions = {
	approve: async ({ request }) => {
		approveUser(await id(request));
		return { ok: 'Approved.' };
	},
	reject: async ({ request }) => {
		const uid = await id(request);
		if (getUser(uid)?.status === 'pending') deleteUser(uid);
		return { ok: 'Request rejected and deleted.' };
	},
	setRoles: async ({ request }) => {
		const fd = await request.formData();
		const uid = Number(fd.get('id'));
		if (!getUser(uid)) return fail(404, { message: 'No such user.' });
		const valid = new Set(planRoles().map((r) => r.code));
		const roles = [...new Set(fd.getAll('roles').map(String))].filter((r) => valid.has(r));
		updateProfile(uid, { roles });
		return { ok: 'Roles updated.' };
	},
	toggleAdmin: async ({ request, locals }) => {
		const uid = await id(request);
		const u = getUser(uid);
		if (!u) return fail(404, { message: 'No such user.' });
		if (uid === locals.user!.id) return fail(400, { message: 'You cannot change your own admin flag.' });
		try {
			setAdmin(uid, !u.is_admin);
		} catch (e) {
			if (e instanceof UserError) return fail(400, { message: e.message });
			throw e;
		}
		return { ok: 'Updated.' };
	},
	delete: async ({ request, locals }) => {
		const uid = await id(request);
		if (uid === locals.user!.id) return fail(400, { message: 'Delete your own account from the Account page.' });
		try {
			deleteUserSessions(uid);
			deleteUser(uid);
		} catch (e) {
			if (e instanceof UserError) return fail(400, { message: e.message });
			throw e;
		}
		return { ok: 'Account deleted. Their changes now show as "deleted user".' };
	}
};
