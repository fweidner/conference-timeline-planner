<script lang="ts">
	import { plan } from '#lib/client/plan.svelte.ts';
	import { view } from './view.svelte.ts';
	import Popover from './Popover.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import { fmtDate } from '#lib/core/format.ts';

	const traditions = $derived([...new Set((plan.data?.holidays ?? []).map((h) => h.tradition))].sort());
	const L = $derived(view.layers);
	function set(patch: Partial<typeof view.layers>) {
		view.layers = { ...view.layers, ...patch };
		view.save();
	}
	const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
</script>

<Popover label="Layers" width={300} align="right">
	{#snippet button()}<Icon name="layers" size={13} /> Layers{/snippet}
	<h3>Background</h3>
	<label class="opt-l"><input type="checkbox" checked={L.weekends} onchange={(e) => set({ weekends: e.currentTarget.checked })} /> Weekends</label>
	<label class="opt-l"><input type="checkbox" checked={L.heatmap} onchange={(e) => set({ heatmap: e.currentTarget.checked })} /> Workload band</label>
	<h3>Holidays</h3>
	<label class="opt-l"><input type="checkbox" checked={L.holidays} onchange={(e) => set({ holidays: e.currentTarget.checked })} /> Show holidays</label>
	{#each traditions as t (t)}
		<label class="opt-l sub"><input type="checkbox" disabled={!L.holidays} checked={!L.traditionsOff.includes(t)} onchange={() => set({ traditionsOff: toggle(L.traditionsOff, t) })} /> <span class="sw-h"></span> {t}</label>
	{/each}
	<p class="hint legend"><span class="sw-h approx"></span> hatched = approximate date (moon sighting)</p>
	<h3>Other conferences</h3>
	{#each plan.data?.conferences ?? [] as c (c.id)}
		<label class="opt-l"><input type="checkbox" checked={!L.conferencesOff.includes(c.id)} onchange={() => set({ conferencesOff: toggle(L.conferencesOff, c.id) })} /> {c.name} <span class="meta">{fmtDate(c.start)}</span></label>
	{:else}
		<p class="hint">None entered. Admins add them under Admin → Plan settings.</p>
	{/each}
</Popover>

<style>
	.sub {
		padding-left: 22px;
	}
	.sw-h {
		width: 14px;
		height: 10px;
		border-radius: 2px;
		background: var(--hol-h);
		display: inline-block;
	}
	.sw-h.approx {
		background: repeating-linear-gradient(135deg, rgba(190, 140, 30, 0.5) 0 1px, transparent 1px 4px);
	}
	.legend {
		margin: 4px 6px;
		align-items: center;
	}
</style>
