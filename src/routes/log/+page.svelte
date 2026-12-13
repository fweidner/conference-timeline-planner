<script lang="ts">
	import { invalidateAll } from '$app/navigation';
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

<svelte:head><title>Changes · Timeline planner</title></svelte:head>

<div class="content log">
	<div class="head">
		<div>
			<h1>Changes</h1>
			<p class="sub">Who changed what, grouped per action. Undo reverts your own last action.</p>
		</div>
		<a class="btn ghost" href="/snapshots"><Icon name="camera" /> Snapshots</a>
		<button class="btn" onclick={undo} disabled={!data.undo}><Icon name="undo" /> Undo {data.undo ? `“${data.undo.summary}”` : ''}</button>
	</div>
	{#each data.actions as a (a.id)}
		<div class="item" class:undone={a.undone}>
			<span class="ic"><Icon name={icon[a.kind] ?? 'edit'} /></span>
			<div class="what">
				<b>{a.user}</b>{a.userId === data.me ? ' (you)' : ''} · {a.summary}
				{#if a.undone}<span class="tag">undone</span>{/if}
				{#if a.entries.length > 1 && a.kind !== 'seed'}
					<button class="more" aria-expanded={!!open[a.id]} onclick={() => (open = { ...open, [a.id]: !open[a.id] })}>
						{open[a.id] ? 'Hide' : 'Show'} {a.entries.length} changes
					</button>
				{/if}
				{#if (open[a.id] || a.entries.length === 1) && a.kind !== 'seed'}
					<div class="sub-grid">
						{#each a.entries as e, i (i)}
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
		<div class="state"><div class="glyph"><Icon name="history" /></div><h2>No changes yet</h2><p>Edits to the plan will be listed here.</p></div>
	{/each}
	{#if data.actions.length === 100}
		<a class="btn" href="?before={data.actions.at(-1)!.id}">Older changes</a>
	{/if}
</div>

<style>
	.log {
		max-width: 980px;
	}
	.head {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 20px;
	}
	.item {
		display: grid;
		grid-template-columns: 26px 1fr auto;
		gap: 12px;
		padding: 12px 0;
		border-bottom: 1px solid var(--line);
		font-size: 13px;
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
</style>
