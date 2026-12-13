/** Making an item a milestone: a milestone is a date, not work, so it has no roles, no workload and no message. */
import { WORKLOAD_DEFAULT, WORKLOAD_LABEL, type Task, type TaskPatch } from './types.ts';

type Work = Pick<Task, 'roles' | 'workload' | 'messageTemplate'>;

const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** What making it a milestone removes, in words ("its roles PC and APC, its workload (4 · High)"); null when nothing. */
export function droppedByMilestone(t: Work): string | null {
	const parts = [
		t.roles.length ? `its ${t.roles.length === 1 ? 'role' : 'roles'} ${list(t.roles)}` : '',
		t.workload !== WORKLOAD_DEFAULT ? `its workload (${WORKLOAD_LABEL[t.workload]})` : '',
		t.messageTemplate ? 'its message template' : ''
	].filter(Boolean);
	return parts.length ? list(parts) : null;
}

/** The patch that makes an item a milestone. */
export const milestonePatch = (t: Pick<Task, 'visibility'>): TaskPatch => ({
	kind: 'milestone',
	visibility: t.visibility ?? 'internal',
	durationLocked: false,
	roles: [],
	workload: WORKLOAD_DEFAULT,
	messageTemplate: null
});

/** The change-log summary: says what went, so the log shows it ("Made “X” a milestone (removed its role PC)"). */
export const milestoneSummary = (t: Work & Pick<Task, 'title'>): string => {
	const d = droppedByMilestone(t);
	return `Made “${t.title}” a milestone${d ? ` (removed ${d})` : ''}`;
};
