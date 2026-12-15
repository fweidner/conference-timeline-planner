<script lang="ts">
	import { resolve } from '$app/paths';
	import { tick } from 'svelte';
	import { page } from '$app/state';
	import { plan } from '#lib/client/plan.svelte.ts';
	import { canEdit } from '#lib/client/access.ts';
	import { spanDays } from '#lib/core/dates.ts';
	import { fmtDate } from '#lib/core/format.ts';
	import { WORKLOAD_LABEL, WORKLOADS, type Task, type Workload } from '#lib/core/types.ts';
	import Icon from '#lib/ui/Icon.svelte';
	import RolePicker from '#lib/ui/RolePicker.svelte';
	import EmptyPlan from '#lib/ui/EmptyPlan.svelte';
	import { toasts } from '#lib/client/toast.svelte.ts';
	import Drawer from '#lib/ui/Drawer.svelte';
	import { view } from '#lib/gantt/view.svelte.ts';
	import PhaseMenu from '#lib/gantt/PhaseMenu.svelte';
	import { dateField } from '#lib/ui/dateField.ts';
	import { droppedByMilestone, milestonePatch, milestoneSummary } from '#lib/core/milestone.ts';
	import type { Phase } from '#lib/core/types.ts';

	let { data } = $props();
	$effect.pre(() => {
		plan.init(data.planData, data.undo);
	});

	/** A read-only account gets the values as text instead of fields. */
	const editable = $derived(canEdit());
	const KIND: Record<Task['kind'], string> = { task: 'Task', milestone: 'Milestone', buffer: 'Buffer' };

	/** Text filter. Items you add or change stay listed until you next type in it. */
	let filter = $state('');
	let confirmDelete = $state<string | null>(null);
	let adding = $state<Record<number, string>>({});

	const groups = $derived.by(() => {
		const d = plan.data;
		if (!d) return [];
		const q = filter.trim().toLowerCase();
		return d.phases
			.map((p) => {
				const items = d.tasks
					.filter((t) => t.phaseId === p.id && (!q || t.title.toLowerCase().includes(q) || t.id.startsWith(q) || t.roles.some((r) => r.toLowerCase().startsWith(q)) || plan.mine.includes(t.id)))
					.sort((a, b) => (a.start ?? '9999').localeCompare(b.start ?? '9999') || a.sort - b.sort);
				return { phase: p, items, done: items.filter((t) => t.done).length };
			})
			// under a filter, phases with nothing to show are left out (a phase just added stays until the filter changes)
			.filter((g) => !q || g.items.length > 0 || view.addedPhases.includes(g.phase.id) || renamingPhase === g.phase.id);
	});
	const total = $derived(plan.tasks.length);
	const filtering = $derived(filter.trim() !== '');
	const shown = $derived(groups.reduce((n, g) => n + g.items.length, 0));

	// ----- phases (admins): the same actions as on the timeline -----
	const managePhases = $derived(!!page.data.user?.isAdmin);
	const phaseIds = $derived(plan.data?.phases.map((p) => p.id) ?? []);
	let renamingPhase = $state<number | null>(null);
	async function renamePhase(id: number) {
		if (!managePhases) return;
		renamingPhase = id;
		await tick();
		const box = document.querySelector<HTMLInputElement>(`#tphase-${id} input.rename`);
		box?.scrollIntoView({ block: 'center' });
		box?.focus();
		box?.select();
	}
	/** The name of the phase that already has the name being typed (names are unique); null when it is free. */
	let phaseClash = $state<string | null>(null);
	/** Enter with a taken name keeps the box open (its message says why); leaving the box then keeps the old name. */
	async function savePhaseName(p: Phase, v: string, enter = false) {
		if (renamingPhase !== p.id) return; // Enter already saved; the blur that follows must not save again
		const clash = plan.phaseNamed(v, p.id);
		if (clash && enter) {
			phaseClash = clash.name;
			return;
		}
		renamingPhase = null;
		phaseClash = null;
		if (clash) return toasts.show(`The name stays “${p.name}”: there is already a phase called “${clash.name}”.`, 'err');
		const name = v.trim();
		if (name && name !== p.name) await plan.updatePhase(p.id, { name });
	}
	async function newPhase() {
		const id = await plan.addPhase(plan.freePhaseName('New phase'));
		if (id === null) return;
		view.addedPhases = [...view.addedPhases, id];
		renamePhase(id);
	}

	/** A new, complete date from a date cell (see dateField: emptying a cell never unschedules). */
	function setDate(id: string, field: 'start' | 'end', v: string) {
		const t = plan.task(id);
		if (!t) return;
		if (!t.start) return plan.reschedule({ type: 'set', taskId: id, start: v, end: v });
		return plan.reschedule(field === 'start' ? { type: 'start', taskId: id, start: v } : { type: 'end', taskId: id, end: v });
	}
	const dateOpts = (id: string, field: 'start' | 'end') => ({
		value: () => plan.task(id)?.[field] ?? '',
		commit: (v: string) => setDate(id, field, v),
		cleared: 'The date stays. To remove it, open the item (›) and use Unschedule.'
	});

	async function add(phaseId: number) {
		const title = (adding[phaseId] ?? '').trim();
		if (!title) return;
		await plan.create({ title, phaseId });
		adding = { ...adding, [phaseId]: '' };
	}
	// Task → Milestone drops the roles, workload and message (a milestone is a date, not work): it asks first and says what goes.
	/** The item whose change to a milestone waits for a yes; null when none. */
	let confirmMilestone = $state<string | null>(null);
	const kindBox = (id: string) => document.getElementById(`kind-${id}`) as HTMLSelectElement | null;
	async function setKind(t: Task, kind: Task['kind'], select: HTMLSelectElement) {
		if (kind === 'milestone' && t.start && t.start !== t.end) {
			select.value = t.kind;
			toasts.show('Make it a single day first: a milestone has one date.', 'err');
			return;
		}
		if (kind === 'milestone' && droppedByMilestone(t)) {
			select.value = t.kind;
			confirmMilestone = t.id;
			await tick();
			document.getElementById(`keepkind-${t.id}`)?.focus();
			return;
		}
		await plan.patch(t.id, kind === 'milestone' ? milestonePatch(t) : { kind, visibility: null }, kind === 'milestone' ? milestoneSummary(t) : undefined);
	}
	async function makeMilestone(t: Task) {
		confirmMilestone = null;
		await plan.patch(t.id, milestonePatch(t), milestoneSummary(t)); // undo brings them back
		kindBox(t.id)?.focus();
	}
	async function keepKind(t: Task) {
		confirmMilestone = null;
		await tick();
		kindBox(t.id)?.focus();
	}
	const len = (t: Task) => (t.start && t.end ? spanDays(t.start, t.end) : null);
	/** An open drawer follows a click on a row, except on buttons and checkboxes: those act on the row without opening it. */
	function rowClick(e: MouseEvent, id: string) {
		if (!(e.target as HTMLElement).closest('button, label, input[type="checkbox"]')) view.follow(id);
	}
</script>

<svelte:head><title>Tasks · {plan.data?.plan.name ?? 'Timeline planner'}</title></svelte:head>

{#if !plan.data}
	<EmptyPlan />
{:else}
	<div class="toolbar no-print">
		<h1>Tasks</h1>
		<span class="muted num" aria-live="polite">{filtering ? `${shown} of ${total} items` : `${total} items`}</span>
		<span class="spacer"></span>
		<label class="search"><Icon name="search" /><input class="input sm" placeholder="Filter by title, id (t04…) or role" bind:value={filter} oninput={() => { plan.mine = []; view.addedPhases = []; }} aria-label="Filter tasks" /></label>
		{#if managePhases}<button class="btn" onclick={newPhase} title="Add a phase (before Hand-offs). Rename, recolour, reorder or delete a phase from the ⋯ on its header."><Icon name="plus" /> Phase</button>{/if}
		{#if editable}
			<a class="btn ghost" href={resolve('/import')}><Icon name="up" /> Import</a>
			<button class="btn" onclick={() => plan.undo()} disabled={!plan.undoLabel} title="Undo your last change (Ctrl+Z)"><Icon name="undo" /> Undo</button>
		{/if}
	</div>
	<div class="wrap">
		<table class="t tasks" aria-label="All tasks">
			<thead>
				<tr>
					<th class="c-done"><span class="sr-only">Done</span></th>
					<th>Title</th>
					<th>Roles</th>
					<th>Kind</th>
					<th>Start</th>
					<th>End</th>
					<th class="r">Days</th>
					<th>Workload</th>
					<th>Flags</th>
					<th><span class="sr-only">Actions</span></th>
				</tr>
			</thead>
			{#each groups as g (g.phase.id)}
				<tbody style="--pc:var(--p{g.phase.color});--ps:var(--p{g.phase.color}s)">
					<tr class="ph">
						<th colspan="10" scope="rowgroup" id="tphase-{g.phase.id}"><div class="phh">
							<span class="sw"></span>
							{#if renamingPhase === g.phase.id}
								<span class="namebox">
									<input class="cell rename" value={g.phase.name} maxlength="80" aria-label="Phase name" aria-invalid={!!phaseClash} aria-describedby={phaseClash ? 'tphase-clash' : undefined}
										oninput={(e) => (phaseClash = plan.phaseNamed(e.currentTarget.value, g.phase.id)?.name ?? null)}
										onkeydown={(e) => { if (e.key === 'Enter') savePhaseName(g.phase, e.currentTarget.value, true); if (e.key === 'Escape') { renamingPhase = null; phaseClash = null; } }}
										onblur={(e) => savePhaseName(g.phase, e.currentTarget.value)} />
									{#if phaseClash}<span class="inline-err" id="tphase-clash" role="alert">There is already a phase called “{phaseClash}”.</span>{/if}
								</span>
							{:else if managePhases && !g.phase.isHandoff}
								<!-- svelte-ignore a11y_no_static_element_interactions (keyboard: Rename in the phase menu) -->
								<span ondblclick={() => renamePhase(g.phase.id)} title="{g.phase.name} · double-click to rename">{g.phase.name}</span>
							{:else}
								<span>{g.phase.name}</span>
							{/if}
							<span class="prog num">{g.done} / {g.items.length}</span>
							{#if managePhases}<span class="pm no-print"><PhaseMenu phase={g.phase} shown={phaseIds} onrename={() => renamePhase(g.phase.id)} /></span>{/if}
						</div></th>
					</tr>
					{#each g.items as t (t.id)}
						<tr class:done={t.done} class:ms={t.kind === 'milestone'} data-task={t.id} onclick={(e) => rowClick(e, t.id)}>
							<td class="c-done"><input type="checkbox" checked={t.done} disabled={!editable} aria-label="Done: {t.title}" onchange={(e) => plan.patch(t.id, { done: e.currentTarget.checked })} /></td>
							<td><div class="c-title">
								{#if editable}
									<input class="cell title" value={t.title} aria-label="Title" onchange={(e) => e.currentTarget.value.trim() && plan.patch(t.id, { title: e.currentTarget.value.trim() })} />
								{:else}<span class="title ro">{t.title}</span>{/if}
								{#if t.reviewFlags.length}
									<span class="badge-review" title={t.reviewFlags.join('\n')}>review
										{#if editable}<button class="dismiss" aria-label="Dismiss review flag" onclick={() => plan.patch(t.id, { reviewFlags: [] }, `Dismissed review flag on “${t.title}”`)}>×</button>{/if}
									</span>
								{/if}
								{#if t.handoff}<span class="tag" title={t.handoff.what}>{t.handoff.direction === 'out' ? '→' : '←'} {t.handoff.counterpart}</span>{/if}
								<span class="id mono">{t.id}</span>
								<button class="btn sm ghost open" aria-label="Open details of {t.title}" onclick={() => (view.drawerId = t.id)}><Icon name="chevr" /></button>
							</div></td>
							<td>{#if t.kind !== 'milestone'}<RolePicker value={t.roles} disabled={!editable} onchange={(roles) => plan.patch(t.id, { roles })} />{:else}<span class="muted na" title="Milestones have no roles">—</span>{/if}</td>
							<td>
								{#if !editable}{KIND[t.kind]}{:else}<select class="cell" value={t.kind} aria-label="Kind" id="kind-{t.id}" onchange={(e) => setKind(t, e.currentTarget.value as Task['kind'], e.currentTarget)}>
									<option value="task">Task</option>
									<option value="milestone">Milestone</option>
									<option value="buffer">Buffer</option>
								</select>{/if}
							</td>
							<td>{#if editable}<input class="cell date num" type="date" value={t.start ?? ''} aria-label="Start" use:dateField={dateOpts(t.id, 'start')} />{:else}<span class="num ro">{fmtDate(t.start, { year: true })}</span>{/if}</td>
							<td>
								{#if t.kind === 'milestone'}{:else if editable}
									<input class="cell date num" type="date" value={t.end ?? ''} aria-label="End" use:dateField={dateOpts(t.id, 'end')} />
								{:else}<span class="num ro">{fmtDate(t.end, { year: true })}</span>{/if}
							</td>
							<td class="r num muted">{t.kind === 'milestone' ? '◆' : (len(t) ?? '—')}</td>
							<td>
								{#if t.kind === 'milestone'}<span class="muted na" title="Milestones carry no workload">—</span>{:else if !editable}{WORKLOAD_LABEL[t.workload]}{:else}
								<select class="cell" value={t.workload} aria-label="Workload" onchange={(e) => plan.patch(t.id, { workload: Number(e.currentTarget.value) as Workload })}>
									{#each WORKLOADS as w (w)}<option value={w}>{WORKLOAD_LABEL[w]}</option>{/each}
								</select>{/if}
							</td>
							<td><div class="flags">
								{#if t.kind === 'milestone'}
									<label title="Public, author-facing deadline"><input type="checkbox" checked={t.visibility === 'public'} disabled={!editable} onchange={(e) => plan.patch(t.id, { visibility: e.currentTarget.checked ? 'public' : 'internal' })} /> Public</label>
									<label title="Anywhere on Earth (23:59 UTC−12)"><input type="checkbox" checked={t.aoe} disabled={!editable} onchange={(e) => plan.patch(t.id, { aoe: e.currentTarget.checked })} /> AoE</label>
									<label title="Fixed date: never moved by a cascade"><input type="checkbox" checked={t.pinned} disabled={!editable} onchange={(e) => plan.patch(t.id, { pinned: e.currentTarget.checked })} /> Pinned</label>
								{:else}
									<label title="Duration locked: moving the start moves the end"><input type="checkbox" checked={t.durationLocked} disabled={!editable} onchange={(e) => plan.patch(t.id, { durationLocked: e.currentTarget.checked })} /> Locked</label>
								{/if}
							</div></td>
							<td class="r">
								{#if !editable}{:else if confirmDelete === t.id}
									<button class="btn sm danger" onclick={() => { plan.remove(t.id); confirmDelete = null; }}>Delete</button>
								{:else}
									<button class="btn sm ghost" aria-label="Delete {t.title}" onclick={() => (confirmDelete = t.id)}><Icon name="trash" /></button>
								{/if}
							</td>
						</tr>
						{#if editable && confirmMilestone === t.id && t.kind !== 'milestone'}
							<tr class="confirm-row">
								<td></td>
								<td colspan="9">
									<div class="confirm" role="group" aria-label="Make {t.title} a milestone?">
										<span>A milestone is a date, not work: making “{t.title}” a milestone removes {droppedByMilestone(t) ?? 'nothing'}. Undo reverses it.</span>
										<button class="btn sm danger" onclick={() => makeMilestone(t)}>Make it a milestone</button>
										<button class="btn sm ghost" id="keepkind-{t.id}" onclick={() => keepKind(t)}>Keep it a {t.kind}</button>
									</div>
								</td>
							</tr>
						{/if}
					{/each}
					{#if editable}<tr class="add no-print">
						<td></td>
						<td colspan="9">
							<form onsubmit={(e) => { e.preventDefault(); add(g.phase.id); }}>
								<Icon name="plus" />
								<input class="cell" placeholder="Add an item to {g.phase.name}…" bind:value={adding[g.phase.id]} aria-label="New item in {g.phase.name}" />
							</form>
						</td>
					</tr>{/if}
				</tbody>
			{/each}
		</table>
		{#if filtering && shown === 0}
			<div class="empty" role="status">
				<p>No item matches “{filter.trim()}”.</p>
				<button class="btn sm" onclick={() => { filter = ''; plan.mine = []; view.addedPhases = []; }}>Clear the filter</button>
			</div>
		{/if}
	</div>
	{#if view.drawerId}<div class="drawerwrap"><Drawer id={view.drawerId} /></div>{/if}
{/if}

<style>
	.drawerwrap {
		position: fixed;
		right: 0;
		top: 48px;
		bottom: 0;
		display: flex;
		z-index: 20;
	}
	.ro {
		white-space: nowrap;
	}
	.title.ro {
		flex: 1;
		white-space: normal;
	}
	.open {
		opacity: 0.6;
	}
	.toolbar {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 14px 24px;
		border-bottom: 1px solid var(--line);
		position: sticky;
		top: 48px;
		background: var(--bg);
		z-index: 5;
	}
	.toolbar h1 {
		font-size: 17px;
		margin: 0;
		font-weight: 640;
	}
	.search {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--ink-3);
	}
	.search input {
		width: 240px;
		max-width: 100%;
	}
	@media (max-width: 767px) {
		.toolbar {
			flex-wrap: wrap;
			padding: 10px 12px;
		}
		.search {
			flex: 1 1 100%;
		}
		.search input {
			width: 100%;
		}
		.wrap {
			padding: 0 12px 48px;
		}
	}
	.wrap {
		padding: 0 24px 64px;
		position: relative; /* contains absolutely placed bits (screen-reader labels), so they scroll with the table, not the page */
	}
	/* narrower windows scroll the table inside its own box, never the whole page (the top bar stays in view) */
	@media (max-width: 1500px) {
		.wrap {
			overflow-x: auto;
		}
		.wrap .tasks thead th {
			position: static; /* a sticky header would stick inside the table box, not under the top bar (.wrap: beats the rule below) */
		}
	}
	.tasks {
		min-width: 1100px;
	}
	.tasks thead th {
		position: sticky;
		top: 103px;
		background: var(--bg);
		z-index: 3;
	}
	.r {
		text-align: right;
	}
	.na {
		padding: 0 8px;
	}
	.tasks :global(.rbtn) {
		flex-wrap: nowrap;
	}
	.ph th {
		background: var(--surface);
		font-weight: 600;
		color: var(--ink);
		font-size: 12.5px;
		padding: 9px 10px;
		border-top: 1px solid var(--line);
	}
	.phh {
		display: flex;
		align-items: center;
		min-height: 22px;
	}
	.phh .namebox {
		flex: none;
	}
	.phh .rename {
		font-weight: 600;
		width: 320px;
	}
	.phh .rename[aria-invalid='true'] {
		border-color: var(--err);
	}
	.pm {
		margin-left: 6px;
	}
	.ph .sw {
		display: inline-block;
		width: 10px;
		height: 10px;
		border-radius: 3px;
		background: var(--ps);
		margin-right: 8px;
		vertical-align: -1px;
	}
	.prog {
		color: var(--ink-3);
		font-weight: 450;
		margin-left: 8px;
		font-size: 11px;
	}
	td {
		padding: 3px 6px !important;
	}
	.c-done {
		width: 30px;
		text-align: center;
	}
	.c-title {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 270px;
	}
	.cell {
		border: 1px solid transparent;
		background: transparent;
		border-radius: 5px;
		padding: 3px 6px;
		font-size: 12.5px;
		min-height: 26px;
		transition: border-color 0.15s ease, background 0.15s ease;
	}
	.cell:hover {
		border-color: var(--line-2);
	}
	.cell:focus {
		outline: none;
		border-color: var(--focus);
		background: var(--bg);
	}
	.title {
		flex: 1;
		min-width: 0;
	}
	tr.ms .title {
		font-weight: 560;
	}
	tr.done .title {
		color: var(--ink-3);
		text-decoration: line-through;
		text-decoration-color: var(--line-2);
	}
	.date {
		width: 124px;
	}
	.id {
		color: var(--ink-3);
		font-size: 10.5px;
	}
	.flags {
		display: flex;
		gap: 10px;
		font-size: 12px;
		color: var(--ink-2);
		white-space: nowrap;
	}
	.flags label {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		cursor: pointer;
	}
	.badge-review {
		display: inline-flex;
		align-items: center;
		gap: 2px;
	}
	.dismiss {
		border: 0;
		background: none;
		color: inherit;
		padding: 0 2px;
		cursor: pointer;
		font-size: 12px;
		line-height: 1;
	}
	tr.confirm-row td {
		padding: 2px 6px 8px !important;
	}
	/* narrow enough that its buttons stay in view on a laptop screen */
	.confirm {
		max-width: 860px;
		display: flex;
		align-items: center;
		gap: 10px;
		border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent);
		background: color-mix(in srgb, var(--warn) 7%, transparent);
		border-radius: 6px;
		padding: 6px 10px;
		font-size: 12.5px;
		color: var(--ink-2);
	}
	.confirm span {
		flex: 1;
	}
	.empty {
		padding: 28px 8px;
		text-align: center;
		color: var(--ink-3);
	}
	.empty p {
		margin: 0 0 10px;
	}
	tr.add td {
		border-bottom: 0;
	}
	tr.add form {
		display: flex;
		align-items: center;
		gap: 4px;
		color: var(--ink-3);
	}
	tr.add .cell {
		flex: 1;
	}
</style>
