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
	import Drawer from '#lib/ui/Drawer.svelte';
	import { addDays } from '#lib/core/dates.ts';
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
	const interactive = $derived(width >= 1024);

	// Drag an unscheduled item from the tray onto the chart.
	let ghost = $state<{ id: string; title: string; x: number; y: number; date: string | null } | null>(null);
	function trayDrag(e: PointerEvent, id: string) {
		if (!interactive || e.button !== 0) return;
		const t = plan.task(id);
		if (!t) return;
		const x0 = e.clientX;
		const y0 = e.clientY;
		const move = (ev: PointerEvent) => {
			if (!ghost && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
			ghost = { id, title: t.title, x: ev.clientX, y: ev.clientY, date: gantt?.dateAtClient(ev.clientX, ev.clientY) ?? null };
		};
		const up = () => {
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
			const g = ghost;
			ghost = null;
			if (g?.date) {
				const len = t.kind === 'milestone' ? 1 : t.kind === 'buffer' ? 5 : 3;
				plan.reschedule({ type: 'set', taskId: id, start: g.date, end: addDays(g.date, len - 1) });
			}
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
	}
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
				<Gantt bind:this={gantt} {scale} {today} onopen={open} {interactive} />
				{#if view.drawerId}<Drawer id={view.drawerId} />{:else if view.checksOpen}<ValidationPanel {issues} />{/if}
			</div>
			<Tray ondragstart={interactive ? trayDrag : undefined} />
			{#if !interactive}<p class="ro no-print">Read-only on small screens: editing needs a window at least 1024 px wide.</p>{/if}
		{/if}
	</div>
{/if}

{#if ghost}
	<div class="dragghost" style:left="{ghost.x + 12}px" style:top="{ghost.y + 8}px" aria-hidden="true">
		{ghost.title}<span>{ghost.date ? `→ ${ghost.date}` : 'drop on the chart'}</span>
	</div>
{/if}

<style>
	.dragghost {
		position: fixed;
		z-index: 90;
		background: var(--ink);
		color: var(--bg);
		border-radius: 6px;
		padding: 5px 10px;
		font-size: 12px;
		box-shadow: var(--shadow);
		pointer-events: none;
		display: flex;
		gap: 8px;
	}
	.dragghost span {
		opacity: 0.7;
		font-variant-numeric: tabular-nums;
	}
	.ro {
		margin: 0;
		padding: 6px 16px;
		font-size: 12px;
		color: var(--ink-3);
		background: var(--surface);
		border-top: 1px solid var(--line);
	}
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
