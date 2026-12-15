<script lang="ts">
	import { resolve } from '$app/paths';
	import { untrack } from 'svelte';
	import { plan } from '#lib/client/plan.svelte.ts';
	import { canEdit } from '#lib/client/access.ts';
	import { view } from '#lib/gantt/view.svelte.ts';
	import { agenda } from '#lib/core/agenda.ts';
	import { todayLocal } from '#lib/core/dates.ts';
	import { countdown, fmtDate, fmtRange, plural } from '#lib/core/format.ts';
	import type { Task } from '#lib/core/types.ts';
	import EmptyPlan from '#lib/ui/EmptyPlan.svelte';
	import Drawer from '#lib/ui/Drawer.svelte';
	import RoleChip from '#lib/ui/RoleChip.svelte';
	import Icon from '#lib/ui/Icon.svelte';

	let { data } = $props();
	$effect.pre(() => {
		plan.init(data.planData, data.undo);
	});
	const today = todayLocal();
	let days = $state<7 | 14 | 30>(untrack(() => data.window as 7 | 14 | 30));
	let roles = $state<string[]>(untrack(() => [...data.roles]));
	const a = $derived(plan.data ? agenda(plan.data.tasks, today, days, roles) : null);

	function setWindow(d: 7 | 14 | 30) {
		days = d;
		fetch(resolve('/api/prefs'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ window: d }) });
	}
	const toggle = (r: string) => (roles = roles.includes(r) ? roles.filter((x) => x !== r) : [...roles, r]);
	const sections = $derived(
		a
			? [
					{ key: 'overdue', title: 'Overdue', hint: 'Not done, and its end date has passed', items: a.overdue },
					{ key: 'due', title: 'Due', hint: `Ends in the next ${days} days`, items: a.due },
					{ key: 'starting', title: 'Starting', hint: `Starts in the next ${days} days`, items: a.starting }
				]
			: []
	);
	const when = (t: Task, key: string) => (key === 'starting' ? `starts ${countdown(t.start!, today, 'ago')}` : t.done ? 'done' : countdown(t.kind === 'milestone' ? t.start! : t.end!, today));
</script>

<svelte:head><title>Upcoming tasks · {plan.data?.plan.name ?? 'Timeline planner'}</title></svelte:head>

{#if !plan.data || !a}
	<EmptyPlan />
{:else}
	<div class="wrap" class:withdrawer={!!view.drawerId}>
		<div class="content agenda">
			<div class="head">
				<div>
					<h1>Upcoming tasks</h1>
					<p class="sub">Next {days} days from {fmtDate(today, { weekday: true, year: true })} · {plan.data.plan.name}</p>
				</div>
				<div class="seg" role="group" aria-label="Window">
					{#each [7, 14, 30] as d (d)}<button aria-pressed={days === d} onclick={() => setWindow(d as 7 | 14 | 30)}>{d} days</button>{/each}
				</div>
			</div>
			<div class="roles" role="group" aria-label="Roles">
				<span class="muted small">Showing</span>
				{#each plan.data.roles as r (r.code)}
					<button class="rolebtn" aria-pressed={roles.includes(r.code)} onclick={() => toggle(r.code)} title="{r.name}{r.description ? `: ${r.description}` : ''}"><RoleChip code={r.code} /></button>
				{/each}
				{#if roles.length}<button class="btn sm ghost" onclick={() => (roles = [])}>All roles</button>{/if}
				{#if data.roles.length && JSON.stringify(roles) !== JSON.stringify(data.roles)}<button class="btn sm ghost" onclick={() => (roles = [...data.roles])}>My roles</button>{/if}
				{#if !data.roles.length}<a class="small muted" href={resolve('/account')}>Set your roles</a>{/if}
			</div>

			{#each sections as s (s.key)}
				<section class:overdue={s.key === 'overdue' && s.items.length}>
					<h2>{s.title} <span class="n num">{s.items.length}</span> <span class="hint">{s.hint}</span></h2>
					{#each s.items as t (t.id)}
						<div class="item" class:done={t.done} class:flash={plan.flash[t.id]}>
							<input type="checkbox" checked={t.done} disabled={!canEdit()} aria-label="Done: {t.title}" onchange={(e) => plan.patch(t.id, { done: e.currentTarget.checked })} />
							<button class="t" onclick={() => (view.drawerId = t.id)}>
								{#if t.kind === 'milestone'}<span class="ms" class:pub={t.visibility === 'public'}></span>{/if}
								{#if t.handoff}<span class="tag">{t.handoff.direction === 'out' ? '→' : '←'} {t.handoff.counterpart}</span>{/if}
								{t.title}
								{#if t.checklist.length}<span class="cl num">{t.checklist.filter((c) => c.done).length}/{t.checklist.length}</span>{/if}
							</button>
							<span class="rc">{#each t.roles as r (r)}<RoleChip code={r} />{/each}</span>
							<span class="d num">{fmtRange(t.start, t.end)}{t.aoe ? ' · AoE' : ''}</span>
							<span class="cd num" class:late={s.key === 'overdue'}>{when(t, s.key)}</span>
						</div>
					{:else}
						<p class="none">{s.key === 'overdue' ? 'Nothing overdue. ' : 'Nothing here.'}{s.key === 'overdue' ? '✓' : ''}</p>
					{/each}
				</section>
			{/each}
			<p class="foot muted small"><Icon name="gantt" size={12} /> {plural(plan.data.tasks.length, 'item')} in the plan · <a href={resolve('/timeline')}>open the timeline</a></p>
		</div>
		{#if view.drawerId}<div class="drawerwrap"><Drawer id={view.drawerId} /></div>{/if}
	</div>
{/if}

<style>
	.wrap {
		display: flex;
		min-height: calc(100vh - 48px);
	}
	.agenda {
		max-width: 920px;
		margin: 0 auto;
		width: 100%;
	}
	.withdrawer .agenda {
		margin: 0;
	}
	.drawerwrap {
		position: sticky;
		top: 48px;
		height: calc(100vh - 48px);
		display: flex;
	}
	.head {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
	}
	.roles {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
		margin: -6px 0 8px;
	}
	.rolebtn {
		border: 1px solid transparent;
		background: none;
		padding: 2px;
		border-radius: 6px;
		cursor: pointer;
		filter: grayscale(1);
		transition: filter 0.15s ease;
	}
	.rolebtn:not([aria-pressed='true']) :global(.role) {
		color: var(--ink-3);
		border-style: dashed;
	}
	.rolebtn[aria-pressed='true'] {
		filter: none;
		border-color: var(--line-2);
		background: var(--surface);
	}
	.small {
		font-size: 12px;
	}
	section {
		margin-top: 18px;
	}
	h2 {
		display: flex;
		align-items: baseline;
		gap: 8px;
		font-size: 14px;
		margin: 0 0 6px;
		padding-bottom: 6px;
		border-bottom: 1px solid var(--line-2);
	}
	h2 .n {
		color: var(--ink-3);
		font-weight: 450;
	}
	h2 .hint {
		margin-left: auto;
		font-weight: 400;
	}
	section.overdue h2 {
		color: var(--err);
	}
	.item {
		display: grid;
		grid-template-columns: 20px 1fr auto 150px 120px;
		align-items: center;
		gap: 12px;
		padding: 7px 4px;
		border-bottom: 1px solid var(--line);
		font-size: 13px;
		border-radius: 4px;
	}
	.item:hover {
		background: var(--surface);
	}
	.item.flash {
		animation: flash 1.6s ease;
	}
	@keyframes flash {
		from {
			background: color-mix(in srgb, var(--focus) 16%, transparent);
		}
	}
	.item.done .t {
		color: var(--ink-3);
		text-decoration: line-through;
	}
	.t {
		background: none;
		border: 0;
		text-align: left;
		cursor: pointer;
		padding: 0;
		display: flex;
		align-items: center;
		gap: 7px;
		min-width: 0;
		color: var(--ink);
	}
	.t:hover {
		text-decoration: underline;
		text-decoration-color: var(--line-2);
	}
	.ms {
		width: 8px;
		height: 8px;
		transform: rotate(45deg);
		box-shadow: inset 0 0 0 1.5px var(--ink);
		border-radius: 1px;
		flex: none;
	}
	.ms.pub {
		background: var(--ink);
	}
	.rc {
		display: flex;
		gap: 3px;
	}
	.d {
		color: var(--ink-2);
		font-size: 12px;
	}
	.cd {
		text-align: right;
		font-size: 12px;
		color: var(--ink-3);
	}
	.cd.late {
		color: var(--err);
		font-weight: 550;
	}
	.cl {
		font-size: 10.5px;
		color: var(--ink-3);
		border: 1px solid var(--line-2);
		border-radius: 3px;
		padding: 0 3px;
	}
	.none {
		color: var(--ink-3);
		font-size: 13px;
		margin: 8px 4px;
	}
	.foot {
		margin-top: 28px;
		display: flex;
		align-items: center;
		gap: 6px;
	}
	@media (max-width: 760px) {
		.item {
			grid-template-columns: 20px 1fr;
		}
		.rc,
		.d {
			display: none;
		}
		.cd {
			grid-column: 2;
			text-align: left;
		}
	}
</style>
