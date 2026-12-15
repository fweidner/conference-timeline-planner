<script lang="ts">
	import { resolve } from '$app/paths';
	import { invalidateAll } from '$app/navigation';
	import { canEdit } from '#lib/client/access.ts';
	import { api, ApiError } from '#lib/client/api.ts';
	import { toasts } from '#lib/client/toast.svelte.ts';
	import { fmtDate } from '#lib/core/format.ts';
	import Icon from '#lib/ui/Icon.svelte';

	let { data } = $props();
	let open = $state<Record<number, boolean>>({});

	const FIELD: Record<string, string> = {
		start: 'Start', end: 'End', title: 'Title', done: 'Done', roles: 'Roles', phaseId: 'Phase', kind: 'Kind', workload: 'Workload',
		durationLocked: 'Locked', pinned: 'Pinned', visibility: 'Visibility', aoe: 'AoE', notes: 'Notes', pcsNote: 'PCS note',
		checklist: 'Checklist', links: 'Links', recurrence: 'Recurrence', messageTemplate: 'Template', handoff: 'Hand-off',
		reviewFlags: 'Review flags', track: 'Track', __task: 'Item', __dep: 'Dependency', __phase: 'Phase', sort: 'Order'
	};
	const val = (field: string, v: unknown): string => {
		if (v === null || v === undefined || v === '') return '—';
		if (field === 'phaseId') return data.phases.find((p) => p.id === v)?.name ?? String(v);
		if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return fmtDate(v, { weekday: true });
		if (typeof v === 'boolean') return v ? 'yes' : 'no';
		if (field === '__task') return (v as { title: string }).title;
		if (field === '__dep') { const d = v as { from: string; to: string; lag: number }; return `${d.from} → ${d.to}${d.lag ? ` (+${d.lag} d)` : ''}`; }
		if (Array.isArray(v)) return v.length ? v.map((x) => (typeof x === 'object' ? (x.text ?? x.label ?? '…') : x)).join(', ') : '—';
		if (typeof v === 'object') return '…';
		const s = String(v);
		return s.length > 60 ? s.slice(0, 57) + '…' : s;
	};
	type PhaseV = { name: string; color: number; sort: number } | null;
	/** A phase entry shows what changed: the name, the colour or the place in the order. */
	const phaseVal = (v: PhaseV, other: PhaseV): string => {
		if (!v) return '—';
		if (!other) return v.name;
		const parts = [v.name !== other.name ? v.name : '', v.color !== other.color ? `colour ${v.color + 1}` : '', v.sort !== other.sort ? `place ${v.sort + 1}` : ''];
		return parts.filter(Boolean).join(' · ') || v.name;
	};
	const show = (e: { field: string; old: unknown; new: unknown }, side: 'old' | 'new') =>
		e.field === '__phase' ? phaseVal(e[side] as PhaseV, (side === 'old' ? e.new : e.old) as PhaseV) : val(e.field, e[side]);
	const when = (iso: string) => {
		const d = new Date(iso);
		return `${fmtDate(iso.slice(0, 10))} · ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
	};
	type Entry = (typeof data.actions)[number]['entries'][number];
	/** On an item's history page: whether an entry is about that item (its fields, or a dependency to or from it). */
	const about = (e: Entry): boolean => {
		const id = data.item?.id;
		if (!id) return true;
		if (e.field !== '__dep') return e.taskId === id;
		return [e.old, e.new].some((d) => !!d && ((d as { from: string }).from === id || (d as { to: string }).to === id));
	};
	const icon: Record<string, string> = { reschedule: 'cal', undo: 'undo', create: 'plus', delete: 'trash', seed: 'up', import: 'up', restore: 'history', deps: 'link', edit: 'edit', phase: 'layers', settings: 'edit' };

	async function undo() {
		try {
			const r = await api<{ summary: string }>('POST', '/api/undo');
			toasts.show(`Undone: ${r.summary}`, 'ok');
			await invalidateAll();
		} catch (e) {
			toasts.show(e instanceof ApiError ? e.message : 'Could not undo.', 'err');
		}
	}
</script>

<svelte:head><title>{data.item ? `History of ${data.item.id}` : 'Changes'} · Timeline planner</title></svelte:head>

<div class="content log">
	<div class="head">
		<div>
			{#if data.item}
				<h1>History of {data.item.title ? `“${data.item.title}”` : 'an item'} <span class="mono muted id">{data.item.id}</span></h1>
				<p class="sub">Changes to this item and its dependencies, newest first. <a href={resolve('/log')}>Show all changes</a></p>
			{:else}
				<h1>Changes</h1>
				<p class="sub">Who changed what, grouped per action.{canEdit() ? ' Undo reverts your own last action.' : ''}</p>
			{/if}
		</div>
		<a class="btn ghost" href={resolve('/snapshots')}><Icon name="camera" /> Snapshots</a>
		{#if canEdit()}<button class="btn" onclick={undo} disabled={!data.undo}><Icon name="undo" /> Undo {data.undo ? `“${data.undo.summary}”` : ''}</button>{/if}
	</div>
	{#each data.actions as a (a.id)}
		<!-- on an item's history page its own entries show at once; the rest of the action stays folded -->
		{@const mine = data.item ? a.entries.filter(about) : []}
		{@const rest = a.entries.length - mine.length}
		{@const shown = open[a.id] ? a.entries : data.item ? mine : a.entries.length === 1 ? a.entries : []}
		<div class="item" class:undone={a.undone}>
			<span class="ic"><Icon name={icon[a.kind] ?? 'edit'} /></span>
			<div class="what">
				<b>{a.user}</b>{a.userId === data.me ? ' (you)' : ''} · {a.summary}
				{#if a.undone}<span class="tag">undone</span>{/if}
				{#if a.kind !== 'seed' && (data.item ? rest > 0 : a.entries.length > 1)}
					<button class="more" aria-expanded={!!open[a.id]} onclick={() => (open = { ...open, [a.id]: !open[a.id] })}>
						{#if data.item}{open[a.id] ? 'Hide' : 'Show'} {rest} {rest === 1 ? 'change' : 'changes'} to other items{:else}{open[a.id] ? 'Hide' : 'Show'} {a.entries.length} changes{/if}
					</button>
				{/if}
				{#if shown.length && a.kind !== 'seed'}
					<div class="sub-grid">
						{#each shown as e, i (i)}
							<span class="t">{e.title ?? e.taskId ?? ''}</span>
							<span class="f muted">{FIELD[e.field] ?? e.field}</span>
							<span class="o">{show(e, 'old')}</span>
							<span class="arrow">→</span>
							<span>{show(e, 'new')}</span>
						{/each}
					</div>
				{/if}
			</div>
			<time class="when">{when(a.at)}</time>
		</div>
	{:else}
		{#if data.item}
			<div class="state"><div class="glyph"><Icon name="history" /></div><h2>No changes to this item</h2><p>Its changes will be listed here. <a href={resolve('/log')}>Show all changes</a></p></div>
		{:else}
			<div class="state"><div class="glyph"><Icon name="history" /></div><h2>No changes yet</h2><p>Edits to the plan will be listed here.</p></div>
		{/if}
	{/each}
	{#if data.actions.length === 100}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- same page, query only -->
		<a class="btn" href="?{data.item ? `task=${encodeURIComponent(data.item.id)}&` : ''}before={data.actions.at(-1)!.id}">Older changes</a>
	{/if}
</div>

<style>
	.log {
		max-width: 980px;
	}
	.head {
		display: flex;
		flex-wrap: wrap; /* the Undo button repeats the last change's summary: on a phone it goes below */
		justify-content: space-between;
		align-items: flex-start;
		gap: 12px 20px;
	}
	.head .btn {
		white-space: normal;
		text-align: left;
		max-width: 100%;
	}
	h1 .id {
		font-size: 13px;
		font-weight: 450;
	}
	.item {
		display: grid;
		grid-template-columns: 26px minmax(0, 1fr) auto;
		gap: 12px;
		padding: 12px 0;
		border-bottom: 1px solid var(--line);
		font-size: 13px;
	}
	.what {
		overflow-wrap: anywhere;
	}
	.item.undone .what {
		color: var(--ink-3);
	}
	.ic {
		color: var(--ink-3);
		padding-top: 2px;
	}
	.when {
		font-size: 11.5px;
		color: var(--ink-3);
		white-space: nowrap;
	}
	.more {
		border: 0;
		background: none;
		color: var(--focus);
		cursor: pointer;
		font-size: 12px;
		padding: 0 4px;
	}
	.sub-grid {
		margin-top: 8px;
		border-left: 2px solid var(--line);
		padding-left: 12px;
		font-size: 12px;
		display: grid;
		grid-template-columns: minmax(0, 1.6fr) 80px minmax(0, 1fr) 16px minmax(0, 1fr);
		gap: 3px 10px;
		color: var(--ink-2);
	}
	.sub-grid .t {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.o {
		color: var(--ink-3);
		text-decoration: line-through;
		text-decoration-color: var(--line-2);
	}
	.arrow {
		color: var(--ink-3);
	}
	/* phones: the time goes under the entry, and each change shows the item on its own line, then field: old → new */
	@media (max-width: 600px) {
		.item {
			grid-template-columns: 26px minmax(0, 1fr);
		}
		.when {
			grid-column: 2;
			margin-top: -6px;
		}
		.sub-grid {
			grid-template-columns: 70px minmax(0, 1fr) 14px minmax(0, 1fr);
		}
		.sub-grid .t {
			grid-column: 1 / -1;
			margin-top: 4px;
			font-weight: 500;
		}
	}
</style>
