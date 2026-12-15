<script lang="ts">
	import { resolve } from '$app/paths';
	import { plan } from '#lib/client/plan.svelte.ts';
	import { canEdit } from '#lib/client/access.ts';
	import { view } from '#lib/gantt/view.svelte.ts';
	import { spanDays, addDays } from '#lib/core/dates.ts';
	import { countdown } from '#lib/core/format.ts';
	import { renderMarkdown } from '#lib/core/markdown.ts';
	import { WORKLOAD_LABEL, WORKLOADS, type Task, type TaskPatch } from '#lib/core/types.ts';
	import { todayLocal } from '#lib/core/dates.ts';
	import { tick, type Snippet } from 'svelte';
	import { page } from '$app/state';
	import { api, ApiError } from '#lib/client/api.ts';
	import { toasts } from '#lib/client/toast.svelte.ts';
	import Icon from './Icon.svelte';
	import RolePicker from './RolePicker.svelte';
	import TaskPicker from './TaskPicker.svelte';
	import TemplateEditor from './TemplateEditor.svelte';
	import { dateField } from './dateField.ts';
	import { droppedByMilestone, milestonePatch, milestoneSummary } from '#lib/core/milestone.ts';
	import { announcePresence, live } from '#lib/client/live.svelte.ts';

	let { id, extra }: { id: string; extra?: Snippet<[Task]> } = $props();
	const t = $derived(plan.task(id));
	const today = todayLocal();
	const save = (patch: TaskPatch, summary?: string) => plan.patch(id, patch, summary);

	// presence: who else has this task open (memory only on the server)
	$effect(() => {
		const current = id;
		announcePresence(current);
		const beat = setInterval(() => announcePresence(current), 30_000);
		return () => {
			clearInterval(beat);
			announcePresence(null);
		};
	});
	const others = $derived(live.others(id));
	let drawerEl = $state<HTMLElement>();
	/** Sizes a textarea to its text where CSS can't (field-sizing: content keeps it right on every reflow, e.g. when the font loads). */
	const autoSized = typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content');
	const fit = (el: HTMLTextAreaElement) => {
		if (autoSized) return;
		el.style.height = 'auto';
		el.style.height = el.scrollHeight + (el.offsetHeight - el.clientHeight) + 'px'; // plus the borders
	};
	const grow = (el: HTMLTextAreaElement, _text: string) => {
		fit(el);
		return { update: () => fit(el) };
	};
	/** Closing keeps what was typed: the focused field saves first, as it does when you click elsewhere (Escape used to drop it). */
	function close() {
		const a = document.activeElement;
		if (a instanceof HTMLElement && drawerEl?.contains(a)) a.blur();
		view.drawerId = null;
	}

	let confirmDelete = $state(false);
	let notesPreview = $state(false);
	/** A read-only account sees the same fields, switched off; links, the history and Copy keep working. */
	const editable = $derived(canEdit());
	const isAdmin = $derived(!!page.data.user?.isAdmin);
	/** Name of a phase being added from the phase list (admins); null when not adding. */
	let newPhase = $state<string | null>(null);
	/** Phase names are unique (case ignored): the phase that already has the typed name, if any. */
	const newPhaseClash = $derived(newPhase ? (plan.phaseNamed(newPhase)?.name ?? null) : null);
	async function addPhase() {
		const name = newPhase?.trim();
		if (!name || newPhaseClash || !t) return;
		const item = t; // the drawer may show another item by the time the phase exists
		try {
			const r = await api<{ id: number }>('POST', '/api/phases', { name });
			await plan.reload();
			await plan.patch(item.id, { phaseId: r.id }, `Moved “${item.title}” to new phase “${name}”`);
			newPhase = null;
		} catch (e) {
			toasts.show(e instanceof ApiError ? e.message : 'Could not add the phase.', 'err');
		}
	}

	const preds = $derived(plan.data?.deps.filter((d) => d.to === id) ?? []);
	const succs = $derived(plan.data?.deps.filter((d) => d.from === id) ?? []);
	const title = (x: string) => plan.task(x)?.title ?? x;

	/** A new, complete date from a date field (see dateField: emptying a field never unschedules). */
	function setDate(field: 'start' | 'end', v: string) {
		if (!t) return;
		if (!t.start) return plan.reschedule({ type: 'set', taskId: id, start: v, end: v });
		return plan.reschedule(field === 'start' ? { type: 'start', taskId: id, start: v } : { type: 'end', taskId: id, end: v });
	}
	const dateOpts = (field: 'start' | 'end') => ({
		value: () => plan.task(id)?.[field] ?? '',
		commit: (v: string) => setDate(field, v),
		cleared: 'The date stays. To remove it, use Unschedule.'
	});

	// Unschedule is the one way to remove the dates. A pinned or public deadline asks first.
	/** The item whose unschedule waits for a yes; null when none. */
	let confirmUnschedule = $state<string | null>(null);
	let unscheduleBtn = $state<HTMLButtonElement>();
	let keepBtn = $state<HTMLButtonElement>();
	const guarded = (x: Task): string | null =>
		x.pinned || x.visibility === 'public'
			? [x.pinned ? 'pinned' : '', x.visibility === 'public' ? 'public' : ''].filter(Boolean).join(', ') +
				(x.visibility === 'public' ? ' deadline' : x.kind === 'milestone' ? ' milestone' : ' item')
			: null;
	async function askUnschedule() {
		if (!t) return;
		if (!guarded(t)) return unschedule();
		confirmUnschedule = id;
		await tick();
		keepBtn?.focus();
	}
	async function keepDate() {
		confirmUnschedule = null;
		await tick();
		unscheduleBtn?.focus();
	}
	async function unschedule() {
		confirmUnschedule = null;
		await plan.reschedule({ type: 'unschedule', taskId: id });
		await tick();
		document.getElementById('d-start')?.focus();
	}
	function setLength(n: number) {
		if (!t?.start || n < 1) return;
		plan.reschedule({ type: 'end', taskId: id, end: addDays(t.start, n - 1) });
	}
	// Task → Milestone drops the roles, workload and message (a milestone is a date, not work): it asks first and says what goes.
	/** The item whose change to a milestone waits for a yes; null when none. */
	let confirmMilestone = $state<string | null>(null);
	let kindSelect = $state<HTMLSelectElement>();
	let keepKindBtn = $state<HTMLButtonElement>();
	async function setKind(kind: Task['kind'], select: HTMLSelectElement) {
		if (!t) return;
		if (kind === 'milestone' && droppedByMilestone(t)) {
			select.value = t.kind;
			confirmMilestone = id;
			await tick();
			keepKindBtn?.focus();
			return;
		}
		await changeKind(kind, select);
	}
	async function makeMilestone() {
		confirmMilestone = null;
		if (kindSelect) await changeKind('milestone', kindSelect);
		kindSelect?.focus();
	}
	async function keepKind() {
		confirmMilestone = null;
		await tick();
		kindSelect?.focus();
	}
	async function changeKind(kind: Task['kind'], select: HTMLSelectElement) {
		if (!t) return;
		const item = id; // the drawer may show another item once the dates are saved
		if (kind === 'milestone' && t.start && t.start !== t.end) {
			// a milestone has one date: shrink to the start through the engine first, then change the kind
			await plan.reschedule({ type: 'end', taskId: item, end: t.start });
			const now = plan.task(item);
			if (!now || now.start !== now.end) {
				select.value = now?.kind ?? 'task';
				if (!plan.resolving) toasts.show('Make it a single day first: a milestone has one date.', 'err');
				return;
			}
		}
		const cur = plan.task(item);
		if (!cur) return;
		if (kind === 'milestone') {
			// undo brings the roles, workload and message back
			await plan.patch(item, milestonePatch(cur), milestoneSummary(cur));
			return;
		}
		save({ kind, visibility: null, durationLocked: cur.durationLocked });
	}
	const updated = $derived(t ? new Date(t.updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');
	// another item in the open drawer: questions and half-done steps belong to the item before
	// (last in the script: it runs at once, so what it resets must exist)
	$effect.pre(() => {
		void id;
		confirmDelete = false;
		newPhase = null;
		confirmUnschedule = null;
		confirmMilestone = null;
	});
</script>

<!-- Escape closes the drawer, unless it closes something inside it first: a picker, a menu or a popover -->
<svelte:window onkeydown={(e) => e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[aria-haspopup][aria-expanded="true"]') && !plan.resolving && !plan.merging && close()} />

{#if t}
	<aside class="drawer" aria-label="Task details" bind:this={drawerEl}>
		<div class="dh">
			<span class="sw" style="background:var(--p{plan.phase(t.phaseId)?.color ?? 0}s)"></span>
			<span class="muted small">{plan.phase(t.phaseId)?.name} · <span class="mono">{t.id}</span></span>
			<span class="spacer"></span>
			<a class="btn sm ghost" href={resolve(`/log?task=${t.id}`)} title="History of this item"><Icon name="history" /></a>
			<button class="btn sm ghost" aria-label="Close" onclick={close}><Icon name="x" /></button>
		</div>
		{#if others.length}
			<div class="presence" role="status"><span class="dot"></span>{others.map((o) => o.name).join(', ')} {others.length === 1 ? 'is' : 'are'} also viewing this task</div>
		{/if}
		<!-- new fields for each item, so nothing typed for one item can show up in the next -->
		{#key id}
		<div class="body">
			{@render extra?.(t)}
			<fieldset class="fields" disabled={!editable} aria-label={editable ? undefined : 'Details (read-only)'}>
			<!-- a textarea, so a long title wraps at words and the box grows with it; Enter saves instead of adding a line -->
			<textarea class="input title" rows="1" maxlength="300" value={t.title} aria-label="Title" use:grow={t.title}
				onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
				oninput={(e) => fit(e.currentTarget)}
				onchange={(e) => {
					const v = e.currentTarget.value.replace(/\s+/g, ' ').trim();
					if (v) save({ title: v });
					else e.currentTarget.value = t.title; // a title is required: put it back
				}}></textarea>

			{#if t.reviewFlags.length}
				<div class="flag">
					<Icon name="info" />
					<div>
						<b>Review</b>
						{#each t.reviewFlags as f, i (i)}<p>{f}</p>{/each}
						{#if editable}<button class="btn sm" onclick={() => save({ reviewFlags: [] }, `Dismissed review flag on “${t.title}”`)}>Dismiss</button>{/if}
					</div>
				</div>
			{/if}

			<div class="grid2">
				<div class="field">
					<label for="d-kind">Kind</label>
					<select class="input" id="d-kind" value={t.kind} bind:this={kindSelect} onchange={(e) => setKind(e.currentTarget.value as Task['kind'], e.currentTarget)}>
						<option value="task">Task</option><option value="milestone">Milestone</option><option value="buffer">Buffer</option>
					</select>
				</div>
				<div class="field">
					<label for="d-phase">Phase</label>
					{#if newPhase !== null}
						<form class="newphase" onsubmit={(e) => { e.preventDefault(); addPhase(); }}>
							<!-- svelte-ignore a11y_autofocus -->
							<input class="input" id="d-phase" bind:value={newPhase} placeholder="New phase name" aria-label="New phase name" aria-invalid={!!newPhaseClash} aria-describedby={newPhaseClash ? 'd-phase-clash' : undefined} autofocus onkeydown={(e) => e.key === 'Escape' && (e.stopPropagation(), (newPhase = null))} />
							<button class="btn sm" disabled={!newPhase.trim() || !!newPhaseClash}>Add</button>
						</form>
						{#if newPhaseClash}<span class="err-text" id="d-phase-clash" role="alert">There is already a phase called “{newPhaseClash}” (Escape, then pick it from the list).</span>{/if}
					{:else}
						<select class="input" id="d-phase" value={t.phaseId} onchange={(e) => {
							if (e.currentTarget.value === 'new') { e.currentTarget.value = String(t.phaseId); newPhase = ''; return; }
							save({ phaseId: Number(e.currentTarget.value) });
						}}>
							{#each plan.data?.phases ?? [] as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
							{#if isAdmin}<option value="new">+ New phase…</option>{/if}
						</select>
					{/if}
				</div>
			</div>

			{#if confirmMilestone === t.id && t.kind !== 'milestone'}
				<div class="confirm" role="group" aria-label="Make {t.title} a milestone?">
					<p>A milestone is a date, not work: making “{t.title}” a milestone removes {droppedByMilestone(t) ?? 'nothing'}. Undo reverses it.</p>
					<div class="row">
						<button class="btn sm danger" onclick={makeMilestone}>Make it a milestone</button>
						<button class="btn sm ghost" bind:this={keepKindBtn} onclick={keepKind}>Keep it a {t.kind}</button>
					</div>
				</div>
			{/if}

			{#if t.kind !== 'milestone'}
				<div class="field">
					<span class="flabel">Roles</span>
					<RolePicker value={t.roles} disabled={!editable} onchange={(roles) => save({ roles })} />
				</div>
			{/if}

			<div class="grid2">
				<div class="field">
					<label for="d-start">{t.kind === 'milestone' ? 'Date' : 'Start'}</label>
					<input class="input num" id="d-start" type="date" value={t.start ?? ''} use:dateField={dateOpts('start')} />
				</div>
				{#if t.kind !== 'milestone'}
					<div class="field">
						<label for="d-end">End</label>
						<input class="input num" id="d-end" type="date" value={t.end ?? ''} use:dateField={dateOpts('end')} />
					</div>
				{/if}
			</div>
			{#if t.start && confirmUnschedule === t.id}
				<div class="confirm" role="group" aria-label="Unschedule {t.title}?">
					<p>“{t.title}” is a {guarded(t)}. Remove its {t.kind === 'milestone' ? 'date' : 'dates'}? It goes to the Unscheduled tray.</p>
					<div class="row">
						<button class="btn sm danger" onclick={unschedule}>Unschedule</button>
						<button class="btn sm ghost" bind:this={keepBtn} onclick={keepDate}>Keep the {t.kind === 'milestone' ? 'date' : 'dates'}</button>
					</div>
				</div>
			{:else if t.start}
				<div class="dateinfo">
					{#if t.kind !== 'milestone'}
						<label class="len">
							<input class="input sm num" type="number" min="1" value={spanDays(t.start, t.end!)} aria-label="Length in days" onchange={(e) => setLength(Number(e.currentTarget.value))} /> days
						</label>
						<button class="lock" class:on={t.durationLocked} aria-pressed={t.durationLocked} onclick={() => save({ durationLocked: !t.durationLocked })} title="Locked: changing the start moves the end, and the length stays">
							<Icon name={t.durationLocked ? 'lock' : 'unlock'} /> {t.durationLocked ? 'Length locked' : 'Length unlocked'}
						</button>
					{/if}
					<span class="muted small">{t.done ? 'done' : countdown(t.kind === 'milestone' ? t.start : t.end!, today)}</span>
					{#if editable}<button class="btn sm ghost unsched" bind:this={unscheduleBtn} onclick={askUnschedule} title="Remove the dates: the item waits in the Unscheduled tray">Unschedule</button>{/if}
				</div>
			{:else}
				<p class="hint">No dates yet: it waits in the Unscheduled tray.{editable ? ' Set a date here or drag it onto the chart.' : ''}</p>
			{/if}

			{#if t.kind === 'milestone'}
				<div class="checks">
					<label class="check"><input type="checkbox" checked={t.visibility === 'public'} onchange={(e) => save({ visibility: e.currentTarget.checked ? 'public' : 'internal' })} /> Public, author-facing deadline</label>
					<label class="check"><input type="checkbox" checked={t.aoe} onchange={(e) => save({ aoe: e.currentTarget.checked })} /> Anywhere on Earth (23:59 UTC−12)</label>
					<label class="check"><input type="checkbox" checked={t.pinned} onchange={(e) => save({ pinned: e.currentTarget.checked })} /> <Icon name="pin" size={12} /> Pinned: never moved by a cascade</label>
				</div>
			{/if}

			{#if t.kind !== 'milestone'}
				<div class="grid2">
					<div class="field">
						<label for="d-work">Workload</label>
						<select class="input" id="d-work" value={t.workload} onchange={(e) => save({ workload: Number(e.currentTarget.value) as Task['workload'] })}>
							{#each WORKLOADS as w (w)}<option value={w}>{WORKLOAD_LABEL[w]}{plan.data ? ` (${plan.data.workloadHours[w]} h/day)` : ''}</option>{/each}
						</select>
					</div>
					<div class="field done">
						<label class="check"><input type="checkbox" checked={t.done} onchange={(e) => save({ done: e.currentTarget.checked })} /> Done</label>
					</div>
				</div>
			{:else}
				<label class="check"><input type="checkbox" checked={t.done} onchange={(e) => save({ done: e.currentTarget.checked })} /> Done</label>
			{/if}
			</fieldset>

			<div class="field">
				<div class="lrow">
					{#if editable}
						<label for="d-notes">Notes</label>
						<button class="btn sm ghost" onclick={() => (notesPreview = !notesPreview)}>{notesPreview ? 'Edit' : 'Preview'}</button>
					{:else}<span class="flabel">Notes</span>{/if}
				</div>
				{#if notesPreview || !editable}
					<div class="md">{@html renderMarkdown(t.notes ?? '') || '<p class="muted">No notes.</p>'}</div>
				{:else}
					<textarea class="input" id="d-notes" rows="4" value={t.notes ?? ''} onchange={(e) => save({ notes: e.currentTarget.value || null })}></textarea>
				{/if}
				{#if editable}<span class="hint"><Icon name="shield" size={12} /> Avoid personal data about people outside the committee. Markdown: **bold**, *italic*, - lists, [links](https://…).</span>{/if}
			</div>

			{#if t.kind !== 'milestone'}<TemplateEditor task={t} {editable} />{/if}

			<section>
				<h3>Dependencies</h3>
				<div class="deplist">
					{#each preds as d (d.from)}
						<div><span class="k">after</span><button class="lnk" onclick={() => (view.drawerId = d.from)}>{title(d.from)}</button>
							<label class="lag">lag <input class="input sm num" type="number" value={d.lag} aria-label="Lag in days" disabled={!editable} onchange={(e) => plan.dep('lag', d.from, id, Number(e.currentTarget.value))} /> d</label>
							{#if editable}<button class="btn sm ghost" aria-label="Remove dependency" onclick={() => plan.dep('remove', d.from, id)}><Icon name="x" size={12} /></button>{/if}</div>
					{/each}
					{#each succs as d (d.to)}
						<div><span class="k">before</span><button class="lnk" onclick={() => (view.drawerId = d.to)}>{title(d.to)}</button>
							<label class="lag">lag <input class="input sm num" type="number" value={d.lag} aria-label="Lag in days" disabled={!editable} onchange={(e) => plan.dep('lag', id, d.to, Number(e.currentTarget.value))} /> d</label>
							{#if editable}<button class="btn sm ghost" aria-label="Remove dependency" onclick={() => plan.dep('remove', id, d.to)}><Icon name="x" size={12} /></button>{/if}</div>
					{/each}
				</div>
				{#if editable}<div class="grid2 addep">
					<TaskPicker placeholder="Add: comes after…" exclude={[id, ...preds.map((d) => d.from)]} onpick={(p) => plan.dep('add', p.id, id)} />
					<TaskPicker placeholder="Add: comes before…" exclude={[id, ...succs.map((d) => d.to)]} onpick={(s) => plan.dep('add', id, s.id)} />
				</div>{:else if !preds.length && !succs.length}<p class="hint">None.</p>{/if}
				<p class="hint">Finish-to-start: a successor may start on its predecessor's last day (lag 0).</p>
			</section>

			{#if editable}<div class="danger">
				{#if confirmDelete}
					<span class="small">Delete “{t.title}”? You can undo it.</span>
					<button class="btn sm danger" onclick={() => { plan.remove(id); close(); }}>Delete</button>
					<button class="btn sm ghost" onclick={() => (confirmDelete = false)}>Cancel</button>
				{:else}
					<button class="btn sm ghost danger" onclick={() => (confirmDelete = true)}><Icon name="trash" /> Delete item</button>
				{/if}
			</div>{/if}
		</div>
		{/key}
		<div class="foot">
			<span>{editable ? 'Saved' : 'Read-only'} · changed {updated}</span>
		</div>
	</aside>
{/if}

<style>
	.drawer {
		width: 390px;
		flex: none;
		border-left: 1px solid var(--line);
		background: var(--bg);
		box-shadow: -8px 0 24px rgba(0, 0, 0, 0.05);
		display: flex;
		flex-direction: column;
		min-height: 0;
		animation: slidein 0.15s ease;
	}
	@keyframes slidein {
		from {
			transform: translateX(16px);
			opacity: 0;
		}
	}
	.dh {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 42px;
		padding: 0 8px 0 18px;
		border-bottom: 1px solid var(--line);
		flex: none;
	}
	.presence {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px 18px;
		font-size: 12px;
		color: var(--ink-2);
		background: var(--surface);
		border-bottom: 1px solid var(--line);
	}
	.presence .dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--ok);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--ok) 20%, transparent);
	}
	.sw {
		width: 10px;
		height: 10px;
		border-radius: 3px;
	}
	.small {
		font-size: 12px;
	}
	.body {
		padding: 14px 18px 18px;
		overflow: auto;
		display: flex;
		flex-direction: column;
		gap: 14px;
		flex: 1;
	}
	.title {
		font-size: 16px;
		font-weight: 600;
		border-color: transparent;
		padding: 4px 6px;
		margin: 0 -6px;
		letter-spacing: -0.01em;
		resize: none;
		overflow: hidden;
		field-sizing: content;
		flex-shrink: 0; /* the drawer body is a scrolling flex column: without this, a tall drawer squeezes the title and cuts it off */
		overflow-wrap: anywhere; /* a long word still wraps, but words break only when they must */
		line-height: 1.3;
		font-family: inherit;
	}
	.title:hover {
		border-color: var(--line-2);
	}
	/* only groups the fields, so a read-only account has them all switched off at once; it draws nothing */
	.fields {
		display: contents;
	}
	/* switched off, the values stay as readable as before: they are there to be read */
	.body :is(input, select, textarea):disabled {
		color: var(--ink);
		opacity: 1;
		cursor: default;
	}
	.title:disabled:hover {
		border-color: transparent;
	}
	.flag {
		border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent);
		background: color-mix(in srgb, var(--warn) 7%, transparent);
		border-radius: 6px;
		padding: 8px 10px;
		font-size: 12px;
		color: var(--ink-2);
		display: flex;
		gap: 8px;
	}
	.flag p {
		margin: 4px 0 6px;
	}
	.newphase {
		display: flex;
		gap: 6px;
	}
	.newphase input {
		flex: 1;
		min-width: 0;
	}
	.newphase input[aria-invalid='true'] {
		border-color: var(--err);
	}
	.field.done {
		justify-content: flex-end;
		padding-bottom: 6px;
	}
	.field.done > .check {
		font-size: 13px;
		color: var(--ink);
		font-weight: 400;
	}
	.dateinfo {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-top: -6px;
	}
	.len {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
		color: var(--ink-2);
	}
	.len input {
		width: 64px;
	}
	.lock {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-size: 12px;
		border: 1px solid var(--line-2);
		border-radius: 6px;
		background: var(--bg);
		padding: 2px 8px;
		color: var(--ink-2);
		cursor: pointer;
	}
	.lock.on {
		background: var(--ink);
		border-color: var(--ink);
		color: var(--bg);
	}
	.dateinfo .muted {
		margin-left: auto;
	}
	.unsched {
		margin-right: -6px;
	}
	.confirm {
		border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent);
		background: color-mix(in srgb, var(--warn) 7%, transparent);
		border-radius: 6px;
		padding: 8px 10px;
		margin-top: -6px;
		font-size: 12.5px;
		color: var(--ink-2);
	}
	.confirm p {
		margin: 0 0 8px;
	}
	.confirm .row {
		display: flex;
		gap: 8px;
	}
	.checks {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.lrow {
		display: flex;
		justify-content: space-between;
		align-items: center;
	}
	.lrow label {
		font-size: 11.5px;
		color: var(--ink-3);
		font-weight: 500;
	}
	.md {
		border: 1px solid var(--line-2);
		border-radius: 6px;
		padding: 8px 10px;
		font-size: 12.5px;
		min-height: 64px;
		color: var(--ink-2);
	}
	.md :global(p) {
		margin: 0 0 6px;
	}
	section h3 {
		font-size: 12px;
		font-weight: 600;
		margin: 0 0 6px;
		display: flex;
		gap: 8px;
	}
	.cl {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 12.5px;
	}
	.cl.add {
		color: var(--ink-3);
	}
	.cell {
		flex: 1;
		border: 1px solid transparent;
		background: transparent;
		border-radius: 5px;
		padding: 3px 6px;
		font-size: 12.5px;
	}
	.cell:hover {
		border-color: var(--line-2);
	}
	.cell:focus {
		outline: none;
		border-color: var(--focus);
	}
	.lk {
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.linkform {
		display: grid;
		grid-template-columns: 1fr 1.4fr auto;
		gap: 6px;
		margin-top: 6px;
	}
	.deplist {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12.5px;
	}
	.deplist > div {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 4px 6px 4px 8px;
		border: 1px solid var(--line);
		border-radius: 6px;
	}
	.k {
		font-size: 11px;
		color: var(--ink-3);
		width: 40px;
		flex: none;
	}
	.lnk {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		border: 0;
		background: none;
		text-align: left;
		cursor: pointer;
		padding: 0;
		color: var(--ink);
	}
	.lnk:hover {
		text-decoration: underline;
	}
	.lag {
		display: flex;
		align-items: center;
		gap: 4px;
		font-size: 11px;
		color: var(--ink-3);
	}
	.lag input {
		width: 50px;
	}
	.addep {
		margin-top: 6px;
	}
	.danger {
		display: flex;
		align-items: center;
		gap: 8px;
		border-top: 1px solid var(--line);
		padding-top: 12px;
	}
	.foot {
		border-top: 1px solid var(--line);
		padding: 10px 18px;
		font-size: 11.5px;
		color: var(--ink-3);
		display: flex;
		gap: 8px;
		flex: none;
	}
</style>
