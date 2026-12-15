<script lang="ts">
	import { plan } from '#lib/client/plan.svelte.ts';
	import { planRange } from '#lib/gantt/scale.ts';
	import { todayLocal } from '#lib/core/dates.ts';
	import HeatmapGrid from '#lib/gantt/HeatmapGrid.svelte';
	import EmptyPlan from '#lib/ui/EmptyPlan.svelte';
	import type { Unit } from '#lib/core/heatmap.ts';

	let { data } = $props();
	$effect.pre(() => {
		plan.init(data.planData, data.undo);
	});
	const range = $derived(plan.data ? planRange(plan.data, todayLocal()) : null);
	let unit = $state<Unit>('week');
</script>

<svelte:head><title>Workload · {plan.data?.plan.name ?? 'Timeline planner'}</title></svelte:head>

{#if !plan.data || !range}
	<EmptyPlan />
{:else}
	<div class="content wide">
		<div class="head">
			<div>
				<h1>Workload</h1>
				<p class="sub">Estimated hours each role carries, {unit === 'day' ? 'day by day' : 'week by week'}. Set a task's workload from 1 (light) to 5 (very high) to make crunch times stand out; admins set the hours per level under Plan settings. Milestones carry no workload.</p>
			</div>
			<div class="seg" role="group" aria-label="Columns">
				<button aria-pressed={unit === 'day'} onclick={() => (unit = 'day')}>Days</button>
				<button aria-pressed={unit === 'week'} onclick={() => (unit = 'week')}>Weeks</button>
			</div>
		</div>
		<div class="scroller"><HeatmapGrid from={range.from} to={range.to} {unit} /></div>
	</div>
{/if}

<style>
	.wide {
		max-width: none;
	}
	.head {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 16px;
	}
	.scroller {
		overflow-x: auto;
		padding-bottom: 12px;
	}
</style>
