<script lang="ts">
	import { plan } from '#lib/client/plan.svelte.ts';
	import { view } from './view.svelte.ts';
	import { matches } from '#lib/core/filters.ts';
	import { countdown, fmtDate, MONTHS } from '#lib/core/format.ts';
	import type { ISODate } from '#lib/core/dates.ts';
	import RoleChip from '#lib/ui/RoleChip.svelte';

	let { today }: { today: ISODate } = $props();
	const d = $derived(plan.data!);
	const next = $derived(
		d.tasks.filter((t) => t.kind === 'milestone' && t.visibility === 'public' && t.start && t.start >= today).sort((a, b) => a.start!.localeCompare(b.start!))[0]
	);
	const groups = $derived(
		d.phases
			.map((p) => ({
				p,
				items: d.tasks
					.filter((t) => t.phaseId === p.id && t.start && matches(t, view.filters, today))
					.sort((a, b) => a.start!.localeCompare(b.start!))
			}))
			.filter((g) => g.items.length)
	);
	const dd = (s: string) => ({ d: Number(s.slice(8, 10)), m: MONTHS[Number(s.slice(5, 7)) - 1] });
	let hideDone = $state(true);
</script>

<div class="mobile">
	<div class="mtop">
		<h1>{d.plan.name}</h1>
		<p class="muted">Read-only on small screens. Open on a wider window to edit.</p>
		{#if next}
			<div class="next">
				<span class="muted">Next public deadline</span>
				<b>{next.title}</b>
				<span>{fmtDate(next.start, { weekday: true, year: true })}{next.aoe ? ' · 23:59 AoE' : ''} · {countdown(next.start!, today)}</span>
			</div>
		{/if}
		<label class="check"><input type="checkbox" bind:checked={hideDone} /> Hide done</label>
	</div>
	{#each groups as g (g.p.id)}
		<section style="--ps:var(--p{g.p.color}s)">
			<h2><span class="sw"></span>{g.p.name} <span class="muted num">{g.items.filter((t) => t.done).length}/{g.items.length}</span></h2>
			{#each g.items.filter((t) => !hideDone || !t.done) as t (t.id)}
				{@const a = dd(t.start!)}
				<div class="it" class:ms={t.kind === 'milestone'} class:done={t.done} class:past={t.end! < today}>
					<span class="date num"><b>{a.d}</b> {a.m}{#if t.end !== t.start}<br /><span class="muted">→ {dd(t.end!).d} {dd(t.end!).m}</span>{/if}</span>
					<span class="tt">
						<span class="title">{#if t.kind === 'milestone'}<i class="dia" class:pub={t.visibility === 'public'}></i>{/if}{t.title}{t.aoe ? ' (AoE)' : ''}</span>
						<span class="r">{#each t.roles as r (r)}<RoleChip code={r} />{/each}{#if t.handoff}<span class="tag">{t.handoff.direction === 'out' ? '→' : '←'} {t.handoff.counterpart}</span>{/if}</span>
					</span>
				</div>
			{/each}
		</section>
	{/each}
</div>

<style>
	.mobile {
		flex: 1;
		overflow: auto;
	}
	.mtop {
		padding: 16px 18px 10px;
		border-bottom: 1px solid var(--line);
	}
	h1 {
		margin: 0;
		font-size: 20px;
		letter-spacing: -0.02em;
	}
	.mtop p {
		margin: 2px 0 10px;
		font-size: 12px;
	}
	.next {
		border-radius: 10px;
		background: var(--sunk);
		padding: 12px 14px;
		font-size: 12.5px;
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin-bottom: 10px;
	}
	.next b {
		font-size: 15px;
	}
	h2 {
		position: sticky;
		top: 0;
		background: var(--surface);
		padding: 7px 18px;
		font-size: 12.5px;
		font-weight: 600;
		display: flex;
		gap: 8px;
		align-items: center;
		margin: 0;
		border-bottom: 1px solid var(--line);
		z-index: 1;
	}
	.sw {
		width: 10px;
		height: 10px;
		border-radius: 3px;
		background: var(--ps);
	}
	.it {
		display: grid;
		grid-template-columns: 62px 1fr;
		gap: 10px;
		padding: 9px 18px;
		border-bottom: 1px solid var(--line);
		font-size: 13.5px;
	}
	.it.done .title {
		color: var(--ink-3);
		text-decoration: line-through;
	}
	.it.past .date {
		color: var(--ink-3);
	}
	.date {
		font-size: 12px;
		line-height: 1.3;
	}
	.date b {
		font-size: 15px;
	}
	.tt {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.it.ms .title {
		font-weight: 600;
	}
	.r {
		display: flex;
		gap: 3px;
		flex-wrap: wrap;
	}
	.dia {
		display: inline-block;
		width: 8px;
		height: 8px;
		transform: rotate(45deg);
		box-shadow: inset 0 0 0 1.5px var(--ink);
		margin-right: 7px;
		vertical-align: 1px;
	}
	.dia.pub {
		background: var(--ink);
	}
</style>
