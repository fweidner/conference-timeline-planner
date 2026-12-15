import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { Actions, PageServerLoad } from './$types';
import { createSnapshot, deleteSnapshot, listSnapshots, restoreSnapshot } from '#lib/server/snapshots.ts';
import { currentPlan } from '#lib/server/plan.ts';
import { str } from '#lib/server/request.ts';

export const load: PageServerLoad = () => ({ snapshots: listSnapshots(), hasPlan: !!currentPlan() });

export const actions: Actions = {
	create: async ({ request, locals }) => {
		createSnapshot(locals.user!.id, str(await request.formData(), 'name'));
		return { ok: 'Snapshot saved.' };
	},
	restore: async ({ request, locals }) => {
		try {
			const r = restoreSnapshot(locals.user!.id, Number((await request.formData()).get('id')));
			return { ok: `Restored (${r.changed} changes). The previous state was saved as a snapshot; Undo also reverts it.` };
		} catch (e) {
			return fail(400, { message: e instanceof Error ? e.message : 'Restore failed.' });
		}
	},
	delete: async ({ request }) => {
		deleteSnapshot(Number((await request.formData()).get('id')));
		return { ok: 'Snapshot deleted.' };
	},
	compare: async ({ request }) => {
		redirect(303, resolve(`/timeline?compare=${Number((await request.formData()).get('id'))}`));
	}
};
