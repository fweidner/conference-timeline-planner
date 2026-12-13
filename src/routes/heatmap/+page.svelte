<script lang="ts">
	import { plan } from '#lib/client/plan.svelte.ts';
	import { planRange } from '#lib/gantt/scale.ts';
	import { todayLocal } from '#lib/core/dates.ts';
	import HeatmapGrid from '#lib/gantt/HeatmapGrid.svelte';
	import EmptyPlan from '#lib/ui/EmptyPlan.svelte';

	let { data } = $props();
	$effect.pre(() => {
		plan.init(data.planData, data.undo);
	});
	const range = $derived(plan.data ? planRange(plan.data, todayLocal()) : null);
</script>

<svelte:head><title>Workload · {plan.data?.plan.name ?? 'Timeline planner'}</title></svelte:head>

{#if !plan.data || !range}
	<EmptyPlan />
{:else}
	<div class="content wide">
		<h1>Workload</h1>
		<p class="sub">How much each role carries, week by week. It replaces the free-text "APC workload" column of last year's sheet: set a task's workload to high or very high to make crunch weeks stand out.</p>
		<div class="scroller"><HeatmapGrid from={range.from} to={range.to} /></div>
	</div>
{/if}

<style>
	.wide {
		max-width: none;
	}
	.scroller {
		overflow-x: auto;
		padding-bottom: 12px;
	}
</style>
