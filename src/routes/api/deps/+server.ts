import type { RequestHandler } from './$types';
import { body, handle, userId } from '#lib/server/api.ts';
import { commit } from '#lib/server/changes.ts';
import { getTask } from '#lib/server/plan.ts';

type B = { action: 'add' | 'remove' | 'lag'; from: string; to: string; lag?: number };

export const POST: RequestHandler = async (event) => {
	const uid = userId(event);
	const b = await body<B>(event);
	return handle(event, () => {
		const a = getTask(b.from)?.title ?? b.from;
		const z = getTask(b.to)?.title ?? b.to;
		if (b.action === 'add') return commit(uid, 'deps', `Linked “${a}” → “${z}”`, [{ op: 'addDep', from: b.from, to: b.to, lag: b.lag ?? 0 }]);
		if (b.action === 'remove') return commit(uid, 'deps', `Unlinked “${a}” → “${z}”`, [{ op: 'removeDep', from: b.from, to: b.to }]);
		return commit(uid, 'deps', `Changed lag “${a}” → “${z}” to ${b.lag} d`, [{ op: 'setLag', from: b.from, to: b.to, lag: b.lag ?? 0 }]);
	});
};
