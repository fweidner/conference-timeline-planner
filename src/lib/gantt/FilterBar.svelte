<script lang="ts">
	import { plan } from '#lib/client/plan.svelte.ts';
	import { view } from './view.svelte.ts';
	import { activeFilterCount, NO_FILTERS } from '#lib/core/filters.ts';
	import { fmtDate } from '#lib/core/format.ts';
	import Popover from './Popover.svelte';
	import RoleChip from '#lib/ui/RoleChip.svelte';
	import Icon from '#lib/ui/Icon.svelte';

	const f = $derived(view.filters);
	const set = (patch: Partial<typeof view.filters>) => (view.filters = { ...view.filters, ...patch });
	const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
	const phaseName = (id: number) => plan.phase(id)?.name ?? '';
</script>

<div class="filters" role="group" aria-label="Filters">
	<Popover label="Filter by role" active={f.roles.length > 0}>
		{#snippet button()}<Icon name="user" size={12} /> {f.roles.length ? f.roles.join(', ') : 'All roles'}{/snippet}
		<h3>Roles</h3>
		{#each plan.data?.roles ?? [] as r (r.code)}
			<label class="opt-l"><input type="checkbox" checked={f.roles.includes(r.code)} onchange={() => set({ roles: toggle(f.roles, r.code) })} /> <RoleChip code={r.code} /> <span class="meta">{r.name}</span></label>
		{/each}
		<button class="btn sm ghost" onclick={() => set({ roles: [] })}>Show all roles</button>
	</Popover>
	<Popover label="Filter by phase" active={f.phases.length > 0}>
		{#snippet button()}{f.phases.length === 1 ? phaseName(f.phases[0]) : f.phases.length ? `${f.phases.length} phases` : 'All phases'}{/snippet}
		<h3>Phases</h3>
		{#each plan.data?.phases ?? [] as p (p.id)}
			<label class="opt-l"><input type="checkbox" checked={f.phases.includes(p.id)} onchange={() => set({ phases: toggle(f.phases, p.id) })} /> <span class="sw" style="background:var(--p{p.color}s)"></span> {p.name}</label>
		{/each}
		<button class="btn sm ghost" onclick={() => set({ phases: [] })}>Show all phases</button>
	</Popover>
	<Popover label="More filters" active={!!(f.track || f.visibility || f.hideDone || f.when)} width={240}>
		{#snippet button()}<Icon name="filter" size={12} /> {f.track || f.visibility || f.hideDone || f.when ? 'Filtered' : 'More'}{/snippet}
		<h3>Track</h3>
		<div class="seg">
			{#each [[null, 'Both'], ['conference', 'Conference'], ['journal', 'Journal']] as [v, l] (l)}
				<button class:on={f.track === v} onclick={() => set({ track: v as typeof f.track })}>{l}</button>
			{/each}
		</div>
		<h3>Visibility</h3>
		<div class="seg">
			{#each [[null, 'All'], ['public', 'Public'], ['internal', 'Internal']] as [v, l] (l)}
				<button class:on={f.visibility === v} onclick={() => set({ visibility: v as typeof f.visibility })}>{l}</button>
			{/each}
		</div>
		<h3>Status</h3>
		<label class="opt-l"><input type="checkbox" checked={f.hideDone} onchange={(e) => set({ hideDone: e.currentTarget.checked })} /> Hide done</label>
		<label class="opt-l"><input type="radio" name="when" checked={!f.when} onchange={() => set({ when: null })} /> Any time</label>
		<label class="opt-l"><input type="radio" name="when" checked={f.when === 'overdue'} onchange={() => set({ when: 'overdue' })} /> Only overdue</label>
		<label class="opt-l"><input type="radio" name="when" checked={f.when === 'week'} onchange={() => set({ when: 'week' })} /> Overdue or this week</label>
	</Popover>
	{#if f.week}
		<button class="chip set" onclick={() => set({ week: null })}>Week of {fmtDate(f.week)} <Icon name="x" size={11} /></button>
	{/if}
	{#if activeFilterCount(f)}
		<button class="btn sm ghost" onclick={() => (view.filters = { ...NO_FILTERS })}>Clear</button>
	{/if}
</div>

<style>
	.filters {
		display: flex;
		gap: 6px;
		align-items: center;
	}
	.sw {
		width: 9px;
		height: 9px;
		border-radius: 3px;
		display: inline-block;
	}
	h3:first-child {
		margin-top: 2px;
	}
</style>
