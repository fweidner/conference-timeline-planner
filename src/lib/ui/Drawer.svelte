<script lang="ts">
	import { plan } from '#lib/client/plan.svelte.ts';
	import { view } from '#lib/gantt/view.svelte.ts';
	import { spanDays, addDays } from '#lib/core/dates.ts';
	import { countdown, plural } from '#lib/core/format.ts';
	import { renderMarkdown } from '#lib/core/markdown.ts';
	import { WORKLOAD_LABEL, type ChecklistItem, type Link, type Task, type TaskPatch } from '#lib/core/types.ts';
	import { todayLocal } from '#lib/core/dates.ts';
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';
	import RolePicker from './RolePicker.svelte';
	import TaskPicker from './TaskPicker.svelte';
	import TemplateEditor from './TemplateEditor.svelte';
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
	const close = () => (view.drawerId = null);

	let notesPreview = $state(false);
	let confirmDelete = $state(false);
	let newCheck = $state('');
	let newLink = $state<Link>({ label: '', url: '' });
	let linkError = $state('');

	const preds = $derived(plan.data?.deps.filter((d) => d.to === id) ?? []);
	const succs = $derived(plan.data?.deps.filter((d) => d.from === id) ?? []);
	const title = (x: string) => plan.task(x)?.title ?? x;

	function setDate(field: 'start' | 'end', v: string) {
		if (!t) return;
		if (!v) return plan.reschedule({ type: 'unschedule', taskId: id });
		if (!t.start) return plan.reschedule({ type: 'set', taskId: id, start: v, end: t.kind === 'milestone' ? v : field === 'end' ? v : v });
		plan.reschedule(field === 'start' ? { type: 'start', taskId: id, start: v } : { type: 'end', taskId: id, end: v });
	}
	function setLength(n: number) {
		if (!t?.start || n < 1) return;
		plan.reschedule({ type: 'end', taskId: id, end: addDays(t.start, n - 1) });
	}
	function addCheck() {
		if (!t || !newCheck.trim()) return;
		save({ checklist: [...t.checklist, { text: newCheck.trim(), done: false }] });
		newCheck = '';
	}
	function editCheck(i: number, patch: Partial<ChecklistItem>) {
		if (!t) return;
		save({ checklist: t.checklist.map((c, k) => (k === i ? { ...c, ...patch } : c)) });
	}
	function addLink() {
		if (!t) return;
		if (!/^(https?:\/\/|mailto:)/i.test(newLink.url.trim())) {
			linkError = 'Links must start with https:// (or http:// or mailto:).';
			return;
		}
		linkError = '';
		save({ links: [...t.links, { label: newLink.label.trim() || newLink.url.trim(), url: newLink.url.trim() }] });
		newLink = { label: '', url: '' };
	}
	function setKind(kind: Task['kind']) {
		if (!t) return;
		if (kind === 'milestone' && t.start && t.start !== t.end) {
			// a milestone has one date: shrink to the start through the engine first
			plan.reschedule({ type: 'end', taskId: id, end: t.start });
			return;
		}
		save({ kind, visibility: kind === 'milestone' ? (t.visibility ?? 'internal') : null, durationLocked: kind === 'milestone' ? false : t.durationLocked });
	}
	const updated = $derived(t ? new Date(t.updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && !plan.resolving && !plan.merging && close()} />

{#if t}
	<aside class="drawer" aria-label="Task details">
		<div class="dh">
			<span class="sw" style="background:var(--p{plan.phase(t.phaseId)?.color ?? 0}s)"></span>
			<span class="muted small">{plan.phase(t.phaseId)?.name} · <span class="mono">{t.id}</span></span>
			<span class="spacer"></span>
			<a class="btn sm ghost" href="/log?task={t.id}" title="History of this item"><Icon name="history" /></a>
			<button class="btn sm ghost" aria-label="Close" onclick={close}><Icon name="x" /></button>
		</div>
		{#if others.length}
			<div class="presence" role="status"><span class="dot"></span>{others.map((o) => o.name).join(', ')} {others.length === 1 ? 'is' : 'are'} also viewing this task</div>
		{/if}
		<div class="body">
			{@render extra?.(t)}
			<input class="input title" value={t.title} aria-label="Title" onchange={(e) => e.currentTarget.value.trim() && save({ title: e.currentTarget.value.trim() })} />

			{#if t.reviewFlags.length}
				<div class="flag">
					<Icon name="info" />
					<div>
						<b>Review</b>
						{#each t.reviewFlags as f, i (i)}<p>{f}</p>{/each}
						<button class="btn sm" onclick={() => save({ reviewFlags: [] }, `Dismissed review flag on “${t.title}”`)}>Dismiss</button>
					</div>
				</div>
			{/if}

			<div class="grid2">
				<div class="field">
					<label for="d-kind">Kind</label>
					<select class="input" id="d-kind" value={t.kind} onchange={(e) => setKind(e.currentTarget.value as Task['kind'])}>
						<option value="task">Task</option><option value="milestone">Milestone</option><option value="buffer">Buffer</option>
					</select>
				</div>
				<div class="field">
					<label for="d-phase">Phase</label>
					<select class="input" id="d-phase" value={t.phaseId} onchange={(e) => save({ phaseId: Number(e.currentTarget.value) })}>
						{#each plan.data?.phases ?? [] as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
					</select>
				</div>
			</div>

			<div class="field">
				<span class="flabel">Roles</span>
				<RolePicker value={t.roles} onchange={(roles) => save({ roles })} />
			</div>

			<div class="grid2">
				<div class="field">
					<label for="d-start">{t.kind === 'milestone' ? 'Date' : 'Start'}</label>
					<input class="input num" id="d-start" type="date" value={t.start ?? ''} onchange={(e) => setDate('start', e.currentTarget.value)} />
				</div>
				{#if t.kind !== 'milestone'}
					<div class="field">
						<label for="d-end">End</label>
						<input class="input num" id="d-end" type="date" value={t.end ?? ''} onchange={(e) => setDate('end', e.currentTarget.value)} />
					</div>
				{/if}
			</div>
			{#if t.start}
				<div class="dateinfo">
					{#if t.kind !== 'milestone'}
						<label class="len">
							<input class="input sm num" type="number" min="1" value={spanDays(t.start, t.end!)} aria-label="Length in days" onchange={(e) => setLength(Number(e.currentTarget.value))} /> days
						</label>
						<button class="lock" class:on={t.durationLocked} aria-pressed={t.durationLocked} onclick={() => save({ durationLocked: !t.durationLocked })} title="Locked: changing the start moves the end, and the length stays">
							<Icon name={t.durationLocked ? 'lock' : 'unlock'} /> {t.durationLocked ? 'Length locked' : 'Length free'}
						</button>
					{/if}
					<span class="muted small">{t.done ? 'done' : countdown(t.kind === 'milestone' ? t.start : t.end!, today)}</span>
				</div>
			{:else}
				<p class="hint">No dates yet: it waits in the Unscheduled tray. Set a date here or drag it onto the chart.</p>
			{/if}

			{#if t.kind === 'milestone'}
				<div class="checks">
					<label class="check"><input type="checkbox" checked={t.visibility === 'public'} onchange={(e) => save({ visibility: e.currentTarget.checked ? 'public' : 'internal' })} /> Public, author-facing deadline</label>
					<label class="check"><input type="checkbox" checked={t.aoe} onchange={(e) => save({ aoe: e.currentTarget.checked })} /> Anywhere on Earth (23:59 UTC−12)</label>
					<label class="check"><input type="checkbox" checked={t.pinned} onchange={(e) => save({ pinned: e.currentTarget.checked })} /> <Icon name="pin" size={12} /> Pinned: never moved by a cascade</label>
				</div>
			{/if}

			<div class="grid2">
				<div class="field">
					<label for="d-work">Workload</label>
					<select class="input" id="d-work" value={t.workload} onchange={(e) => save({ workload: e.currentTarget.value as Task['workload'] })}>
						{#each Object.entries(WORKLOAD_LABEL) as [k, v] (k)}<option value={k}>{v}</option>{/each}
					</select>
				</div>
				<div class="field">
					<label for="d-track">Track</label>
					<select class="input" id="d-track" value={t.track} onchange={(e) => save({ track: e.currentTarget.value as Task['track'] })}>
						<option value="both">Conference and journal</option><option value="conference">Conference</option><option value="journal">Journal (TVCG)</option>
					</select>
				</div>
			</div>
			<label class="check"><input type="checkbox" checked={t.done} onchange={(e) => save({ done: e.currentTarget.checked })} /> Done</label>

			<div class="field">
				<div class="lrow">
					<label for="d-notes">Notes</label>
					<button class="btn sm ghost" onclick={() => (notesPreview = !notesPreview)}>{notesPreview ? 'Edit' : 'Preview'}</button>
				</div>
				{#if notesPreview}
					<div class="md">{@html renderMarkdown(t.notes ?? '') || '<p class="muted">No notes.</p>'}</div>
				{:else}
					<textarea class="input" id="d-notes" rows="4" value={t.notes ?? ''} onchange={(e) => save({ notes: e.currentTarget.value || null })}></textarea>
				{/if}
				<span class="hint"><Icon name="shield" size={12} /> Avoid personal data about people outside the committee. Markdown: **bold**, *italic*, - lists, [links](https://…).</span>
			</div>
			<div class="field">
				<label for="d-pcs">PCS note</label>
				<input class="input" id="d-pcs" value={t.pcsNote ?? ''} onchange={(e) => save({ pcsNote: e.currentTarget.value || null })} placeholder="e.g. Phase: Review Assignment (RA)" />
			</div>

			<TemplateEditor task={t} />

			<section>
				<h3>Checklist {#if t.checklist.length}<span class="muted num">{t.checklist.filter((c) => c.done).length}/{t.checklist.length}</span>{/if}</h3>
				{#each t.checklist as c, i (i)}
					<div class="cl">
						<input type="checkbox" checked={c.done} aria-label="Done: {c.text}" onchange={(e) => editCheck(i, { done: e.currentTarget.checked })} />
						<input class="cell" value={c.text} aria-label="Checklist item" onchange={(e) => editCheck(i, { text: e.currentTarget.value })} />
						<button class="btn sm ghost" aria-label="Remove item" onclick={() => save({ checklist: t.checklist.filter((_, k) => k !== i) })}><Icon name="x" size={12} /></button>
					</div>
				{/each}
				<form class="cl add" onsubmit={(e) => { e.preventDefault(); addCheck(); }}>
					<Icon name="plus" size={12} /><input class="cell" bind:value={newCheck} placeholder="Add a checklist item" aria-label="New checklist item" />
				</form>
			</section>

			<section>
				<h3>Links</h3>
				{#each t.links as l, i (i)}
					<div class="cl">
						<Icon name="link" size={12} />
						<a href={l.url} target="_blank" rel="noopener noreferrer" class="lk">{l.label}</a>
						<button class="btn sm ghost" aria-label="Remove link" onclick={() => save({ links: t.links.filter((_, k) => k !== i) })}><Icon name="x" size={12} /></button>
					</div>
				{/each}
				<form class="linkform" onsubmit={(e) => { e.preventDefault(); addLink(); }}>
					<input class="input sm" bind:value={newLink.label} placeholder="Label (e.g. PCS)" aria-label="Link label" />
					<input class="input sm" bind:value={newLink.url} placeholder="https://…" aria-label="Link URL" />
					<button class="btn sm">Add</button>
				</form>
				{#if linkError}<p class="err-text">{linkError}</p>{/if}
				<p class="hint">Links only; files are not uploaded.</p>
			</section>

			<section>
				<h3>Dependencies</h3>
				<div class="deplist">
					{#each preds as d (d.from)}
						<div><span class="k">after</span><button class="lnk" onclick={() => (view.drawerId = d.from)}>{title(d.from)}</button>
							<label class="lag">lag <input class="input sm num" type="number" value={d.lag} aria-label="Lag in days" onchange={(e) => plan.dep('lag', d.from, id, Number(e.currentTarget.value))} /> d</label>
							<button class="btn sm ghost" aria-label="Remove dependency" onclick={() => plan.dep('remove', d.from, id)}><Icon name="x" size={12} /></button></div>
					{/each}
					{#each succs as d (d.to)}
						<div><span class="k">before</span><button class="lnk" onclick={() => (view.drawerId = d.to)}>{title(d.to)}</button>
							<label class="lag">lag <input class="input sm num" type="number" value={d.lag} aria-label="Lag in days" onchange={(e) => plan.dep('lag', id, d.to, Number(e.currentTarget.value))} /> d</label>
							<button class="btn sm ghost" aria-label="Remove dependency" onclick={() => plan.dep('remove', id, d.to)}><Icon name="x" size={12} /></button></div>
					{/each}
				</div>
				<div class="grid2 addep">
					<TaskPicker placeholder="Add: comes after…" exclude={[id, ...preds.map((d) => d.from)]} onpick={(p) => plan.dep('add', p.id, id)} />
					<TaskPicker placeholder="Add: comes before…" exclude={[id, ...succs.map((d) => d.to)]} onpick={(s) => plan.dep('add', id, s.id)} />
				</div>
				<p class="hint">Finish-to-start: a successor may start on its predecessor's last day (lag 0).</p>
			</section>

			<section>
				<h3>Hand-off</h3>
				{#if t.handoff}
					<div class="grid2">
						<div class="field"><label for="d-hdir">Direction</label>
							<select class="input" id="d-hdir" value={t.handoff.direction} onchange={(e) => save({ handoff: { ...t.handoff!, direction: e.currentTarget.value as 'in' | 'out' } })}>
								<option value="out">→ I deliver</option><option value="in">← I receive</option>
							</select></div>
						<div class="field"><label for="d-hcp">Counterpart</label>
							<input class="input" id="d-hcp" value={t.handoff.counterpart} onchange={(e) => save({ handoff: { ...t.handoff!, counterpart: e.currentTarget.value } })} /></div>
					</div>
					<div class="field"><label for="d-hwhat">What</label><input class="input" id="d-hwhat" value={t.handoff.what} onchange={(e) => save({ handoff: { ...t.handoff!, what: e.currentTarget.value } })} /></div>
					<button class="btn sm ghost" onclick={() => save({ handoff: null })}>Not a hand-off</button>
				{:else}
					<button class="btn sm" onclick={() => {
						const ho = plan.data?.phases.find((p) => p.isHandoff);
						save({ handoff: { direction: 'out', counterpart: 'Program chairs', what: '' }, ...(ho ? { phaseId: ho.id } : {}) });
					}}><Icon name="arrowr" /> Make it a hand-off</button>
					<p class="hint">Hand-offs show another chair's deadline in the Hand-offs lane, without managing their work.</p>
				{/if}
			</section>

			<section>
				<h3>Repeats</h3>
				{#if t.recurrence}
					<div class="grid2">
						<div class="field"><label for="d-rw">Every … weeks</label><input class="input num" id="d-rw" type="number" min="1" max="12" value={t.recurrence.everyWeeks} onchange={(e) => save({ recurrence: { ...t.recurrence!, everyWeeks: Math.max(1, Number(e.currentTarget.value)) } })} /></div>
						<div class="field"><label for="d-ru">Until</label><input class="input num" id="d-ru" type="date" value={t.recurrence.until} onchange={(e) => e.currentTarget.value && save({ recurrence: { ...t.recurrence!, until: e.currentTarget.value } })} /></div>
					</div>
					{#if t.recurrence.exceptions?.length}<p class="hint">{plural(t.recurrence.exceptions.length, 'occurrence')} removed from the series.</p>{/if}
					<button class="btn sm ghost" onclick={() => save({ recurrence: null })}>Stop repeating</button>
				{:else}
					<button class="btn sm" disabled={!t.start} onclick={() => save({ recurrence: { everyWeeks: 1, until: addDays(t.start!, 28) } })}><Icon name="history" /> Repeat weekly…</button>
				{/if}
			</section>

			<div class="danger">
				{#if confirmDelete}
					<span class="small">Delete “{t.title}”? You can undo it.</span>
					<button class="btn sm danger" onclick={() => { plan.remove(id); close(); }}>Delete</button>
					<button class="btn sm ghost" onclick={() => (confirmDelete = false)}>Cancel</button>
				{:else}
					<button class="btn sm ghost danger" onclick={() => (confirmDelete = true)}><Icon name="trash" /> Delete item</button>
				{/if}
			</div>
		</div>
		<div class="foot">
			<span>Saved · changed {updated}</span>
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
	}
	.title:hover {
		border-color: var(--line-2);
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
