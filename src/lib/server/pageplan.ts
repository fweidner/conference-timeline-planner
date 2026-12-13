import { lastUndoable } from './changes.ts';
import { loadPlanData } from './plan.ts';

/** Plan payload shared by every page that shows the plan. */
export function planPayload(userId: number) {
	return { planData: loadPlanData(), undo: lastUndoable(userId) };
}
