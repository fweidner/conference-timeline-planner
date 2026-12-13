import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { loadPlanData } from '#lib/server/plan.ts';
import { str } from '#lib/server/request.ts';
import { ChangeError } from '#lib/server/changes.ts';
import * as admin from '#lib/server/planadmin.ts';
import type { ConferenceType } from '#lib/core/types.ts';
import { purgeBefore } from '#lib/server/snapshots.ts';
import { isISODate } from '#lib/core/dates.ts';

export const load: PageServerLoad = () => ({ planData: loadPlanData() });

/** Runs an admin change and turns validation errors into form failures. */
const run = async (fn: () => void) => {
	try {
		fn();
		return { ok: true };
	} catch (e) {
		if (e instanceof ChangeError) return fail(400, { message: e.message });
		throw e;
	}
};

export const actions: Actions = {
	settings: async ({ request, locals }) => {
		const fd = await request.formData();
		return run(() =>
			admin.savePlanSettings(locals.user!.id, {
				name: str(fd, 'name'),
				anchorTaskId: str(fd, 'anchor'),
				confStart: str(fd, 'confStart') || null,
				confEnd: str(fd, 'confEnd') || null
			})
		);
	},
	addPhase: async ({ request, locals }) => {
		const fd = await request.formData();
		return run(() => admin.addPhase(locals.user!.id, str(fd, 'name')));
	},
	updatePhase: async ({ request, locals }) => {
		const fd = await request.formData();
		return run(() =>
			admin.updatePhase(locals.user!.id, Number(str(fd, 'id')), {
				name: fd.has('name') ? str(fd, 'name') : undefined,
				color: fd.has('color') ? Number(str(fd, 'color')) : undefined
			})
		);
	},
	movePhase: async ({ request, locals }) => {
		const fd = await request.formData();
		return run(() => admin.movePhase(locals.user!.id, Number(str(fd, 'id')), str(fd, 'dir') === 'up' ? -1 : 1));
	},
	deletePhase: async ({ request, locals }) => {
		const fd = await request.formData();
		return run(() => admin.deletePhase(locals.user!.id, Number(str(fd, 'id'))));
	},
	saveConference: async ({ request, locals }) => {
		const fd = await request.formData();
		return run(() =>
			admin.saveConference(locals.user!.id, {
				id: Number(str(fd, 'id')) || undefined,
				name: str(fd, 'name'),
				type: str(fd, 'type') as ConferenceType,
				start: str(fd, 'start'),
				end: str(fd, 'end'),
				url: str(fd, 'url') || null,
				note: str(fd, 'note') || null
			})
		);
	},
	deleteConference: async ({ request, locals }) => {
		const fd = await request.formData();
		return run(() => admin.deleteConference(locals.user!.id, Number(str(fd, 'id'))));
	},
	saveHoliday: async ({ request, locals }) => {
		const fd = await request.formData();
		return run(() =>
			admin.saveHoliday(locals.user!.id, {
				id: Number(str(fd, 'id')) || undefined,
				name: str(fd, 'name'),
				tradition: str(fd, 'tradition'),
				start: str(fd, 'start'),
				end: str(fd, 'end'),
				approximate: str(fd, 'approximate') === 'on',
				kind: str(fd, 'kind') === 'observance' ? 'observance' : 'holiday',
				note: str(fd, 'note') || null
			})
		);
	},
	purge: async ({ request }) => {
		const fd = await request.formData();
		const date = str(fd, 'before');
		const plan = loadPlanData()?.plan;
		if (!isISODate(date)) return fail(400, { message: 'Choose a date.' });
		if (str(fd, 'confirm') !== plan?.name) return fail(400, { message: `Type the plan name (${plan?.name}) to confirm.` });
		const r = purgeBefore(date);
		return { ok: true, purged: `Removed ${r.actions} change-log entries and ${r.snapshots} snapshots from before ${date}.` };
	},
	deleteHoliday: async ({ request, locals }) => {
		const fd = await request.formData();
		return run(() => admin.deleteHoliday(locals.user!.id, Number(str(fd, 'id'))));
	}
};
