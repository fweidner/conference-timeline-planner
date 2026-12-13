<script lang="ts">
	import { goto } from '$app/navigation';
	import { plan } from '#lib/client/plan.svelte.ts';
	import { view } from './view.svelte.ts';
	import { cellKey, heatmap, level, type Heatmap } from '#lib/core/heatmap.ts';
	import { addDays, type ISODate } from '#lib/core/dates.ts';
	import { fmtDate, fmtRange, MONTHS } from '#lib/core/format.ts';
	import type { Scale } from './scale.ts';
	import RoleChip from '#lib/ui/RoleChip.svelte';

	let { from, to, scale, band = false }: { from: ISODate; to: ISODate; scale?: Scale; band?: boolean } = $props();
	const roles = $derived(plan.data?.roles.map((r) => r.code) ?? []);
	const h: Heatmap = $derived(heatmap(plan.tasks, roles, from, to));
	let hover = $state<{ x: number; y: number; role: string; week: ISODate; score: number; n: number } | null>(null);

	function pick(role: string, week: ISODate) {
		view.filters = { ...view.filters, roles: [role], week };
		view.mode = 'full';
		view.focusDate = week;
		if (!location.pathname.startsWith('/timeline')) goto('/timeline');
	}
	const CW = 26;
</script>

<div class="heat" class:band role="table" aria-label="Workload per role and week">
	{#if !band}
		<div class="hrow head" role="row">
			<span class="rl" role="columnheader">Role</span>
			{#each h.weeks as w, i (w.start)}
				<span class="wk" role="columnheader" style:width="{CW}px" title="Week of {fmtDate(w.start, { year: true })}">
					{#if i === 0 || w.start.slice(5, 7) !== h.weeks[i - 1].start.slice(5, 7)}<b>{MONTHS[Number(w.start.slice(5, 7)) - 1]}</b>{/if}
					{w.iso}
				</span>
			{/each}
		</div>
	{/if}
	{#each h.roles as r (r)}
		<div class="hrow" role="row" style:height={band ? '14px' : undefined}>
			<span class="rl" role="rowheader"><RoleChip code={r} /></span>
			<span class="cells" role="cell" style:width={band && scale ? `${scale.width}px` : undefined}>
				{#each h.weeks as w (w.start)}
					{@const c = h.cells.get(cellKey(r, w.start))}
					{@const lv = level(c?.score ?? 0, h.max)}
					<button
						class="cell l{lv}"
						style:left={band && scale ? `${scale.x(w.start)}px` : undefined}
						style:width={band && scale ? `${7 * scale.px}px` : `${CW}px`}
						aria-label="{r}, week {w.iso} ({fmtRange(w.start, addDays(w.start, 6))}): score {c?.score ?? 0}"
						onmouseenter={(e) => (hover = { x: e.clientX, y: e.clientY, role: r, week: w.start, score: c?.score ?? 0, n: c?.tasks.length ?? 0 })}
						onmouseleave={() => (hover = null)}
						onclick={() => pick(r, w.start)}
					></button>
				{/each}
			</span>
		</div>
	{/each}
</div>
{#if !band}
		<div class="legend" aria-label="Legend">
			<span class="muted">Less</span>
			{#each [0, 1, 2, 3, 4, 5] as l (l)}<i class="cell l{l}"></i>{/each}
			<span class="muted">More</span>
			<span class="muted note">Score = task-days in the week × workload level (1 very light … 3 normal … 5 very high). Highest this plan: {h.max}. Click a cell to see those tasks on the timeline.</span>
		</div>
	{/if}

{#if hover}
	<div class="tip" style:left="{hover.x + 12}px" style:top="{hover.y + 14}px" role="tooltip">
		<b>{hover.role}</b> · week {fmtRange(hover.week, addDays(hover.week, 6))}<br />
		Score <b class="num">{hover.score}</b> from {hover.n} task{hover.n === 1 ? '' : 's'}
	</div>
{/if}

<style>
	.heat {
		font-size: 11px;
	}
	.hrow {
		display: flex;
		align-items: center;
		height: 26px;
	}
	.band .hrow {
		height: 14px;
	}
	.rl {
		width: 90px;
		flex: none;
		padding-left: 4px;
	}
	.band .rl {
		position: sticky;
		left: 0;
		width: 360px;
		background: var(--bg);
		border-right: 1px solid var(--line);
		z-index: 2;
		padding-left: 28px;
		height: 100%;
		display: flex;
		align-items: center;
	}
	.band .rl :global(.role) {
		transform: scale(0.85);
		transform-origin: left center;
	}
	.cells {
		display: flex;
		gap: 2px;
	}
	.band .cells {
		position: relative;
		display: block;
		height: 100%;
	}
	.wk {
		flex: none;
		text-align: center;
		color: var(--ink-3);
		font-size: 10px;
		position: relative;
		font-variant-numeric: tabular-nums;
	}
	.wk b {
		position: absolute;
		top: -14px;
		left: 0;
		font-weight: 600;
		color: var(--ink-2);
	}
	.head {
		margin-top: 16px;
		gap: 2px;
	}
	.cell {
		height: 22px;
		border-radius: 3px;
		border: 0;
		padding: 0;
		cursor: pointer;
		display: inline-block;
		flex: none;
		transition: outline-color 0.15s ease;
	}
	.band .cell {
		position: absolute;
		top: 1px;
		height: 12px;
		border-radius: 2px;
	}
	.cell:hover {
		outline: 2px solid var(--focus);
		outline-offset: 1px;
	}
	.l0 {
		background: var(--heat-0);
	}
	.l1 {
		background: var(--heat-1);
	}
	.l2 {
		background: var(--heat-2);
	}
	.l3 {
		background: var(--heat-3);
	}
	.l4 {
		background: var(--heat-4);
	}
	.l5 {
		background: var(--heat-5);
	}
	.legend {
		display: flex;
		align-items: center;
		gap: 3px;
		margin-top: 14px;
		flex-wrap: wrap;
	}
	.legend .cell {
		width: 16px;
		height: 12px;
		cursor: default;
	}
	.legend .cell:hover {
		outline: none;
	}
	.note {
		margin-left: 14px;
	}
	.tip {
		position: fixed;
		z-index: 70;
		background: var(--ink);
		color: var(--bg);
		font-size: 11.5px;
		padding: 7px 10px;
		border-radius: 6px;
		box-shadow: var(--shadow);
		pointer-events: none;
	}
</style>
