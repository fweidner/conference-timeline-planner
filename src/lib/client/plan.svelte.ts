/**
 * The plan as the browser sees it, shared by the table, the Gantt chart and the drawer.
 * Date changes are previewed with the (pure) engine here and applied by the server,
 * which re-runs the engine against the current state.
 */
import { analyse, type Analysis, type Edit, type Resolution, type Violation } from '#lib/core/engine.ts';
import { roleColorMap, type PlanData, type Task, type TaskPatch } from '#lib/core/types.ts';
import { api, ApiError } from './api.ts';
import { toasts } from './toast.svelte.ts';

type CommitResult = { actionId: number; tasks: Task[]; removed: string[] };
export type Stale = { id: string; yours: number; theirs: Task; by: string | null };
export type PendingResolve = { edit: Edit; analysis: Analysis; minLength: Record<string, number>; recomputed?: boolean };
export type PendingMerge = { id: string; mine: TaskPatch; base: Task; theirs: Task; by: string | null };

class PlanStore {
	data = $state<PlanData | null>(null);
	undoLabel = $state<string | null>(null);
	/** Role colours for the chips, from the latest load of the plan or the layout (null until the first one in the browser). */
	roleColors = $state<Record<string, string> | null>(null);
	resolving = $state<PendingResolve | null>(null);
	merging = $state<PendingMerge | null>(null);
	occurrenceEdit = $state<{ taskId: string; occStart: string; days: number } | null>(null);
	/** Task ids this user created or changed since the timeline filters last changed: the timeline keeps showing them, so an edit never makes the item vanish. */
	mine = $state<string[]>([]);
	/** Task ids changed by someone else recently (brief highlight). */
	flash = $state<Record<string, number>>({});
	/** Options for the resolve dialog. */
	alwaysShift = $state(false);
	lastOption = $state<Resolution['mode'] | null>(null);

	init(data: PlanData | null, undo: { summary: string } | null = null): void {
		this.data = data;
		if (data) this.roleColors = roleColorMap(data.roles);
		this.undoLabel = undo?.summary ?? null;
	}

	get tasks(): Task[] {
		return this.data?.tasks ?? [];
	}

	task(id: string): Task | undefined {
		return this.data?.tasks.find((t) => t.id === id);
	}

	phase(id: number) {
		return this.data?.phases.find((p) => p.id === id);
	}

	/** The phase that already has this name (case and spaces at either end ignored), other than `except`. The server refuses such a name too. */
	phaseNamed(name: string, except?: number) {
		const key = name.trim().toLocaleLowerCase();
		return key ? this.data?.phases.find((p) => p.id !== except && p.name.trim().toLocaleLowerCase() === key) : undefined;
	}

	/** A name no phase has yet: "New phase", then "New phase 2", … */
	freePhaseName(base: string): string {
		let n = 1;
		while (this.phaseNamed(n === 1 ? base : `${base} ${n}`)) n++;
		return n === 1 ? base : `${base} ${n}`;
	}

	/** Change-log ids of the changes made in this tab: their live events bring nothing new (see made). */
	private ownActions = new Set<number>();

	/** Whether this tab made that change. Waits for the saves under way: the live event can arrive before the answer to the save. */
	async made(actionId: number): Promise<boolean> {
		await this.writes;
		return this.ownActions.has(actionId);
	}

	/** Takes in the result of a change made in this tab. */
	private merge(res: CommitResult): void {
		if (res.actionId) this.ownActions.add(res.actionId); // 0: nothing changed
		if (!this.data) return;
		this.remember(res.tasks.map((t) => t.id));
		const m = new Map(res.tasks.map((t) => [t.id, t]));
		const known = new Set(this.data.tasks.map((t) => t.id));
		this.data.tasks = [
			...this.data.tasks.filter((t) => !res.removed.includes(t.id)).map((t) => m.get(t.id) ?? t),
			...res.tasks.filter((t) => !known.has(t.id))
		];
	}

	private remember(ids: string[]): void {
		const add = ids.filter((id) => !this.mine.includes(id));
		if (add.length) this.mine = [...this.mine, ...add];
	}

	async reload(): Promise<void> {
		const r = await api<{ data: PlanData; undo: { summary: string } | null }>('GET', '/api/plan');
		this.init(r.data, r.undo);
	}

	/** Reloads after a change made elsewhere, in turn with this tab's saves: an answer from before a save must not replace its result. */
	refresh(): Promise<void> {
		return this.inOrder(() => this.reload());
	}

	/**
	 * This tab's writes go one after another, each with the versions the one before it returned. Sent together, a
	 * quick second edit of an item carried the same version as the first, and the merge dialog then showed your own
	 * change as someone else's ("theirs").
	 */
	private writes: Promise<unknown> = Promise.resolve();
	private inOrder<T>(fn: () => Promise<T>): Promise<T> {
		const run = this.writes.then(fn, fn);
		this.writes = run.catch(() => undefined);
		return run;
	}

	private fail(e: unknown): void {
		toasts.show(e instanceof ApiError ? e.message : 'Could not reach the server. Check your connection.', 'err');
	}

	/** Saves non-date fields. On a version conflict, opens the merge dialog. */
	patch(id: string, patch: TaskPatch, summary?: string): Promise<boolean> {
		return this.inOrder(async () => {
			const t = this.task(id);
			if (!t) return false;
			try {
				const res = await api<CommitResult>('PATCH', `/api/tasks/${id}`, { patch, version: t.version, summary });
				this.merge(res);
				if (res.actionId) this.undoLabel = summary ?? 'edit';
				return true;
			} catch (e) {
				if (e instanceof ApiError && e.body.code === 'version') {
					const s = (e.body.stale as Stale[])[0];
					this.merging = { id, mine: patch, base: t, theirs: s.theirs, by: s.by };
					return false;
				}
				this.fail(e);
				return false;
			}
		});
	}

	create(task: TaskPatch & { title: string; phaseId: number }): Promise<Task | null> {
		return this.inOrder(async () => {
			try {
				const res = await api<CommitResult>('POST', '/api/tasks', { task });
				this.merge(res);
				this.undoLabel = 'create';
				return res.tasks[0] ?? null;
			} catch (e) {
				this.fail(e);
				return null;
			}
		});
	}

	remove(id: string): Promise<void> {
		return this.inOrder(async () => {
			const t = this.task(id);
			if (!t) return;
			try {
				const res = await api<CommitResult>('DELETE', `/api/tasks/${id}?version=${t.version}`);
				this.merge(res);
				if (this.data) this.data.deps = this.data.deps.filter((d) => d.from !== id && d.to !== id);
				this.undoLabel = 'delete';
				toasts.show(`Deleted “${t.title}”`, 'info', { label: 'Undo', run: () => this.undo() });
			} catch (e) {
				this.fail(e);
			}
		});
	}

	// ----- phases (admins) -----

	/** Adds a phase at the end (before Hand-offs). Returns its id. */
	addPhase(name: string): Promise<number | null> {
		return this.inOrder(async () => {
			try {
				const r = await api<{ id: number }>('POST', '/api/phases', { name });
				await this.reload();
				return r.id;
			} catch (e) {
				this.fail(e);
				return null;
			}
		});
	}

	updatePhase(id: number, patch: { name?: string; color?: number; move?: 'up' | 'down'; past?: number }): Promise<boolean> {
		return this.inOrder(async () => {
			try {
				await api('PATCH', `/api/phases/${id}`, patch);
				await this.reload();
				return true;
			} catch (e) {
				this.fail(e);
				return false;
			}
		});
	}

	deletePhase(id: number): Promise<boolean> {
		return this.inOrder(async () => {
			try {
				await api('DELETE', `/api/phases/${id}`);
				await this.reload();
				return true;
			} catch (e) {
				this.fail(e);
				return false;
			}
		});
	}

	/** Adds or removes a dependency, or sets its lag. Dates stay; a dependency this leaves broken is named in a toast, as after a drag. */
	dep(action: 'add' | 'remove' | 'lag', from: string, to: string, lag = 0): Promise<boolean> {
		return this.inOrder(async () => {
			try {
				const r = await api<CommitResult & { conflicts: Violation[] }>('POST', '/api/deps', { action, from, to, lag });
				this.ownActions.add(r.actionId);
				await this.reload();
				if (r.actionId) this.undoLabel = 'deps';
				const v = r.conflicts[0];
				if (v) {
					const title = (id: string) => this.task(id)?.title ?? id;
					toasts.show(
						`${action === 'add' ? 'Linked' : 'Lag saved'} · 1 dependency left broken (see Checks): “${title(v.to)}” starts ${v.days} d before “${title(v.from)}” ends${v.lag ? ` + ${v.lag} d lag` : ''}`,
						'err',
						{ label: 'Undo', run: () => this.undo() }
					);
				}
				return true;
			} catch (e) {
				this.fail(e);
				return false;
			}
		});
	}

	// ----- dates -----

	private enginePlan() {
		const d = this.data!;
		return { tasks: d.tasks, deps: d.deps, anchorTaskId: d.plan.anchorTaskId };
	}

	/** Every date change starts here. Opens the resolve dialog when other tasks are affected. */
	async reschedule(edit: Edit): Promise<void> {
		await this.writes; // preview against the result of earlier saves
		if (!this.data) return;
		const analysis = analyse(this.enginePlan(), edit);
		if (!analysis.ok) {
			toasts.show(analysis.errors.map((e) => e.message).join(' '), 'err');
			return;
		}
		if (!analysis.needsResolution) {
			await this.apply(edit, { mode: 'only' }, {});
			return;
		}
		if (this.alwaysShift && !analysis.isAnchor && analysis.options.shift.overruns.length === 0) {
			await this.apply(edit, { mode: 'shift' }, {});
			return;
		}
		this.resolving = { edit, analysis, minLength: {} };
	}

	reanalyse(minLength: Record<string, number>): void {
		if (!this.resolving) return;
		this.resolving = { ...this.resolving, minLength, analysis: analyse(this.enginePlan(), this.resolving.edit, { minLength }) };
	}

	/** Applies a resolution. If the server's data moved on, re-shows the dialog with a fresh preview. */
	apply(edit: Edit, resolution: Resolution, minLength: Record<string, number>): Promise<boolean> {
		return this.inOrder(async () => {
			const versions = Object.fromEntries(this.tasks.map((t) => [t.id, t.version]));
			try {
				const r = await api<
					| ({ status: 'applied'; conflicts: { from: string; to: string; days: number }[] } & CommitResult)
					| { status: 'stale'; analysis: Analysis; changed: string[] }
				>('POST', '/api/reschedule', { edit, resolution, versions, minLength });
				if (r.status === 'stale') {
					await this.reload();
					this.resolving = { edit, analysis: analyse(this.enginePlan(), edit, { minLength }), minLength, recomputed: true };
					return false;
				}
				this.merge(r);
				this.resolving = null;
				if (resolution.mode !== 'shiftAll' && this.lastOption !== resolution.mode) {
					this.lastOption = resolution.mode;
					// the dialog remembers the last option (it still always asks)
					api('POST', '/api/prefs', { resolveOption: resolution.mode }).catch(() => {});
				}
				if (r.actionId) {
					this.undoLabel = 'reschedule';
					const n = r.tasks.length;
					const msg = edit.type === 'unschedule' ? `Moved “${this.task(edit.taskId)?.title ?? edit.taskId}” to the Unscheduled tray` : n > 1 ? `Moved ${n} items` : 'Dates saved';
					toasts.show(r.conflicts.length ? `${msg} · ${r.conflicts.length} dependency left broken (see Checks)` : msg, r.conflicts.length ? 'err' : 'ok', {
						label: 'Undo',
						run: () => this.undo()
					});
				}
				return true;
			} catch (e) {
				this.fail(e);
				return false;
			}
		});
	}

	moveOccurrence(scope: 'one' | 'following' | 'all'): Promise<void> {
		return this.inOrder(async () => {
			const o = this.occurrenceEdit;
			const t = o && this.task(o.taskId);
			this.occurrenceEdit = null;
			if (!o || !t) return;
			try {
				const r = await api<CommitResult & { conflicts: unknown[] }>('POST', '/api/recurrence', { ...o, scope, version: t.version });
				this.merge(r);
				this.undoLabel = 'reschedule';
				toasts.show(r.conflicts.length ? 'Moved · a dependency is now broken (see Checks)' : 'Moved', r.conflicts.length ? 'err' : 'ok', { label: 'Undo', run: () => this.undo() });
			} catch (e) {
				this.fail(e);
			}
		});
	}

	undo(): Promise<void> {
		return this.inOrder(async () => {
			try {
				const r = await api<CommitResult & { summary: string }>('POST', '/api/undo');
				this.ownActions.add(r.actionId);
				await this.reload();
				this.remember(r.tasks.map((t) => t.id));
				toasts.show(`Undone: ${r.summary}`, 'ok');
			} catch (e) {
				this.fail(e);
			}
		});
	}
}

export const plan = new PlanStore();
