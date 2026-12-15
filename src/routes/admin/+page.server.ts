import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { ACCESS, accessOf, approveUser, deleteUser, getUser, listUsers, setAccess, updateProfile, UserError, type Access } from '#lib/server/users.ts';
import { currentPlan, listRoles } from '#lib/server/plan.ts';
import { deleteUserSessions } from '#lib/server/auth.ts';
import { publishAccount } from '#lib/server/events.ts';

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
		access: accessOf(u),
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
	setAccess: async ({ request, locals }) => {
		const fd = await request.formData();
		const uid = Number(fd.get('id'));
		const access = String(fd.get('access')) as Access;
		if (!getUser(uid)) return fail(404, { message: 'No such user.' });
		if (!ACCESS.includes(access)) return fail(400, { message: 'No such access level.' });
		if (uid === locals.user!.id) return fail(400, { message: 'You cannot change your own access.' });
		try {
			setAccess(uid, access);
			publishAccount(uid);
		} catch (e) {
			if (e instanceof UserError) return fail(400, { message: e.message });
			throw e;
		}
		return { ok: 'Access updated.' };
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
