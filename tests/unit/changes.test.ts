import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { freshDb } from './helpers.ts';
import { checkSeed, seedPlan, type HolidayFile, type SeedFile } from '../../src/lib/server/seed.ts';
import { createUser } from '../../src/lib/server/users.ts';
import { ChangeError, commit, itemTitle, listLog, undoLast, VersionConflict, type NewTask } from '../../src/lib/server/changes.ts';
import { getTask, loadPlanData, nextTaskId } from '../../src/lib/server/plan.ts';
import { db } from '../../src/lib/server/db.ts';
import { applyReschedule } from '../../src/lib/server/reschedule.ts';
import { deleteUser } from '../../src/lib/server/users.ts';
import type { Task } from '../../src/lib/core/types.ts';

const seed = JSON.parse(readFileSync('seed/ismar2027.json', 'utf8')) as SeedFile;
const holidays = JSON.parse(readFileSync('seed/holidays.json', 'utf8')) as HolidayFile;

/** User-visible state: everything except version bookkeeping. */
const visible = (tasks: Task[]) => tasks.map(({ version: _v, updatedAt: _a, updatedBy: _b, ...t }) => t);
const versions = () => Object.fromEntries(loadPlanData()!.tasks.map((t) => [t.id, t.version]));

let alice: number;
let bob: number;
beforeEach(async () => {
	freshDb();
	seedPlan(seed, holidays);
	alice = await createUser({ username: 'alice', password: 'longenough1' });
	bob = await createUser({ username: 'bob', password: 'longenough1', isAdmin: true });
});

describe('the seed', () => {
	it('is consistent: dates, offsets, roles, references, no cycles and no broken dependencies', () => {
		expect(checkSeed(seed)).toEqual([]);
	});
	it('loads every item, dependency and holiday', () => {
		const d = loadPlanData()!;
		expect(d.tasks).toHaveLength(65);
		expect(d.deps).toHaveLength(57);
		expect(d.holidays).toHaveLength(13);
		expect(d.plan.anchorTaskId).toBe('t034');
		expect(d.tasks.filter((t) => t.pinned)).toHaveLength(5);
		expect(d.tasks.filter((t) => !t.start).map((t) => t.id).sort()).toEqual(['b001', 'h004', 't086']);
		expect(d.phases.at(-1)).toMatchObject({ name: 'Hand-Off', isHandoff: true });
	});
});

describe('version checks', () => {
	it('a stale save is rejected and nothing is written', () => {
		const t = getTask('h001')!;
		commit(alice, 'edit', 'a', [{ op: 'update', id: 'h001', patch: { title: 'Alice' }, version: t.version }]);
		expect(() => commit(bob, 'edit', 'b', [{ op: 'update', id: 'h001', patch: { title: 'Bob' }, version: t.version }])).toThrow(VersionConflict);
		expect(getTask('h001')!.title).toBe('Alice');
	});
	it('the conflict says who changed it', () => {
		const t = getTask('h001')!;
		commit(alice, 'edit', 'a', [{ op: 'update', id: 'h001', patch: { done: true }, version: t.version }]);
		try {
			commit(bob, 'edit', 'b', [{ op: 'update', id: 'h001', patch: { done: false }, version: t.version }]);
		} catch (e) {
			expect((e as VersionConflict).stale[0]).toMatchObject({ id: 'h001', by: 'alice' });
		}
	});
	it('rejects invalid values', () => {
		expect(() => commit(alice, 'edit', 'x', [{ op: 'update', id: 'h001', patch: { workload: 'extreme' as never } }])).toThrow(ChangeError);
		expect(() => commit(alice, 'edit', 'x', [{ op: 'update', id: 'h001', patch: { workload: 6 as never } }])).toThrow(ChangeError);
		expect(() => commit(alice, 'edit', 'x', [{ op: 'update', id: 'h001', patch: { title: '  ' } }])).toThrow(ChangeError);
	});
});

describe('dependencies', () => {
	it('rejects cycles when they are created', () => {
		// t002 (Release CfP) depends on t004; t004 → t002 → … adding t002 → t004 closes a cycle
		expect(() => commit(alice, 'deps', 'x', [{ op: 'addDep', from: 't002', to: 'h001' }])).toThrow(/cycle/);
	});
});

describe('rescheduling and undo', () => {
	it('a shift is one log entry and one undo step, and undo restores exactly the previous state', () => {
		const before = visible(loadPlanData()!.tasks);
		// move "Release CfP" 3 days later and shift everything after it
		const out = applyReschedule(alice, {
			edit: { type: 'move', taskId: 't002', start: '2026-12-26' },
			resolution: { mode: 'shift' },
			versions: versions()
		});
		expect(out.status).toBe('applied');
		const moved = out.status === 'applied' ? out.tasks.length : 0;
		expect(moved).toBeGreaterThan(1);
		const log = listLog({ limit: 5 });
		expect(log[0]).toMatchObject({ kind: 'reschedule', user: 'alice' });
		expect(log[0].entries.length).toBe(moved * 2); // start + end per task
		expect(visible(loadPlanData()!.tasks)).not.toEqual(before);

		undoLast(alice);
		expect(visible(loadPlanData()!.tasks)).toEqual(before);
		expect(listLog({ limit: 1 })[0]).toMatchObject({ kind: 'undo', undoOf: log[0].id });
	});

	it('undo applies to my last action, not to someone else’s', () => {
		commit(alice, 'edit', 'alice edits', [{ op: 'update', id: 'h001', patch: { title: 'A' } }]);
		commit(bob, 'edit', 'bob edits', [{ op: 'update', id: 't005', patch: { title: 'B' } }]);
		const r = undoLast(alice);
		expect(r.summary).toBe('alice edits');
		expect(getTask('h001')!.title).toBe('Public deadline list to web chairs for the CfP page');
		expect(getTask('t005')!.title).toBe('B');
	});

	it('refuses to undo over someone else’s later change', () => {
		commit(alice, 'edit', 'alice edits', [{ op: 'update', id: 'h001', patch: { title: 'A' } }]);
		commit(bob, 'edit', 'bob edits', [{ op: 'update', id: 'h001', patch: { title: 'B' } }]);
		expect(() => undoLast(alice)).toThrow(/changed since by bob/);
		expect(getTask('h001')!.title).toBe('B');
	});

	it('undoes a delete, including its dependencies', () => {
		const before = loadPlanData()!;
		commit(alice, 'delete', 'del', [{ op: 'delete', id: 't002' }]);
		expect(getTask('t002')).toBeNull();
		undoLast(alice);
		const after = loadPlanData()!;
		expect(visible(after.tasks)).toEqual(visible(before.tasks));
		const deps = (d: typeof before) => d.deps.map((x) => `${x.from}>${x.to}:${x.lag}`).sort();
		expect(deps(after)).toEqual(deps(before));
	});

	it('a stale preview is not applied; the fresh analysis comes back instead', () => {
		const v = versions();
		commit(bob, 'edit', 'bob', [{ op: 'update', id: 't003', patch: { done: true } }]); // t003 follows t002
		const out = applyReschedule(alice, {
			edit: { type: 'move', taskId: 't002', start: '2026-12-26' },
			resolution: { mode: 'shift' },
			versions: v
		});
		expect(out.status).toBe('stale');
	});

	it('a deleted account’s entries are attributed to "deleted user"', () => {
		commit(alice, 'edit', 'alice edits', [{ op: 'update', id: 'h001', patch: { title: 'A' } }]);
		deleteUser(alice);
		expect(listLog({ limit: 1 })[0].user).toBe('deleted user');
	});
});

describe('history of one item', () => {
	it('lists only the actions that touch the item, its creation, deletion and dependencies', () => {
		commit(alice, 'edit', 'edit h001', [{ op: 'update', id: 'h001', patch: { title: 'A' } }]);
		commit(alice, 'edit', 'edit t005', [{ op: 'update', id: 't005', patch: { title: 'B' } }]);
		commit(alice, 'deps', 'link', [{ op: 'addDep', from: 't005', to: 't086' }]);
		commit(alice, 'delete', 'delete t086', [{ op: 'delete', id: 't086' }]);
		expect(listLog({ taskId: 't005' }).map((a) => a.summary)).toEqual(['delete t086', 'link', 'edit t005']);
		expect(listLog({ taskId: 't086' }).map((a) => a.summary)).toEqual(['delete t086', 'link']);
		expect(listLog({ taskId: 'h001' }).map((a) => a.summary)).toEqual(['edit h001']);
		expect(listLog({ taskId: 'nope' })).toEqual([]);
	});
	it('names a deleted item by the title the log recorded', () => {
		const title = getTask('t086')!.title;
		commit(alice, 'delete', 'del', [{ op: 'delete', id: 't086' }]);
		expect(itemTitle('t086')).toBe(title);
		expect(itemTitle('h001')).toBe(getTask('h001')!.title);
		expect(itemTitle('nope')).toBeNull();
	});
});

describe('task ids', () => {
	const task = (id: string): NewTask => ({ ...strip(getTask('t005')!), id, title: `Item ${id}` });
	const strip = ({ version: _v, updatedAt: _a, updatedBy: _b, ...t }: Task): NewTask => t;

	it('are never reused after a delete', () => {
		const a = nextTaskId();
		commit(alice, 'create', 'add', [{ op: 'create', task: task(a) }]);
		commit(alice, 'delete', 'del', [{ op: 'delete', id: a }]);
		const b = nextTaskId();
		expect(b).not.toBe(a);
		expect(Number(b.slice(1))).toBe(Number(a.slice(1)) + 1);
	});
	it('are not reused after deleting the highest seeded id', () => {
		commit(alice, 'delete', 'del', [{ op: 'delete', id: 't086' }]);
		expect(nextTaskId()).toBe('t087');
	});
	it('undoing a delete after a new item was added brings the old item back under its own id', () => {
		const a = nextTaskId();
		commit(alice, 'create', 'add a', [{ op: 'create', task: task(a) }]);
		commit(alice, 'delete', 'del a', [{ op: 'delete', id: a }]);
		const b = nextTaskId();
		commit(bob, 'create', 'add b', [{ op: 'create', task: task(b) }]);
		undoLast(alice);
		expect(getTask(a)!.title).toBe(`Item ${a}`);
		expect(getTask(b)!.title).toBe(`Item ${b}`);
		expect(listLog({ taskId: b }).map((x) => x.summary)).toEqual(['add b']);
	});
	it('the migration starts the counter from the ids the log still mentions', () => {
		const a = nextTaskId();
		commit(alice, 'create', 'add', [{ op: 'create', task: task(a) }]);
		commit(alice, 'delete', 'del', [{ op: 'delete', id: a }]);
		// as on a database from before the counter: re-run the migration's update with the counter at 0
		db().prepare('UPDATE plans SET task_seq = 0').run();
		db().exec(readFileSync('migrations/008_task_seq.sql', 'utf8').split('\n').filter((l) => !l.startsWith('ALTER')).join('\n'));
		expect(nextTaskId()).not.toBe(a);
	});
});

describe('the seed follows the review cycle', () => {
	const order = (ids: string[]) => {
		const d = loadPlanData()!;
		const at = (id: string) => d.tasks.find((t) => t.id === id)!;
		for (let i = 1; i < ids.length; i++) expect(at(ids[i - 1]).end! <= at(ids[i]).start!, `${ids[i - 1]} before ${ids[i]}`).toBe(true);
	};
	it('has a phase for each stage, in order', () => {
		expect(loadPlanData()!.phases.map((p) => p.name)).toEqual([
			'Prepare', 'Call for Papers', 'Submission', 'Desk Reject', 'Early Reject', 'Review', 'Rebuttal', 'Discussion', 'PC Meeting and Decisions', 'Camera-Ready', 'Hand-Off'
		]);
	});
	it('runs the stages in the agreed order, each check confirmed by the PC', () => {
		order(['t002', 'n009', 't003']); // CfP drafted, released, circulated in early January
		order(['t037', 't038', 't041']); // desk-reject recommendations, PC confirms, authors notified
		order(['t048', 't049', 't051', 't050']); // early-reject reviewing, consolidation, decision, authors notified
		order(['t058', 't060', 'n010', 't062']); // reviews due, quality check, PC confirms, rebuttal
		order(['n006', 'n010']);
		order(['t063', 't065', 't066', 't068', 'n011', 't073']); // rebuttal, discussion, quality check, PC confirms, meeting
		order(['n008', 'n011']);
		order(['t073', 't076', 'n012', 't078']); // meeting, decision, conditional accepts, TVCG decisions
		const d = loadPlanData()!;
		for (const id of ['n010', 'n011', 'n012', 't038', 't078']) expect(d.tasks.find((t) => t.id === id)!.roles, id).toEqual(['PC']);
		expect(d.tasks.find((t) => t.id === 't073')!.roles.sort()).toEqual(['APC', 'PC']);
	});
});
