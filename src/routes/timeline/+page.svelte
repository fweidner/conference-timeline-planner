<script lang="ts">
	import { plan } from '#lib/client/plan.svelte.ts';
	import { view } from '#lib/gantt/view.svelte.ts';
	import { makeScale, planRange, ZOOM_PX, ZOOMS, type Zoom } from '#lib/gantt/scale.ts';
	import { todayLocal, toDay } from '#lib/core/dates.ts';
	import { validate } from '#lib/core/validate.ts';
	import Gantt from '#lib/gantt/Gantt.svelte';
	import SimpleView from '#lib/gantt/SimpleView.svelte';
	import FilterBar from '#lib/gantt/FilterBar.svelte';
	import LayerPanel from '#lib/gantt/LayerPanel.svelte';
	import ValidationPanel from '#lib/gantt/ValidationPanel.svelte';
	import Tray from '#lib/gantt/Tray.svelte';
	import EmptyPlan from '#lib/ui/EmptyPlan.svelte';
	import Icon from '#lib/ui/Icon.svelte';

	let { data } = $props();
	$effect.pre(() => {
		plan.init(data.planData, data.undo);
		view.load(data.prefs, data.roles);
	});

	const today = todayLocal();
	let width = $state(1200);
	let gantt = $state<ReturnType<typeof Gantt>>();

	const range = $derived(plan.data ? planRange(plan.data, today) : { from: today, to: today });
	const px = $derived(
		view.zoom === 'fit' ? Math.max(0.8, (width - 360 - (view.checksOpen ? 320 : 0) - 16) / (toDay(range.to) - toDay(range.from) + 1)) : ZOOM_PX[view.zoom]
	);
	const scale = $derived(makeScale(range.from, range.to, px));
	const issues = $derived(
		plan.data
			? validate({
					tasks: plan.data.tasks,
					deps: plan.data.deps,
					holidays: view.layers.holidays ? plan.data.holidays : [],
					conferences: plan.data.conferences,
					traditionsOff: view.layers.traditionsOff
				})
			: []
	);
	const serious = $derived(issues.filter((i) => i.severity !== 'info').length);

	function setZoom(z: Zoom) {
		view.zoom = z;
		view.save();
		if (z !== 'fit') setTimeout(() => gantt?.scrollToDate(view.selected ? (plan.task(view.selected)?.start ?? today) : today, false), 0);
	}
	function setMode(m: 'full' | 'simple') {
		view.mode = m;
		view.save();
	}
	let scrolledInitially = false;
	$effect(() => {
		if (gantt && plan.data && !scrolledInitially && view.mode === 'full') {
			scrolledInitially = true;
			setTimeout(() => gantt?.scrollToDate(today < range.from ? range.from : today, false), 0);
		}
	});
	const open = (id: string) => (view.drawerId = id);
</script>

<svelte:head>
	<title>Timeline · {plan.data?.plan.name ?? 'Timeline planner'}</title>
	{#if view.mode === 'simple'}<style>@page { size: A4 landscape; margin: 10mm; }</style>{/if}
</svelte:head>

{#if !plan.data}
	<EmptyPlan />
{:else}
	<div class="page" bind:clientWidth={width}>
		<div class="toolbar no-print">
			<div class="seg" role="group" aria-label="View">
				<button aria-pressed={view.mode === 'full'} onclick={() => setMode('full')}>Full</button>
				<button aria-pressed={view.mode === 'simple'} onclick={() => setMode('simple')}>Simple</button>
			</div>
			{#if view.mode === 'full'}
				<div class="seg" role="group" aria-label="Zoom">
					{#each ZOOMS as z (z.id)}<button aria-pressed={view.zoom === z.id} onclick={() => setZoom(z.id)}>{z.label}</button>{/each}
				</div>
				<button class="btn" onclick={() => gantt?.scrollToDate(today)}><Icon name="cal" /> Today</button>
				<span class="vsep"></span>
				<FilterBar />
			{/if}
			<span class="spacer"></span>
			{#if view.mode === 'full'}
				<LayerPanel />
				<button class="btn" aria-pressed={view.checksOpen} onclick={() => (view.checksOpen = !view.checksOpen)}>
					<Icon name="alert" /> Checks <span class="count" class:warn={serious > 0} class:ok={issues.length === 0}>{issues.length}</span>
				</button>
			{/if}
			<button class="btn ghost" onclick={() => plan.undo()} disabled={!plan.undoLabel} title="Undo your last change (Ctrl+Z)"><Icon name="undo" /> Undo</button>
			<button class="btn ghost" onclick={() => print()} title="Print or save as PDF"><Icon name="print" /></button>
		</div>
		{#if view.mode === 'simple'}
			<SimpleView {today} issueCount={issues.length} />
		{:else}
			<div class="body">
				<Gantt bind:this={gantt} {scale} {today} onopen={open} />
				{#if view.checksOpen}<ValidationPanel {issues} />{/if}
			</div>
			<Tray />
		{/if}
	</div>
{/if}

<style>
	.page {
		display: flex;
		flex-direction: column;
		height: calc(100vh - 48px);
		min-height: 0;
	}
	.toolbar {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 48px;
		padding: 0 16px;
		border-bottom: 1px solid var(--line);
		flex: none;
	}
	.body {
		display: flex;
		flex: 1;
		min-height: 0;
	}
	.body :global(.gantt) {
		display: flex;
		flex-direction: column;
		min-height: 0;
	}
	.body :global(.g-scroll) {
		flex: 1;
		min-height: 0;
	}
	@media print {
		.page {
			height: auto;
		}
	}
</style>
