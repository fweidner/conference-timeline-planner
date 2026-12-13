/** The live checks of the validation panel (brief §3). Pure. */
import { addDays, diffDays, dow, toDay, type ISODate } from './dates.ts';
import { dependencyViolations } from './engine.ts';
import { fmtDate } from './format.ts';
import { findPlaceholders } from './placeholders.ts';
import { occurrences } from './recurrence.ts';
import type { Dependency, Holiday, OtherConference, Task } from './types.ts';
import { spanDays } from './dates.ts';

export type Rule = 'order' | 'dependency' | 'weekend' | 'holiday' | 'clash' | 'norole' | 'unscheduled' | 'placeholder' | 'handoff';
export type Issue = { rule: Rule; severity: 'error' | 'warn' | 'info'; taskId: string; message: string; date?: ISODate };

export const RULES: { rule: Rule; label: string; severity: Issue['severity'] }[] = [
	{ rule: 'order', label: 'Start after end', severity: 'error' },
	{ rule: 'dependency', label: 'Dependencies violated', severity: 'error' },
	{ rule: 'placeholder', label: 'Templates pointing to missing items', severity: 'error' },
	{ rule: 'clash', label: 'Close to another conference’s deadline', severity: 'warn' },
	{ rule: 'weekend', label: 'On a weekend', severity: 'warn' },
	{ rule: 'holiday', label: 'On a holiday', severity: 'warn' },
	{ rule: 'handoff', label: 'Hand-offs without a date', severity: 'warn' },
	{ rule: 'unscheduled', label: 'Unscheduled', severity: 'info' },
	{ rule: 'norole', label: 'No role', severity: 'info' }
];
const SEV = Object.fromEntries(RULES.map((r) => [r.rule, r.severity])) as Record<Rule, Issue['severity']>;
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export type ValidationInput = {
	tasks: Task[];
	deps: Pick<Dependency, 'from' | 'to' | 'lag'>[];
	holidays: Holiday[];
	conferences: OtherConference[];
	/** Traditions switched off in the layer panel are not checked. */
	traditionsOff?: string[];
};

export function validate(input: ValidationInput): Issue[] {
	const out: Issue[] = [];
	const add = (rule: Rule, taskId: string, message: string, date?: ISODate) => out.push({ rule, severity: SEV[rule], taskId, message, date });
	const byId = new Map(input.tasks.map((t) => [t.id, t]));
	const off = new Set(input.traditionsOff ?? []);
	const holidays = input.holidays.filter((h) => !off.has(h.tradition));
	const deadlines = input.conferences.filter((c) => c.type === 'submission');

	for (const t of input.tasks) {
		if (!t.start || !t.end) {
			if (t.handoff) add('handoff', t.id, `Hand-off ${t.handoff.direction === 'in' ? 'from' : 'to'} ${t.handoff.counterpart} has no date`);
			else add('unscheduled', t.id, 'No dates yet');
		} else {
			if (t.start > t.end) add('order', t.id, `Starts ${fmtDate(t.start)}, after it ends ${fmtDate(t.end)}`, t.start);
			const short = t.kind === 'milestone' || spanDays(t.start, t.end) <= 2;
			if (short && t.start <= t.end) {
				for (const occ of occurrences(t.start, t.end, t.recurrence)) {
					let reported = false;
					for (let n = toDay(occ.start); n <= toDay(occ.end) && !reported; n++) {
						const w = dow(n);
						if (w === 0 || w === 6) {
							add('weekend', t.id, `${WD[w]} ${fmtDate(addDays(occ.start, n - toDay(occ.start)))}`, occ.start);
							reported = true;
						}
					}
					const h = holidays.find((x) => occ.start <= x.end && x.start <= occ.end);
					if (h) add('holiday', t.id, `${h.name}${h.approximate ? ' (approx.)' : ''}`, occ.start);
					if (!t.recurrence) break;
				}
			}
			if (t.kind === 'milestone' && t.visibility === 'public') {
				for (const c of deadlines) {
					const d = diffDays(c.start, t.start);
					if (Math.abs(d) <= 3) add('clash', t.id, `${d === 0 ? 'Same day as' : `${Math.abs(d)} d ${d > 0 ? 'after' : 'before'}`} ${c.name}`, t.start);
				}
			}
		}
		if (!t.roles.length && !t.handoff && t.kind !== 'milestone') add('norole', t.id, 'No role assigned');
		if (t.messageTemplate) {
			for (const p of findPlaceholders(`${t.messageTemplate.subject}\n${t.messageTemplate.body}`)) {
				if (!byId.has(p.id)) add('placeholder', t.id, `${p.raw} points to a missing item`);
			}
		}
	}
	for (const v of dependencyViolations(input.tasks, input.deps)) {
		const p = byId.get(v.from)!;
		add('dependency', v.to, `Starts ${v.days} d before “${p.title}” ends${v.lag ? ` (+${v.lag} d lag)` : ''}`);
	}
	return out;
}
