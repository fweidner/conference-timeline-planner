<script lang="ts">
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { plan } from '#lib/client/plan.svelte.ts';
	import { view } from './view.svelte.ts';
	import { cellKey, heatmap, level, type Heatmap, type Unit } from '#lib/core/heatmap.ts';
	import { addDays, dow, isWeekend, weekStart, type ISODate } from '#lib/core/dates.ts';
	import { fmtDate, fmtRange, MONTHS } from '#lib/core/format.ts';
	import { WORKLOAD_HOURS, WORKLOAD_LABEL, WORKLOADS } from '#lib/core/types.ts';
	import type { Scale } from './scale.ts';
	import RoleChip from '#lib/ui/RoleChip.svelte';

	let { from, to, scale, band = false, unit: unitProp }: { from: ISODate; to: ISODate; scale?: Scale; band?: boolean; unit?: Unit } = $props();
	// on the timeline band: days when a day is wide enough to see (week zoom), weeks otherwise
	const unit = $derived<Unit>(unitProp ?? (band && scale && scale.px >= 14 ? 'day' : 'week'));
	const roles = $derived(plan.data?.roles.map((r) => r.code) ?? []);
	const key = $derived(plan.data?.workloadHours ?? WORKLOAD_HOURS);
	const h: Heatmap = $derived(heatmap(plan.tasks, roles, from, to, unit, key));
	let hover = $state<{ x: number; y: number; role: string; start: ISODate; hours: number; n: number } | null>(null);

	function pick(role: string, start: ISODate) {
		// the timeline filter works by ISO week; a day opens its week
		view.filters = { ...view.filters, roles: [role], week: weekStart(start) };
		view.mode = 'full';
		view.focusDate = start;
		if (page.route.id !== '/timeline') goto(resolve('/timeline'));
	}
	const CW = $derived(unit === 'day' ? 12 : 26);
	const GAP = $derived(unit === 'day' ? 1 : 2);
	const when = (start: ISODate) => (unit === 'day' ? fmtDate(start, { weekday: true }) : `week ${fmtRange(start, addDays(start, 6))}`);
	const weekend = (d: ISODate) => unit === 'day' && isWeekend(d);
</script>

<div class="heat" class:band class:days={unit === 'day'} role="table" aria-label="Workload per role and {unit}" style="--gap:{GAP}px">
	{#if !band}
		<div class="hrow head" role="row">
			<span class="rl" role="columnheader">Role</span>
			{#each h.weeks as w, i (w.start)}
				<span class="wk" role="columnheader" style:width="{CW}px" title={unit === 'day' ? fmtDate(w.start, { weekday: true, year: true }) : `Week of ${fmtDate(w.start, { year: true })}`}>
					{#if i === 0 || w.start.slice(5, 7) !== h.weeks[i - 1].start.slice(5, 7)}<b>{MONTHS[Number(w.start.slice(5, 7)) - 1]}</b>{/if}
					{#if unit === 'week'}{w.iso}{:else if dow(w.start) === 1}{w.label}{/if}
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
					{@const lv = level(c?.hours ?? 0, h.max)}
					<button
						class="cell l{lv}"
						class:we={weekend(w.start)}
						style:left={band && scale ? `${scale.x(w.start)}px` : undefined}
						style:width={band && scale ? `${w.days * scale.px - (unit === 'day' ? 1 : 0)}px` : `${CW}px`}
						aria-label="{r}, {when(w.start)}: {c?.hours ?? 0} h"
						onmouseenter={(e) => (hover = { x: e.clientX, y: e.clientY, role: r, start: w.start, hours: c?.hours ?? 0, n: c?.tasks.length ?? 0 })}
						onmouseleave={() => (hover = null)}
						disabled={(c?.hours ?? 0) === 0}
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
			<span class="muted note">Estimated hours per day a task runs, weekends included: {WORKLOADS.map((w) => `${WORKLOAD_LABEL[w]} ${key[w]} h`).join(', ')}. Each role of a task gets its full hours, however many people share the role. Highest {unit}: {h.max} h. Click a cell to see those tasks on the timeline.</span>
		</div>
	{/if}

{#if hover}
	<div class="tip" style:left="{hover.x + 12}px" style:top="{hover.y + 14}px" role="tooltip">
		<b>{hover.role}</b> · {when(hover.start)}<br />
		<b class="num">{hover.hours} h</b> from {hover.n} task{hover.n === 1 ? '' : 's'}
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
		width: var(--lw, 360px);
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
		gap: var(--gap);
	}
	.cell.we:not(.l0) {
		opacity: 0.85;
	}
	.cell.we.l0 {
		background: var(--sunk);
	}
	.days .wk {
		overflow: visible;
		text-align: left;
		height: 14px;
		white-space: nowrap;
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
		gap: var(--gap);
	}
	.days .cell {
		border-radius: 2px;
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
	.cell:hover:not(:disabled) {
		outline: 2px solid var(--focus);
		outline-offset: 1px;
	}
	.cell:disabled {
		cursor: default;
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
