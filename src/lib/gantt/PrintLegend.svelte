<script lang="ts">
	import { plan } from '#lib/client/plan.svelte.ts';
	import { view } from './view.svelte.ts';
	import { fmtDate } from '#lib/core/format.ts';
	import { todayLocal } from '#lib/core/dates.ts';

	const f = $derived(view.filters);
	const filters = $derived(
		[
			f.roles.length ? `roles ${f.roles.join(', ')}` : '',
			f.phases.length ? `phases ${f.phases.map((id) => plan.phase(id)?.name).join(', ')}` : '',
			f.hideDone ? 'done hidden' : '',
			f.when === 'overdue' ? 'overdue only' : f.when === 'week' ? 'overdue or this week' : ''
		].filter(Boolean)
	);
</script>

{#snippet flame()}<svg class="flame" viewBox="0 0 10 12" aria-hidden="true"><path d="M5 0c.4 2-1.8 3-2.6 4.8C1.6 6.6 2 9 3.4 10.2 2.9 8.8 3.6 7.7 4.4 7c-.1 1.4.7 2.2 1.4 2.6.2-.9.9-1.3 1.2-2.2.8 1.1.8 2.1.3 2.9C9.6 9.4 10 6.8 8.7 4.9 8.3 6 7.7 6.4 7.2 6.6 7.8 4.2 6.6 1.4 5 0z" /></svg>{/snippet}

<div class="print-only plegend">
	<div class="ph">
		<b>{plan.data?.plan.name} · timeline</b>
		<span>Printed {fmtDate(todayLocal(), { weekday: true, year: true })} · zoom: {view.zoom} · {filters.length ? 'filtered: ' + filters.join('; ') : 'no filters'}</span>
	</div>
	<div class="items">
		<span><i class="bar"></i> task (phase colour)</span>
		<span><i class="bar pill"></i> one day</span>
		<span><i class="bar done"></i> done</span>
		<span><i class="bar buffer"></i> buffer</span>
		<span><i class="ms pub"></i> public deadline</span>
		<span><i class="ms"></i> internal milestone</span>
		<span>📌 pinned · AoE = 23:59 UTC−12</span>
		<span>{@render flame()} workload 4 · {@render flame()}{@render flame()} workload 5</span>
		<span><i class="hol"></i> holiday</span>
		<span><i class="today"></i> today</span>
		<span>→ / ← hand-off out / in</span>
	</div>
</div>

<style>
	.plegend {
		display: none;
		padding: 0 0 6px;
		font-size: 9pt;
		color: #333;
	}
	.ph {
		display: flex;
		justify-content: space-between;
		margin-bottom: 4px;
	}
	.items {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
	}
	.items span {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}
	i {
		display: inline-block;
	}
	.bar {
		width: 18px;
		height: 7px;
		border-radius: 2px;
		background: var(--p1);
	}
	.bar.pill {
		width: 8px;
		border-radius: 4px;
	}
	.bar.done {
		opacity: 0.45;
	}
	.bar.buffer {
		background: repeating-linear-gradient(135deg, #bbb 0 1px, transparent 1px 3px);
	}
	.ms {
		width: 7px;
		height: 7px;
		transform: rotate(45deg);
		box-shadow: inset 0 0 0 1.3px #222;
	}
	.ms.pub {
		background: #222;
	}
	.flame {
		width: 7px;
		height: 9px;
		fill: #d97a2b;
	}
	.flame + .flame {
		margin-left: -3px;
	}
	.hol {
		width: 12px;
		height: 9px;
		background: rgba(214, 170, 60, 0.3);
	}
	.today {
		width: 0;
		height: 10px;
		border-left: 1.5px solid #c2410c;
	}
	@media print {
		.plegend {
			display: block;
		}
	}
</style>
