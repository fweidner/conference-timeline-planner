<script lang="ts">
	import { resolve } from '$app/paths';
	import { plan } from '#lib/client/plan.svelte.ts';
	import { canEdit } from '#lib/client/access.ts';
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
	import PrintLegend from '#lib/gantt/PrintLegend.svelte';
	import MobileList from '#lib/gantt/MobileList.svelte';
	import Popover from '#lib/gantt/Popover.svelte';
	import { addDays } from '#lib/core/dates.ts';
	import Icon from '#lib/ui/Icon.svelte';
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';

	let { data } = $props();
	let urlApplied = false;
	$effect.pre(() => {
		plan.init(data.planData, data.undo);
		if (!urlApplied) {
			urlApplied = true;
			view.applyUrl(page.url.searchParams, data.planData?.roles.map((r) => r.code) ?? []);
		}
		view.load(data.prefs);
	});
	// keep the address in step with a week filter, so the view can be bookmarked or reloaded
	$effect(() => {
		const { week, roles } = view.filters;
		const u = new URL(location.href);
		if (week) {
			u.searchParams.set('week', week);
			if (roles.length) u.searchParams.set('role', roles.join(','));
			else u.searchParams.delete('role');
		} else {
			u.searchParams.delete('week');
			u.searchParams.delete('role');
		}
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- the current address, query changed
		if (u.href !== location.href) replaceState(u, page.state);
	});

	const today = todayLocal();
	let width = $state(1200);
	let gantt = $state<ReturnType<typeof Gantt>>();

	const range = $derived(plan.data ? planRange(plan.data, today) : { from: today, to: today });
	const px = $derived(
		view.zoom === 'fit' ? Math.max(0.8, (width - view.labelWidth - (view.checksOpen ? 320 : 0) - 16) / (toDay(range.to) - toDay(range.from) + 1)) : ZOOM_PX[view.zoom]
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
	/** The drawer and the Checks panel share one side column: showing Checks closes the drawer. */
	function toggleChecks() {
		if (view.drawerId) {
			view.drawerId = null;
			view.checksOpen = true;
		} else view.checksOpen = !view.checksOpen;
	}
	function newItem() {
		const sel = view.selected ? plan.task(view.selected) : null;
		const phaseId = sel?.phaseId ?? plan.data?.phases.find((p) => !p.isHandoff)?.id;
		if (phaseId !== undefined) gantt?.addItem(phaseId);
	}

	/** Admins: add a phase (before Hand-offs) and start naming it in place. */
	async function newPhase() {
		const id = await plan.addPhase(plan.freePhaseName('New phase'));
		if (id === null) return;
		view.addedPhases = [...view.addedPhases, id];
		gantt?.renamePhase(id);
	}

	// Compare with a snapshot: changed dates get a ghost bar at their old position.
	const ghosts = $derived.by(() => {
		const out: Record<string, { start: string | null; end: string | null }> = {};
		if (!data.compare || !plan.data) return out;
		const now = new Map(plan.data.tasks.map((t) => [t.id, t]));
		for (const o of data.compare.tasks) {
			const t = now.get(o.id);
			if (t && (t.start !== o.start || t.end !== o.end)) out[o.id] = { start: o.start, end: o.end };
		}
		return out;
	});
	const compareStats = $derived.by(() => {
		if (!data.compare || !plan.data) return null;
		const ids = new Set(plan.data.tasks.map((t) => t.id));
		const old = new Set(data.compare.tasks.map((t) => t.id));
		return { moved: Object.keys(ghosts).length, added: [...ids].filter((i) => !old.has(i)).length, removed: [...old].filter((i) => !ids.has(i)).length };
	});

	/** Print / save as PDF: landscape A4 or A3, the current zoom and filters, with a legend. */
	let printZoom = $state(1);
	let pageSize = $state<'A4' | 'A3' | null>(null);
	function printAs(size: 'A4' | 'A3') {
		// printable width at 96 dpi, landscape, 8 mm margins
		const widthPx = ((size === 'A3' ? 420 : 297) - 16) * (96 / 25.4);
		const chart = document.querySelector('.g-inner') as HTMLElement | null;
		printZoom = view.mode === 'simple' || !chart ? 1 : Math.min(1, widthPx / chart.scrollWidth);
		pageSize = size;
		setTimeout(() => {
			print();
			pageSize = null;
		}, 50);
	}
	const wide = $derived(width >= 1024);
	const interactive = $derived(wide && canEdit());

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
	{#if pageSize}{@html `<style>@page { size: ${pageSize} landscape; margin: 8mm; }</style>`}{:else if view.mode === 'simple'}<style>@page { size: A4 landscape; margin: 10mm; }</style>{/if}
</svelte:head>

{#if !plan.data}
	<EmptyPlan />
{:else}
	<div class="page" bind:clientWidth={width} style="--print-zoom:{printZoom}">
		<PrintLegend />
		<div class="toolbar no-print" class:hidden={width < 768}>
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
				<button class="btn" aria-pressed={view.checksOpen} onclick={toggleChecks}>
					<Icon name="alert" /> Checks <span class="count" class:warn={serious > 0} class:ok={issues.length === 0}>{issues.length}</span>
				</button>
			{/if}
			{#if view.mode === 'full' && interactive}
				<button class="btn" onclick={newItem} title="Add an item (to the phase of the selected item, or the first phase)"><Icon name="plus" /> Item</button>
				{#if page.data.user?.isAdmin}
					<button class="btn" onclick={newPhase} title="Add a phase (before Hand-offs). Rename, recolour, reorder or delete a phase from the ⋯ on its row."><Icon name="plus" /> Phase</button>
				{/if}
			{/if}
			{#if canEdit()}<button class="btn ghost" onclick={() => plan.undo()} disabled={!plan.undoLabel} title="Undo your last change (Ctrl+Z)"><Icon name="undo" /> Undo</button>{/if}
			<Popover label={canEdit() ? 'Print or import' : 'Print'} width={240} align="right">
				{#snippet button()}<Icon name="dl" /> Print{/snippet}
				<h3>This view as PDF</h3>
				<button class="opt-l pbtn" onclick={() => printAs('A4')}>A4 landscape <span class="meta">fits the width</span></button>
				<button class="opt-l pbtn" onclick={() => printAs('A3')}>A3 landscape <span class="meta">larger</span></button>
				<p class="hint">PDF uses the current zoom and filters: choose “Save as PDF” in the print dialog.</p>
				{#if canEdit()}<a class="opt-l pbtn" href={resolve('/import')}><Icon name="up" /> Import a spreadsheet…</a>{/if}
			</Popover>
		</div>
		{#if data.compare && compareStats}
			<div class="compare no-print" role="status">
				<Icon name="eye" /> Comparing with snapshot <b>“{data.compare.name}”</b> ({data.compare.createdAt.slice(0, 10)}): {compareStats.moved} moved, {compareStats.added} added, {compareStats.removed} removed. Dashed outlines show old positions.
				<a class="btn sm" href={resolve('/timeline')}>Stop comparing</a>
			</div>
		{/if}
		{#if width < 768}
			<MobileList {today} />
		{:else if view.mode === 'simple'}
			<SimpleView {today} issueCount={issues.length} />
		{:else}
			<div class="body">
				<Gantt bind:this={gantt} {scale} {today} onopen={open} {interactive} details={wide} {ghosts} />
				{#if view.drawerId}<Drawer id={view.drawerId} />{:else if view.checksOpen}<ValidationPanel {issues} />{/if}
			</div>
			<Tray ondragstart={interactive ? trayDrag : undefined} />
			{#if !wide && canEdit()}<p class="ro no-print">Read-only on small screens: editing needs a window at least 1024 px wide.</p>{/if}
		{/if}
	</div>
{/if}

{#if ghost}
	<div class="dragghost" style:left="{ghost.x + 12}px" style:top="{ghost.y + 8}px" aria-hidden="true">
		{ghost.title}<span>{ghost.date ? `→ ${ghost.date}` : 'drop on the chart'}</span>
	</div>
{/if}

<style>
	.compare {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 7px 16px;
		font-size: 12.5px;
		background: var(--sel);
		border-bottom: 1px solid var(--line);
		flex: none;
	}
	.compare .btn {
		margin-left: auto;
	}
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
	/* tablets: the toolbar wraps onto a second line instead of widening the page */
	@media (max-width: 1023px) {
		.toolbar {
			flex-wrap: wrap;
			height: auto;
			min-height: 48px;
			padding: 6px 16px;
		}
	}
	.toolbar.hidden {
		display: none;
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
	.pbtn {
		width: 100%;
		border: 0;
		background: none;
		text-align: left;
		text-decoration: none;
		color: var(--ink);
	}
	@media print {
		.page {
			height: auto;
			display: block;
		}
		.body {
			display: block;
		}
		.body :global(aside),
		.body :global(.tray) {
			display: none !important;
		}
		.body :global(.gantt) {
			zoom: var(--print-zoom);
		}
		.body :global(.g-scroll) {
			overflow: visible !important;
			height: auto !important;
		}
		.body :global(.g-head),
		.body :global(.g-cell),
		.body :global(.g-corner) {
			position: static !important;
		}
		.body :global(.g-row),
		.body :global(.g-phase) {
			break-inside: avoid;
		}
	}
</style>
