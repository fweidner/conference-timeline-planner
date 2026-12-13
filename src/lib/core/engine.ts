/**
 * The rescheduling engine (brief §4). Pure functions only: no I/O, no clock.
 *
 *   analyse(plan, edit)              → what the edit does, and which resolutions are possible
 *   resolve(plan, edit, resolution)  → the exact date changes to apply, plus remaining conflicts
 *
 * Rules
 * - Dependencies are finish-to-start with a lag in days: succ.start ≥ pred.end + lag
 *   (lag 0 means a successor may start on its predecessor's end day).
 * - Pinned tasks are never moved by a cascade, only by editing them directly.
 * - Nothing is clamped silently: impossible requests come back as errors, and
 *   dependencies a resolution leaves broken come back as conflicts.
 */
import { addDays, diffDays, spanDays, type ISODate } from './dates.ts';
import type { Dependency, Task } from './types.ts';

export type EngineTask = Pick<Task, 'id' | 'kind' | 'title' | 'start' | 'end' | 'durationLocked' | 'pinned' | 'done'>;
export type EnginePlan = { tasks: EngineTask[]; deps: Pick<Dependency, 'from' | 'to' | 'lag'>[]; anchorTaskId?: string | null };
export type Dates = { start: ISODate; end: ISODate };
export type MaybeDates = { start: ISODate | null; end: ISODate | null };

export type Edit =
	/** Drag the whole bar: both ends move, the length stays. */
	| { type: 'move'; taskId: string; start: ISODate }
	/** Change the start (left edge or start field). Locked: the end follows. */
	| { type: 'start'; taskId: string; start: ISODate }
	/** Change the end (right edge or end field). Locked: the start follows. */
	| { type: 'end'; taskId: string; end: ISODate }
	/** Set both dates (placing an unscheduled item, or the drawer). */
	| { type: 'set'; taskId: string; start: ISODate; end: ISODate }
	/** Remove the dates (back to the unscheduled tray). */
	| { type: 'unschedule'; taskId: string };

/** days > 0: take days from (shorten) the task; days < 0: give days to (lengthen) it. */
export type Take = { taskId: string; days: number };

export type Resolution =
	| { mode: 'shift'; takes?: Take[] }
	| { mode: 'absorb' }
	| { mode: 'take'; takes: Take[] }
	| { mode: 'only' }
	/** Anchor moves: shift the whole plan; pinned tasks move only when listed. */
	| { mode: 'shiftAll'; movePinned?: string[] };

export type DateChange = { id: string; from: MaybeDates; to: MaybeDates };

export type Violation = { from: string; to: string; lag: number; /** days the successor starts too early */ days: number };

export type EngineError =
	| { code: 'unknown-task'; taskId: string; message: string }
	| { code: 'start-after-end'; taskId: string; message: string }
	| { code: 'below-minimum'; taskId: string; message: string }
	| { code: 'not-a-candidate'; taskId: string; message: string }
	| { code: 'unassigned'; days: number; message: string }
	| { code: 'not-enough-capacity'; days: number; capacity: number; message: string }
	| { code: 'not-available'; message: string }
	| { code: 'cycle'; message: string };

export type Candidate = {
	id: string;
	title: string;
	length: number;
	/** How many days it can give: length − minimum. */
	capacity: number;
	buffer: boolean;
	/** On a path from the change into a pinned task that is now overrun. */
	beforePinned: string | null;
};

export type PinnedOverrun = { pinnedId: string; title: string; days: number; stretch: string[] };

export type Analysis = {
	ok: boolean;
	errors: EngineError[];
	taskId: string;
	before: MaybeDates;
	after: MaybeDates;
	/** How far the end moved (the Δ that option 1 shifts by). */
	delta: number;
	/** Days a dependent task now starts too early, or days freed in front of a tight successor. */
	needsResolution: boolean;
	reason: 'none' | 'overlap' | 'freed' | 'anchor';
	isAnchor: boolean;
	/** Transitive successors that a shift would move (pinned tasks excluded). */
	downstream: string[];
	/** Pinned tasks reachable downstream (they stop the cascade). */
	pinnedDownstream: string[];
	/** Dependencies "only this task" would leave broken (new violations). */
	violations: Violation[];
	/** Predecessors the edited task now starts before (no option fixes these). */
	upstreamViolations: Violation[];
	options: {
		shift: { available: boolean; overruns: PinnedOverrun[]; moved: number };
		absorb: { available: boolean; reason?: string };
		take: { available: boolean; reason?: string; days: number };
		only: { available: true };
		shiftAll?: { available: boolean; pinned: string[] };
	};
	/** Downstream tasks that can give or take days, buffers first, then longest first. */
	candidates: Candidate[];
	/** Suggested takes for option 3 (and for the overrun stretches of option 1). */
	suggestion: Take[];
};

export type Result = {
	ok: boolean;
	errors: EngineError[];
	changes: DateChange[];
	/** Dependencies still violated after the change that weren't violated before. */
	conflicts: Violation[];
};

// ---------------------------------------------------------------------------
// Graph helpers

type Graph = {
	byId: Map<string, EngineTask>;
	succ: Map<string, { to: string; lag: number }[]>;
	pred: Map<string, { from: string; lag: number }[]>;
};

function graph(plan: EnginePlan): Graph {
	const byId = new Map(plan.tasks.map((t) => [t.id, t]));
	const succ = new Map<string, { to: string; lag: number }[]>();
	const pred = new Map<string, { from: string; lag: number }[]>();
	for (const d of plan.deps) {
		if (!byId.has(d.from) || !byId.has(d.to)) continue;
		(succ.get(d.from) ?? succ.set(d.from, []).get(d.from)!).push({ to: d.to, lag: d.lag });
		(pred.get(d.to) ?? pred.set(d.to, []).get(d.to)!).push({ from: d.from, lag: d.lag });
	}
	return { byId, succ, pred };
}

/** True if adding from → to would create a cycle (or a self-dependency). */
export function wouldCreateCycle(deps: Pick<Dependency, 'from' | 'to'>[], from: string, to: string): boolean {
	if (from === to) return true;
	const succ = new Map<string, string[]>();
	for (const d of deps) (succ.get(d.from) ?? succ.set(d.from, []).get(d.from)!).push(d.to);
	// a cycle appears if `from` is reachable from `to`
	const seen = new Set<string>();
	const stack = [to];
	while (stack.length) {
		const n = stack.pop()!;
		if (n === from) return true;
		if (seen.has(n)) continue;
		seen.add(n);
		for (const s of succ.get(n) ?? []) stack.push(s);
	}
	return false;
}

/** Finds a cycle in the dependency graph, if there is one (as a list of task ids). */
export function findCycle(deps: Pick<Dependency, 'from' | 'to'>[]): string[] | null {
	const succ = new Map<string, string[]>();
	for (const d of deps) (succ.get(d.from) ?? succ.set(d.from, []).get(d.from)!).push(d.to);
	const state = new Map<string, 1 | 2>();
	const path: string[] = [];
	const visit = (n: string): string[] | null => {
		state.set(n, 1);
		path.push(n);
		for (const s of succ.get(n) ?? []) {
			if (state.get(s) === 1) return path.slice(path.indexOf(s)).concat(s);
			if (!state.has(s)) {
				const c = visit(s);
				if (c) return c;
			}
		}
		path.pop();
		state.set(n, 2);
		return null;
	};
	for (const n of succ.keys()) {
		if (!state.has(n)) {
			const c = visit(n);
			if (c) return c;
		}
	}
	return null;
}

/**
 * Successors reachable from `id`. The cascade stops at pinned tasks: they are returned
 * separately and their own successors are only reached through other paths.
 */
function reach(g: Graph, id: string): { downstream: string[]; pinned: string[] } {
	const seen = new Set<string>([id]);
	const downstream: string[] = [];
	const pinned: string[] = [];
	const stack = [...(g.succ.get(id) ?? []).map((s) => s.to)];
	while (stack.length) {
		const n = stack.pop()!;
		if (seen.has(n)) continue;
		seen.add(n);
		const t = g.byId.get(n)!;
		if (t.pinned) {
			pinned.push(n);
			continue;
		}
		downstream.push(n);
		for (const s of g.succ.get(n) ?? []) stack.push(s.to);
	}
	return { downstream, pinned };
}

/** Topological order of `ids` restricted to edges inside the set. */
function topo(g: Graph, ids: Set<string>): string[] {
	const indeg = new Map<string, number>();
	for (const id of ids) indeg.set(id, 0);
	for (const id of ids) for (const s of g.succ.get(id) ?? []) if (ids.has(s.to)) indeg.set(s.to, indeg.get(s.to)! + 1);
	const queue = [...ids].filter((id) => indeg.get(id) === 0).sort();
	const out: string[] = [];
	while (queue.length) {
		const n = queue.shift()!;
		out.push(n);
		for (const s of g.succ.get(n) ?? []) {
			if (!ids.has(s.to)) continue;
			indeg.set(s.to, indeg.get(s.to)! - 1);
			if (indeg.get(s.to) === 0) queue.push(s.to);
		}
	}
	if (out.length !== ids.size) throw new Error('Dependency cycle');
	return out;
}

const len = (d: MaybeDates): number | null => (d.start && d.end ? spanDays(d.start, d.end) : null);

/** All dependencies whose successor starts before its predecessor's end + lag. */
export function dependencyViolations(
	tasks: Pick<EngineTask, 'id' | 'start' | 'end'>[],
	deps: Pick<Dependency, 'from' | 'to' | 'lag'>[]
): Violation[] {
	const byId = new Map(tasks.map((t) => [t.id, t]));
	const out: Violation[] = [];
	for (const d of deps) {
		const p = byId.get(d.from);
		const s = byId.get(d.to);
		if (!p?.end || !s?.start) continue;
		const days = diffDays(s.start, addDays(p.end, d.lag));
		if (days > 0) out.push({ from: d.from, to: d.to, lag: d.lag, days });
	}
	return out;
}

const vkey = (v: Violation) => `${v.from}>${v.to}`;

// ---------------------------------------------------------------------------
// The edit itself

/** New dates of the edited task, honouring its duration lock. Never clamps. */
export function applyEdit(task: EngineTask, edit: Edit): { dates: MaybeDates } | { error: EngineError } {
	const L = len(task);
	const milestone = task.kind === 'milestone';
	let start: ISODate | null;
	let end: ISODate | null;
	switch (edit.type) {
		case 'unschedule':
			return { dates: { start: null, end: null } };
		case 'set':
			[start, end] = milestone ? [edit.start, edit.start] : [edit.start, edit.end];
			break;
		case 'move':
			start = edit.start;
			end = L === null || milestone ? edit.start : addDays(edit.start, L - 1);
			break;
		case 'start':
			if (milestone || L === null) [start, end] = [edit.start, edit.start];
			else if (task.durationLocked) [start, end] = [edit.start, addDays(edit.start, L - 1)];
			else [start, end] = [edit.start, task.end];
			break;
		case 'end':
			if (milestone || L === null) [start, end] = [edit.end, edit.end];
			else if (task.durationLocked) [start, end] = [addDays(edit.end, -(L - 1)), edit.end];
			else [start, end] = [task.start, edit.end];
			break;
	}
	if (start! > end!) {
		return {
			error: {
				code: 'start-after-end',
				taskId: task.id,
				message: `“${task.title}” would end before it starts.`
			}
		};
	}
	return { dates: { start: start!, end: end! } };
}

// ---------------------------------------------------------------------------
// Propagation

type Shifted = Map<string, MaybeDates>;

/**
 * Moves the downstream tasks of `edited`. Each task inherits the largest end shift of its
 * affected predecessors; a take of k days then shortens it by k (k < 0 lengthens it),
 * so its successors inherit k days less. Pinned tasks never move.
 */
function propagate(
	g: Graph,
	editedId: string,
	editedAfter: MaybeDates,
	delta: number,
	takes: Map<string, number>,
	minLength: (id: string) => number
): { moved: Shifted; errors: EngineError[] } {
	const { downstream } = reach(g, editedId);
	const set = new Set(downstream);
	const endShift = new Map<string, number>([[editedId, delta]]);
	const moved: Shifted = new Map([[editedId, editedAfter]]);
	const errors: EngineError[] = [];
	for (const id of topo(g, set)) {
		const t = g.byId.get(id)!;
		const inherited = Math.max(
			...(g.pred.get(id) ?? []).filter((p) => endShift.has(p.from)).map((p) => endShift.get(p.from)!)
		);
		const k = takes.get(id) ?? 0;
		if (!t.start || !t.end) {
			endShift.set(id, inherited);
			continue;
		}
		const L = spanDays(t.start, t.end);
		if (k !== 0 && L - k < minLength(id)) {
			errors.push({
				code: 'below-minimum',
				taskId: id,
				message: `“${t.title}” can give at most ${Math.max(0, L - minLength(id))} day(s), not ${k}.`
			});
		}
		const start = addDays(t.start, inherited);
		const end = addDays(t.end, inherited - k);
		endShift.set(id, inherited - k);
		if (start !== t.start || end !== t.end) moved.set(id, { start, end });
	}
	for (const [id] of takes) {
		if (!set.has(id)) {
			const t = g.byId.get(id);
			errors.push({
				code: 'not-a-candidate',
				taskId: id,
				message: t ? `“${t.title}” is not downstream of this change.` : `Unknown task ${id}.`
			});
		}
	}
	return { moved, errors };
}

function withChanges(plan: EnginePlan, moved: Shifted): EngineTask[] {
	return plan.tasks.map((t) => (moved.has(t.id) ? { ...t, ...moved.get(t.id)! } : t));
}

function toChanges(plan: EnginePlan, moved: Shifted): DateChange[] {
	const byId = new Map(plan.tasks.map((t) => [t.id, t]));
	const out: DateChange[] = [];
	for (const [id, to] of moved) {
		const t = byId.get(id)!;
		if (t.start === to.start && t.end === to.end) continue;
		out.push({ id, from: { start: t.start, end: t.end }, to });
	}
	return out;
}

function newConflicts(plan: EnginePlan, after: EngineTask[]): Violation[] {
	const before = new Set(dependencyViolations(plan.tasks, plan.deps).map(vkey));
	return dependencyViolations(after, plan.deps).filter((v) => !before.has(vkey(v)));
}

// ---------------------------------------------------------------------------
// Public API

export type Options = {
	/** Minimum length a task may be compressed to (default 1 day). */
	minLength?: Record<string, number>;
};

const DEFAULT_MIN = 1;

export function analyse(plan: EnginePlan, edit: Edit, opts: Options = {}): Analysis {
	const g = graph(plan);
	const task = g.byId.get(edit.taskId);
	const base: Analysis = {
		ok: false,
		errors: [],
		taskId: edit.taskId,
		before: { start: null, end: null },
		after: { start: null, end: null },
		delta: 0,
		needsResolution: false,
		reason: 'none',
		isAnchor: false,
		downstream: [],
		pinnedDownstream: [],
		violations: [],
		upstreamViolations: [],
		options: {
			shift: { available: false, overruns: [], moved: 0 },
			absorb: { available: false },
			take: { available: false, days: 0 },
			only: { available: true }
		},
		candidates: [],
		suggestion: []
	};
	if (!task) {
		base.errors.push({ code: 'unknown-task', taskId: edit.taskId, message: `Unknown task ${edit.taskId}.` });
		return base;
	}
	const r = applyEdit(task, edit);
	base.before = { start: task.start, end: task.end };
	if ('error' in r) {
		base.errors.push(r.error);
		return base;
	}
	const after = r.dates;
	base.after = after;
	base.ok = true;
	base.isAnchor = plan.anchorTaskId === task.id;

	// Δ: how far the end moved. For an item placed from the tray, the overlap it creates.
	const onlyThis = withChanges(plan, new Map([[task.id, after]]));
	const violations = newConflicts(plan, onlyThis);
	base.upstreamViolations = violations.filter((v) => v.to === task.id);
	base.violations = violations.filter((v) => v.from === task.id);
	if (task.end && after.end) base.delta = diffDays(task.end, after.end);
	else if (after.end) base.delta = Math.max(0, ...base.violations.map((v) => v.days));

	const { downstream, pinned } = reach(g, task.id);
	base.downstream = downstream.filter((id) => g.byId.get(id)!.start);
	base.pinnedDownstream = pinned;

	const minLength = (id: string) => opts.minLength?.[id] ?? DEFAULT_MIN;
	const tight = (g.succ.get(task.id) ?? []).some((s) => {
		const st = g.byId.get(s.to)!;
		return task.end && st.start && diffDays(addDays(task.end, s.lag), st.start) === 0;
	});
	if (after.start === null) base.reason = 'none';
	else if (base.isAnchor && (base.delta !== 0 || task.start !== after.start)) base.reason = 'anchor';
	else if (base.violations.length) base.reason = 'overlap';
	else if (base.delta < 0 && tight) base.reason = 'freed';
	base.needsResolution = base.reason !== 'none';

	// Candidates for give/take: downstream, unscheduled excluded, not milestones, not done.
	const cand = (id: string, beforePinned: string | null): Candidate | null => {
		const t = g.byId.get(id)!;
		if (!t.start || !t.end || t.kind === 'milestone' || t.done || t.pinned) return null;
		if (t.durationLocked) return null;
		const L = spanDays(t.start, t.end);
		return { id, title: t.title, length: L, capacity: Math.max(0, L - minLength(id)), buffer: t.kind === 'buffer', beforePinned };
	};
	const rank = (a: Candidate, b: Candidate) =>
		Number(b.buffer) - Number(a.buffer) || b.capacity - a.capacity || a.id.localeCompare(b.id);

	// Option 1: shift by Δ, and see which pinned tasks it would overrun.
	if (base.delta !== 0 || base.violations.length) {
		const { moved } = propagate(g, task.id, after, base.delta, new Map(), minLength);
		const conflicts = newConflicts(plan, withChanges(plan, moved));
		const overruns: PinnedOverrun[] = [];
		for (const p of pinned) {
			const days = Math.max(0, ...conflicts.filter((c) => c.to === p).map((c) => c.days));
			if (days > 0) {
				// the stretch: downstream tasks that lead into this pinned task
				const anc = new Set<string>();
				const stack = [p];
				while (stack.length) {
					const n = stack.pop()!;
					for (const q of g.pred.get(n) ?? []) {
						if (q.from === task.id || anc.has(q.from) || !downstream.includes(q.from)) continue;
						anc.add(q.from);
						stack.push(q.from);
					}
				}
				overruns.push({ pinnedId: p, title: g.byId.get(p)!.title, days, stretch: [...anc] });
			}
		}
		base.options.shift = { available: true, overruns, moved: moved.size - 1 };

		// Candidates: everything downstream; those in an overrun stretch are tagged.
		const inStretch = new Map<string, string>();
		for (const o of overruns) for (const id of o.stretch) if (!inStretch.has(id)) inStretch.set(id, o.pinnedId);
		base.candidates = downstream
			.map((id) => cand(id, inStretch.get(id) ?? null))
			.filter((c): c is Candidate => !!c)
			.sort(rank);

		// Suggestion: buffers first, then the longest unlocked task, before the next pinned task.
		const suggestion = new Map<string, number>();
		const fill = (pool: Candidate[], days: number) => {
			let left = days;
			for (const c of pool) {
				if (left <= 0) break;
				const used = suggestion.get(c.id) ?? 0;
				const k = Math.min(left, c.capacity - used);
				if (k > 0) {
					suggestion.set(c.id, used + k);
					left -= k;
				}
			}
			return left;
		};
		if (overruns.length) {
			for (const o of overruns) fill(base.candidates.filter((c) => o.stretch.includes(c.id)), o.days);
		} else if (base.delta > 0) {
			const firstPinnedStretch = base.candidates.filter((c) => c.beforePinned !== null);
			fill(firstPinnedStretch.length ? firstPinnedStretch : base.candidates, base.delta);
		} else if (base.delta < 0 && base.candidates.length) {
			// freed days: give them to the first downstream task, buffers first
			suggestion.set(base.candidates[0].id, base.delta);
		}
		base.suggestion = [...suggestion].map(([taskId, days]) => ({ taskId, days }));

		// Option 3 availability.
		const capacity = base.candidates.reduce((s, c) => s + c.capacity, 0);
		if (!base.candidates.length) {
			base.options.take = { available: false, reason: 'No unlocked task downstream can give or take days.', days: base.delta };
		} else if (base.delta > 0 && capacity < base.delta) {
			base.options.take = {
				available: false,
				reason: `Only ${capacity} of ${base.delta} day(s) can be taken from downstream tasks.`,
				days: base.delta
			};
		} else {
			base.options.take = { available: base.delta !== 0, days: base.delta, reason: base.delta === 0 ? 'Nothing to distribute.' : undefined };
		}
	}

	// Option 2: absorb in this task (its end stays where it was).
	if (task.kind === 'milestone') base.options.absorb = { available: false, reason: 'A milestone has no length.' };
	else if (task.durationLocked) base.options.absorb = { available: false, reason: 'Its duration is locked.' };
	else if (!task.start || !task.end || !after.start) base.options.absorb = { available: false, reason: 'It had no dates before.' };
	else if (after.start === task.start) base.options.absorb = { available: false, reason: 'Only its end changed.' };
	else if (after.start > task.end) base.options.absorb = { available: false, reason: 'It would be shorter than 1 day.' };
	else if (spanDays(after.start, task.end) < minLength(task.id))
		base.options.absorb = { available: false, reason: `It would be shorter than ${minLength(task.id)} days.` };
	else base.options.absorb = { available: true };

	if (base.isAnchor) {
		base.options.shiftAll = {
			available: true,
			pinned: plan.tasks.filter((t) => t.pinned && t.id !== task.id && t.start).map((t) => t.id)
		};
	}
	return base;
}

export function resolve(plan: EnginePlan, edit: Edit, resolution: Resolution, opts: Options = {}): Result {
	const g = graph(plan);
	const task = g.byId.get(edit.taskId);
	const fail = (...errors: EngineError[]): Result => ({ ok: false, errors, changes: [], conflicts: [] });
	if (!task) return fail({ code: 'unknown-task', taskId: edit.taskId, message: `Unknown task ${edit.taskId}.` });
	const findings = findCycle(plan.deps);
	if (findings) return fail({ code: 'cycle', message: `Dependencies form a cycle: ${findings.join(' → ')}.` });
	const a = analyse(plan, edit, opts);
	if (!a.ok) return fail(...a.errors);
	const minLength = (id: string) => opts.minLength?.[id] ?? DEFAULT_MIN;

	let moved: Shifted;
	const errors: EngineError[] = [];
	switch (resolution.mode) {
		case 'only':
			moved = new Map([[task.id, a.after]]);
			break;
		case 'absorb': {
			if (!a.options.absorb.available) return fail({ code: 'not-available', message: `Can't absorb: ${a.options.absorb.reason}` });
			moved = new Map([[task.id, { start: a.after.start, end: task.end }]]);
			break;
		}
		case 'shift':
		case 'take': {
			const takes = new Map<string, number>();
			for (const t of resolution.takes ?? []) if (t.days) takes.set(t.taskId, (takes.get(t.taskId) ?? 0) + t.days);
			const candidateIds = new Set(a.candidates.map((c) => c.id));
			for (const id of takes.keys()) {
				const t = g.byId.get(id);
				if (t && a.downstream.includes(id) && !candidateIds.has(id)) {
					errors.push({
						code: 'not-a-candidate',
						taskId: id,
						message: `“${t.title}” can't give or take days (${t.durationLocked ? 'duration locked' : t.kind === 'milestone' ? 'milestone' : 'done'}).`
					});
				}
			}
			if (resolution.mode === 'take') {
				const assigned = [...takes.values()].reduce((s, d) => s + d, 0);
				if (a.delta > 0) {
					const capacity = a.candidates.reduce((s, c) => s + c.capacity, 0);
					if (capacity < a.delta) {
						errors.push({
							code: 'not-enough-capacity',
							days: a.delta,
							capacity,
							message: `${a.delta - capacity} of ${a.delta} day(s) can't be taken from anywhere downstream.`
						});
					}
				}
				if (assigned !== a.delta) {
					errors.push({
						code: 'unassigned',
						days: a.delta - assigned,
						message: `${Math.abs(a.delta - assigned)} day(s) are still unassigned.`
					});
				}
			}
			const p = propagate(g, task.id, a.after, a.delta, takes, minLength);
			errors.push(...p.errors);
			moved = p.moved;
			break;
		}
		case 'shiftAll': {
			if (!a.isAnchor) return fail({ code: 'not-available', message: 'Shifting the whole plan is only offered for the anchor.' });
			const keep = new Set(plan.tasks.filter((t) => t.pinned).map((t) => t.id));
			for (const id of resolution.movePinned ?? []) keep.delete(id);
			moved = new Map([[task.id, a.after]]);
			const d = a.delta;
			for (const t of plan.tasks) {
				if (t.id === task.id || !t.start || !t.end || keep.has(t.id)) continue;
				moved.set(t.id, { start: addDays(t.start, d), end: addDays(t.end, d) });
			}
			break;
		}
	}
	if (errors.length) return fail(...dedupe(errors));
	const after = withChanges(plan, moved);
	return { ok: true, errors: [], changes: toChanges(plan, moved), conflicts: newConflicts(plan, after) };
}

function dedupe(errors: EngineError[]): EngineError[] {
	const seen = new Set<string>();
	return errors.filter((e) => (seen.has(e.message) ? false : (seen.add(e.message), true)));
}

/** Applies date changes to a task list (pure). */
export function applyChanges<T extends Pick<EngineTask, 'id' | 'start' | 'end'>>(tasks: T[], changes: DateChange[]): T[] {
	const m = new Map(changes.map((c) => [c.id, c.to]));
	return tasks.map((t) => (m.has(t.id) ? { ...t, ...m.get(t.id)! } : t));
}

/** The changes that undo `changes`. */
export const invert = (changes: DateChange[]): DateChange[] => changes.map((c) => ({ id: c.id, from: c.to, to: c.from }));

/** Distributes `days` as evenly as possible over candidates, within their capacity ("distribute evenly"). */
export function distributeEvenly(candidates: Pick<Candidate, 'id' | 'capacity'>[], days: number): { takes: Take[]; unassigned: number } {
	const sign = Math.sign(days);
	let left = Math.abs(days);
	const out = new Map<string, number>();
	const pool = candidates.filter((c) => sign < 0 || c.capacity > 0);
	while (left > 0 && pool.length) {
		let progressed = false;
		for (const c of pool) {
			if (left === 0) break;
			const cur = out.get(c.id) ?? 0;
			if (sign > 0 && cur >= c.capacity) continue;
			out.set(c.id, cur + 1);
			left--;
			progressed = true;
		}
		if (!progressed) break;
	}
	return { takes: [...out].map(([taskId, d]) => ({ taskId, days: d * sign })), unassigned: left * sign };
}
