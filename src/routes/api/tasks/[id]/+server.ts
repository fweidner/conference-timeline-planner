import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { body, handle, userId } from '#lib/server/api.ts';
import { ChangeError, commit } from '#lib/server/changes.ts';
import { getTask } from '#lib/server/plan.ts';
import type { TaskPatch } from '#lib/core/types.ts';

export const GET: RequestHandler = ({ params }) => json({ task: getTask(params.id) });

/** Edits non-date fields. Dates only change through /api/reschedule (the engine). */
export const PATCH: RequestHandler = async (event) => {
	const uid = userId(event);
	const b = await body<{ patch: TaskPatch; version: number; summary?: string }>(event);
	return handle(event, () => {
		if ('start' in b.patch || 'end' in b.patch) {
			throw new ChangeError('Dates change through the rescheduling engine (/api/reschedule).', 'invalid');
		}
		const t = getTask(event.params.id);
		if (!t) throw new ChangeError('No such task.', 'not-found');
		const fields = Object.keys(b.patch);
		const summary =
			b.summary ??
			(fields.length === 1 && fields[0] === 'done'
				? `${b.patch.done ? 'Checked off' : 'Reopened'} “${t.title}”`
				: fields.length === 1 && fields[0] === 'title'
					? `Renamed “${t.title}” to “${b.patch.title}”`
					: `Edited “${t.title}” (${fields.join(', ')})`);
		return commit(uid, 'edit', summary, [{ op: 'update', id: t.id, patch: b.patch, version: b.version }]);
	});
};

export const DELETE: RequestHandler = async (event) => {
	const uid = userId(event);
	const version = Number(event.url.searchParams.get('version')) || undefined;
	return handle(event, () => {
		const t = getTask(event.params.id);
		if (!t) throw new ChangeError('No such task.', 'not-found');
		return commit(uid, 'delete', `Deleted “${t.title}”`, [{ op: 'delete', id: t.id, version }]);
	});
};
