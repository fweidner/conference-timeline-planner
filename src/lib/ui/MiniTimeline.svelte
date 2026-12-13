<script lang="ts">
	import { plan } from '#lib/client/plan.svelte.ts';
	import type { DateChange, Violation } from '#lib/core/engine.ts';
	import { addDays, toDay } from '#lib/core/dates.ts';
	import { MONTHS } from '#lib/core/format.ts';

	let {
		changes,
		focus,
		pinned = [],
		conflicts = []
	}: { changes: DateChange[]; focus: string; pinned?: string[]; conflicts?: Violation[] } = $props();

	const MAX = 14;
	const rows = $derived.by(() => {
		const byId = new Map(changes.map((c) => [c.id, c]));
		const ids = [focus, ...changes.map((c) => c.id).filter((id) => id !== focus), ...pinned.filter((id) => !byId.has(id))];
		const out = ids
			.map((id) => {
				const t = plan.task(id);
				if (!t) return null;
				const c = byId.get(id);
				return {
					id,
					title: t.title,
					kind: t.kind,
					pinned: t.pinned,
					color: plan.phase(t.phaseId)?.color ?? 0,
					before: { start: t.start, end: t.end },
					after: c ? c.to : { start: t.start, end: t.end },
					changed: !!c,
					conflict: conflicts.some((v) => v.to === id || v.from === id)
				};
			})
			.filter((r): r is NonNullable<typeof r> => !!r);
		const [head, ...rest] = out;
		rest.sort((a, b) => (a.after.start ?? '9').localeCompare(b.after.start ?? '9'));
		return head ? [head, ...rest] : [];
	});
	const shown = $derived(rows.slice(0, MAX));

	const range = $derived.by(() => {
		const ds = shown.flatMap((r) => [r.before.start, r.before.end, r.after.start, r.after.end]).filter((d): d is string => !!d);
		if (!ds.length) return null;
		ds.sort();
		return { from: addDays(ds[0], -3), to: addDays(ds[ds.length - 1], 3) };
	});

	let width = $state(500);
	const days = $derived(range ? toDay(range.to) - toDay(range.from) + 1 : 1);
	const px = $derived(Math.max(1.5, width / days));
	const X = (d: string) => (toDay(d) - toDay(range!.from)) * px;
	const W = (s: string, e: string) => Math.max((toDay(e) - toDay(s) + 1) * px, 4);

	const ticks = $derived.by(() => {
		if (!range) return [];
		const out: { x: number; label: string }[] = [];
		const step = days > 120 ? 2 : 1;
		let d = new Date(toDay(range.from) * 864e5);
		d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
		let i = 0;
		while (d.getTime() / 864e5 <= toDay(range.to)) {
			if (i++ % step === 0) out.push({ x: (d.getTime() / 864e5 - toDay(range.from)) * px, label: MONTHS[d.getUTCMonth()] });
			d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
		}
		// weekly ticks for short ranges
		if (days <= 70) {
			out.length = 0;
			for (let n = toDay(range.from); n <= toDay(range.to); n++) {
				const dd = new Date(n * 864e5);
				if (dd.getUTCDay() === 1) out.push({ x: (n - toDay(range.from)) * px, label: `${dd.getUTCDate()} ${MONTHS[dd.getUTCMonth()]}` });
			}
		}
		return out;
	});
	const key = $derived(JSON.stringify(changes.map((c) => [c.id, c.to.start, c.to.end])));
</script>

<div class="mini" aria-label="Before and after">
	<div class="legend">
		<span><i class="lg ghost"></i> before</span>
		<span><i class="lg after"></i> after</span>
		{#if pinned.length}<span><i class="lg pinl"></i> pinned</span>{/if}
	</div>
	{#if range}
		<div class="scale" style:margin-left="170px" bind:clientWidth={width}>
			{#each ticks as t (t.x)}<span style:left="{t.x}px">{t.label}</span>{/each}
		</div>
		{#key key}
			{#each shown as r (r.id)}
				<div class="row">
					<span class="n" class:ch={r.id === focus} title={r.title}>{r.title}</span>
					<div class="tr">
						{#each ticks as t (t.x)}<i class="grid" style:left="{t.x}px"></i>{/each}
						{#if r.pinned}<i class="pinline" style:left="{X(r.after.start!) + px / 2}px"></i>{/if}
						{#if r.changed && r.before.start}
							{#if r.kind === 'milestone'}
								<i class="ms ghost" style:left="{X(r.before.start) + px / 2 - 4.5}px"></i>
							{:else}
								<i class="ghostbar" style:left="{X(r.before.start)}px" style:width="{W(r.before.start, r.before.end!)}px"></i>
							{/if}
						{/if}
						{#if r.after.start}
							{@const from = r.before.start ? X(r.before.start) - X(r.after.start) : 0}
							{#if r.kind === 'milestone'}
								<i class="ms after" class:pub={r.pinned} style:left="{X(r.after.start) + px / 2 - 4.5}px" style="--from:{from}px"></i>
							{:else}
								<i
									class="bar after"
									class:conflict={r.conflict}
									style:left="{X(r.after.start)}px"
									style:width="{W(r.after.start, r.after.end!)}px"
									style="--pc:var(--p{r.color});--from:{from}px"
								></i>
							{/if}
						{/if}
					</div>
				</div>
			{/each}
		{/key}
		{#if rows.length > MAX}<p class="more">+ {rows.length - MAX} more</p>{/if}
	{/if}
</div>

<style>
	.mini {
		font-size: 11.5px;
	}
	.legend {
		display: flex;
		gap: 14px;
		color: var(--ink-3);
		margin-bottom: 10px;
		font-size: 11px;
	}
	.legend span {
		display: flex;
		align-items: center;
		gap: 5px;
	}
	.lg {
		display: inline-block;
		width: 16px;
		height: 8px;
		border-radius: 3px;
	}
	.lg.ghost {
		border: 1.5px dashed var(--ink-3);
	}
	.lg.after {
		background: var(--p1);
		box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.07);
	}
	.lg.pinl {
		width: 0;
		height: 10px;
		border-left: 1.5px solid var(--err);
		border-radius: 0;
	}
	.scale {
		position: relative;
		height: 18px;
		border-bottom: 1px solid var(--line);
		margin-bottom: 4px;
	}
	.scale span {
		position: absolute;
		font-size: 10.5px;
		color: var(--ink-3);
		border-left: 1px solid var(--line);
		padding-left: 4px;
		height: 18px;
		white-space: nowrap;
	}
	.row {
		display: flex;
		height: 22px;
		align-items: center;
	}
	.n {
		width: 170px;
		flex: none;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--ink-2);
		padding-right: 8px;
	}
	.n.ch {
		color: var(--ink);
		font-weight: 550;
	}
	.tr {
		position: relative;
		flex: 1;
		height: 100%;
	}
	.grid {
		position: absolute;
		top: 0;
		bottom: 0;
		border-left: 1px solid var(--line);
	}
	.bar,
	.ghostbar {
		position: absolute;
		top: 5px;
		height: 12px;
		border-radius: 4px;
	}
	.bar {
		background: var(--pc);
		box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.07);
	}
	.bar.conflict {
		box-shadow: inset 0 0 0 1.5px var(--err);
	}
	.ghostbar {
		border: 1.5px dashed var(--ink-3);
		opacity: 0.7;
	}
	.ms {
		position: absolute;
		top: 6px;
		width: 9px;
		height: 9px;
		transform: rotate(45deg);
		border-radius: 2px;
		background: var(--bg);
		box-shadow: inset 0 0 0 1.5px var(--ink);
	}
	.ms.pub {
		background: var(--ink);
	}
	.ms.ghost {
		box-shadow: inset 0 0 0 1.5px var(--ink-3);
		opacity: 0.6;
	}
	.pinline {
		position: absolute;
		top: 0;
		bottom: 0;
		border-left: 1.5px solid var(--err);
		z-index: 2;
	}
	.bar.after {
		animation: slide 0.9s ease 0.15s both;
	}
	.ms.after {
		animation: slidems 0.9s ease 0.15s both;
	}
	@keyframes slide {
		from {
			transform: translateX(var(--from));
		}
		to {
			transform: none;
		}
	}
	@keyframes slidems {
		from {
			transform: translateX(var(--from)) rotate(45deg);
		}
		to {
			transform: rotate(45deg);
		}
	}
	.more {
		color: var(--ink-3);
		margin: 6px 0 0 170px;
	}
</style>
