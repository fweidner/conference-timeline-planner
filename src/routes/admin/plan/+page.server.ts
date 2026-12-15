import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { loadPlanData } from '#lib/server/plan.ts';
import { str } from '#lib/server/request.ts';
import { ChangeError } from '#lib/server/changes.ts';
import * as admin from '#lib/server/planadmin.ts';
import type { ConferenceType } from '#lib/core/types.ts';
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
	roleColor: async ({ request, locals }) => {
		const fd = await request.formData();
		return run(() => admin.setRoleColor(locals.user!.id, str(fd, 'code'), str(fd, 'color')));
	},
	workload: async ({ request, locals }) => {
		const fd = await request.formData();
		// an empty field is not 0 hours
		const h = (w: number) => Number(str(fd, `h${w}`).trim() || NaN);
		return run(() => admin.setWorkloadHours(locals.user!.id, { 1: h(1), 2: h(2), 3: h(3), 4: h(4), 5: h(5) }));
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
	purge: async ({ request, locals }) => {
		const fd = await request.formData();
		const date = str(fd, 'before');
		const plan = loadPlanData()?.plan;
		if (!isISODate(date)) return fail(400, { purgeError: 'Choose a date.' });
		if (str(fd, 'confirm') !== plan?.name) return fail(400, { purgeError: `Type the plan name (${plan?.name}) to confirm.` });
		const r = admin.purgeHistory(locals.user!.id, date);
		return { ok: true, purged: `Removed ${r.actions} change-log entries and ${r.snapshots} snapshots from before ${date}. The purge itself is in the change log.` };
	},
	restoreHolidays: async ({ locals }) => run(() => admin.restoreDefaultHolidays(locals.user!.id)),
	deleteHoliday: async ({ request, locals }) => {
		const fd = await request.formData();
		return run(() => admin.deleteHoliday(locals.user!.id, Number(str(fd, 'id'))));
	}
};
