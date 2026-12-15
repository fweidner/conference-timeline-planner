<script lang="ts">
	import { plan } from '#lib/client/plan.svelte.ts';
	import { view } from './view.svelte.ts';
	import { makeScale, planRange } from './scale.ts';
	import { countdown, fmtDate, fmtRange, plural } from '#lib/core/format.ts';
	import { toDay, type ISODate } from '#lib/core/dates.ts';
	import type { Task } from '#lib/core/types.ts';

	let { today, issueCount }: { today: ISODate; issueCount: number } = $props();
	const NW = 200;
	let width = $state(1100);
	const data = $derived(plan.data!);
	const range = $derived(planRange(data, today));
	const sc = $derived(makeScale(range.from, range.to, Math.max(0.5, (width - NW - 24) / (toDay(range.to) - toDay(range.from) + 1))));

	const publicMs = $derived(
		data.tasks.filter((t) => t.kind === 'milestone' && t.visibility === 'public' && t.start).sort((a, b) => a.start!.localeCompare(b.start!))
	);
	const upcoming = $derived.by(() => {
		const next = publicMs.filter((t) => t.start! >= today);
		return (next.length ? next : publicMs.slice(-1)).slice(0, 5);
	});
	/** Every phase has a row, also one without dates yet; done and total both count undated items. */
	const phases = $derived(
		data.phases.map((p) => {
			const all = data.tasks.filter((t) => t.phaseId === p.id);
			const dated = all.filter((t) => t.start && t.end);
			const span = dated.length ? { from: dated.map((t) => t.start!).sort()[0], to: dated.map((t) => t.end!).sort().at(-1)! } : null;
			return { p, span, done: all.filter((t) => t.done).length, total: all.length, ms: dated.filter((t) => t.kind === 'milestone') };
		})
	);
	// month ticks, thinned when narrow
	const months = $derived(sc.months.filter((_, i) => sc.px * 30 > 34 || i % 2 === 0));

	function openPhase(id: number) {
		view.filters = { ...view.filters, phases: [id] };
		view.addedPhases = [id]; // an empty phase shows there too
		view.mode = 'full';
		view.save();
	}
	function openTask(t: Task) {
		view.mode = 'full';
		view.save();
		view.focusTask(t.id);
	}
	const dlLabel = (t: Task) => t.title.replace(/^Deadline:\s*/i, '');
</script>

<div class="simple" bind:clientWidth={width}>
	<div class="top">
		<div class="cards">
			{#each upcoming as t, i (t.id)}
				<button class="card dcard" class:next={i === 0 && t.start! >= today} onclick={() => openTask(t)}>
					<span class="muted small">{i === 0 && t.start! >= today ? 'Next public deadline' : 'Public deadline'}</span>
					<b>{dlLabel(t)}</b>
					<span class="big num">{t.start! < today ? (t.done ? 'done' : countdown(t.start!, today)) : countdown(t.start!, today).replace('in ', '')}</span>
					<span class="muted small num">{fmtDate(t.start, { weekday: true, year: true })}{t.aoe ? ' · 23:59 AoE' : ''}</span>
				</button>
			{:else}
				<div class="card muted">No public deadlines yet.</div>
			{/each}
		</div>
		<button class="card checks no-print" onclick={() => { view.mode = 'full'; view.checksOpen = true; view.save(); }}>
			<span class="muted small">Checks</span>
			<span class="big num" class:ok={issueCount === 0}>{issueCount}</span>
			<span class="muted small">{issueCount ? 'open in Full view →' : 'nothing to fix'}</span>
		</button>
	</div>

	<div class="tl" role="table" aria-label="Plan overview">
		<div class="scale" style:margin-left="{NW}px">
			{#each months as m (m.x)}<span style:left="{m.x}px">{m.label}{m.year ? ` ${m.year}` : ''}</span>{/each}
		</div>
		<div class="body">
			<div class="layers" style:left="{NW}px" style:width="{sc.width}px" aria-hidden="true">
				{#each months.slice(1) as m (m.x)}<i class="ml" style:left="{m.x}px"></i>{/each}
				{#if data.plan.confStart && data.plan.confEnd}
					<i class="conf" style:left="{sc.x(data.plan.confStart)}px" style:width="{Math.max(sc.w(data.plan.confStart, data.plan.confEnd), 3)}px"><span>{data.plan.name}</span></i>
				{/if}
				{#if today >= sc.from && today <= sc.to}<i class="today" style:left="{sc.x(today)}px"><span>Today</span></i>{/if}
			</div>
			<div class="row dls" role="row">
				<div class="nm" role="rowheader">Author deadlines</div>
				<div class="tr" role="cell" style:width="{sc.width}px">
					{#each publicMs as t, i (t.id)}
						<button class="ms pub" style:left="{sc.x(t.start!) - 5}px" aria-label="{t.title}, {fmtDate(t.start, { year: true })}" onclick={() => openTask(t)}></button>
						<span class="dl {i % 2 ? 'down' : 'up'}" style:left="{sc.x(t.start!)}px">{dlLabel(t)}<small>{fmtDate(t.start)}{t.aoe ? ' AoE' : ''}</small></span>
					{/each}
				</div>
			</div>
			{#each phases as r (r.p.id)}
				<div class="row ph" role="row" style="--pc:var(--p{r.p.color});--ps:var(--p{r.p.color}s)" onclick={() => openPhase(r.p.id)} onkeydown={(e) => e.key === 'Enter' && openPhase(r.p.id)} tabindex="0" aria-label="{r.p.name}: {r.span ? fmtRange(r.span.from, r.span.to) : 'no dates yet'}, {r.done} of {r.total} done. Open in Full view">
					<div class="nm" role="rowheader"><span class="sw"></span>{r.p.name}<span class="prog num">{r.done} / {r.total}</span></div>
					<div class="tr" role="cell" style:width="{sc.width}px">
						{#if r.span}
							<div class="span" style:left="{sc.x(r.span.from)}px" style:width="{Math.max(sc.w(r.span.from, r.span.to), 4)}px" title="{r.p.name}: {fmtRange(r.span.from, r.span.to, { year: true })}">
								<i style:width="{(r.done / Math.max(1, r.total)) * 100}%"></i>
							</div>
						{:else}
							<span class="nodates">No dates yet</span>
						{/if}
						{#each r.ms as m (m.id)}
							<button class="ms {m.visibility === 'public' ? 'pub' : 'int'}" style:left="{sc.x(m.start!) - 5}px" title="{m.title} · {fmtDate(m.start, { weekday: true })}" aria-label="{m.title}, {fmtDate(m.start)}" onclick={(e) => { e.stopPropagation(); openTask(m); }}></button>
						{/each}
					</div>
				</div>
			{/each}
		</div>
		<div class="legend">
			<span><i class="ms pub"></i> public deadline</span>
			<span><i class="ms int"></i> internal milestone</span>
			<span><i class="lspan"></i> phase span (darker: share done)</span>
			<span><i class="ltoday"></i> today</span>
			<span class="muted">{plural(data.tasks.length, 'item')} · {data.plan.name}</span>
		</div>
	</div>
</div>

<style>
	.simple {
		padding: 20px 24px 32px;
		display: flex;
		flex-direction: column;
		gap: 18px;
		min-width: 0;
		flex: 1;
		overflow: auto;
	}
	.top {
		display: flex;
		gap: 10px;
	}
	.cards {
		display: grid;
		grid-template-columns: repeat(5, 1fr);
		gap: 10px;
		flex: 1;
	}
	.card {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
		text-align: left;
		font: inherit;
		color: inherit;
		cursor: pointer;
		transition: border-color 0.15s ease;
	}
	.card:hover {
		border-color: var(--line-2);
	}
	.card b {
		font-size: 13px;
		line-height: 1.3;
		margin: 2px 0 4px;
		font-weight: 600;
	}
	.card.next {
		border-color: var(--ink);
		box-shadow: inset 0 0 0 1px var(--ink);
	}
	.big {
		font-size: 22px;
		font-weight: 650;
		letter-spacing: -0.02em;
	}
	.big.ok {
		color: var(--ok);
	}
	.small {
		font-size: 11.5px;
	}
	.checks {
		width: 150px;
		flex: none;
	}
	.tl {
		border: 1px solid var(--line);
		border-radius: 8px;
		overflow: hidden;
	}
	.scale {
		position: relative;
		height: 26px;
	}
	.scale span {
		position: absolute;
		top: 0;
		line-height: 26px;
		font-size: 11px;
		color: var(--ink-3);
		padding-left: 5px;
		border-left: 1px solid var(--line);
		white-space: nowrap;
	}
	.body {
		position: relative;
	}
	.layers {
		position: absolute;
		top: 0;
		bottom: 0;
		pointer-events: none;
	}
	.ml {
		position: absolute;
		top: 0;
		bottom: 0;
		border-left: 1px solid var(--line);
	}
	.conf {
		position: absolute;
		top: 0;
		bottom: 0;
		background: var(--conf);
	}
	.conf span {
		position: absolute;
		top: 2px;
		left: 50%;
		transform: translateX(-50%);
		font-size: 10px;
		font-weight: 600;
		white-space: nowrap;
		color: var(--ink-2);
	}
	.today {
		position: absolute;
		top: 0;
		bottom: 0;
		border-left: 1.5px solid var(--today);
		z-index: 3;
	}
	.today span {
		position: absolute;
		top: 2px;
		left: 3px;
		font-size: 10px;
		color: var(--today);
		font-weight: 600;
	}
	.row {
		display: flex;
		align-items: center;
		border-top: 1px solid var(--line);
		position: relative;
		height: 40px;
	}
	.row.dls {
		height: 92px;
	}
	.row.ph {
		cursor: pointer;
		transition: background 0.15s ease;
	}
	.row.ph:hover,
	.row.ph:focus-visible {
		background: var(--surface);
	}
	.nm {
		width: 200px;
		flex: none;
		padding: 0 12px;
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 12.5px;
		font-weight: 550;
	}
	.prog {
		margin-left: auto;
		font-weight: 450;
		color: var(--ink-3);
		font-size: 11px;
	}
	.sw {
		width: 10px;
		height: 10px;
		border-radius: 3px;
		background: var(--ps);
		flex: none;
	}
	.tr {
		position: relative;
		height: 100%;
		flex: none;
	}
	.span {
		position: absolute;
		top: 50%;
		height: 12px;
		margin-top: -6px;
		border-radius: 6px;
		background: var(--pc);
		overflow: hidden;
	}
	.span i {
		position: absolute;
		left: 0;
		top: 0;
		bottom: 0;
		background: var(--ps);
		opacity: 0.55;
	}
	.nodates {
		position: absolute;
		left: 8px;
		top: 50%;
		transform: translateY(-50%);
		padding: 0 4px;
		font-size: 11.5px;
		color: var(--ink-3);
		background: var(--bg);
	}
	.ms {
		position: absolute;
		top: 50%;
		margin-top: -5px;
		width: 10px;
		height: 10px;
		transform: rotate(45deg);
		border-radius: 2px;
		border: 0;
		padding: 0;
		cursor: pointer;
		z-index: 2;
	}
	.ms.pub {
		background: var(--ink);
	}
	.ms.int {
		background: var(--bg);
		box-shadow: inset 0 0 0 1.5px var(--ink);
	}
	.dl {
		position: absolute;
		font-size: 11px;
		line-height: 1.25;
		white-space: nowrap;
		transform: translateX(-50%);
		text-align: center;
		color: var(--ink);
		font-weight: 550;
		pointer-events: none;
	}
	.dl small {
		display: block;
		color: var(--ink-3);
		font-weight: 450;
		font-size: 10.5px;
	}
	.dl::after {
		content: '';
		position: absolute;
		left: 50%;
		width: 1px;
		height: 8px;
		background: var(--line-2);
	}
	.dl.up {
		bottom: calc(50% + 9px);
	}
	.dl.up::after {
		top: 100%;
	}
	.dl.down {
		top: calc(50% + 9px);
	}
	.dl.down::after {
		bottom: 100%;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 18px;
		padding: 10px 16px;
		border-top: 1px solid var(--line);
		font-size: 11.5px;
		color: var(--ink-2);
		align-items: center;
	}
	.legend span {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.legend .ms {
		position: relative;
		top: 0;
		margin: 0 2px;
		width: 8px;
		height: 8px;
		display: inline-block;
	}
	.lspan {
		width: 22px;
		height: 8px;
		border-radius: 4px;
		background: linear-gradient(90deg, var(--p1s) 0 40%, var(--p1) 40%);
		opacity: 0.8;
	}
	.ltoday {
		width: 0;
		height: 12px;
		border-left: 1.5px solid var(--today);
	}
	.legend .muted {
		margin-left: auto;
	}
	@media print {
		.simple {
			padding: 0;
			overflow: visible;
		}
		.card.next {
			box-shadow: none;
		}
	}
</style>
