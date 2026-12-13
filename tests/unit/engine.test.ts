import { describe, expect, it } from 'vitest';
import {
	analyse,
	applyChanges,
	applyEdit,
	dependencyViolations,
	distributeEvenly,
	findCycle,
	invert,
	resolve,
	wouldCreateCycle,
	type EnginePlan,
	type EngineTask
} from '../../src/lib/core/engine.ts';

const T = (id: string, start: string | null, end: string | null, o: Partial<EngineTask> = {}): EngineTask => ({
	id,
	kind: 'task',
	title: id,
	start,
	end,
	durationLocked: false,
	pinned: false,
	done: false,
	...o
});
const M = (id: string, d: string, o: Partial<EngineTask> = {}) => T(id, d, d, { kind: 'milestone', ...o });
const dep = (from: string, to: string, lag = 0) => ({ from, to, lag });
const dates = (plan: EnginePlan, changes: ReturnType<typeof resolve>['changes']) =>
	Object.fromEntries(applyChanges(plan.tasks, changes).map((t) => [t.id, `${t.start}..${t.end}`]));

describe('duration lock', () => {
	const a = T('a', '2027-03-01', '2027-03-05');
	it('locked: changing the start moves the end by the same amount', () => {
		const r = applyEdit({ ...a, durationLocked: true }, { type: 'start', taskId: 'a', start: '2027-03-03' });
		expect(r).toEqual({ dates: { start: '2027-03-03', end: '2027-03-07' } });
	});
	it('unlocked: changing the start changes the length, the end stays', () => {
		const r = applyEdit(a, { type: 'start', taskId: 'a', start: '2027-03-03' });
		expect(r).toEqual({ dates: { start: '2027-03-03', end: '2027-03-05' } });
	});
	it('unlocked: dragging the whole bar keeps the length', () => {
		expect(applyEdit(a, { type: 'move', taskId: 'a', start: '2027-03-10' })).toEqual({
			dates: { start: '2027-03-10', end: '2027-03-14' }
		});
	});
	it('locked: changing the end moves the start', () => {
		expect(applyEdit({ ...a, durationLocked: true }, { type: 'end', taskId: 'a', end: '2027-03-08' })).toEqual({
			dates: { start: '2027-03-04', end: '2027-03-08' }
		});
	});
	it('a start after the end is an error, not a clamp', () => {
		const r = applyEdit(a, { type: 'start', taskId: 'a', start: '2027-03-09' });
		expect('error' in r && r.error.code).toBe('start-after-end');
	});
	it('milestones keep start == end', () => {
		expect(applyEdit(M('m', '2027-03-15'), { type: 'end', taskId: 'm', end: '2027-03-17' })).toEqual({
			dates: { start: '2027-03-17', end: '2027-03-17' }
		});
	});
});

describe('when a change affects other tasks', () => {
	// a → b → c, tight
	const plan: EnginePlan = {
		tasks: [T('a', '2027-03-01', '2027-03-05'), T('b', '2027-03-05', '2027-03-09'), T('c', '2027-03-09', '2027-03-12')],
		deps: [dep('a', 'b'), dep('b', 'c')]
	};
	const edit = { type: 'move', taskId: 'a', start: '2027-03-03' } as const; // +2

	it('detects the overlap and offers all four options', () => {
		const an = analyse(plan, edit);
		expect(an.delta).toBe(2);
		expect(an.needsResolution).toBe(true);
		expect(an.reason).toBe('overlap');
		expect(an.violations).toEqual([{ from: 'a', to: 'b', lag: 0, days: 2 }]);
		expect(an.options.shift.available).toBe(true);
		expect(an.options.absorb.available).toBe(true);
		expect(an.options.take.available).toBe(true);
	});

	it('1. shift moves everything downstream by Δ and keeps durations', () => {
		const r = resolve(plan, edit, { mode: 'shift' });
		expect(r.ok).toBe(true);
		expect(dates(plan, r.changes)).toEqual({ a: '2027-03-03..2027-03-07', b: '2027-03-07..2027-03-11', c: '2027-03-11..2027-03-14' });
		expect(r.conflicts).toEqual([]);
	});

	it('2. absorb keeps the other end where it was', () => {
		const r = resolve(plan, edit, { mode: 'absorb' });
		expect(dates(plan, r.changes)).toEqual({ a: '2027-03-03..2027-03-05', b: '2027-03-05..2027-03-09', c: '2027-03-09..2027-03-12' });
	});

	it('2. absorb is not available when the duration is locked', () => {
		const locked = { ...plan, tasks: plan.tasks.map((t) => (t.id === 'a' ? { ...t, durationLocked: true } : t)) };
		expect(analyse(locked, edit).options.absorb).toEqual({ available: false, reason: 'Its duration is locked.' });
		expect(resolve(locked, edit, { mode: 'absorb' }).ok).toBe(false);
	});

	it('2. absorb is not available when it would fall below 1 day', () => {
		const an = analyse(plan, { type: 'move', taskId: 'a', start: '2027-03-08' });
		expect(an.options.absorb.available).toBe(false);
	});

	it('4. only this task leaves the dependency violated and reports it', () => {
		const r = resolve(plan, edit, { mode: 'only' });
		expect(r.changes.map((c) => c.id)).toEqual(['a']);
		expect(r.conflicts).toEqual([{ from: 'a', to: 'b', lag: 0, days: 2 }]);
	});

	it('freed days are detected', () => {
		const an = analyse(plan, { type: 'move', taskId: 'a', start: '2027-02-27' });
		expect(an.delta).toBe(-2);
		expect(an.reason).toBe('freed');
		const r = resolve(plan, { type: 'move', taskId: 'a', start: '2027-02-27' }, { mode: 'shift' });
		expect(dates(plan, r.changes).c).toBe('2027-03-07..2027-03-10');
	});

	it('a change with slack in front of the successor needs no dialog', () => {
		const slack: EnginePlan = { tasks: [T('a', '2027-03-01', '2027-03-02'), T('b', '2027-03-10', '2027-03-11')], deps: [dep('a', 'b')] };
		expect(analyse(slack, { type: 'move', taskId: 'a', start: '2027-03-03' }).needsResolution).toBe(false);
	});

	it('lag is respected', () => {
		const lagged: EnginePlan = { tasks: [T('a', '2027-03-01', '2027-03-02'), T('b', '2027-03-05', '2027-03-06')], deps: [dep('a', 'b', 3)] };
		expect(dependencyViolations(lagged.tasks, lagged.deps)).toEqual([]);
		expect(analyse(lagged, { type: 'move', taskId: 'a', start: '2027-03-02' }).violations[0].days).toBe(1);
	});
});

describe('a chain that crosses a pinned milestone', () => {
	// a → b → P(pinned) → c ; b has 1 day of slack before P
	const plan: EnginePlan = {
		tasks: [
			T('a', '2027-03-01', '2027-03-04'),
			T('b', '2027-03-04', '2027-03-10'),
			M('P', '2027-03-11', { pinned: true }),
			T('c', '2027-03-11', '2027-03-15')
		],
		deps: [dep('a', 'b'), dep('b', 'P'), dep('P', 'c')]
	};
	const edit = { type: 'end', taskId: 'a', end: '2027-03-07' } as const; // +3

	it('never moves the pinned milestone or anything only behind it', () => {
		const r = resolve(plan, edit, { mode: 'shift' });
		const d = dates(plan, r.changes);
		expect(d.P).toBe('2027-03-11..2027-03-11');
		expect(d.c).toBe('2027-03-11..2027-03-15');
		expect(d.b).toBe('2027-03-07..2027-03-13');
	});

	it('warns about the overrun and suggests taking days from that stretch', () => {
		const an = analyse(plan, edit);
		expect(an.pinnedDownstream).toEqual(['P']);
		expect(an.options.shift.overruns).toEqual([{ pinnedId: 'P', title: 'P', days: 2, stretch: ['b'] }]);
		expect(an.suggestion).toEqual([{ taskId: 'b', days: 2 }]);
		// shifting with the suggested takes leaves nothing broken
		const r = resolve(plan, edit, { mode: 'shift', takes: an.suggestion });
		expect(r.ok).toBe(true);
		expect(r.conflicts).toEqual([]);
		expect(dates(plan, r.changes).b).toBe('2027-03-07..2027-03-11');
	});

	it('reports the overrun as a conflict when shifting without takes', () => {
		const r = resolve(plan, edit, { mode: 'shift' });
		expect(r.conflicts).toEqual([{ from: 'b', to: 'P', lag: 0, days: 2 }]);
	});

	it('direct editing may move a pinned milestone', () => {
		const r = resolve(plan, { type: 'move', taskId: 'P', start: '2027-03-12' }, { mode: 'shift' });
		expect(dates(plan, r.changes)).toMatchObject({ P: '2027-03-12..2027-03-12', c: '2027-03-12..2027-03-16' });
	});
});

describe('taking days from several tasks', () => {
	// a → b → c → d(pinned); b and c are 5 days each, tight to d
	const plan: EnginePlan = {
		tasks: [
			T('a', '2027-04-01', '2027-04-02'),
			T('b', '2027-04-02', '2027-04-06'),
			T('c', '2027-04-06', '2027-04-10'),
			M('d', '2027-04-10', { pinned: true }),
			T('buf', '2027-04-06', '2027-04-07', { kind: 'buffer' })
		],
		deps: [dep('a', 'b'), dep('b', 'c'), dep('c', 'd'), dep('b', 'buf')]
	};
	const edit = { type: 'end', taskId: 'a', end: '2027-04-06' } as const; // +4

	it('lists buffers first, then the longest tasks', () => {
		const an = analyse(plan, edit);
		expect(an.candidates.map((c) => [c.id, c.capacity, c.buffer])).toEqual([
			['buf', 1, true],
			['b', 4, false],
			['c', 4, false]
		]);
	});

	it('compresses several tasks by the chosen number of days', () => {
		const r = resolve(plan, edit, { mode: 'take', takes: [{ taskId: 'b', days: 2 }, { taskId: 'c', days: 2 }] });
		expect(r.ok).toBe(true);
		expect(dates(plan, r.changes)).toMatchObject({
			a: '2027-04-01..2027-04-06',
			b: '2027-04-06..2027-04-08',
			c: '2027-04-08..2027-04-10',
			d: '2027-04-10..2027-04-10'
		});
		expect(r.conflicts).toEqual([]);
	});

	it('distributes evenly within capacity', () => {
		const an = analyse(plan, edit);
		expect(distributeEvenly(an.candidates, 4)).toEqual({
			takes: [
				{ taskId: 'buf', days: 1 },
				{ taskId: 'b', days: 2 },
				{ taskId: 'c', days: 1 }
			],
			unassigned: 0
		});
	});

	it('gives freed days to chosen tasks', () => {
		const earlier = { type: 'end', taskId: 'b', end: '2027-04-04' } as const; // −2, tight to c
		const r = resolve(plan, earlier, { mode: 'take', takes: [{ taskId: 'c', days: -2 }] });
		expect(r.ok).toBe(true);
		expect(dates(plan, r.changes)).toMatchObject({ b: '2027-04-02..2027-04-04', c: '2027-04-04..2027-04-10' });
	});
});

describe("days that can't be distributed", () => {
	const plan: EnginePlan = {
		tasks: [T('a', '2027-05-01', '2027-05-02'), T('b', '2027-05-02', '2027-05-04'), M('P', '2027-05-04', { pinned: true })],
		deps: [dep('a', 'b'), dep('b', 'P')]
	};
	const edit = { type: 'end', taskId: 'a', end: '2027-05-07' } as const; // +5, b can give only 2

	it('option 3 is unavailable and says why', () => {
		const an = analyse(plan, edit);
		expect(an.options.take.available).toBe(false);
		expect(an.options.take.reason).toMatch(/Only 2 of 5/);
	});

	it('resolving anyway is an error, never a silent clamp', () => {
		const r = resolve(plan, edit, { mode: 'take', takes: [{ taskId: 'b', days: 2 }] });
		expect(r.ok).toBe(false);
		expect(r.changes).toEqual([]);
		expect(r.errors.map((e) => e.code)).toEqual(expect.arrayContaining(['not-enough-capacity', 'unassigned']));
	});

	it('taking more than a task can give is an error', () => {
		const r = resolve(plan, edit, { mode: 'take', takes: [{ taskId: 'b', days: 5 }] });
		expect(r.ok).toBe(false);
		expect(r.errors.some((e) => e.code === 'below-minimum')).toBe(true);
	});

	it('honours a user-set minimum length', () => {
		const an = analyse(plan, edit, { minLength: { b: 3 } });
		expect(an.candidates.map((c) => [c.id, c.capacity])).toEqual([['b', 0]]);
		expect(an.options.take.available).toBe(false);
	});

	it('unassigned days are an error', () => {
		const ok: EnginePlan = { tasks: [T('a', '2027-05-01', '2027-05-02'), T('b', '2027-05-02', '2027-05-10')], deps: [dep('a', 'b')] };
		const r = resolve(ok, { type: 'end', taskId: 'a', end: '2027-05-05' }, { mode: 'take', takes: [{ taskId: 'b', days: 1 }] });
		expect(r.ok).toBe(false);
		expect(r.errors[0]).toMatchObject({ code: 'unassigned', days: 2 });
	});

	it('locked, done and milestone tasks cannot give days', () => {
		const p2: EnginePlan = {
			tasks: [T('a', '2027-05-01', '2027-05-02'), T('b', '2027-05-02', '2027-05-10', { durationLocked: true })],
			deps: [dep('a', 'b')]
		};
		const r = resolve(p2, { type: 'end', taskId: 'a', end: '2027-05-03' }, { mode: 'take', takes: [{ taskId: 'b', days: 1 }] });
		expect(r.ok).toBe(false);
		expect(r.errors.some((e) => e.code === 'not-a-candidate')).toBe(true);
	});
});

describe('cycles', () => {
	const deps = [dep('a', 'b'), dep('b', 'c')];
	it('are rejected when they are created', () => {
		expect(wouldCreateCycle(deps, 'c', 'a')).toBe(true);
		expect(wouldCreateCycle(deps, 'a', 'a')).toBe(true);
		expect(wouldCreateCycle(deps, 'a', 'c')).toBe(false);
	});
	it('are found in an existing graph and block resolving', () => {
		const cyc = [...deps, dep('c', 'a')];
		expect(findCycle(cyc)).toEqual(['a', 'b', 'c', 'a']);
		const plan: EnginePlan = { tasks: [T('a', '2027-01-01', '2027-01-02'), T('b', '2027-01-03', '2027-01-04'), T('c', '2027-01-05', '2027-01-06')], deps: cyc };
		expect(resolve(plan, { type: 'move', taskId: 'a', start: '2027-01-02' }, { mode: 'shift' }).errors[0].code).toBe('cycle');
	});
});

describe('the anchor', () => {
	const plan: EnginePlan = {
		anchorTaskId: 'paper',
		tasks: [
			T('cfp', '2026-12-23', '2026-12-23'),
			M('abstract', '2027-03-08', { pinned: true }),
			M('paper', '2027-03-15', { pinned: true }),
			T('review', '2027-03-16', '2027-04-06'),
			M('notif', '2027-07-04', { pinned: true }),
			T('unsched', null, null)
		],
		deps: [dep('paper', 'review')]
	};
	const edit = { type: 'move', taskId: 'paper', start: '2027-03-22' } as const;
	it('offers shifting the whole plan and lists the pinned milestones', () => {
		const an = analyse(plan, edit);
		expect(an.isAnchor).toBe(true);
		expect(an.reason).toBe('anchor');
		expect(an.options.shiftAll).toEqual({ available: true, pinned: ['abstract', 'notif'] });
	});
	it('keeps pinned milestones unless asked to move them', () => {
		const r = resolve(plan, edit, { mode: 'shiftAll', movePinned: ['notif'] });
		expect(dates(plan, r.changes)).toEqual({
			cfp: '2026-12-30..2026-12-30',
			abstract: '2027-03-08..2027-03-08',
			paper: '2027-03-22..2027-03-22',
			review: '2027-03-23..2027-04-13',
			notif: '2027-07-11..2027-07-11',
			unsched: 'null..null'
		});
	});
});

describe('undo', () => {
	it('restores exactly the previous state', () => {
		const plan: EnginePlan = {
			tasks: [T('a', '2027-03-01', '2027-03-05'), T('b', '2027-03-05', '2027-03-09'), M('P', '2027-03-12', { pinned: true }), T('c', null, null)],
			deps: [dep('a', 'b'), dep('b', 'P')]
		};
		const r = resolve(plan, { type: 'end', taskId: 'a', end: '2027-03-08' }, { mode: 'shift', takes: [{ taskId: 'b', days: 1 }] });
		expect(r.ok).toBe(true);
		const after = applyChanges(plan.tasks, r.changes);
		expect(after).not.toEqual(plan.tasks);
		expect(applyChanges(after, invert(r.changes))).toEqual(plan.tasks);
	});
	it('restores unscheduled items', () => {
		const plan: EnginePlan = { tasks: [T('buf', null, null, { kind: 'buffer' })], deps: [] };
		const r = resolve(plan, { type: 'set', taskId: 'buf', start: '2027-06-01', end: '2027-06-03' }, { mode: 'only' });
		expect(applyChanges(applyChanges(plan.tasks, r.changes), invert(r.changes))).toEqual(plan.tasks);
	});
});
