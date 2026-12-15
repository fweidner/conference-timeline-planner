<script lang="ts">
	import { tick } from 'svelte';
	import { plan } from '#lib/client/plan.svelte.ts';
	import { view } from './view.svelte.ts';
	import type { Scale } from './scale.ts';
	import { activeFilterCount, matches } from '#lib/core/filters.ts';
	import { page } from '$app/state';
	import PhaseMenu from './PhaseMenu.svelte';
	import { occurrences } from '#lib/core/recurrence.ts';
	import { addDays, spanDays, toDay, type ISODate } from '#lib/core/dates.ts';
	import { applyEdit, type Edit } from '#lib/core/engine.ts';
	import { countdown, fmtDate, fmtRange, plural } from '#lib/core/format.ts';
	import { WORKLOAD_HIGH, type Phase, type Task } from '#lib/core/types.ts';
	import Icon from '#lib/ui/Icon.svelte';
	import { toasts } from '#lib/client/toast.svelte.ts';
	import RoleChip from '#lib/ui/RoleChip.svelte';
	import RolePicker from '#lib/ui/RolePicker.svelte';
	import { LABEL_MAX, LABEL_MIN } from './scale.ts';
	import HeatmapGrid from './HeatmapGrid.svelte';
	import { resolvePlaceholders } from '#lib/core/placeholders.ts';

	let {
		scale,
		today,
		onopen,
		height = '100%',
		interactive = true,
		details = interactive,
		ghosts = {},
		children
	}: {
		scale: Scale;
		today: ISODate;
		onopen?: (id: string) => void;
		height?: string;
		interactive?: boolean;
		/** Rows have a button that opens the item: a pen to edit it, an eye where it can only be read. */
		details?: boolean;
		/** Old positions to draw as ghost bars (snapshot compare). */
		ghosts?: Record<string, { start: string | null; end: string | null }>;
		children?: import('svelte').Snippet<[{ rowsY: Record<string, number> }]>;
	} = $props();

	const LW = $derived(view.labelWidth);
	const PH = 34;
	const RH = 28;

	const data = $derived(plan.data!);
	/** Admins manage phases right here; while nothing is filtered, empty phases show so items can be added to them. */
	const managePhases = $derived(interactive && !!page.data.user?.isAdmin);
	const showEmpty = $derived(managePhases && activeFilterCount(view.filters) === 0);
	type Row = { kind: 'phase'; phase: Phase; items: Task[]; done: number; y: number; from: ISODate | null; to: ISODate | null } | { kind: 'task'; task: Task; phase: Phase; y: number };

	// items you change stay on screen until the filters next change
	const mine = $derived(new Set(plan.mine));
	const rows = $derived.by((): Row[] => {
		const out: Row[] = [];
		let y = 0;
		for (const p of data.phases) {
			const items = data.tasks
				.filter((t) => t.phaseId === p.id && t.start && (matches(t, view.filters, today) || mine.has(t.id)))
				.sort((a, b) => a.start!.localeCompare(b.start!) || Number(a.kind === 'milestone') - Number(b.kind === 'milestone') || a.sort - b.sort);
			if (!items.length && !showEmpty && !(managePhases && view.addedPhases.includes(p.id))) continue;
			const starts = items.map((t) => t.start!).sort();
			const ends = items.map((t) => lastEnd(t)).sort();
			out.push({ kind: 'phase', phase: p, items, done: items.filter((t) => t.done).length, y, from: starts[0] ?? null, to: ends[ends.length - 1] ?? null });
			y += PH;
			if (view.collapsed.includes(p.id)) continue;
			for (const t of items) {
				out.push({ kind: 'task', task: t, phase: p, y });
				y += RH;
			}
		}
		return out;
	});
	const bodyHeight = $derived(rows.length ? rows[rows.length - 1].y + (rows[rows.length - 1].kind === 'phase' ? PH : RH) : 0);
	const rowsY = $derived(Object.fromEntries(rows.filter((r) => r.kind === 'task').map((r) => [(r as { task: Task }).task.id, r.y])));
	const shownPhases = $derived(rows.filter((r) => r.kind === 'phase').map((r) => r.phase.id));
	const taskRows = $derived(rows.filter((r): r is Extract<Row, { kind: 'task' }> => r.kind === 'task'));

	function lastEnd(t: Task): ISODate {
		const occ = occurrences(t.start, t.end, t.recurrence);
		return occ.length ? occ[occ.length - 1].end : t.end!;
	}
	const len = (t: Task) => spanDays(t.start!, t.end!);
	/** Message text whose referenced dates changed since it was last copied. */
	const stale = (t: Task) => {
		const m = t.messageTemplate;
		return !!m?.copiedValues && resolvePlaceholders(`${m.subject}\n${m.body}`, (id) => plan.task(id), m.copiedValues).changed.length > 0;
	};
	const anchor = $derived(data.plan.anchorTaskId ? plan.task(data.plan.anchorTaskId) : null);
	const inRange = (d: ISODate | null | undefined) => !!d && d >= scale.from && d <= scale.to;

	// ----- dependencies of the selected / hovered task -----
	const focusId = $derived(view.hovered ?? view.selected);
	const depPaths = $derived.by(() => {
		if (!focusId || rowsY[focusId] === undefined) return [];
		const out: { d: string; x: number; y: number; bad: boolean }[] = [];
		for (const dep of data.deps) {
			if (dep.from !== focusId && dep.to !== focusId) continue;
			const a = plan.task(dep.from);
			const b = plan.task(dep.to);
			if (!a?.end || !b?.start || rowsY[a.id] === undefined || rowsY[b.id] === undefined) continue;
			const x1 = scale.x(a.end) + scale.px;
			// leave the predecessor from the bottom of its bar and run along the bottom of its row: the label sits
			// in the middle of the row, and a line through it reads as strikethrough
			const sx = Math.max(scale.x(a.start ?? a.end) + 1, x1 - 4);
			const yBar = rowsY[a.id] + 21;
			const yRun = rowsY[a.id] + RH - 3;
			const x2 = scale.x(b.start);
			const y2 = rowsY[b.id] + RH / 2;
			const mid = x2 - 8 > x1 + 6 ? x2 - 8 : x1 + 8;
			out.push({ d: `M${sx} ${yBar} V${yRun} H${mid} V${y2} H${x2}`, x: x2, y: y2, bad: toDay(b.start) < toDay(a.end) + dep.lag });
		}
		return out;
	});

	// ----- tooltip -----
	let tip = $state<{ x: number; y: number; t: Task; occ?: { start: string; end: string } } | null>(null);
	function showTip(e: MouseEvent, t: Task, occ?: { start: string; end: string }) {
		if (drag) return;
		tip = { x: e.clientX, y: e.clientY, t, occ };
		view.hovered = t.id;
	}
	function hideTip() {
		tip = null;
		view.hovered = null;
	}
	const due = (t: Task) => (t.done ? 'done' : countdown(t.kind === 'milestone' ? t.start! : t.end!, today));

	// ----- selection & keyboard -----
	let scroller: HTMLDivElement;
	function select(id: string) {
		view.select(id);
	}
	async function scrollToTask(id: string, smooth = true) {
		await tick();
		const y = rowsY[id];
		const t = plan.task(id);
		if (y === undefined || !t?.start || !scroller) return;
		const top = y - scroller.clientHeight / 2 + 60;
		const left = scale.x(t.start) - (scroller.clientWidth - LW) / 3;
		scroller.scrollTo({ top: Math.max(0, top), left: Math.max(0, left), behavior: smooth && !reduced() ? 'smooth' : 'auto' });
	}
	const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
	$effect(() => {
		const id = view.scrollTo;
		if (id) {
			view.scrollTo = null;
			const t = plan.task(id);
			if (t && view.collapsed.includes(t.phaseId)) view.toggleCollapsed(t.phaseId);
			scrollToTask(id);
		}
	});
	// ----- drag, resize, rename (milestone 4) -----
	type Drag = { id: string; mode: 'move' | 'start' | 'end'; x0: number; days: number; moved: boolean; occ: string | null };
	let drag = $state<Drag | null>(null);
	let renaming = $state<string | null>(null);

	function editFor(t: Task, d: Drag): Edit {
		if (d.mode === 'start') return { type: 'start', taskId: t.id, start: addDays(t.start!, d.days) };
		if (d.mode === 'end') return { type: 'end', taskId: t.id, end: addDays(t.end!, d.days) };
		return { type: 'move', taskId: t.id, start: addDays(t.start!, d.days) };
	}
	/** The task as drawn: while dragging, its preview dates (through the engine's own edit rules). */
	function disp(t: Task): Task {
		if (!drag || drag.id !== t.id || !drag.days || !t.start || drag.occ) return t;
		const r = applyEdit(t, editFor(t, drag));
		return 'dates' in r ? { ...t, start: r.dates.start, end: r.dates.end } : t;
	}
	function startDrag(e: PointerEvent, t: Task, occ: string | null = null) {
		if (!interactive || e.button !== 0 || !t.start) return;
		const mode = ((e.target as HTMLElement).dataset.mode as Drag['mode']) ?? 'move';
		drag = { id: t.id, mode: t.kind === 'milestone' || occ ? 'move' : mode, x0: e.clientX, days: 0, moved: false, occ };
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		tip = null;
	}
	function moveDrag(e: PointerEvent) {
		if (!drag) return;
		const dx = e.clientX - drag.x0;
		drag.moved ||= Math.abs(dx) > 3;
		drag.days = Math.round(dx / scale.px);
	}
	function endDrag(t: Task) {
		const d = drag;
		drag = null;
		if (!d) return;
		if (!d.moved || !d.days) {
			select(t.id);
			return;
		}
		select(t.id);
		if (t.recurrence && d.occ) {
			plan.occurrenceEdit = { taskId: t.id, occStart: d.occ, days: d.days };
			return;
		}
		plan.reschedule(editFor(t, d));
	}
	function cancelDrag(e: KeyboardEvent) {
		if (drag && e.key === 'Escape') drag = null;
	}
	// ----- item column width -----
	function setLabelWidth(w: number) {
		view.labelWidth = Math.round(Math.min(LABEL_MAX, Math.max(LABEL_MIN, w)));
		view.save();
	}
	function startResize(e: PointerEvent) {
		if (e.button !== 0) return;
		e.preventDefault();
		const x0 = e.clientX;
		const w0 = LW;
		const move = (ev: PointerEvent) => (view.labelWidth = Math.round(Math.min(LABEL_MAX, Math.max(LABEL_MIN, w0 + ev.clientX - x0))));
		const up = () => {
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
			document.body.classList.remove('col-resizing');
			view.save();
		};
		document.body.classList.add('col-resizing');
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
	}

	// ----- add an item from a phase row -----
	/** New items start on today (or at the phase's start when today is outside it) and go through the engine for their dates. */
	export async function addItem(phaseId: number) {
		const row = rows.find((r) => r.kind === 'phase' && r.phase.id === phaseId) as Extract<Row, { kind: 'phase' }> | undefined;
		const from = row?.from ?? null;
		const to = row?.to ?? null;
		const t = await plan.create({ title: 'New item', phaseId });
		if (!t) return;
		const start = from && to && (today < from || today > to) ? from : today;
		await plan.reschedule({ type: 'set', taskId: t.id, start, end: addDays(start, 2) });
		if (view.collapsed.includes(phaseId)) view.toggleCollapsed(phaseId);
		view.focusTask(t.id);
		onopen?.(t.id);
		await tick();
		renaming = t.id;
		await tick();
		// focus the title so typing names the new item (and cannot re-press the + button)
		const box = document.querySelector<HTMLInputElement>(`#row-${CSS.escape(t.id)} input.rename`);
		box?.focus();
		box?.select();
	}

	// ----- rename a phase (admins) -----
	let renamingPhase = $state<number | null>(null);
	/** Opens the phase name for editing and scrolls its header into view. */
	export async function renamePhase(id: number) {
		if (!managePhases) return;
		renamingPhase = id;
		await tick();
		const row = rows.find((r) => r.kind === 'phase' && r.phase.id === id);
		if (row && scroller) scroller.scrollTo({ top: Math.max(0, row.y - scroller.clientHeight / 3), behavior: reduced() ? 'auto' : 'smooth' });
		const box = document.querySelector<HTMLInputElement>(`#phase-${id} input.rename`);
		box?.focus();
		box?.select();
	}
	/** The name of the phase that already has the name being typed (names are unique); null when it is free. */
	let phaseClash = $state<string | null>(null);
	/** Enter with a taken name keeps the box open (its message says why); leaving the box then keeps the old name. */
	async function savePhaseName(p: Phase, v: string, enter = false) {
		if (renamingPhase !== p.id) return; // Enter already saved; the blur that follows must not save again
		const clash = plan.phaseNamed(v, p.id);
		if (clash && enter) {
			phaseClash = clash.name;
			return;
		}
		renamingPhase = null;
		phaseClash = null;
		if (clash) return toasts.show(`The name stays “${p.name}”: there is already a phase called “${clash.name}”.`, 'err');
		const name = v.trim();
		if (name && name !== p.name) await plan.updatePhase(p.id, { name });
	}

	async function rename(t: Task, v: string) {
		if (renaming !== t.id) return; // Enter already saved; the blur that follows must not save again
		renaming = null;
		const title = v.trim();
		if (title && title !== t.title) await plan.patch(t.id, { title });
	}

	/** The date under a screen position on the chart, or null outside the time area (tray drops). */
	export function dateAtClient(clientX: number, clientY: number): ISODate | null {
		if (!scroller) return null;
		const r = scroller.getBoundingClientRect();
		if (clientX < r.left + LW || clientX > r.right || clientY < r.top || clientY > r.bottom) return null;
		return scale.dateAt(clientX - r.left - LW + scroller.scrollLeft);
	}

	$effect(() => {
		const d = view.focusDate;
		if (d && scroller) {
			view.focusDate = null;
			setTimeout(() => scrollToDate(d), 50);
		}
	});

	export function scrollToDate(d: ISODate, smooth = true) {
		scroller?.scrollTo({ left: Math.max(0, scale.x(d) - (scroller.clientWidth - LW) / 3), behavior: smooth && !reduced() ? 'smooth' : 'auto' });
	}

	function onkeydown(e: KeyboardEvent) {
		if ((e.target as HTMLElement).closest('input, textarea, select')) return;
		const ids = taskRows.map((r) => r.task.id);
		const i = view.selected ? ids.indexOf(view.selected) : -1;
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			const j = e.key === 'ArrowDown' ? Math.min(ids.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1);
			if (ids[j]) {
				select(ids[j]);
				document.getElementById(`row-${ids[j]}`)?.scrollIntoView({ block: 'nearest' });
			}
		} else if (e.key === 'Enter' && view.selected && !(e.target as HTMLElement).closest('.editbtn')) {
			e.preventDefault();
			onopen?.(view.selected);
		} else if (e.key === 'Escape') {
			view.selected = null;
		} else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
			scroller.scrollBy({ left: (e.key === 'ArrowRight' ? 1 : -1) * 7 * scale.px });
		}
	}

	const confs = $derived(data.conferences.filter((c) => !view.layers.conferencesOff.includes(c.id) && c.end >= scale.from && c.start <= scale.to));
	const hols = $derived(
		view.layers.holidays ? data.holidays.filter((h) => !view.layers.traditionsOff.includes(h.tradition) && h.end >= scale.from && h.start <= scale.to) : []
	);
	const clampX = (d: ISODate) => scale.x(d < scale.from ? scale.from : d > scale.to ? scale.to : d);
	let hoverHoliday = $state<string | null>(null);
	const pinPath = 'M9.8 1.5l4.7 4.7-1.6.4-2.4 2.4.3 3-1.4 1.4-2.6-2.6-3.3 3.3-.7-.7 3.3-3.3L3.5 7.5l1.4-1.4 3 .3 2.4-2.4z';
</script>

<div class="gantt" style="--lw:{LW}px" role="treegrid" aria-label="Timeline" aria-rowcount={rows.length} tabindex="0" {onkeydown}>
	<div class="g-scroll" bind:this={scroller} style:height>
		<div class="g-inner" style:width="{LW + scale.width}px">
			<div class="g-head" role="row">
				<div class="g-corner" role="columnheader">
					<div class="ch"><span>{plural(taskRows.length, 'item')}</span><span>Days</span></div>
					<div class="ch lane">Conferences</div>
					<div
						class="colresize no-print"
						role="separator"
						aria-orientation="vertical"
						aria-label="Item column width"
						aria-valuemin={LABEL_MIN}
						aria-valuemax={LABEL_MAX}
						aria-valuenow={LW}
						tabindex="0"
						title="Drag to resize the item column (double-click to reset)"
						onpointerdown={startResize}
						ondblclick={() => setLabelWidth(360)}
						onkeydown={(e) => {
							if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
								e.preventDefault();
								e.stopPropagation();
								setLabelWidth(LW + (e.key === 'ArrowRight' ? 20 : -20));
							}
						}}
					></div>
				</div>
				<div class="g-scale" style:width="{scale.width}px" role="columnheader" aria-label="Dates, {scale.from} to {scale.to}">
					{#each scale.months as m (m.x)}
						<div class="g-m" style:left="{m.x}px" style:width="{m.w}px">{m.label}{#if m.year && m.w > 56}<small class="yr">{m.year}</small>{/if}</div>
					{/each}
					{#each scale.weeks as w (w.x)}
						<div class="g-w" style:left="{w.x}px" style:width="{w.w}px" title="ISO week {w.week}">{w.label}</div>
					{/each}
					{#if inRange(today)}<div class="head-flag today" style:left="{scale.x(today) + scale.px / 2}px">Today</div>{/if}
					{#if anchor?.start && inRange(anchor.start)}<div class="head-flag anchor" style:left="{scale.x(anchor.start) + scale.px / 2}px" title="Anchor: {anchor.title}">Anchor · {fmtDate(anchor.start)}</div>{/if}
					<div class="g-lane">
						{#if data.plan.confStart && data.plan.confEnd && data.plan.confEnd >= scale.from && data.plan.confStart <= scale.to}
							<div class="lane-item conf" style:left="{scale.x(data.plan.confStart)}px" style:min-width="{scale.w(data.plan.confStart, data.plan.confEnd)}px" title="{data.plan.name}: {fmtRange(data.plan.confStart, data.plan.confEnd, { year: true })}">{data.plan.name}</div>
						{/if}
						{#each confs as c (c.id)}
							<div class="lane-item other" class:range={c.start !== c.end} style:left="{scale.x(c.start)}px" style:min-width={c.start !== c.end ? `${scale.w(c.start, c.end)}px` : undefined} title="{c.name} · {fmtRange(c.start, c.end, { year: true })}{c.note ? ' · ' + c.note : ''}">{c.name}</div>
						{/each}
					</div>
				</div>
			</div>

			<div class="g-body" style:height="{bodyHeight}px">
				<div class="g-layers" style:left="{LW}px" style:width="{scale.width}px" aria-hidden="true">
					{#if view.layers.weekends && scale.px >= 2.5}
						<div class="l-wknd" style="background-image:repeating-linear-gradient(90deg, var(--wknd) 0 {2 * scale.px}px, transparent {2 * scale.px}px {7 * scale.px}px);background-position-x:{scale.satOffset}px"></div>
					{/if}
					{#each scale.months.slice(1) as m (m.x)}<div class="l-mline" style:left="{m.x}px"></div>{/each}
					{#each hols as h (h.id)}
						<div class="l-hol" class:approx={h.approximate} class:hover={hoverHoliday === h.name + h.start} style:left="{clampX(h.start)}px" style:width="{clampX(h.end) - clampX(h.start) + scale.px}px"></div>
					{/each}
					{#if data.plan.confStart && data.plan.confEnd}
						<div class="l-conf" style:left="{scale.x(data.plan.confStart)}px" style:width="{scale.w(data.plan.confStart, data.plan.confEnd)}px"></div>
					{/if}
					{#if anchor?.start && inRange(anchor.start)}<div class="l-anchor" style:left="{scale.x(anchor.start) + scale.px / 2}px"></div>{/if}
					{#if inRange(today)}<div class="l-today" style:left="{scale.x(today) + scale.px / 2}px" title="Today, {fmtDate(today, { weekday: true })}"></div>{/if}
				</div>
				<!-- holiday hover targets live in the header-free layer above rows but below bars -->
				<div class="hol-hits" style:left="{LW}px" style:width="{scale.width}px">
					{#each hols as h (h.id)}
						<div
							class="hol-hit"
							role="presentation"
							style:left="{clampX(h.start)}px"
							style:width="{clampX(h.end) - clampX(h.start) + scale.px}px"
							title="{h.name} ({h.tradition}{h.approximate ? ', approximate' : ''}) · {fmtRange(h.start, h.end, { year: true })}{h.note ? '\n' + h.note : ''}"
							onmouseenter={() => (hoverHoliday = h.name + h.start)}
							onmouseleave={() => (hoverHoliday = null)}
						></div>
					{/each}
				</div>

				{#each rows as r (r.kind === 'phase' ? 'p' + r.phase.id : r.task.id)}
					{#if r.kind === 'phase'}
						{@const coll = view.collapsed.includes(r.phase.id)}
						<div class="g-phase" id="phase-{r.phase.id}" role="row" aria-expanded={!coll} aria-level="1" style:top="{r.y}px" style="--pc:var(--p{r.phase.color});--ps:var(--p{r.phase.color}s)">
							<div class="g-cell" class:editing={renamingPhase === r.phase.id} role="rowheader">
								<button class="chev" aria-label="{coll ? 'Expand' : 'Collapse'} {r.phase.name}" onclick={() => view.toggleCollapsed(r.phase.id)}>
									<Icon name={coll ? 'chevr' : 'chev'} size={12} />
								</button>
								<span class="sw"></span>
								{#if renamingPhase === r.phase.id}
									<!-- svelte-ignore a11y_autofocus -->
									<span class="namebox">
										<input class="rename" value={r.phase.name} maxlength="80" autofocus aria-label="Phase name" aria-invalid={!!phaseClash} aria-describedby={phaseClash ? 'phase-clash' : undefined}
											onfocus={(e) => e.currentTarget.select()}
											oninput={(e) => (phaseClash = plan.phaseNamed(e.currentTarget.value, r.phase.id)?.name ?? null)}
											onkeydown={(e) => { if (e.key === 'Enter') savePhaseName(r.phase, e.currentTarget.value, true); if (e.key === 'Escape') { renamingPhase = null; phaseClash = null; } }}
											onblur={(e) => savePhaseName(r.phase, e.currentTarget.value)} />
										{#if phaseClash}<span class="inline-err" id="phase-clash" role="alert">There is already a phase called “{phaseClash}”.</span>{/if}
									</span>
								{:else if managePhases && !r.phase.isHandoff}
									<!-- svelte-ignore a11y_no_static_element_interactions (keyboard: Rename in the phase menu) -->
									<span class="t" ondblclick={() => renamePhase(r.phase.id)} title="{r.phase.name} · double-click to rename">{r.phase.name}</span>
								{:else}
									<span class="t">{r.phase.name}</span>
								{/if}
								{#if !r.items.length}<span class="empty">empty</span>{/if}
								<span class="pbar" aria-hidden="true"><i style:width="{r.items.length ? (r.done / r.items.length) * 100 : 0}%"></i></span>
								<span class="prog num" aria-label="{r.done} of {r.items.length} done">{r.done} / {r.items.length}</span>
								{#if interactive}
									<span class="no-print phase-actions">
										<button class="addbtn" aria-label="Add an item to {r.phase.name}" title="Add an item to {r.phase.name}" onclick={() => addItem(r.phase.id)}><Icon name="plus" size={12} /></button>
										{#if managePhases}<PhaseMenu phase={r.phase} shown={shownPhases} onrename={() => renamePhase(r.phase.id)} />{/if}
									</span>
								{/if}
							</div>
							<div class="g-track" style:width="{scale.width}px" role="gridcell">
								{#if r.from && r.to}<div class="rollup" style:left="{scale.x(r.from)}px" style:width="{scale.w(r.from, r.to)}px"></div>{/if}
							</div>
						</div>
					{:else}
						{@const t = disp(r.task)}
						{@const L = len(t)}
						{@const x = scale.x(t.start!)}
						{@const occ = occurrences(t.start, t.end, t.recurrence)}
						{@const sel = view.selected === t.id}
						{@const crunch = t.workload >= WORKLOAD_HIGH}
						{@const isHandoff = !!t.handoff && r.phase.isHandoff}
						{@const pill = L === 1 || t.recurrence}
						{@const labelRight = scale.x(lastEnd(t)) + scale.px + 260 < scale.width}
						{@const lx = labelRight ? scale.x(lastEnd(t)) + Math.max(scale.px, pill ? 9 : 0) + (t.pinned ? 16 : 7) : x - 268}
						<div
							id="row-{t.id}"
							class="g-row"
							class:sel
							class:flash={plan.flash[t.id]}
							role="row"
							aria-level="2"
							aria-selected={sel}
							style:top="{r.y}px"
							style="--pc:var(--p{r.phase.color});--ps:var(--p{r.phase.color}s)"
						>
							<div class="g-cell" role="rowheader">
								{#if interactive}
									<input type="checkbox" checked={t.done} aria-label="Done: {t.title}" onchange={(e) => plan.patch(t.id, { done: e.currentTarget.checked })} />
								{/if}
								{#if details && onopen}
									<button class="editbtn no-print" aria-label="{interactive ? 'Edit' : 'Details of'} {t.title}" title={interactive ? 'Edit details' : 'Show details'} onclick={() => { select(t.id); onopen(t.id); }}><Icon name={interactive ? 'edit' : 'eye'} size={12} /></button>
								{/if}
								{#if renaming === t.id}
									<!-- svelte-ignore a11y_autofocus -->
									<input class="rename" value={t.title} autofocus aria-label="Rename" onfocus={(e) => e.currentTarget.select()} onkeydown={(e) => { if (e.key === 'Enter') rename(t, e.currentTarget.value); if (e.key === 'Escape') renaming = null; }} onblur={(e) => rename(t, e.currentTarget.value)} />
								{:else}
									<button class="t" class:tms={t.kind === 'milestone'} class:done={t.done} onclick={() => select(t.id)} ondblclick={() => interactive && (renaming = t.id)} title="{t.title}{interactive ? ' · double-click to rename' : ''}">{t.title}</button>
								{/if}
								{#if t.reviewFlags.length}<span class="badge-review" title={t.reviewFlags.join('\n')}>review</span>{/if}
								{#if stale(t)}<span class="badge-review" title="Dates changed since the message was last copied">✉ dates changed</span>{/if}
								<span class="roles">
									{#if interactive && t.kind !== 'milestone'}
										<RolePicker value={t.roles} label="Roles of {t.title}" onchange={(roles) => plan.patch(t.id, { roles })} />
									{:else}
										{#each t.roles as code (code)}<RoleChip {code} />{/each}
									{/if}
								</span>
								<span class="dur num">{t.kind === 'milestone' ? '◆' : `${L}d`}</span>
							</div>
							<!-- svelte-ignore a11y_click_events_have_key_events -->
							<div class="g-track" role="gridcell" tabindex="-1" style:width="{scale.width}px" onclick={(e) => e.target === e.currentTarget && (view.selected = null)}>
								{#if ghosts[t.id]?.start}
									{@const g = ghosts[t.id]}
									<div class="ghostbar" style:left="{scale.x(g.start!)}px" style:width="{scale.w(g.start!, g.end!)}px" title="Before: {fmtRange(g.start, g.end)}"></div>
								{/if}
								{#if t.kind === 'milestone'}
									{@const mx = x + scale.px / 2}
									{#if isHandoff}
										<div class="handoff {t.handoff!.direction}" class:sel class:dragging={drag?.id === t.id} style:left="{mx - 9}px" onpointerdown={(e) => startDrag(e, r.task)} onpointermove={moveDrag} onpointerup={() => endDrag(r.task)} onmouseenter={(e) => showTip(e, t)} onmousemove={(e) => showTip(e, t)} onmouseleave={hideTip} onclick={() => select(t.id)} ondblclick={() => onopen?.(t.id)} role="button" tabindex="-1" aria-label="Hand-off {t.handoff!.direction === 'out' ? 'to' : 'from'} {t.handoff!.counterpart}: {t.title}, {fmtDate(t.start)}">
											<svg viewBox="0 0 18 14"><path d={t.handoff!.direction === 'out' ? 'M1 7h12M9 2.5L14 7 9 11.5' : 'M17 7H5M9 2.5L4 7 9 11.5'} /></svg>
										</div>
									{:else}
										<div
											class="ms {t.visibility === 'public' ? 'pub' : 'int'}"
											class:sel
											class:dragging={drag?.id === t.id}
											onpointerdown={(e) => startDrag(e, r.task)}
											onpointermove={moveDrag}
											onpointerup={() => endDrag(r.task)}
											class:done={t.done}
											style:left="{mx - 5.5}px"
											onmouseenter={(e) => showTip(e, t)}
											onmousemove={(e) => showTip(e, t)}
											onmouseleave={hideTip}
											onclick={() => select(t.id)}
											ondblclick={() => onopen?.(t.id)}
											role="button"
											tabindex="-1"
											aria-label="{t.visibility === 'public' ? 'Public' : 'Internal'} milestone {t.title}, {fmtDate(t.start, { weekday: true })}"
										></div>
										{#if t.pinned}<svg class="pin" style:left="{mx + 5}px" viewBox="0 0 16 16" aria-label="pinned"><path d={pinPath} /></svg>{/if}
										{#if t.aoe}<span class="aoe" style:left="{mx - 26}px">AoE</span>{/if}
									{/if}
								{:else}
									{#each occ as o (o.index)}
										{@const ow = scale.w(o.start, o.end)}
										{@const isPill = L === 1 || !!t.recurrence}
										{@const bw = isPill ? Math.max(ow, 9) : ow}
										{@const shift = drag?.id === t.id && drag.occ === o.start ? drag.days * scale.px : 0}
										{@const bx = (isPill ? scale.x(o.start) + ow / 2 - bw / 2 : scale.x(o.start)) + shift}
										<div
											class="bar"
											class:dragging={drag?.id === t.id}
											class:editable={interactive}
											onpointerdown={(e) => startDrag(e, r.task, t.recurrence ? o.start : null)}
											onpointermove={moveDrag}
											onpointerup={() => endDrag(r.task)}
											class:pill={isPill}
											class:done={t.done}
											class:sel
											class:buffer={t.kind === 'buffer'}
											style:left="{bx}px"
											style:width="{bw}px"
											onmouseenter={(e) => showTip(e, t, o)}
											onmousemove={(e) => showTip(e, t, o)}
											onmouseleave={hideTip}
											onclick={() => select(t.id)}
											ondblclick={() => onopen?.(t.id)}
											role="button"
											tabindex="-1"
											aria-label="{t.title}, {fmtRange(o.start, o.end)}{t.done ? ', done' : ''}"
										>
											{#if interactive && !isPill && bw > 18 && !t.recurrence}<span class="h h-start" data-mode="start" aria-hidden="true"></span><span class="h h-end" data-mode="end" aria-hidden="true"></span>{/if}
											{#if t.kind === 'buffer' && bw > 44}<span class="buflbl">buffer</span>{/if}
											{#if t.done && bw > 12}<svg class="check" viewBox="0 0 16 16"><path d="M3 8.5l3 3 7-7" /></svg>{/if}
											{#if t.durationLocked && bw > 18}<svg class="lock" viewBox="0 0 16 16"><rect x="3.5" y="7" width="9" height="6.5" rx="1.2" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></svg>{/if}
										</div>
									{/each}
								{/if}
								<div class="lbl" class:strong={t.kind === 'milestone' && t.visibility === 'public'} class:left={!labelRight} style:left="{lx}px">
									{#if crunch}<span class="flames" role="img" aria-label="workload {t.workload} of 5" title="Workload {t.workload} of 5">{#each Array(t.workload === 5 ? 2 : 1) as _, i (i)}<svg class="flame" viewBox="0 0 10 12" aria-hidden="true"><path d="M5 0c.4 2-1.8 3-2.6 4.8C1.6 6.6 2 9 3.4 10.2 2.9 8.8 3.6 7.7 4.4 7c-.1 1.4.7 2.2 1.4 2.6.2-.9.9-1.3 1.2-2.2.8 1.1.8 2.1.3 2.9C9.6 9.4 10 6.8 8.7 4.9 8.3 6 7.7 6.4 7.2 6.6 7.8 4.2 6.6 1.4 5 0z" /></svg>{/each}</span>{/if}
									{#if isHandoff}<b>{t.handoff!.counterpart}</b> · {/if}{t.title}
									{#if t.checklist.length}<span class="cl num">{t.checklist.filter((c) => c.done).length}/{t.checklist.length}</span>{/if}
								</div>
							</div>
						</div>
					{/if}
				{/each}

				{#if depPaths.length}
					<svg class="deps" style:left="{LW}px" width={scale.width} height={bodyHeight} aria-hidden="true">
						{#each depPaths as p (p.d)}
							<path d={p.d} class:bad={p.bad} />
							<circle cx={p.x} cy={p.y} r="2.2" class:bad={p.bad} />
						{/each}
					</svg>
				{/if}
				{@render children?.({ rowsY })}
			</div>
			{#if view.layers.heatmap}
				<div class="g-heat" aria-label="Workload band">
					<HeatmapGrid from={scale.from} to={scale.to} {scale} band />
				</div>
			{/if}
		</div>
	</div>
	{#if !taskRows.length}
		<div class="empty-filter" role="row"><div role="gridcell">
			<Icon name="filter" size={20} />
			<p>Nothing matches these filters.</p>
		</div></div>
	{/if}
</div>

<svelte:window onkeydown={cancelDrag} />

{#if tip}
	{@const t = tip.t}
	{@const o = tip.occ ?? { start: t.start!, end: t.end! }}
	<div class="tip" style:left="{Math.min(tip.x + 14, (typeof window !== 'undefined' ? window.innerWidth : 2000) - 320)}px" style:top="{tip.y + 16}px" role="tooltip">
		<b>{t.title}</b><br />
		<span class="m">{fmtRange(o.start, o.end, { year: true })}{t.kind !== 'milestone' ? ` · ${spanDays(o.start, o.end)} d` : ''}{t.aoe ? ' · 23:59 AoE' : ''}</span><br />
		<span class:late={!t.done && (t.end ?? '') < today}>{due(t)}</span>
		{#if t.roles.length}<span class="m"> · {t.roles.join(', ')}</span>{/if}
		{#if t.handoff}<br /><span class="m">{t.handoff.direction === 'out' ? 'Deliver to' : 'Receive from'} {t.handoff.counterpart}: {t.handoff.what}</span>{/if}
		{#if t.pinned}<br /><span class="m">Pinned: never moved by a cascade</span>{/if}
	</div>
{/if}

<style>
	.gantt {
		position: relative;
		font-size: 12px;
		min-width: 0;
		flex: 1;
		outline: none;
	}
	.gantt:focus-visible {
		box-shadow: inset 0 0 0 2px var(--focus);
	}
	.g-scroll {
		overflow: auto;
		position: relative;
	}
	.g-inner {
		position: relative;
	}
	.g-head {
		position: sticky;
		top: 0;
		z-index: 8;
		display: flex;
		background: var(--bg);
		border-bottom: 1px solid var(--line-2);
	}
	.g-corner {
		position: sticky;
		left: 0;
		z-index: 9;
		width: var(--lw);
		flex: none;
		background: var(--bg);
		border-right: 1px solid var(--line);
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
	}
	.ch {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0 12px;
		height: 22px;
		font-size: 11px;
		color: var(--ink-3);
	}
	.ch.lane {
		border-top: 1px solid var(--line);
	}
	.g-scale {
		position: relative;
		flex: none;
		height: 64px;
	}
	.g-m {
		position: absolute;
		top: 0;
		height: 22px;
		line-height: 22px;
		padding-left: 6px;
		font-size: 11.5px;
		font-weight: 600;
		color: var(--ink-2);
		border-left: 1px solid var(--line-2);
		white-space: nowrap;
		overflow: hidden;
	}
	.g-m small {
		margin-left: 4px;
		font-weight: 450;
		color: var(--ink-3);
		font-size: inherit;
	}
	.g-w {
		position: absolute;
		top: 22px;
		height: 20px;
		line-height: 20px;
		padding-left: 4px;
		font-size: 10.5px;
		color: var(--ink-3);
		border-left: 1px solid var(--line);
		white-space: nowrap;
		overflow: hidden;
		font-variant-numeric: tabular-nums;
	}
	.g-lane {
		position: absolute;
		left: 0;
		right: 0;
		top: 42px;
		height: 22px;
		border-top: 1px solid var(--line);
	}
	.lane-item {
		position: absolute;
		top: 3px;
		height: 16px;
		border-radius: 4px;
		font-size: 10.5px;
		line-height: 16px;
		padding: 0 5px;
		white-space: nowrap;
		color: var(--ink-2);
	}
	.lane-item.conf {
		background: var(--p7);
		color: var(--ink);
		font-weight: 600;
	}
	.lane-item.other {
		border: 1px solid var(--line-2);
		background: var(--bg);
		transform: translateX(-3px);
	}
	.lane-item.other:not(.range)::before {
		content: '';
		display: inline-block;
		width: 5px;
		height: 5px;
		background: var(--ink-3);
		transform: rotate(45deg);
		margin-right: 5px;
		vertical-align: 1px;
	}
	.head-flag {
		position: absolute;
		top: 24px;
		font-size: 10px;
		font-weight: 600;
		padding: 0 5px;
		border-radius: 3px;
		line-height: 15px;
		white-space: nowrap;
		transform: translateX(-50%);
		z-index: 2;
	}
	.head-flag.today {
		background: var(--today);
		color: var(--bg);
	}
	.head-flag.anchor {
		background: var(--ink);
		color: var(--bg);
	}
	.g-body {
		position: relative;
	}
	.g-heat {
		position: sticky;
		bottom: 0;
		z-index: 10; /* above the sticky label column and the bars, so no row text shows through its labels */
		background: var(--bg);
		border-top: 1px solid var(--line-2);
		box-shadow: 0 -6px 8px -6px rgba(0, 0, 0, 0.14);
		padding: 3px 0;
	}
	.g-layers,
	.hol-hits {
		position: absolute;
		top: 0;
		bottom: 0;
		pointer-events: none;
		z-index: 0;
		overflow: hidden;
	}
	.hol-hits {
		z-index: 1;
	}
	.hol-hit {
		position: absolute;
		top: 0;
		bottom: 0;
		pointer-events: auto;
	}
	.l-wknd {
		position: absolute;
		inset: 0;
	}
	.l-mline {
		position: absolute;
		top: 0;
		bottom: 0;
		border-left: 1px solid var(--line);
	}
	.l-hol {
		position: absolute;
		top: 0;
		bottom: 0;
		background: var(--hol);
		transition: background 0.15s ease;
	}
	.l-hol.approx {
		background: repeating-linear-gradient(135deg, var(--hol-h) 0 1px, transparent 1px 6px);
	}
	.l-hol.hover {
		background: var(--hol-h);
	}
	.l-conf {
		position: absolute;
		top: 0;
		bottom: 0;
		background: var(--conf);
	}
	.l-today {
		position: absolute;
		top: 0;
		bottom: 0;
		border-left: 1.5px solid var(--today);
		z-index: 4;
	}
	.l-anchor {
		position: absolute;
		top: 0;
		bottom: 0;
		border-left: 1px dashed var(--ink-3);
	}
	.g-row,
	.g-phase {
		position: absolute;
		left: 0;
		right: 0;
		display: flex;
	}
	.g-row {
		height: 28px;
	}
	.g-phase {
		height: 34px;
		border-top: 1px solid var(--line);
	}
	.g-row:hover .g-cell,
	.g-row:hover {
		background: color-mix(in srgb, var(--surface) 70%, transparent);
	}
	.g-row:hover .g-cell {
		background: var(--surface);
	}
	.g-row.sel,
	.g-row.sel .g-cell {
		background: var(--sel);
	}
	.g-row.sel .g-cell {
		box-shadow: inset 2px 0 0 var(--focus);
	}
	.g-row.flash .g-track {
		animation: flash 1.6s ease;
	}
	@keyframes flash {
		from {
			background: color-mix(in srgb, var(--focus) 16%, transparent);
		}
	}
	.g-cell {
		position: sticky;
		left: 0;
		z-index: 5;
		width: var(--lw);
		flex: none;
		background: var(--bg);
		border-right: 1px solid var(--line);
		display: flex;
		align-items: center;
		gap: 7px;
		padding: 0 10px 0 28px;
		white-space: nowrap;
	}
	.g-cell input {
		flex: none;
	}
	.g-cell .t {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		color: var(--ink);
		background: none;
		border: 0;
		padding: 0;
		text-align: left;
		font-size: 12px;
		cursor: pointer;
	}
	.g-cell .t.tms {
		font-weight: 560;
	}
	.g-cell .t.done {
		color: var(--ink-3);
	}
	.g-cell .roles {
		display: flex;
		gap: 3px;
		flex: none;
	}
	.g-cell .roles :global(.rbtn) {
		flex-wrap: nowrap;
		min-height: 22px;
		padding: 1px 3px;
	}
	/* the add button and the phase menu, as if they were direct children of the phase row; hidden in print */
	.phase-actions {
		display: contents;
	}
	.addbtn,
	.editbtn {
		border: 1px solid transparent;
		background: none;
		color: var(--ink-3);
		border-radius: 5px;
		width: 22px;
		height: 22px;
		display: grid;
		place-items: center;
		cursor: pointer;
		flex: none;
	}
	/* sits between the checkbox and the title: the button has its own space around the icon */
	.editbtn {
		margin: 0 -4px;
	}
	.addbtn:hover,
	.addbtn:focus-visible,
	.editbtn:hover,
	.editbtn:focus-visible {
		border-color: var(--line-2);
		color: var(--ink);
		background: var(--bg);
	}
	.colresize {
		position: absolute;
		top: 0;
		bottom: 0;
		right: -4px;
		width: 8px;
		cursor: col-resize;
		z-index: 2;
	}
	.colresize::after {
		content: '';
		position: absolute;
		top: 0;
		bottom: 0;
		left: 3px;
		width: 2px;
		background: transparent;
		transition: background 0.15s ease;
	}
	.colresize:hover::after,
	.colresize:focus-visible::after,
	:global(body.col-resizing) .colresize::after {
		background: var(--focus);
	}
	.colresize:focus-visible {
		outline: none;
	}
	:global(body.col-resizing) {
		cursor: col-resize;
		user-select: none;
	}
	.g-cell .dur {
		width: 30px;
		text-align: right;
		color: var(--ink-3);
		font-size: 11px;
		flex: none;
	}
	.g-phase .g-cell {
		padding-left: 8px;
		background: var(--surface);
		font-weight: 600;
		gap: 8px;
	}
	.g-phase .t {
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	/* above the rows below it, so the message under the name box shows */
	.g-phase .g-cell.editing {
		z-index: 7;
	}
	.g-phase .rename {
		flex: 1;
		min-width: 0;
		font-weight: 600;
	}
	.g-phase .empty {
		font-weight: 450;
		font-size: 11px;
		color: var(--ink-3);
		font-style: italic;
	}
	.chev {
		border: 0;
		background: none;
		color: var(--ink-3);
		padding: 2px;
		cursor: pointer;
		display: grid;
		place-items: center;
	}
	.sw {
		width: 10px;
		height: 10px;
		border-radius: 3px;
		background: var(--ps);
		flex: none;
	}
	.pbar {
		width: 42px;
		height: 4px;
		border-radius: 2px;
		background: var(--line);
		overflow: hidden;
	}
	.pbar i {
		display: block;
		height: 100%;
		background: var(--ps);
	}
	.prog {
		font-weight: 450;
		color: var(--ink-3);
		font-size: 11px;
	}
	.g-track {
		position: relative;
		flex: none;
		height: 100%;
		z-index: 2;
	}
	.g-phase .g-track {
		background: color-mix(in srgb, var(--surface) 55%, transparent);
	}
	.rollup {
		position: absolute;
		top: 15px;
		height: 4px;
		border-radius: 2px;
		background: var(--pc);
		opacity: 0.9;
	}
	.bar {
		position: absolute;
		top: 7px;
		height: 14px;
		border-radius: 4px;
		background: var(--pc);
		box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.07);
		transition: left 0.15s ease, width 0.15s ease, box-shadow 0.15s ease;
		cursor: pointer;
	}
	.bar.pill {
		border-radius: 7px;
	}
	.bar.editable,
	.ms,
	.handoff {
		touch-action: none;
	}
	.bar.editable {
		cursor: grab;
	}
	.bar.dragging,
	.ms.dragging,
	.handoff.dragging {
		cursor: grabbing;
		box-shadow: 0 0 0 2px var(--bg), 0 0 0 3.5px var(--focus), var(--shadow);
		z-index: 4;
	}
	.h {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 7px;
		cursor: ew-resize;
		z-index: 1;
	}
	.h-start {
		left: -2px;
	}
	.h-end {
		right: -2px;
	}
	.h::after {
		content: '';
		position: absolute;
		top: 2px;
		bottom: 2px;
		left: 3px;
		width: 2px;
		border-radius: 1px;
		background: rgba(0, 0, 0, 0.35);
		opacity: 0;
		transition: opacity 0.15s ease;
	}
	.bar:hover .h::after,
	.bar.sel .h::after {
		opacity: 1;
	}
	.rename {
		flex: 1;
		min-width: 0;
		font-size: 12px;
		border: 1px solid var(--focus);
		border-radius: 4px;
		padding: 1px 4px;
		background: var(--bg);
	}
	.bar.done {
		opacity: 0.45;
	}
	.bar.sel {
		box-shadow: 0 0 0 2px var(--bg), 0 0 0 3.5px var(--focus);
	}
	.bar.buffer {
		background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--ink-3) 22%, transparent) 0 2px, transparent 2px 6px);
		box-shadow: inset 0 0 0 1px var(--line-2);
	}
	.buflbl {
		position: absolute;
		inset: 0;
		text-align: center;
		font-size: 9.5px;
		line-height: 14px;
		color: var(--ink-3);
		letter-spacing: 0.04em;
	}
	.bar .check {
		position: absolute;
		left: 3px;
		top: 1.5px;
		width: 11px;
		height: 11px;
		stroke: var(--ink);
		fill: none;
		stroke-width: 2;
	}
	.bar .lock {
		position: absolute;
		right: 3px;
		top: 1.5px;
		width: 11px;
		height: 11px;
		stroke: rgba(0, 0, 0, 0.55);
		fill: none;
		stroke-width: 1.6;
	}
	:global([data-theme='dark']) .bar .lock {
		stroke: rgba(255, 255, 255, 0.7);
	}
	.ghostbar {
		position: absolute;
		top: 7px;
		height: 14px;
		border-radius: 4px;
		border: 1.5px dashed var(--ink-3);
		opacity: 0.7;
	}
	.ms {
		position: absolute;
		top: 8px;
		width: 11px;
		height: 11px;
		transform: rotate(45deg);
		border-radius: 2px;
		cursor: pointer;
	}
	.ms.pub {
		background: var(--ink);
	}
	.ms.int {
		background: var(--bg);
		box-shadow: inset 0 0 0 1.6px var(--ink);
	}
	.ms.done {
		opacity: 0.45;
	}
	.ms.sel {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.handoff {
		position: absolute;
		top: 7px;
		width: 18px;
		height: 14px;
		cursor: pointer;
	}
	.handoff svg {
		width: 18px;
		height: 14px;
		fill: none;
		stroke: var(--ps);
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.handoff.sel {
		outline: 2px solid var(--focus);
		border-radius: 3px;
	}
	.pin {
		position: absolute;
		top: 1px;
		width: 10px;
		height: 10px;
		fill: var(--ink);
	}
	.aoe {
		position: absolute;
		top: -1px;
		font-size: 8.5px;
		font-weight: 700;
		letter-spacing: 0.03em;
		color: var(--ink-2);
		background: var(--bg);
		border: 1px solid var(--line-2);
		border-radius: 3px;
		padding: 0 2px;
		line-height: 11px;
	}
	.lbl {
		position: absolute;
		top: 6px;
		font-size: 11.5px;
		color: var(--ink-2);
		white-space: nowrap;
		max-width: 260px;
		overflow: hidden;
		text-overflow: ellipsis;
		line-height: 16px;
		pointer-events: none;
	}
	.lbl.left {
		width: 260px;
		text-align: right;
	}
	.lbl.strong {
		color: var(--ink);
		font-weight: 560;
	}
	.lbl b {
		font-weight: 600;
		color: var(--ink);
	}
	.flames {
		display: inline-flex;
		gap: 1px;
		margin-right: 3px;
		vertical-align: -1px;
	}
	.flame {
		width: 9px;
		height: 11px;
		fill: var(--crunch);
	}
	.cl {
		margin-left: 6px;
		font-size: 10.5px;
		color: var(--ink-3);
		border: 1px solid var(--line-2);
		border-radius: 3px;
		padding: 0 3px;
	}
	.deps {
		position: absolute;
		top: 0;
		pointer-events: none;
		z-index: 6;
		overflow: visible;
	}
	.deps path {
		fill: none;
		stroke: var(--focus);
		stroke-width: 1.3;
		opacity: 0.75;
	}
	.deps circle {
		fill: var(--focus);
	}
	.deps .bad {
		stroke: var(--err);
		fill: var(--err);
	}
	.deps path.bad {
		fill: none;
		stroke-dasharray: 3 2;
	}
	.tip {
		position: fixed;
		z-index: 70;
		background: var(--ink);
		color: var(--bg);
		font-size: 11.5px;
		line-height: 1.5;
		padding: 7px 10px;
		border-radius: 6px;
		box-shadow: var(--shadow);
		max-width: 300px;
		pointer-events: none;
	}
	.tip .m {
		opacity: 0.72;
	}
	.tip .late {
		color: #ffb4a8;
		font-weight: 600;
	}
	.empty-filter {
		position: absolute;
		top: 140px;
		left: 50%;
		transform: translateX(-50%);
		color: var(--ink-3);
		text-align: center;
	}
</style>
